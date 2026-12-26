'use strict';

const VERSION = 9;
const PAGE = 5; // 처음에 보여줄 완료 항목 개수 (아직 안 한 것이 너무 밀려나지 않게)

const TABS = {
  eat: { title: '함께 먹고싶은 것', hint: '예: 성수동 파스타' },
  go: { title: '함께 가고싶은 곳', hint: '예: 제주 비자림' },
  do: { title: '함께 하고싶은 것', hint: '예: 한강에서 자전거 타기' },
};

/* ---------- 도우미 ---------- */
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const pad = (n) => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const squash = (s) => s.replace(/\s/g, '').toLowerCase();
const rank = (x) => (Number.isFinite(x.pos) ? x.pos : x.created); // 아직 안 한 것의 순서: 클수록 위
function dayLabel(s) {
  const [y, m, d] = s.split('-').map(Number);
  return `${y}년 ${m}월 ${d}일`;
}

/* ---------- 상태: 입력 중인 글은 화면을 다시 그려도 남는다 ---------- */
const newUi = () => ({ name: '', adding: false, open: false });
const ui = { eat: newUi(), go: newUi(), do: newUi() };
let tab = 'eat';
let edit = null; // 펼친 항목의 사본. finish: 완료 처리 중, photo: 새로 고른 큰 사진, busy: 저장·사진 읽는 중

/* ---------- 화면 ---------- */
const field = (name, label, value) => `<label class="field"><input name="${name}" autocomplete="off" maxlength="60"
  placeholder="${esc(label)}" aria-label="${esc(label)}" value="${esc(value)}"></label>`;

function editHtml() {
  const done = edit.finish || edit.done;
  return `<li><form id="edit" class="editor" novalidate>
    ${edit.finish ? `<h3>${esc(edit.name)}</h3>` : ''}
    <div class="fields">${edit.finish ? '' : field('name', '이름', edit.name)}${done ? `
      <label class="field when"><span>완료일</span><input type="date" name="done" value="${edit.done}" max="${today()}" aria-label="완료일"></label>
      <div class="field shot">${edit.thumb ? `<img src="${edit.thumb}" alt="고른 사진">` : ''}
        <button type="button" data-act="pick">${edit.busy === 'photo' ? '사진 읽는 중…' : edit.thumb ? '사진 바꾸기' : '사진 넣기 (선택)'}</button>
        ${edit.thumb ? '<button type="button" class="drop" data-act="drop">빼기</button>' : ''}</div>
      <input type="file" id="file" accept="image/*" hidden>` : ''}</div>
    <div class="two"><button type="button" data-act="cancel">취소</button><button class="save" ${edit.busy ? 'disabled' : ''}>${edit.finish ? '완료' : '저장'}</button></div>
    ${edit.finish ? '' : '<button type="button" class="remove" data-act="del">이 항목 삭제</button>'}
  </form></li>`;
}

function rowHtml(x) {
  if (edit && edit.id === x.id) return editHtml();
  const id = esc(x.id), name = esc(x.name);
  return `<li class="${x.done ? 'done' : ''}" data-row="${id}">
    <button type="button" class="swipe" data-act="del" data-id="${id}" aria-label="${name} 삭제">삭제</button>
    <div class="slide"><button type="button" class="check" role="checkbox" aria-checked="${!!x.done}" data-act="check" data-id="${id}" aria-label="${name} 완료">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12.500l4 4 8-9"/></svg></button>
    <button type="button" class="body" data-act="edit" data-id="${id}" aria-label="${name} 고치기">
      <b>${name}</b>${x.done ? `<small>${dayLabel(x.done)}</small>` : ''}</button>
    ${x.done && x.thumb ? `<button type="button" class="thumb" data-act="view" data-id="${id}" aria-label="${name} 사진 크게 보기"><img src="${x.thumb}" alt="" draggable="false"></button>` : ''}</div>
  </li>`;
}

