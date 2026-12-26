'use strict';

const VERSION = 1;
const PAGE = 10; // 처음에 보여줄 완료 항목 개수

const TABS = {
  eat: { title: '먹고싶은 것', hint: '예: 성수동 파스타', empty: '먹고싶은 것을 적어 보세요.', review: '먹어보니 어땠나요? (선택)' },
  go: { title: '가고싶은 곳', hint: '예: 제주 비자림', empty: '가고싶은 곳을 적어 보세요.', review: '다녀오니 어땠나요? (선택)' },
  do: { title: '하고싶은 것', hint: '예: 한강에서 자전거 타기', empty: '하고싶은 것을 적어 보세요.', review: '해보니 어땠나요? (선택)' },
};

/* ---------- 도우미 ---------- */
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const pad = (n) => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const squash = (s) => s.replace(/\s/g, '').toLowerCase();
function dayLabel(s) {
  const [y, m, d] = s.split('-').map(Number);
  return `${y === new Date().getFullYear() ? '' : `${y}년 `}${m}월 ${d}일`;
}

/* ---------- 상태: 입력 중인 글은 화면을 다시 그려도 남는다 ---------- */
const newUi = () => ({ name: '', memo: '', limit: PAGE });
const ui = { eat: newUi(), go: newUi(), do: newUi() };
let tab = 'eat';
let edit = null; // 고치는 중인 항목의 사본

/* ---------- 화면 ---------- */
const field = (name, label, value, max) => `<label class="field"><input name="${name}" autocomplete="off" maxlength="${max}"
  placeholder="${esc(label)}" aria-label="${esc(label)}" value="${esc(value)}"></label>`;

function editHtml() {
  return `<li><form id="edit" class="editor" novalidate>
    <div class="fields">${field('name', '이름', edit.name, 60)}${field('memo', '메모 (선택)', edit.memo, 200)}${
      edit.done ? field('review', TABS[tab].review, edit.review, 200)
        + `<label class="field when"><span>완료일</span><input type="date" name="done" value="${edit.done}" max="${today()}" aria-label="완료일"></label>` : ''}</div>
    <div class="two"><button type="button" data-act="cancel">취소</button><button class="save">저장</button></div>
    <button type="button" class="remove" data-act="del">이 항목 삭제</button>
  </form></li>`;
}

function rowHtml(x) {
  if (edit && edit.id === x.id) return editHtml();
  const id = esc(x.id), name = esc(x.name);
  return `<li class="${x.done ? 'done' : ''}">
    <button type="button" class="check" role="checkbox" aria-checked="${!!x.done}" data-act="check" data-id="${id}" aria-label="${name} 완료">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12.500l4 4 8-9"/></svg></button>
    <button type="button" class="body" data-act="edit" data-id="${id}" aria-label="${name} 고치기">
      <b>${name}</b>${x.memo ? `<small>${esc(x.memo)}</small>` : ''}${x.review ? `<q>${esc(x.review)}</q>` : ''}${
      x.done ? `<small class="on">${dayLabel(x.done)} 완료</small>` : ''}</button>
  </li>`;
}

function render() {
  const T = TABS[tab], u = ui[tab];
  const mine = store.all().filter((x) => x.list === tab);
  const todo = mine.filter((x) => !x.done).sort((a, b) => b.created - a.created);
  const done = mine.filter((x) => x.done).sort((a, b) => (a.done < b.done ? 1 : a.done > b.done ? -1 : b.created - a.created));
  document.body.dataset.tab = tab;
  for (const b of document.querySelectorAll('.tabs button')) {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  $('#app').innerHTML = `<header><h1>${T.title}</h1>
      ${mine.length ? `<p>${mine.length}개 중 <b>${done.length}개</b> 완료</p>
      <div class="bar" aria-hidden="true"><i style="width:${(done.length / mine.length) * 100}%"></i></div>` : ''}</header>
    <form id="add" class="card" novalidate>
      <div class="fields">${field('name', T.hint, u.name, 60)}${field('memo', '메모 (선택)', u.memo, 200)}</div>
      <button class="primary">추가</button></form>
    ${todo.length ? `<ul class="rows">${todo.map(rowHtml).join('')}</ul>`
      : `<p class="empty">${done.length ? '모두 완료했어요. 다음 것을 적어 보세요.' : T.empty}</p>`}
    ${done.length ? `<h2 class="sub">완료 ${done.length}</h2><ul class="rows">${done.slice(0, u.limit).map(rowHtml).join('')}</ul>` : ''}
    ${done.length > u.limit ? '<button type="button" class="more" data-act="more">더 보기</button>' : ''}
    <p class="foot">초안 ${VERSION} · 지금은 이 기기에만 저장돼요</p>`;
}

/* ---------- 알림과 확인창 ---------- */
let toastTimer;
function toast(text, label, onTap) {
  const t = $('#toast'), b = $('button', t);
  $('span', t).textContent = text;
  b.hidden = !label;
  b.textContent = label || '';
  b.onclick = () => { t.hidden = true; if (onTap) onTap(); };
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 5000);
}
const FAIL = '저장하지 못했어요. 저장 공간을 확인해 주세요';
const put = (item) => store.put(item) || (toast(FAIL), false);

