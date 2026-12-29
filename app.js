'use strict';

const VERSION = 28;
const PAGE = 5; // 완료한 것은 묶음마다 처음에 이만큼만 보여준다 (아직 안 한 것이 너무 밀려나지 않게)

const TABS = {
  eat: { title: '함께 먹고싶은 것', hint: '예: 성수동 파스타', cat: '예: 한식' },
  go: { title: '함께 가고싶은 곳', hint: '예: 제주 비자림', cat: '예: 국내여행' },
  do: { title: '함께 하고싶은 것', hint: '예: 한강에서 자전거 타기', cat: '예: 운동' },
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
const newUi = () => ({ name: '', adding: false, open: [], kind: 'item', cat: '' }); // open: 완료 항목을 모두 펼친 묶음의 카테고리 id (없음은 빈 값)
// kind: 추가할 것이 항목(item)인지 카테고리(cat)인지
const ui = { eat: newUi(), go: newUi(), do: newUi() };
let tab = 'eat';
let edit = null; // 펼친 항목의 사본. finish: 완료 처리 중, photo: 새로 고른 큰 사진, busy: 저장·사진 읽는 중

/* ---------- 카테고리: 목록 사이의 제목 줄. 항목의 cat이 그 id를 가리킨다 ---------- */
const byRank = (a, b) => rank(b) - rank(a);
const isCat = (x) => x.kind === 'cat';
const cats = (list) => store.all().filter((x) => x.list === list && isCat(x)).sort(byRank);
/** 항목이 속한 카테고리. 없거나 지워졌으면 빈 값 */
const catOf = (x) => { const c = x.cat && store.get(x.cat); return c && isCat(c) && c.list === x.list ? c : null; };
const catId = (x) => (catOf(x) || { id: '' }).id;
/** 카테고리의 색 번호 (색은 style.css). 색이 정해지기 전에 만든 것은 만든 순서대로 */
const COLORS = 8;
const colorOf = (c) => (Number.isInteger(c.color) ? c.color : cats(c.list).sort((a, b) => a.created - b.created).findIndex((x) => x.id === c.id)) % COLORS;
const newColor = () => { // 이 탭에서 가장 덜 쓴 색
  const used = Array(COLORS).fill(0);
  for (const c of cats(tab)) used[colorOf(c)]++;
  return used.indexOf(Math.min(...used));
};
/** 줄의 모양: 카테고리 안의 줄은 그 카테고리의 색을 따른다 */
const look = (x) => { const c = x && (isCat(x) ? x : catOf(x)); return c ? `class="${isCat(x) ? 'cat' : x.done ? 'in done' : 'in'}" data-c="${colorOf(c)}"` : `class="${x && x.done ? 'done' : ''}"`; };
const group = (list, id) => store.all().filter((x) => x.list === list && !isCat(x) && !x.done && catId(x) === id).sort(byRank);
/** 맨 바깥 줄: 카테고리 없는 항목과 카테고리가 한데 섞여 순서를 이룬다 */
const tops = (list) => store.all().filter((x) => x.list === list && (isCat(x) || (!x.done && !catOf(x)))).sort(byRank);
const FOLD = 'bucketlist.folded'; // 접어 둔 카테고리는 기기마다 따로 기억한다
let folded = [];
try { folded = JSON.parse(localStorage.getItem(FOLD)) || []; } catch (e) { /* 모두 펼친다 */ }
function fold(id, on) {
  folded = folded.filter((x) => x !== id && (x.includes('plain:') || store.get(x.replace('done:', ''))));
  if (on) folded.push(id);
  try { localStorage.setItem(FOLD, JSON.stringify(folded)); } catch (e) { /* 이번에만 접는다 */ }
}

/* 전체 접기: 카테고리는 제목만 남고, 카테고리 없는 것들은 한 줄(plain)로 모인다 */
const plainKey = (done) => `${done ? 'done:' : ''}plain:${tab}`;
/** 지금 탭의 완료(done) 또는 앞으로에서 접을 수 있는 묶음들 */
function foldKeys(done) {
  const items = store.all().filter((x) => x.list === tab && !isCat(x) && !!x.done === done), has = (id) => items.some((x) => catId(x) === id);
  return [...(has('') ? [plainKey(done)] : []), ...cats(tab).filter((c) => !done || has(c.id)).map((c) => (done ? `done:${c.id}` : c.id))];
}
const allShut = (done) => foldKeys(done).every((k) => folded.includes(k));
const plainHtml = (done, n) => `<li class="cat plain"><div class="head"><button type="button" class="fold" data-act="fold" data-id="${plainKey(done)}" aria-expanded="false">
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg><b>${cats(tab).length ? '카테고리 없음' : '접어 둔 항목'}</b><i>${n}</i></button></div></li>`;
/** 구역 제목. 오른쪽 끝 버튼은 하나라도 펴져 있으면 '전체 접기', 모두 접혀 있으면 '전체 펴기' */
const headHtml = (done, n) => `<h2 ${done ? '' : 'class="next"'}><span>${done ? '완료' : '앞으로'} ${n}</span><button type="button" class="foldall" data-act="foldall" data-id="${done ? 'done' : ''}" aria-label="${done ? '완료' : '앞으로'} ${allShut(done) ? '전체 펴기' : '전체 접기'}">
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${allShut(done) ? 'M7 9l5-5 5 5M7 15l5 5 5-5' : 'M7 4l5 5 5-5M7 20l5-5 5 5'}"/></svg></button></h2>`;

/* ---------- 화면 ---------- */
const catField = (value) => { // 만들어 둔 카테고리가 있을 때만 나온다
  const list = cats(tab);
  return list.length ? `<label class="field pick"><span>카테고리</span><select name="cat">${[{ id: '', name: '없음' }, ...list].map((c) => `<option value="${esc(c.id)}" ${c.id === value ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>` : '';
};
const field = (name, label, value) => `<label class="field"><input name="${name}" autocomplete="off" maxlength="60"
  placeholder="${esc(label)}" aria-label="${esc(label)}" value="${esc(value)}"></label>`;

function editHtml() {
  const done = edit.finish || edit.done;
  return `<li ${look(store.get(edit.id))}><form id="edit" class="editor" novalidate>
    ${edit.finish ? `<h3>${esc(edit.name)}</h3>` : ''}
    <div class="fields">${edit.finish ? '' : field('name', '이름', edit.name) + (edit.kind === 'cat' ? '' : catField(edit.cat))}${done ? `
      <label class="field when"><span>완료일</span><input type="date" name="done" value="${edit.done}" max="${today()}" aria-label="완료일"></label>
      <div class="field shot">${edit.thumb ? `<img src="${edit.thumb}" alt="고른 사진">` : ''}
        <button type="button" data-act="pick">${edit.busy === 'photo' ? '사진 읽는 중…' : edit.thumb ? '사진 바꾸기' : '사진 넣기 (선택)'}</button>
        ${edit.thumb ? '<button type="button" class="drop" data-act="drop">빼기</button>' : ''}</div>
      <input type="file" id="file" accept="image/*" hidden>` : ''}</div>
    <div class="two"><button type="button" data-act="cancel">취소</button><button class="save" ${edit.busy ? 'disabled' : ''}>${edit.finish ? '완료' : '저장'}</button></div>
    ${edit.finish ? '' : `<button type="button" class="remove" data-act="del">${edit.kind === 'cat' ? '이 카테고리 삭제' : '이 항목 삭제'}</button>`}
  </form></li>`;
}

function rowHtml(x) {
  if (edit && edit.id === x.id) return editHtml();
  const id = esc(x.id), name = esc(x.name);
  return `<li ${look(x)} data-row="${id}">
    <button type="button" class="swipe" data-act="del" data-id="${id}" aria-label="${name} 삭제">삭제</button>
    <div class="slide"><button type="button" class="check" role="checkbox" aria-checked="${!!x.done}" data-act="check" data-id="${id}" aria-label="${name} 완료">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12.500l4 4 8-9"/></svg></button>
    <button type="button" class="body" data-act="edit" data-id="${id}" aria-label="${name} 고치기">
      <b>${name}</b>${x.done ? `<small>${dayLabel(x.done)}</small>` : ''}</button>
    ${x.done && x.thumb ? `<button type="button" class="thumb" data-act="view" data-id="${id}" aria-label="${name} 사진 크게 보기"><img src="${x.thumb}" alt="" draggable="false"></button>` : ''}</div>
  </li>`;
}

function catHtml(c) {
  const items = group(tab, c.id), shut = folded.includes(c.id);
  if (edit && edit.id === c.id) return editHtml() + (shut ? '' : items.map(rowHtml).join(''));
  const id = esc(c.id), name = esc(c.name);
  return `<li ${look(c)} data-row="${id}">
    <button type="button" class="swipe" data-act="del" data-id="${id}" aria-label="${name} 카테고리 삭제">삭제</button>
    <button type="button" class="swipe mod" data-act="edit" data-id="${id}" aria-label="${name} 카테고리 편집">편집</button>
    <div class="slide"><button type="button" class="fold" data-act="fold" data-id="${id}" aria-expanded="${!shut}">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg><b>${name}</b><i>${items.length}</i></button></div>
  </li>${shut ? '' : items.map(rowHtml).join('')}`;
}

/** 완료한 것: 카테고리 없는 것을 먼저, 그 아래에 카테고리별 카드. 묶음 안에서는 늦게 완료한 것이 위 */
function doneHtml(done) {
  const part = (id) => {
    const items = done.filter((x) => catId(x) === id), open = ui[tab].open.includes(id);
    return { items, html: (open ? items : items.slice(0, PAGE)).map(rowHtml).join(''),
      more: items.length > PAGE ? `<button type="button" class="more" data-act="more" data-id="${esc(id)}" aria-expanded="${open}">${open ? '접기' : `${items.length - PAGE}개 더 보기`}</button>` : '' };
  };
  const plain = part('');
  const cards = cats(tab).map((c) => {
    const p = part(c.id), key = `done:${c.id}`, shut = folded.includes(key);
    if (!p.items.length) return '';
    return `<li ${look(c)}><div class="head"><button type="button" class="fold" data-act="fold" data-id="${esc(key)}" aria-expanded="${!shut}">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg><b>${esc(c.name)}</b><i>${p.items.length}</i></button></div></li>${shut ? '' : p.html + (p.more && `<li class="in" data-c="${colorOf(c)}">${p.more}</li>`)}`;
  }).join('');
  if (plain.html && folded.includes(plainKey(true))) Object.assign(plain, { html: plainHtml(true, plain.items.length), more: '' });
  return `${plain.html && `<ul class="rows">${plain.html}</ul>`}${plain.more}${cards && `<ul class="rows cards">${cards}</ul>`}`;
}

/* 목록을 보여줄 수 없을 때의 화면 */
const GATES = {
  loading: () => `<p class="empty">${navigator.onLine ? '불러오는 중…' : '인터넷에 연결되면 불러올게요'}</p>`,
  out: () => `<form id="login" class="card" novalidate><p>처음 한 번만 로그인하면 돼요.</p>
    <div class="fields"><label class="field"><input type="email" name="email" autocomplete="username" autocapitalize="none" placeholder="이메일" aria-label="이메일"></label>
    <label class="field"><input type="password" name="password" autocomplete="current-password" placeholder="비밀번호" aria-label="비밀번호"></label></div>
    <button class="primary">로그인</button></form>`,
  denied: () => `<p class="empty">이 계정으로는 목록을 볼 수 없어요.</p><button type="button" class="more" data-act="reload">다시 시도</button><button type="button" class="more" data-act="logout">다른 계정으로 로그인</button>`,
  broken: () => `<p class="empty">연결하지 못했어요. 인터넷을 확인해 주세요.</p><button type="button" class="more" data-act="reload">다시 시도</button>`,
};
let shown = '';

function render() {
  shown = store.status();
  document.body.classList.toggle('gate', shown !== 'ready');
  if (shown !== 'ready') {
    swiped = drag = null;
    document.body.dataset.tab = tab;
    $('#app').innerHTML = `<header><div><h1>우리 버킷리스트</h1></div></header>${GATES[shown]()}<p class="foot">버전 ${VERSION}</p>`;
    return;
  }
  swiped = drag = null; // 줄을 새로 그리므로 밀린 상태도 사라진다
  const T = TABS[tab], u = ui[tab];
  const mine = store.all().filter((x) => x.list === tab && !isCat(x)), heads = cats(tab);
  const todo = mine.filter((x) => !x.done);
  const done = mine.filter((x) => x.done).sort((a, b) => (a.done < b.done ? 1 : a.done > b.done ? -1 : b.created - a.created));
  const loose = folded.includes(plainKey(false)) ? todo.filter((x) => !catOf(x)).length : 0; // 한 줄로 접힌, 카테고리 없는 것의 수
  document.body.dataset.tab = tab;
  for (const b of document.querySelectorAll('.tabs button')) {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  $('#app').innerHTML = `<header><div><h1>${T.title}</h1>
      ${mine.length ? `<p>${mine.length}개 중 <b>${done.length}개</b> 완료</p>` : ''}</div>
      <button type="button" class="plus" data-act="adding" aria-expanded="${u.adding}" aria-label="${u.adding ? '입력칸 닫기' : '새로 추가'}">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button></header>
    ${oldCard()}
    ${u.adding ? `<form id="add" class="card" novalidate><div class="kinds">${[['item', '항목'], ['cat', '카테고리']].map(([k, label]) => `<button type="button" data-act="kind" data-id="${k}" aria-pressed="${u.kind === k}">${label}</button>`).join('')}</div>
      <div class="fields">${field('name', u.kind === 'cat' ? T.cat : T.hint, u.name)}${u.kind === 'cat' ? '' : catField(u.cat)}</div><button class="primary">${u.kind === 'cat' ? '카테고리 추가' : '추가'}</button></form>` : ''}
    ${done.length ? `${headHtml(true, done.length)}${doneHtml(done)}` : ''}
    ${todo.length || heads.length ? `${headHtml(false, todo.length)}<ul class="rows todo">${loose ? plainHtml(false, loose) : ''}${tops(tab).filter((x) => isCat(x) || !loose).map((x) => (isCat(x) ? catHtml(x) : rowHtml(x))).join('')}</ul>` : ''}
    ${mine.length || heads.length ? '' : '<p class="empty">오른쪽 위 + 를 눌러 첫 번째를 적어 보세요.</p>'}
    <p class="foot">${navigator.onLine ? '둘이 함께 보는 목록' : '인터넷 끊김 · 연결되면 저절로 저장돼요'} · 버전 ${VERSION}<br><button type="button" data-act="logout">로그아웃</button></p>`;
  // 이어진 줄들을 한 장의 카드로: 시작 줄(a)과 끝 줄(z)만 모서리가 둥글다
  for (const li of document.querySelectorAll('.rows > li')) {
    const kind = (y) => (!y ? '' : y.matches('.cat, .in') ? 'box' : 'plain'), next = li.nextElementSibling, prev = li.previousElementSibling;
    li.classList.toggle('a', li.matches('.cat') || kind(prev) !== kind(li));
    li.classList.toggle('z', kind(next) !== kind(li) || next.matches('.cat'));
  }
}
let moving = false;
function oldCard() {
  const n = store.oldCount();
  return n ? `<div class="card old"><p>이 폰에만 적어둔 <b>${n}개</b>가 있어요.</p><button type="button" class="primary" data-act="move" ${moving ? 'disabled' : ''}>${moving ? '옮기는 중…' : '공유 목록으로 옮기기'}</button></div>` : '';
}

/** 상대가 바꾼 것이 들어왔을 때. 글을 쓰거나 줄을 끌거나 누르는 중이면 끝난 뒤에 그린다 */
let waiting = 0, pressing = false, pressEnd = 0;
function refresh() {
  clearTimeout(waiting);
  const typing = document.activeElement.matches('#app input, #app select');
  if (shown === 'ready' && store.status() === 'ready' && (drag || pressing || typing || Date.now() - pressEnd < 400)) { waiting = setTimeout(refresh, 300); return; }
  render();
}
document.addEventListener('pointerdown', () => { pressing = true; }, true);
for (const k of ['pointerup', 'pointercancel']) document.addEventListener(k, () => { pressing = false; pressEnd = Date.now(); }, true);
for (const k of ['online', 'offline']) addEventListener(k, refresh);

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
const FAIL = '저장하지 못했어요. 잠시 뒤에 다시 해 주세요';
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
  edit = { id, kind: x.kind, cat: catId(x), name: x.name, done: x.done || (finish ? today() : ''), thumb: x.thumb || '', photo: null, finish, busy: '' };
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
  kind(k) { ui[tab].kind = k; render(); $('#add input').focus(); },
  fold(id) { fold(id, !folded.includes(id)); render(); },
  foldall(which) {
    const done = which === 'done', on = !allShut(done);
    if (edit && edit.kind !== 'cat') edit = null; // 접히는 항목이 펼쳐진 채 숨지 않게
    for (const k of foldKeys(done)) fold(k, on);
    render();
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
    img.src = x.thumb; // 큰 사진이 올 때까지 작은 사진을 보여준다
    img.alt = `${x.name} 사진`;
    img.dataset.id = id;
    if (!$('#photo').open) $('#photo').showModal();
    try { const big = await store.getPhoto(id); if (big && img.dataset.id === id) img.src = big; } catch (e) { /* 작은 사진으로 둔다 */ }
  },
  /** 밀어서 나온 삭제 버튼은 id를 주고, 고치기 화면의 삭제 버튼은 펼친 항목을 지운다 */
  del(id = edit.id) {
    const x = store.get(id);
    closeSwipe();
    if (!x) { edit = null; render(); return; }
    if (isCat(x)) {
      const n = group(x.list, id).length;
      ask('카테고리를 삭제할까요?', x.name + (n ? `\n안에 있는 ${n}개는 지워지지 않고 카테고리 없이 남아요` : ''), '취소', '삭제', () => {
        if (edit && edit.id === id) edit = null;
        store.remove(id);
        toast('카테고리를 삭제했어요', '되돌리기', () => put(x)); // 항목이 id를 그대로 가지고 있어 함께 돌아온다
      });
      return;
    }
    ask('삭제할까요?', x.name + (x.thumb ? '\n사진도 함께 삭제돼요' : ''), '취소', '삭제', async () => {
      if (edit && edit.id === id) edit = null;
      let big;
      try { big = x.thumb && await store.getPhoto(id); } catch (e) { /* 큰 사진이 없어도 삭제는 한다 */ }
      if (!store.remove(id)) { render(); toast(FAIL); return; }
      if (x.thumb) store.removePhoto(id).catch(() => {});
      toast('삭제했어요', '되돌리기', async () => {
        try { if (big) await store.putPhoto(id, big); } catch (e) { toast('사진은 되돌리지 못했어요'); }
        put(x);
      });
    });
  },
  more(id) {
    const u = ui[tab], shut = u.open.includes(id);
    u.open = shut ? u.open.filter((x) => x !== id) : [...u.open, id];
    if (shut) edit = null; // 접히는 항목이 펼쳐진 채 숨지 않게
    render();
    if (shut) $(`.more[data-id="${id}"]`).scrollIntoView({ block: 'nearest' });
  },
  reload() { location.reload(); },
  logout() {
    ask('로그아웃할까요?', '목록은 지워지지 않아요\n다시 로그인하면 그대로 보여요', '아니요', '로그아웃', () => {
      store.logout().catch(() => toast('아직 저장 중인 것이 있어요. 인터넷을 확인해 주세요'));
    });
  },
  async move() {
    if (moving) return;
    moving = true; render();
    try { await store.moveOld(); toast('공유 목록으로 옮겼어요'); } catch (e) { toast('다 옮기지 못했어요. 다시 눌러 주세요'); }
    moving = false; refresh();
  },
};

const LOGIN_ERRORS = {
  'auth/network-request-failed': '인터넷 연결을 확인해 주세요',
  'auth/too-many-requests': '여러 번 틀려서 잠시 막혔어요. 조금 뒤에 다시 해 주세요',
  'auth/operation-not-allowed': 'Firebase에서 이메일 로그인이 아직 꺼져 있어요',
};
async function login(form) {
  const { email, password } = form.elements, b = $('button', form);
  if (!email.value.trim()) { email.focus(); return; }
  if (!password.value) { password.focus(); return; }
  b.disabled = true;
  try { await store.login(email.value.trim(), password.value); $('#toast').hidden = true; document.activeElement.blur(); scrollTo(0, 0); } catch (e) {
    toast(LOGIN_ERRORS[e.code] || '이메일이나 비밀번호가 맞지 않아요');
    b.disabled = false;
  }
}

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
  const now = store.get(d.id) || x;
  if (!put(isCat(x) ? { ...now, name } : { ...now, name, done: d.done, thumb: d.thumb, ...(d.finish || d.cat === catId(now) ? {} : { cat: d.cat }) })) {
    d.busy = '';
    if (closing) { edit = d; render(); }
    return;
  }
  if (!d.thumb && x.thumb) store.removePhoto(d.id).catch(() => {});
  if (d.finish) {
    toast('완료했어요!');
    if (closing && tab === x.list) effect.stamp({ ...now, done: d.done }, d.photo || d.thumb);
  }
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
  if (e.target.matches('select')) { e.target.blur(); return; }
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
  if (e.target.id === 'login') { login(e.target); return; }
  if (e.target.id === 'edit') { saveEdit(); return; }
  if (e.target.id !== 'add') return;
  const u = ui[tab], raw = u.name, name = raw.trim(), kind = u.kind;
  if (!name) { $('#add input').focus(); return; }
  if (store.all().some((x) => x.list === tab && !x.done && isCat(x) === (kind === 'cat') && squash(x.name) === squash(name))) { toast('이미 목록에 있어요'); return; }
  document.activeElement.blur();
  Object.assign(u, { name: '', adding: false }); // 저장과 함께 화면이 다시 그려지므로 먼저 비운다
  const id = newId(), item = { id, list: tab, name, done: '', thumb: '', created: Date.now() };
  if (kind === 'cat') { // 새 카테고리는 맨 아래에. 이어서 추가할 항목은 이 카테고리로
    const last = tops(tab).pop();
    Object.assign(item, { kind, color: newColor() }, last && { pos: rank(last) - 1000 });
    Object.assign(u, { kind: 'item', cat: id });
  } else if (cats(tab).some((c) => c.id === u.cat)) { item.cat = u.cat; fold(u.cat, false); } else fold(plainKey(false), false);
  if (!put(item)) { Object.assign(u, { name: raw, adding: true }); return; }
  $(`[data-row="${id}"]`).scrollIntoView({ block: 'nearest' });
  toast(kind === 'cat' ? '카테고리를 추가했어요' : '추가했어요');
  if (kind !== 'cat') effect.add(item);
});

/* ---------- 왼쪽으로 밀면 삭제 버튼 ---------- */
const wide = (li) => (li.classList.contains('cat') ? 168 : 84); // 밀면 나오는 버튼의 너비 (style.css와 같게). 카테고리는 편집·삭제 두 개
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
  drag = { id: e.pointerId, li, slide, x: e.clientX, y: e.clientY, from: li === swiped ? -wide(li) : 0, at: 0, on: false };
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
  drag.at = Math.max(-wide(drag.li), Math.min(0, drag.from + dx));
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
  const w = wide(d.li);
  if ((cancelled ? d.from : d.at) < -w / 2) d.slide.style.transform = `translateX(${-w}px)`;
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
  const ul = li.parentElement, cat = li.classList.contains('cat');
  const rows = []; // 한 번에 움직이는 덩어리들. 카테고리를 들면 안의 줄까지 한 덩어리다
  for (const r of ul.querySelectorAll('li:not(.plain)')) if (cat && r.classList.contains('in')) rows[rows.length - 1].push(r); else rows.push([r]);
  const boxes = rows.map((u) => ({ top: u[0].offsetTop, h: u.reduce((n, r) => n + r.offsetHeight, 0) }));
  const from = rows.findIndex((u) => u[0] === li);
  const L = d.lift = { rows, boxes, from, to: from, y: d.y, start: d.y + scrollY, pull: 0, gap: cat ? 10 : 0 }; // gap: 카드 사이 간격 (style.css와 같게)
  for (const r of rows[from]) r.classList.add('lift');
  ul.classList.add('sorting', cat ? 'block' : 'single');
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
  L.pull = L.y + scrollY - L.start;
  const dy = Math.max(min, Math.min(max, L.pull));
  const shift = (u, y) => { for (const r of u) r.style.transform = y ? `translateY(${y}px)` : ''; };
  L.to = from;
  rows.forEach((u, i) => {
    if (i === from) { shift(u, dy); return; }
    const mid = boxes[i].top + boxes[i].h / 2;
    const move = i < from && me.top + dy < mid ? 1 : i > from && me.top + me.h + dy > mid ? -1 : 0;
    L.to -= move;
    shift(u, move * (me.h + L.gap));
  });
  const t = landing(L);
  if (t && !isCat(t.x)) { // 놓으면 들어갈 카테고리의 색을 미리 입힌다
    const li = rows[from][0], c = t.cat && store.get(t.cat);
    li.classList.toggle('in', !!c);
    if (c) li.dataset.c = colorOf(c); else delete li.dataset.c;
  }
}
/** 지금 놓으면 어디에 들어가는지: 든 것 x, 바로 윗줄 up, 들어갈 카테고리 cat */
function landing(L) {
  const list = L.rows.map((u) => store.get(u[0].dataset.row || (edit && edit.id))); // 펼쳐진 줄에는 data-row가 없다
  const [x] = list.splice(L.from, 1);
  if (!x) return null;
  const up = list[L.to - 1], down = list[L.to];
  const over = !up ? '' : isCat(up) ? up.id : catId(up); // 윗줄이 속한 카테고리
  if (isCat(x) || L.to !== L.from) return { x, up, cat: over };
  // 자리는 그대로인데 살짝 위로 끌면 윗줄의 카테고리로 들어가고, 아래로 끌면 카테고리 끝에서 빠져나온다
  const cat = L.pull < -12 ? over : L.pull > 12 && !(down && !isCat(down) && catId(down) === over) ? '' : catId(x);
  return { x, up, cat };
}
function settle(L, cancelled) {
  if (!L.rows) return;
  if (!cancelled) follow(L);
  const t = landing(L);
  if (cancelled || !t || (L.to === L.from && (isCat(t.x) || t.cat === catId(t.x)))) { render(); return; }
  const { x, up, cat } = t, without = (list) => list.filter((y) => y.id !== x.id);
  const after = (list, y) => (y ? list.findIndex((z) => z.id === y.id) + 1 : 0);
  if (isCat(x)) { place(x, without(folded.includes(plainKey(false)) ? cats(tab) : tops(tab)), L.to); $(`[data-row="${x.id}"]`).scrollIntoView({ block: 'nearest' }); return; }
  if (!cat) fold(plainKey(false), false); // 카테고리에서 꺼낸 것이 접힌 줄 속으로 사라지지 않게
  const peers = without(cat ? group(tab, cat) : tops(tab));
  place({ ...x, cat }, peers, after(peers, cat || !up ? up : catOf(up) || up));
}
/** x를 peers의 i번째 자리에 넣는다 */
function place(x, peers, i) {
  const up = peers[i - 1], down = peers[i];
  const pos = up && down ? (rank(up) + rank(down)) / 2 : up ? rank(up) - 1000 : down ? rank(down) + 1 : rank(x);
  if ((!up || pos < rank(up)) && (!down || pos > rank(down))) { put({ ...x, pos }); return; }
  const all = [...peers.slice(0, i), x, ...peers.slice(i)], top = Math.max(...all.map(rank)); // 사이에 넣을 틈이 없으면 번호를 새로 매긴다
  all.forEach((y, n) => put({ ...y, pos: top - n * 1000 }));
}
document.addEventListener('touchmove', (e) => { if (drag && drag.lift && e.cancelable) e.preventDefault(); }, { passive: false }); // 든 채로는 화면이 넘어가지 않게
document.addEventListener('contextmenu', (e) => { if (e.target.closest('.slide')) e.preventDefault(); });

/* 버튼 테두리(초점 표시)는 키보드로 옮겨 다닐 때만 보인다. 아이폰은 창이 열릴 때 첫 버튼에도 그린다 */
document.addEventListener('pointerdown', () => document.body.classList.add('touch'), true);
document.addEventListener('keydown', (e) => { if (e.key === 'Tab') document.body.classList.remove('touch'); }, true);

/* 아이폰에서 입력할 때 화면이 옆으로 밀리면 되돌린다 */
const recenter = () => { if (scrollX && (!window.visualViewport || visualViewport.scale <= 1)) scrollTo(0, scrollY); };
addEventListener('scroll', recenter, { passive: true });

store.start((mine) => (mine ? render() : refresh()), (code) => toast(code === 'not-found' ? '이미 삭제된 항목이에요' : FAIL));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