function render() {
  swiped = drag = null; // 줄을 새로 그리므로 밀린 상태도 사라진다
  const T = TABS[tab], u = ui[tab];
  const mine = store.all().filter((x) => x.list === tab);
  const todo = mine.filter((x) => !x.done).sort((a, b) => rank(b) - rank(a));
  const done = mine.filter((x) => x.done).sort((a, b) => (a.done < b.done ? 1 : a.done > b.done ? -1 : b.created - a.created));
  document.body.dataset.tab = tab;
  for (const b of document.querySelectorAll('.tabs button')) {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  $('#app').innerHTML = `<header><div><h1>${T.title}</h1>
      ${mine.length ? `<p>${mine.length}개 중 <b>${done.length}개</b> 완료</p>` : ''}</div>
      <button type="button" class="plus" data-act="adding" aria-expanded="${u.adding}" aria-label="${u.adding ? '입력칸 닫기' : '새로 추가'}">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button></header>
    ${u.adding ? `<form id="add" class="card" novalidate>${field('name', T.hint, u.name)}<button class="primary">추가</button></form>` : ''}
    ${done.length ? `<h2>완료 ${done.length}</h2><ul class="rows">${(u.open ? done : done.slice(0, PAGE)).map(rowHtml).join('')}</ul>` : ''}
    ${done.length > PAGE ? `<button type="button" class="more" data-act="more" aria-expanded="${u.open}">${u.open ? '접기' : `완료 ${done.length - PAGE}개 더 보기`}</button>` : ''}
    ${todo.length ? `<h2>아직 ${todo.length}</h2><ul class="rows">${todo.map(rowHtml).join('')}</ul>` : ''}
    ${mine.length ? '' : '<p class="empty">오른쪽 위 + 를 눌러 첫 번째를 적어 보세요.</p>'}
    <p class="foot">버전 ${VERSION} · 지금은 이 기기에만 저장돼요</p>`;
}

/* ---------- 사진: 올리기 전에 줄인다 ---------- */
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const W = img.naturalWidth, H = img.naturalHeight;
    const draw = (w, h, sx, sy, sw, sh, q) => {
      const c = document.createElement('canvas'), g = c.getContext('2d');
      c.width = w; c.height = h;
      g.fillStyle = '#fff';
      g.fillRect(0, 0, w, h);
      g.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
      const out = c.toDataURL('image/jpeg', q);
      if (!out.startsWith('data:image/jpeg;base64,') || out.length < 100) throw new Error('image');
      return out;
    };
    const k = Math.min(1, 1280 / Math.max(W, H)), side = Math.min(W, H);
    const w = Math.max(1, Math.round(W * k)), h = Math.max(1, Math.round(H * k));
    let photo;
    for (let q = 0.82; q > 0.3; q -= 0.12) { photo = draw(w, h, 0, 0, W, H, q); if (photo.length < 700000) break; }
    return { photo, thumb: draw(160, 160, (W - side) / 2, (H - side) / 2, side, side, 0.75) };
  } finally { URL.revokeObjectURL(url); }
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

