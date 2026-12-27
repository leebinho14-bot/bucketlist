'use strict';

/* 추가·완료 효과: 탭마다 다른 종이(먹기 주문서, 가기 비행기표, 하기 쿠폰)가 나오고, 완료하면 그 종이에 도장을 찍는다.
   모양은 style.css의 #fx. 화면을 다시 그려도 끊기지 않게 목록 바깥에 그린다 */
const effect = (() => {
  const EASE = 'cubic-bezier(.3,.7,.3,1)';
  const WORD = { eat: '먹었다', go: '다녀옴', do: '해냈다' };
  const HEART = '<svg viewBox="0 0 24 24"><path d="M12 21C5 15 2 11.500 2 7.800 2 5 4.200 3 6.800 3 9 3 11 4.300 12 6.200 13 4.300 15 3 17.200 3 19.800 3 22 5 22 7.800 22 11.500 19 15 12 21z"/></svg>';
  const PLANE = '<svg viewBox="0 0 24 24"><path d="M22 12c0-.9-.8-1.500-1.800-1.500h-5L10 3H8l2.500 7.500h-5L3.800 8.200H2.300l1 3.800-1 3.800h1.500l1.700-2.300h5L8 21h2l5.200-7.500h5c1 0 1.800-.6 1.800-1.500z"/></svg>';
  // 테두리 군데군데 잉크가 덜 묻은 자국 (글자는 가리지 않게)
  const SPECKS = [[36, 34, 3.5], [30, 43, 2], [9, 112, 2.5], [48, 176, 3], [57, 181, 1.8], [120, 11, 2.4], [168, 38, 2], [190, 90, 3], [187, 122, 1.8], [150, 177, 3.2], [100, 182, 1.8], [60, 28, 1.6]]
    .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('');
  const dot = (s) => s.replaceAll('-', '.');
  const day = (ms) => { const d = new Date(ms); return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`; };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches; // 폰에서 '동작 줄이기'를 켰으면 흐려지기만 한다

  /** 이름을 한 줄(w)에 맞추되, 너무 작아질 만큼 길면 여러 줄로 */
  function name(x, max, w) {
    let em = 0;
    for (const c of x.name) em += c.charCodeAt(0) > 255 ? 0.95 : 0.58;
    return `<b class="nm" style="font-size:${Math.round(Math.max(max * 0.55, Math.min(max, w / em)))}px">${esc(x.name)}</b>`;
  }
  const PAPER = {
    eat: (x) => `<div class="pp"><h4>주문서</h4><p class="ln"><span>${day(x.created)}</span><span>우리 둘 자리</span></p>
      <p class="it">${name(x, 23, 128)}<b>2인분</b></p><p class="ft">꼭 같이 먹으러 가기</p></div><i class="clip"></i>`,
    go: (x) => `<div class="m pp"><p class="bar">함께 떠나는 표</p><div class="rt"><b>우리집</b><span class="fly">${PLANE}</span>${name(x, 27, 190)}</div>
      <p class="inf"><span>발권일<b>${day(x.created)}</b></span><span>출발<b>곧!</b></span></p></div>
      <div class="s pp"><p class="bar"></p><p class="in"><span>인원<b>2명</b></span><span>좌석<b>나란히</b></span><i class="code"></i></p></div>`,
    do: (x) => `<div class="pp"><div class="fr"><p class="hd">${HEART}함께하기 쿠폰${HEART}</p>${name(x, 27, 220)}<p class="ft">2인 이용권 · 유효기간 평생</p></div></div>`,
  };
  const stampSvg = (list, done) => `<svg class="st" viewBox="0 0 200 200"><mask id="ink"><rect width="200" height="200" fill="#fff"/>${SPECKS}</mask>
    <g mask="url(#ink)" fill="none" stroke="currentColor"><circle cx="100" cy="100" r="92" stroke-width="6"/><circle cx="100" cy="100" r="82" stroke-width="2"/></g>
    <path d="M34 76h132M34 126h132" stroke="currentColor" stroke-width="2"/>
    <text x="100" y="61" font-size="21">함께</text><text x="100" y="115" font-size="38">${WORD[list]}</text><text x="100" y="153" font-size="21">${dot(done)}</text></svg>`;

  function move(el, frames, duration, opts) {
    const end = frames[frames.length - 1];
    return el.animate(calm() ? [{ opacity: frames[0].opacity ?? 0, transform: end.transform }, end] : frames, { duration, fill: 'both', easing: EASE, ...opts });
  }

  let box = null; // 지금 떠 있는 효과. 새 효과가 시작되거나 누르면 사라진다
  function clear() { if (box) box.remove(); box = null; }
  function open(x, stamping) {
    clear();
    box = document.createElement('div');
    box.id = 'fx';
    box.setAttribute('aria-hidden', 'true');
    box.classList.toggle('stamping', stamping);
    box.innerHTML = `<div class="dim"></div><div class="tk ${x.list}">${PAPER[x.list](x)}</div>`;
    $('#toast').before(box);
    move($('.dim', box), [{ opacity: 0 }, { opacity: 1 }], 200);
    return box;
  }
  // 추가 중에는 누른 것이 그대로 눌리고, 완료 중에는 효과만 닫힌다 (뒤의 목록이 잘못 눌리지 않게)
  document.addEventListener('pointerdown', () => { if (box && !box.classList.contains('stamping')) clear(); }, true);

  const ENTER = {
    eat(t) {
      t.style.transformOrigin = '50% 0';
      move(t, [{ opacity: 1, transform: 'translateY(-90vh)', easing: 'cubic-bezier(.3,.6,.4,1)' }, { opacity: 1, transform: 'translateY(6px)', offset: 0.34 },
        { opacity: 1, transform: 'none', offset: 0.4, easing: 'ease-out' }, { transform: 'rotate(5deg)', offset: 0.52, easing: 'ease-in-out' }, { transform: 'rotate(-3.500deg)', offset: 0.68, easing: 'ease-in-out' },
        { transform: 'rotate(1.800deg)', offset: 0.84, easing: 'ease-in-out' }, { opacity: 1, transform: 'none' }], 950);
    },
    go(t) {
      move(t, [{ opacity: 1, transform: 'translateX(-100vw) rotate(-9deg)' }, { opacity: 1, transform: 'translateX(8px) rotate(-1deg)', offset: 0.75 }, { opacity: 1, transform: 'rotate(-2deg)' }], 480);
      if (!calm()) move($('.fly svg', t), [{ left: '-6px', transform: 'rotate(-12deg)' }, { left: 'calc(50% - 11px)', transform: 'none' }], 620, { delay: 300 });
    },
    do(t) {
      move(t, [{ opacity: 0, transform: 'perspective(700px) rotateY(-100deg) scale(.7)' }, { opacity: 1, transform: 'perspective(700px) rotateY(18deg) scale(1.050)', offset: 0.6 }, { opacity: 1, transform: 'perspective(700px) rotateY(0deg) rotate(1.500deg)' }], 620);
      if (!calm()) t.querySelectorAll('.hd svg').forEach((s, i) => move(s, [{ transform: 'scale(1)' }, { transform: 'scale(1.900)' }, { transform: 'scale(1)' }], 360, { delay: 520 + i * 110, fill: 'none' }));
    },
  };

  /** 종이가 나왔다가 목록의 자기 자리로 들어간다 */
  async function add(x) {
    const me = open(x, false), t = $('.tk', me), row = () => $(`[data-row="${x.id}"] .slide`);
    ENTER[x.list](t);
    await wait(x.list === 'eat' ? 1900 : 1800);
    if (box !== me) return;
    move($('.dim', me), [{ opacity: 1 }, { opacity: 0 }], 380);
    const r = row() && row().getBoundingClientRect();
    if (calm() || !r) move(t, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'none' }], 350);
    else {
      const y = Math.min(r.top + r.height / 2, innerHeight - 90) - (t.offsetTop + t.offsetHeight / 2);
      t.style.transformOrigin = '50% 50%';
      move(t, [{ opacity: 1, transform: 'none' }, { opacity: 1, transform: `translateY(${y * 0.55}px) scale(.62)`, offset: 0.55 }, { opacity: 0, transform: `translateY(${y}px) scale(.5, ${50 / t.offsetHeight})` }], 430, { easing: 'cubic-bezier(.45,0,.4,1)' });
    }
    await wait(330);
    if (box !== me) return;
    if (row()) row().animate([{ boxShadow: 'inset 0 0 0 99px var(--tint)' }, { boxShadow: 'inset 0 0 0 99px transparent' }], 800); // 들어간 자리를 잠깐 물들인다
    await wait(150);
    if (box === me) clear();
  }

  /** 종이가 다시 나오고, 고른 사진이 뒤에 꽂힌 다음 도장이 찍힌다 */
  async function stamp(x, photo) {
    const me = open(x, true), t = $('.tk', me), home = `rotate(${x.list === 'do' ? 1.5 : -2}deg)`;
    me.onclick = clear;
    move(t, [{ opacity: 0, transform: 'translateY(90px) scale(.4)' }, { opacity: 1, transform: `translateY(-8px) scale(1.040) ${home}`, offset: 0.75 }, { opacity: 1, transform: home }], 420);
    if (photo) {
      t.insertAdjacentHTML('beforeend', '<div class="po"><img alt=""></div>');
      $('.po img', t).src = photo;
      move($('.po', t), [{ opacity: 0, transform: 'translateY(80px)' }, { opacity: 1, transform: `rotate(${x.list === 'eat' ? -11 : -7}deg)` }], 380, { delay: 330 });
    }
    await wait(850);
    if (box !== me) return;
    t.insertAdjacentHTML('beforeend', stampSvg(x.list, x.done));
    const tilt = 'rotate(-12deg) ';
    move($('.st', t), [{ opacity: 0, transform: 'rotate(-2deg) scale(2.300)', easing: 'cubic-bezier(.6,0,.9,.5)' }, { opacity: 1, transform: `${tilt}scale(.940)`, offset: 0.62 }, { opacity: 1, transform: `${tilt}scale(1.030)`, offset: 0.82 }, { opacity: 1, transform: `${tilt}scale(1)` }], 380, { easing: 'linear' });
    await wait(230);
    if (box !== me) return;
    if (!calm()) move(t, [{ transform: home }, { transform: `translateY(5px) scale(.965) ${home}` }, { transform: `translateY(-2px) scale(1.008) ${home}` }, { transform: home }], 260);
    if (x.list === 'go') { // 표 끝이 뜯어진다
      await wait(480);
      if (box !== me) return;
      if (!calm()) move($('.s', t), [{ transform: 'none' }, { transform: 'translateX(3px) rotate(5deg)', offset: 0.35 }, { transform: 'translate(7px,6px) rotate(6deg)' }], 420);
    }
    await wait(x.list === 'go' ? 1350 : 1800);
    if (box !== me) return;
    move($('.dim', me), [{ opacity: 1 }, { opacity: 0 }], 350);
    move(t, [{ opacity: 1, transform: home }, { opacity: 0, transform: calm() ? home : `translateY(-26px) ${home}` }], 350);
    await wait(360);
    if (box === me) clear();
  }

  return { add, stamp };
})();