function askDelete(text, onYes) {
  $('#ask-text').textContent = text;
  $('#ask .danger').onclick = () => { $('#ask').close(); onYes(); };
  $('#ask').showModal();
}
$('#ask .cancel').onclick = () => $('#ask').close();
$('#ask').addEventListener('click', (e) => { // 창 바깥을 누르면 취소
  if (e.target.id !== 'ask') return;
  const r = e.target.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) e.target.close();
});

/* ---------- 동작 ---------- */
function openEdit(id) {
  const x = store.get(id);
  if (!x) return;
  tab = x.list;
  edit = { ...x };
  render();
  $('#edit').scrollIntoView({ block: 'nearest' });
}

const ACTS = {
  check(id) {
    const x = store.get(id);
    if (!x) return;
    if (edit && edit.id === id) edit = null;
    if (x.done) {
      if (put({ ...x, done: '' })) toast('완료를 취소했어요', '되돌리기', () => { const now = store.get(id); if (now) put({ ...now, done: x.done }); });
    } else if (put({ ...x, done: today() })) toast('완료했어요!', '한마디 남기기', () => openEdit(id));
  },
  edit: openEdit,
  cancel() { edit = null; render(); },
  del() {
    const x = store.get(edit.id);
    if (!x) { edit = null; render(); return; }
    askDelete(x.name, () => {
      edit = null;
      if (store.remove(x.id)) toast('삭제했어요', '되돌리기', () => put(x)); else { render(); toast(FAIL); }
    });
  },
  more() { ui[tab].limit += 30; render(); },
};

document.addEventListener('click', (e) => {
  const t = e.target.closest('.tabs button');
  if (t) { tab = t.dataset.tab; edit = null; render(); scrollTo(0, 0); return; }
  const b = e.target.closest('[data-act]');
  if (b) ACTS[b.dataset.act](b.dataset.id);
});

document.addEventListener('input', (e) => {
  const form = e.target.form;
  if (!form) return;
  if (form.id === 'add') ui[tab][e.target.name] = e.target.value;
  if (form.id === 'edit' && edit) edit[e.target.name] = e.target.value;
});

document.addEventListener('submit', (e) => {
  e.preventDefault();
  if (e.target.id === 'add') {
    const u = ui[tab], name = u.name.trim();
    if (!name) { $('#add [name=name]').focus(); return; }
    if (store.all().some((x) => x.list === tab && !x.done && squash(x.name) === squash(name))) { toast('이미 목록에 있어요'); return; }
    const old = { name: u.name, memo: u.memo };
    Object.assign(u, { name: '', memo: '' }); // 저장과 함께 화면이 다시 그려지므로 먼저 비운다
    if (document.activeElement) document.activeElement.blur();
    if (!put({ id: newId(), list: tab, name, memo: old.memo.trim(), review: '', done: '', created: Date.now() })) Object.assign(u, old);
  }
  if (e.target.id === 'edit') {
    const x = store.get(edit.id), name = edit.name.trim();
    if (!x) { edit = null; render(); toast('이미 삭제된 항목이에요'); return; }
    if (!name) { $('#edit [name=name]').focus(); return; }
    if (x.done && (!edit.done || edit.done > today())) { toast(edit.done ? '완료일은 오늘까지만 고를 수 있어요' : '완료일을 골라 주세요'); return; }
    const draft = edit;
    edit = null;
    if (!put({ ...x, name, memo: draft.memo.trim(), review: draft.review.trim(), done: x.done && draft.done })) { edit = draft; render(); }
  }
});

/* 아이폰에서 입력할 때 화면이 옆으로 밀리면 되돌린다 */
const recenter = () => { if (scrollX && (!window.visualViewport || visualViewport.scale <= 1)) scrollTo(0, scrollY); };
addEventListener('scroll', recenter, { passive: true });

store.start(render);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