function ask(title, text, no, yes, onYes) {
  $('#ask-title').textContent = title;
  $('#ask-text').textContent = text;
  $('#ask .cancel').textContent = no;
  $('#ask .danger').textContent = yes;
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
function openEdit(id, finish) {
  const x = store.get(id);
  if (!x) return;
  tab = x.list;
  edit = { id, name: x.name, done: x.done || (finish ? today() : ''), thumb: x.thumb || '', photo: null, finish, busy: '' };
  render();
  $('#edit').scrollIntoView({ block: 'nearest' });
}

const ACTS = {
  adding() {
    const u = ui[tab];
    u.adding = !u.adding;
    render();
    if (u.adding) { scrollTo(0, 0); $('#add input').focus(); }
  },
  check(id) {
    const x = store.get(id);
    if (!x) return;
    if (!x.done) { openEdit(id, true); return; }
    ask('완료를 취소할까요?', `${x.name}\n${dayLabel(x.done)} 완료 기록이 지워져요`, '아니요', '완료 취소', () => {
      const now = store.get(id);
      if (!now) return;
      if (edit && edit.id === id) edit = null;
      if (put({ ...now, done: '' })) toast('완료를 취소했어요', '되돌리기', () => { const y = store.get(id); if (y) put({ ...y, done: x.done }); });
    });
  },
  edit(id) { openEdit(id, false); },
  cancel() { edit = null; render(); },
  pick() { $('#file').click(); },
  drop() { edit.thumb = ''; edit.photo = null; render(); },
  async view(id) {
    const x = store.get(id), img = $('#photo img');
    let big;
    try { big = await store.getPhoto(id); } catch (e) { /* 아래에서 작은 사진으로 대신한다 */ }
    img.src = big || x.thumb;
    img.alt = `${x.name} 사진`;
    if (!$('#photo').open) $('#photo').showModal();
  },
  /** 밀어서 나온 삭제 버튼은 id를 주고, 고치기 화면의 삭제 버튼은 펼친 항목을 지운다 */
  del(id = edit.id) {
    const x = store.get(id);
    closeSwipe();
    if (!x) { edit = null; render(); return; }
    ask('삭제할까요?', x.name + (x.thumb ? '\n사진도 함께 삭제돼요' : ''), '취소', '삭제', async () => {
      if (edit && edit.id === id) edit = null;
      let big;
      try { big = x.thumb && await store.getPhoto(id); } catch (e) { /* 큰 사진이 없어도 삭제는 한다 */ }
      if (!store.remove(id)) { render(); toast(FAIL); return; }
      if (big) store.removePhoto(id).catch(() => {});
      toast('삭제했어요', '되돌리기', async () => {
        try { if (big) await store.putPhoto(id, big); } catch (e) { toast('사진은 되돌리지 못했어요'); }
        put(x);
      });
    });
  },
  more() {
    const u = ui[tab];
    u.open = !u.open;
    if (!u.open) edit = null; // 접히는 항목이 펼쳐진 채 숨지 않게
    render();
    if (!u.open) $('.more').scrollIntoView({ block: 'nearest' });
  },
};

async function saveEdit() {
  const d = edit, x = store.get(d.id), name = d.name.trim();
  if (d.busy) return;
  if (!x) { edit = null; render(); toast('이미 삭제된 항목이에요'); return; }
  if (!name) { $('#edit [name=name]').focus(); return; }
  if (d.finish || x.done) {
    if (!d.done) { toast('완료일을 골라 주세요'); return; }
    if (d.done > today()) { toast('완료일은 오늘까지만 고를 수 있어요'); return; }
  }
  d.busy = 'save';
  try {
    if (d.photo) await store.putPhoto(d.id, d.photo);
  } catch (e) { d.busy = ''; toast('사진을 저장하지 못했어요. 저장 공간을 확인해 주세요'); return; }
  const closing = edit === d;
  if (closing) edit = null;
  if (!put({ ...(store.get(d.id) || x), name, done: d.done, thumb: d.thumb })) {
    d.busy = '';
    if (closing) { edit = d; render(); }
    return;
  }
  if (!d.thumb && x.thumb) store.removePhoto(d.id).catch(() => {});
  if (d.finish) toast('완료했어요!');
}

document.addEventListener('click', (e) => {
  const t = e.target.closest('.tabs button');
  if (t) {
    for (const u of Object.values(ui)) u.adding = u.adding && !!u.name.trim(); // 적던 글이 있으면 열어 둔다
    tab = t.dataset.tab; edit = null; render(); scrollTo(0, 0); return;
  }
  const b = e.target.closest('[data-act]');
  if (b) ACTS[b.dataset.act](b.dataset.id);
});
$('#photo').addEventListener('click', () => $('#photo').close());

document.addEventListener('input', (e) => {
  const form = e.target.form;
  if (!form || !e.target.name) return;
  if (form.id === 'add') ui[tab][e.target.name] = e.target.value;
  if (form.id === 'edit' && edit) edit[e.target.name] = e.target.value;
});

document.addEventListener('change', async (e) => {
  if (e.target.id !== 'file' || !e.target.files[0]) return;
  const d = edit, file = e.target.files[0];
  d.busy = 'photo';
  render();
  try { Object.assign(d, await shrink(file)); } catch (err) { toast('이 사진은 열 수 없어요. 다른 사진을 골라 주세요'); }
  d.busy = '';
  if (edit === d) render();
});

document.addEventListener('submit', (e) => {
  e.preventDefault();
  if (e.target.id === 'edit') { saveEdit(); return; }
  if (e.target.id !== 'add') return;
  const u = ui[tab], raw = u.name, name = raw.trim();
  if (!name) { $('#add input').focus(); return; }
  if (store.all().some((x) => x.list === tab && !x.done && squash(x.name) === squash(name))) { toast('이미 목록에 있어요'); return; }
  document.activeElement.blur();
  Object.assign(u, { name: '', adding: false }); // 저장과 함께 화면이 다시 그려지므로 먼저 비운다
  const id = newId();
  if (!put({ id, list: tab, name, done: '', thumb: '', created: Date.now() })) { Object.assign(u, { name: raw, adding: true }); return; }
  $(`[data-row="${id}"]`).scrollIntoView({ block: 'nearest' });
  toast('추가했어요');
});

/* ---------- 왼쪽으로 밀면 삭제 버튼 ---------- */
const SWIPE = 84; // 삭제 버튼 너비 (style.css와 같게)
let swiped = null; // 밀려서 열린 줄(li)
let drag = null;
let dragEnd = 0;

function closeSwipe() {
  if (!swiped) return;
  swiped.classList.remove('open');
  $('.slide', swiped).style.transform = '';
  swiped = null;
}
document.addEventListener('pointerdown', (e) => {
  const slide = e.isPrimary && e.button === 0 && e.target.closest('.slide');
  if (drag) drop(true);
  if (!slide) return;
  const li = slide.parentElement;
  drag = { id: e.pointerId, li, slide, x: e.clientX, y: e.clientY, from: li === swiped ? -SWIPE : 0, at: 0, on: false };
  const d = drag;
  if (!swiped) setTimeout(() => { if (drag === d && !d.on) lift(d); }, HOLD);
});
document.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  if (drag.lift) { drag.lift.y = e.clientY; return; }
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.on) {
    if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) { drag = null; return; } // 위아래로 넘기는 중
    if (Math.abs(dx) < 8) return;
    if (swiped !== drag.li) closeSwipe();
    drag.on = true;
    drag.li.classList.add('open', 'drag');
    drag.slide.setPointerCapture(e.pointerId);
  }
  drag.at = Math.max(-SWIPE, Math.min(0, drag.from + dx));
  drag.slide.style.transform = `translateX(${drag.at}px)`;
});
/** 손을 뗐을 때: 절반 넘게 밀렸으면 열고, 아니면 닫는다 */
function drop(cancelled) {
  const d = drag;
  drag = null;
  if (d && d.lift) { dragEnd = Date.now(); settle(d.lift, cancelled); return; }
  if (!d || !d.on) return;
  dragEnd = Date.now();
  d.li.classList.remove('drag');
  swiped = d.li;
  if ((cancelled ? d.from : d.at) < -SWIPE / 2) d.slide.style.transform = `translateX(${-SWIPE}px)`;
  else closeSwipe();
}
document.addEventListener('pointerup', (e) => { if (drag && e.pointerId === drag.id) drop(false); });
document.addEventListener('pointercancel', (e) => { if (drag && e.pointerId === drag.id) drop(true); });
document.addEventListener('click', (e) => { // 밀고 난 직후나 열린 줄이 있을 때의 누르기는 닫기만 한다
  const justDragged = Date.now() - dragEnd < 300 && !!e.target.closest('.slide');
  const closing = swiped && !e.target.closest('.swipe') && !!e.target.closest('#app');
  if (justDragged || closing) { e.stopPropagation(); e.preventDefault(); }
  if (closing && !justDragged) closeSwipe();
}, true);

