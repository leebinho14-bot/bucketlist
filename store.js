'use strict';

/* 저장소. 화면(app.js)은 여기 있는 함수만 쓴다.
   지금은 이 기기에만 저장하고, 나중에 이 파일만 Firebase로 바꾸면 실시간 공유가 된다.
   항목: {id, list: 'eat'|'go'|'do', name, done: 'YYYY-MM-DD'|'', thumb: 작은 사진|'', created: 밀리초, pos: 옮긴 순서(없으면 created)} → localStorage
   큰 사진은 용량이 커서 IndexedDB에 항목 id로 따로 둔다 */
const store = (() => {
  const KEY = 'bucketlist.v1';
  const isDate = (s) => /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s);
  const isPhoto = (s) => s === '' || (typeof s === 'string' && s.startsWith('data:image/jpeg;base64,'));
  const valid = (x) => x && typeof x.id === 'string' && ['eat', 'go', 'do'].includes(x.list)
    && typeof x.name === 'string' && (x.thumb === undefined || isPhoto(x.thumb))
    && (x.done === '' || isDate(x.done)) && Number.isFinite(x.created);
  let items = [], notify = () => {};

  function load() {
    const raw = localStorage.getItem(KEY);
    if (!raw) { items = []; return; }
    try {
      const list = JSON.parse(raw);
      if (!Array.isArray(list) || !list.every(valid)) throw new Error('format');
      items = list;
    } catch (e) { // 읽지 못한 원본은 덮어쓰지 않도록 따로 보관
      try { localStorage.setItem(KEY + '.broken', raw); } catch (_) {}
      items = [];
    }
  }
  /** 저장에 실패하면 화면도 바꾸지 않고 false */
  function commit(next) {
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch (e) { return false; }
    items = next;
    notify();
    return true;
  }
  /** 사진 보관함에서 한 가지 일을 하고 결과를 돌려준다. 실패하면 예외 */
  const photos = (mode, work) => new Promise((ok, fail) => {
    const open = indexedDB.open('bucketlist', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('photos');
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const db = open.result, tx = db.transaction('photos', mode), req = work(tx.objectStore('photos'));
      tx.oncomplete = () => { db.close(); ok(req.result); };
      tx.onabort = () => { db.close(); fail(tx.error); };
    };
  });
  addEventListener('storage', (e) => { if (e.key === KEY) { load(); notify(); } });

  return {
    start(fn) { notify = fn; load(); notify(); },
    all: () => items,
    get: (id) => items.find((x) => x.id === id),
    /** 새로 넣거나 같은 id를 바꾼다 */
    put: (item) => commit(items.some((x) => x.id === item.id) ? items.map((x) => (x.id === item.id ? item : x)) : [...items, item]),
    remove: (id) => commit(items.filter((x) => x.id !== id)),
    getPhoto: (id) => photos('readonly', (s) => s.get(id)),
    putPhoto: (id, data) => photos('readwrite', (s) => s.put(data, id)),
    removePhoto: (id) => photos('readwrite', (s) => s.delete(id)),
  };
})();
