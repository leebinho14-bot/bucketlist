'use strict';

/* 저장소. 화면(app.js)은 여기 있는 함수만 쓴다.
   목록은 Firebase(Firestore)에 두고 로그인한 두 사람이 실시간으로 함께 본다. 누가 볼 수 있는지는 서버의 보안 규칙이 정한다.
   items/{id}: {id, list: 'eat'|'go'|'do', name, done: 'YYYY-MM-DD'|'', thumb: 작은 사진|'', created: 밀리초, pos: 옮긴 순서(없으면 created), cat: 속한 카테고리의 id}
   카테고리도 같은 곳에 kind: 'cat'으로 둔다. 완료와 사진은 없다
   photos/{id}: {data: 큰 사진} */
const store = (() => {
  const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/'; // 바꾸면 sw.js도 함께 바꾼다
  const CONFIG = { // 공개되어도 되는 값. 비밀번호가 아니다
    apiKey: 'AIzaSyDCXeVHaHKnGBd6PlIOypQq1G3gvhVXKMI',
    authDomain: 'bucketlist-7affa.firebaseapp.com',
    projectId: 'bucketlist-7affa',
    storageBucket: 'bucketlist-7affa.firebasestorage.app',
    messagingSenderId: '1096232198462',
    appId: '1:1096232198462:web:ef7eb6ca0a1d6ce1af8c6f',
  };
  const isDate = (s) => /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s);
  const isPhoto = (s) => s === '' || (typeof s === 'string' && s.startsWith('data:image/jpeg;base64,'));
  const valid = (x) => x && typeof x.id === 'string' && ['eat', 'go', 'do'].includes(x.list)
    && typeof x.name === 'string' && (x.thumb === undefined || isPhoto(x.thumb))
    && (x.done === '' || isDate(x.done)) && Number.isFinite(x.created);
  const canon = (list) => JSON.stringify(list.map((x) => Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))).sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1)));
  const within = (ms, job) => Promise.race([job, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);

  let A, F, auth, db, stop;
  let items = [], last = []; // last: 서버(또는 이 기기에 남은 사본)가 마지막으로 알려 준 목록
  let status = 'loading'; // loading 불러오는 중, out 로그인 필요, ready 사용 중, denied 볼 수 없는 계정, broken 연결 실패
  let synced = false; // 서버와 한 번이라도 맞췄는지
  let notify = () => {}, failed = () => {};

  const set = (s) => { status = s; notify(); };
  const watch = (job) => { job.catch((e) => { items = last; notify(); failed(e.code); }); };

  async function boot() {
    try {
      const [app, a, f] = await Promise.all(['app', 'auth', 'firestore'].map((m) => import(`${SDK}firebase-${m}.js`)));
      [A, F] = [a, f];
      const fb = app.initializeApp(CONFIG);
      auth = A.initializeAuth(fb, { persistence: [A.indexedDBLocalPersistence, A.browserLocalPersistence] });
      db = F.initializeFirestore(fb, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
    } catch (e) { set('broken'); return; }
    A.onAuthStateChanged(auth, (user) => {
      if (stop) stop();
      stop = null; items = last = []; synced = false;
      if (user) listen(); else set('out');
    });
  }
  function listen() {
    set('loading');
    stop = F.onSnapshot(F.collection(db, 'items'), { includeMetadataChanges: true }, (snap) => {
      last = snap.docs.map((d) => ({ ...d.data(), id: d.id })).filter(valid);
      const same = status === 'ready' && canon(last) === canon(items), was = synced;
      synced = synced || !snap.metadata.fromCache;
      items = last;
      if (status === 'loading' && !synced && !items.length) return; // 처음 쓰는 기기는 서버의 답을 기다린다
      status = 'ready';
      if (!same || was !== synced) notify();
    }, (e) => { stop = null; set(e.code === 'permission-denied' ? 'denied' : 'broken'); });
  }

  /* 오래 접어 두었다 열면 끊긴 연결을 기다리지 않고 바로 새로 잇는다 */
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (db && stop && Date.now() - hiddenAt > 30000) F.disableNetwork(db).then(() => F.enableNetwork(db)).catch(() => {});
  });

  /* ---------- 공유하기 전에 이 기기에만 적어 둔 목록 ---------- */
  const OLD = 'bucketlist.v1';
  function old() {
    try { return JSON.parse(localStorage.getItem(OLD) || '[]').filter(valid); } catch (e) { return []; }
  }
  const oldPhoto = (id) => new Promise((ok, fail) => {
    const open = indexedDB.open('bucketlist', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('photos');
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const base = open.result, req = base.transaction('photos').objectStore('photos').get(id);
      req.onsuccess = () => { base.close(); ok(req.result); };
      req.onerror = () => { base.close(); fail(req.error); };
    };
  });

  const item = (id) => F.doc(db, 'items', id);
  const photo = (id) => F.doc(db, 'photos', id);

  return {
    start(onChange, onFail) { notify = onChange; failed = onFail; notify(); boot(); },
    status: () => status,
    all: () => items,
    get: (id) => items.find((x) => x.id === id),

    login: (email, password) => A.signInWithEmailAndPassword(auth, email, password),
    /** 아직 보내지 못한 것이 있으면 로그아웃하지 않고 예외 */
    async logout() {
      if (status === 'ready') await within(5000, F.waitForPendingWrites(db));
      if (stop) stop();
      stop = null;
      await A.signOut(auth);
      try { await F.terminate(db); await F.clearIndexedDbPersistence(db); } catch (e) { /* 다른 창에서 쓰는 중이면 남는다 */ }
      location.reload();
    },

    /** 새로 넣거나 같은 id에서 바뀐 부분만 고친다. 화면에는 바로 보이고, 서버가 거절하면 되돌린다 */
    put(x) {
      const next = JSON.parse(JSON.stringify(x)), prev = items.find((y) => y.id === x.id);
      if (prev) {
        const diff = {};
        for (const k of Object.keys(next)) if (next[k] !== prev[k]) diff[k] = next[k];
        for (const k of Object.keys(prev)) if (!(k in next)) diff[k] = F.deleteField();
        if (Object.keys(diff).length) watch(F.updateDoc(item(x.id), diff));
        items = items.map((y) => (y.id === x.id ? next : y));
      } else {
        watch(F.setDoc(item(x.id), next));
        items = [...items, next];
      }
      notify(true); // 내가 바꾼 것은 바로 그린다
      return true;
    },
    remove(id) {
      watch(F.deleteDoc(item(id)));
      items = items.filter((x) => x.id !== id);
      notify(true); // 내가 바꾼 것은 바로 그린다
      return true;
    },
    getPhoto: (id) => within(5000, F.getDoc(photo(id))).then((d) => (d.exists() ? d.data().data : undefined)),
    /** 인터넷이 끊겨 있어도 기다리지 않는다. 연결되면 저절로 올라간다 */
    async putPhoto(id, data) { watch(F.setDoc(photo(id), { data })); },
    async removePhoto(id) { watch(F.deleteDoc(photo(id))); },

    /** 옮길 것이 있는지는 서버 목록을 받은 뒤에만 알려 준다 */
    oldCount: () => (synced ? old().length : 0),
    /** 서버에 다 올라간 것을 확인한 뒤에만 원본의 이름을 바꿔 보관한다. 중간에 끊기면 다시 해도 겹치지 않는다 */
    async moveOld() {
      const raw = localStorage.getItem(OLD);
      for (const x of old()) {
        const there = await within(15000, F.getDoc(item(x.id)));
        if (there.exists() && !there.metadata.hasPendingWrites) continue;
        const big = x.thumb ? await oldPhoto(x.id) : undefined;
        if (big) await within(30000, F.setDoc(photo(x.id), { data: big }));
        await within(15000, F.setDoc(item(x.id), JSON.parse(JSON.stringify(x))));
      }
      try { localStorage.setItem(`${OLD}.moved`, raw); } catch (e) { /* 서버에 있으므로 괜찮다 */ }
      localStorage.removeItem(OLD);
      notify();
    },
  };
})();