/* ---------- 꾹 누르면 순서 바꾸기 (아직 안 한 것만. 완료한 것은 완료일 순서) ---------- */
const HOLD = 500; // 꾹 누르는 시간(밀리초)

function lift(d) {
  const { li } = d;
  if (li.classList.contains('done')) { d.lift = { y: d.y }; toast('완료한 것은 완료일 순서로 보여요'); return; }
  const rows = [...li.parentElement.children];
  const boxes = rows.map((r) => ({ top: r.offsetTop, h: r.offsetHeight }));
  const L = d.lift = { rows, boxes, from: rows.indexOf(li), to: rows.indexOf(li), y: d.y, start: d.y + scrollY };
  li.classList.add('lift');
  li.parentElement.classList.add('sorting');
  d.slide.setPointerCapture(d.id);
  if (navigator.vibrate) navigator.vibrate(15);
  const frame = () => {
    if (drag !== d) return;
    follow(L);
    requestAnimationFrame(frame);
  };
  frame();
}
/** 든 줄은 손가락을 따라가고, 지나친 줄은 비켜 준다. 화면 끝에 닿으면 넘긴다 */
function follow(L) {
  const { rows, boxes, from } = L, me = boxes[from], last = boxes[boxes.length - 1];
  const min = boxes[0].top - me.top, max = last.top + last.h - me.top - me.h;
  const want = L.y + scrollY - L.start;
  const over = L.y < 90 && want > min ? L.y - 90 : L.y > innerHeight - 130 && want < max ? L.y - innerHeight + 130 : 0;
  if (over) scrollBy(0, Math.max(-12, Math.min(12, over / 5)));
  const dy = Math.max(min, Math.min(max, L.y + scrollY - L.start));
  L.to = from;
  rows.forEach((r, i) => {
    if (i === from) { r.style.transform = `translateY(${dy}px)`; return; }
    const mid = boxes[i].top + boxes[i].h / 2;
    const move = i < from && me.top + dy < mid ? 1 : i > from && me.top + me.h + dy > mid ? -1 : 0;
    L.to -= move;
    r.style.transform = move ? `translateY(${move * me.h}px)` : '';
  });
}
function settle(L, cancelled) {
  if (!L.rows) return;
  if (!cancelled) follow(L);
  if (cancelled || L.to === L.from) { render(); return; }
  const ids = L.rows.map((r) => r.dataset.row || edit.id); // 펼쳐진 줄에는 data-row가 없다
  const [id] = ids.splice(L.from, 1);
  ids.splice(L.to, 0, id);
  const at = (i) => { const x = store.get(ids[i]); return x && rank(x); };
  const up = at(L.to - 1), down = at(L.to + 1);
  const pos = up === undefined ? down + 1 : down === undefined ? up - 1000 : (up + down) / 2;
  if ((up === undefined || pos < up) && (down === undefined || pos > down)) {
    if (!put({ ...store.get(id), pos })) render();
    return;
  }
  const top = Math.max(...ids.map((v, i) => at(i))); // 사이에 넣을 틈이 없으면 전체에 번호를 새로 매긴다
  if (!ids.every((v, i) => put({ ...store.get(v), pos: top - i * 1000 }))) render();
}
document.addEventListener('touchmove', (e) => { if (drag && drag.lift && e.cancelable) e.preventDefault(); }, { passive: false }); // 든 채로는 화면이 넘어가지 않게
document.addEventListener('contextmenu', (e) => { if (e.target.closest('.slide')) e.preventDefault(); });

/* 버튼 테두리(초점 표시)는 키보드로 옮겨 다닐 때만 보인다. 아이폰은 창이 열릴 때 첫 버튼에도 그린다 */
document.addEventListener('pointerdown', () => document.body.classList.add('touch'), true);
document.addEventListener('keydown', (e) => { if (e.key === 'Tab') document.body.classList.remove('touch'); }, true);

/* 아이폰에서 입력할 때 화면이 옆으로 밀리면 되돌린다 */
const recenter = () => { if (scrollX && (!window.visualViewport || visualViewport.scale <= 1)) scrollTo(0, scrollY); };
addEventListener('scroll', recenter, { passive: true });

store.start(render);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
