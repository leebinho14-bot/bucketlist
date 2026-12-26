'use strict';

/* 저장소. 화면(app.js)은 여기 있는 함수만 쓴다.
   지금은 이 기기의 localStorage에 저장하고, 나중에 이 파일만 Firebase로 바꾸면 실시간 공유가 된다.
   항목: {id, list: 'eat'|'go'|'do', name, memo, review, done: 'YYYY-MM-DD'|'', created: 밀리초} */
const store = (() => {
  const KEY = 'bucketlist.v1';
  const isDate = (s) => /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s);
  const valid = (x) => x && typeof x.id === 'string' && ['eat', 'go', 'do'].includes(x.list)
    && typeof x.name === 'string' && typeof x.memo === 'string' && typeof x.review === 'string'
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
  addEventListener('storage', (e) => { if (e.key === KEY) { load(); notify(); } });

  return {
    start(fn) { notify = fn; load(); notify(); },
    all: () => items,
    get: (id) => items.find((x) => x.id === id),
    /** 새로 넣거나 같은 id를 바꾼다 */
    put: (item) => commit(items.some((x) => x.id === item.id) ? items.map((x) => (x.id === item.id ? item : x)) : [...items, item]),
    remove: (id) => commit(items.filter((x) => x.id !== id)),
  };
})();
