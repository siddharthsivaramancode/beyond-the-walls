// Pick a critter up, drop it, and it does its signature move.
// Uses helpers from crew-v2.html: $, q, art, body, C, px, GH, mates, crew, put, walk, homeX, hush, calm, wait.

// Effects canvas: only draws while something is happening.
const cv = document.createElement('canvas'), g2 = cv.getContext('2d');
cv.style.cssText = 'position:absolute;inset:0;z-index:6;pointer-events:none';
document.body.append(cv);
let bits = [], shows = [], running = false, lastT = 0;
const sizeCanvas = () => { cv.width = innerWidth; cv.height = innerHeight; };
addEventListener('resize', sizeCanvas); sizeCanvas();
const snap = v => Math.round(v / px) * px;
const dot = (x, y, c, s = px) => { g2.fillStyle = c; g2.fillRect(snap(x - s / 2), snap(y - s / 2), s, s); };
function wake() { if (!running) { running = true; lastT = performance.now(); requestAnimationFrame(tick); } }
function tick(t) {
  const dt = Math.min(40, t - lastT); lastT = t;
  g2.clearRect(0, 0, cv.width, cv.height);
  shows = shows.filter(s => (s.age += dt) < s.ms); shows.forEach(s => s.f(s.age / s.ms));
  bits = bits.filter(b => (b.age += dt) < b.life);
  for (const b of bits) { b.vy += b.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; g2.globalAlpha = b.age > b.life * .7 ? .5 : 1; dot(b.x, b.y, b.c, b.s); }
  g2.globalAlpha = 1;
  if (bits.length || shows.length) requestAnimationFrame(tick); else { running = false; g2.clearRect(0, 0, cv.width, cv.height); }
}
const R = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.random() * a.length | 0];
const bit = b => { if (!calm) { bits.push({ vx: 0, vy: 0, g: 0, life: 600, age: 0, s: px, c: '#fff', ...b }); wake(); } };
const show = (ms, f) => { if (!calm) { shows.push({ ms, f, age: 0 }); wake(); } };
function beam(x0, y0, x1, y1, c, s = px) { const n = Math.max(1, Math.hypot(x1 - x0, y1 - y0) / px | 0); for (let i = 0; i <= n; i++) dot(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, c, s); }
function burst(x, y, n, colors, v = .35, o = {}) { for (let i = 0; i < n; i++) { const a = R(0, 6.28), s = R(.1, 1) * v; bit({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, c: pick(colors), s: px * pick([1, 1, 2, 3]), life: R(350, 900), ...o }); } }
// Runs f(0..1) every frame, and always finishes even if the page is in the background.
function frames(ms, f) {
  if (calm) { f(1); return wait(300); }
  return new Promise(done => {
    const t0 = performance.now(); let over = false;
    const end = () => { if (!over) { over = true; f(1); done(); } };
    const step = t => { if (over) return; const p = (t - t0) / ms; if (p >= 1) return end(); f(Math.max(0, p)); requestAnimationFrame(step); };
    requestAnimationFrame(step); setTimeout(end, ms + 400);
  });
}

const STEAM = ['#ffffff', '#e8ece9', '#cfd6d1'];
const mid = m => { const r = m.el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * .6, b: r.bottom }; };
const anim = (m, k, o) => calm ? wait(300) : m.svg.animate(k, { fill: 'none', ...o }).finished.catch(() => {});
const skin = (m, html) => { m.svg.innerHTML = html; };
const wear = (m, html) => { m.svg.insertAdjacentHTML('beforeend', `<g class="worn">${html}</g>`); };
const clampX = (x, pad = 0) => Math.max(8 + pad, Math.min(innerWidth - 28 * px - 8 - pad, x));
const roof = () => innerHeight - GH - 30 * px;
async function steam(m, ms, wide = 14, n = 3) {
  const end = performance.now() + ms;
  while (performance.now() < end) { const p = mid(m); for (let i = 0; i < n; i++) bit({ x: p.x + pick([-1, 1]) * R(.7, 1.2) * wide * px, y: p.b - R(0, wide * 1.6) * px, vy: R(-.16, -.05), vx: R(-.03, .03), c: pick(STEAM), s: px * pick([2, 3, 4]), life: R(500, 1100) }); await wait(45); }
}
function slash(m, c = '#fff', r = 19) {
  const a0 = R(0, 6.28), dir = Math.random() < .5 ? -1 : 1;
  show(230, p => { const o = mid(m); for (let i = 0; i < 22; i++) { const a = a0 + dir * (p * 2.4 + i * .075), k = r * px * (1 + (i > 5 && i < 16 ? .08 : 0)); dot(o.x + Math.cos(a) * k, o.y + Math.sin(a) * k, c, px * (i > 6 && i < 16 ? 2 : 1)); } });
}
// ODM gear: two cables pull them to a point, with a puff of gas.
async function zip(m, x, y, ms = 260) {
  x = clampX(x); y = Math.max(0, Math.min(roof(), y));
  const ax = x + 14 * px + Math.sign(x - m.x || 1) * 90, ay = innerHeight - GH - y - 26 * px - 110, s = mid(m);
  for (let i = 0; i < 10; i++) bit({ x: s.x, y: s.y, vx: R(-.1, .1), vy: R(.02, .16), c: pick(STEAM), s: px * 2, life: 420 });
  show(ms, () => { const o = mid(m); beam(o.x - 5 * px, o.y, ax - 14, ay, '#c9cfcb', Math.max(1, px / 2)); beam(o.x + 5 * px, o.y, ax + 14, ay, '#c9cfcb', Math.max(1, px / 2)); });
  await put(m, x, y, ms, 'cubic-bezier(.35,0,.25,1)');
}
const dust = (m, low = 0) => { const p = mid(m); for (let i = 0; i < (low ? 4 : 10); i++) bit({ x: p.x + R(-9, 9) * px, y: p.b + (low - 1) * px, vx: R(-.12, .12), vy: R(-.06, 0), c: '#9aa69f', life: 350 }); };
const land = async (m, ms) => { await put(m, inStrip(m.x), 0, ms ?? 120 + Math.sqrt(m.y) * 14, 'cubic-bezier(.5,0,1,.7)'); dust(m); await anim(m, [{ transform: 'scale(1.15,.75)' }, { transform: 'none' }], { duration: 160, easing: 'steps(3)' }); };
const quake = () => calm || $('day').animate([{ translate: '0 0' }, { translate: '0 4px' }, { translate: '0 -2px' }, { translate: '0 0' }], { duration: 220, easing: 'steps(4)' });

const blade = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => q(1 - i, 14 - i, 2, 1, '#e4e9ec') + q(25 + i, 14 - i, 2, 1, '#e4e9ec')).join('') + q(1, 14, 2, 3, '#4b5157') + q(25, 14, 2, 3, '#4b5157');
const recolor = c => body.replaceAll(C, c);
const jaws = y => art(`${y}:8-19 ${y + 1}:7-20 ${y + 2}:7-20 ${y + 3}:8-19`, '#3a1712') + art(`${y + 1}:8-9,11-12,14-15,17-18 ${y + 2}:8-9,11-12,14-15,17-18`, '#f3ead2');
const sockets = glow => art('11:7-10,17-20 12:7-10,17-20 13:7-10,17-20 14:8-10,17-19', '#25110d') + art('12:8-9,18-19 13:8-9,18-19', glow);

// Lightning, then a bigger and nastier version of themselves, then steam and back to normal.
async function shift(m, titan, size, hold) {
  const k = Math.max(1.3, Math.min(size, (innerHeight - GH - 30) / (26 * px)));
  const pad = Math.min(14 * px * (k - 1), innerWidth / 2 - 14 * px - 8);
  await put(m, clampX(m.x, pad), 0, 160);
  const p = mid(m), pts = Array.from({ length: 9 }, (_, i) => [p.x + (i === 8 ? 0 : R(-34, 34)), p.b * i / 8]);
  show(300, t => { const n = Math.min(8, 1 + t * 16 | 0); for (let i = 0; i < n; i++) { beam(...pts[i], ...pts[i + 1], '#ffe98a', px * 2); beam(...pts[i], ...pts[i + 1], '#fffbe6', px); } });
  await wait(170); burst(p.x, p.y, 50, ['#ffe98a', '#fffbe6', '#f3a64a'], .5); quake();
  skin(m, titan); m.el.style.zIndex = 5;
  steam(m, hold + 500, 11 * k, 2);
  await anim(m, [1, 1 + (k - 1) * .4, 1 + (k - 1) * .75, k].map(s => ({ transform: `scale(${s})` })), { duration: 420, easing: 'steps(6)', fill: 'forwards' });
  for (let i = 0; i < 3; i++) { await anim(m, [{ transform: `scale(${k})` }, { transform: `scale(${k * 1.04},${k * .95})` }, { transform: `scale(${k})` }], { duration: hold / 3, easing: 'steps(5)' }); quake(); }
  const e = mid(m); burst(e.x, e.y, 60, STEAM, .3); skin(m, m.base); m.svg.getAnimations().forEach(a => a.cancel()); m.el.style.zIndex = '';
}

const moves = {
  // The Attack Titan
  Eren: m => shift(m, recolor('#c5694b') + crew[0][2].map(h => art(...h)).join('') + art('3:9-18 4:7-20 21:4,23 22:5,22', '#3a271d') + sockets('#7dffb4') + jaws(16), 2.7, 2300),
  // The Colossal Titan
  Armin: m => shift(m, recolor('#b24838') + art('11:13-14 12:12-15 15:3-5,11-16,22-24 16:6-7,20-21 18:6,21 21:8-11,16-19 23:6-7,16-17 24:10-11,20-21', '#e2957d') + art('10:8-12,15-19 14:12-15 17:2-5,22-25 20:7-20', '#7d2a21') + sockets('#f7e7c4') + jaws(16), 3.8, 2600),
  // Cables and twin blades
  async Mikasa(m) {
    wear(m, blade); const x = m.x;
    for (const [dx, y] of [[-200, 260], [150, 340], [340, 170], [40, 290], [-130, 120]]) { await zip(m, x + dx, y, 250); slash(m); slash(m, '#e0524f', 16); await wait(90); }
    await land(m);
  },
  // Up high, then the spin
  async Levi(m) {
    wear(m, blade); const x = m.x, d = x > innerWidth / 2 ? -1 : 1;
    await zip(m, x + d * 90, 330, 280);
    const cut = setInterval(() => slash(m, pick(['#fff', '#cfe7ea']), R(15, 23)), 70);
    m.svg.style.transformOrigin = '50% 62%';
    const spin = anim(m, [{ transform: 'rotate(0)' }, { transform: `rotate(${d * 1800}deg)` }], { duration: 1250 });
    await put(m, clampX(x + d * 430), 110, 1250, 'cubic-bezier(.3,0,.5,1)'); await spin;
    clearInterval(cut); m.svg.style.transformOrigin = ''; await land(m); await wait(350);
  },
  // Thunder spear
  async Hange(m) {
    const d = m.x > innerWidth / 2 ? -1 : 1;
    const tube = [0, 1, 2, 3].map(i => q(d > 0 ? 22 + i * 2 : 4 - i * 2, 13, 2, 3, i === 3 ? '#d9a441' : '#6b747c')).join('');
    wear(m, tube); await anim(m, [{ transform: 'none' }, { transform: 'translateY(2px)' }, { transform: 'none' }], { duration: 380, iterations: 2, easing: 'steps(2)' });
    m.svg.querySelector('.worn')?.remove();
    const s = mid(m), tx = Math.max(90, Math.min(innerWidth - 90, s.x + d * 420)), ty = Math.max(80, s.y - 230), sx = s.x + d * 14 * px;
    await frames(520, p => { const x = sx + (tx - sx) * p, y = s.y + (ty - s.y) * p * p; bit({ x, y, c: pick(['#f3a64a', '#ffe98a', '#cfd6d1']), s: px * 2, life: 380 }); show(30, () => beam(x - d * 5 * px, y, x + d * 3 * px, y - px, '#d9a441', px * 2)); });
    burst(tx, ty, 110, ['#fff4c7', '#ffc24d', '#ee7b33', '#b23c22', '#6a6f6c'], .5); quake();
    await anim(m, [{ transform: 'none' }, { transform: 'translateY(-34px)' }, { transform: 'none' }], { duration: 300, iterations: 3, easing: 'steps(5)' });
  },
  // A long swing on one cable, then a flip
  async Jean(m) {
    const W = Math.min(320, innerWidth * .28), L = Math.max(W * 1.2, Math.min(innerHeight * .62, 460)), a = W / L;
    const cx = Math.max(W + 70, Math.min(innerWidth - W - 70, m.x + 14 * px)), ay = innerHeight - GH - L - 40 - 18 * px;
    const spot = t => [cx + Math.sin(t) * L - 14 * px, Math.min(roof(), 40 + L - Math.cos(t) * L)];
    await zip(m, ...spot(-a), 320);
    await frames(2200, p => { const t = -a * Math.cos(p * Math.PI * 3); put(m, ...spot(t), 0); m.svg.style.rotate = t * -35 + 'deg'; show(30, () => { const o = mid(m); beam(o.x, o.y - 8 * px, cx, ay, '#c9cfcb', Math.max(1, px / 2)); }); });
    m.svg.style.rotate = ''; m.svg.style.transformOrigin = '50% 62%';
    await Promise.all([anim(m, [{ transform: 'none' }, { transform: 'rotate(360deg)' }], { duration: 420 }), put(m, inStrip(m.x + 60), 0, 420, 'cubic-bezier(.4,-.5,.9,.7)')]);
    m.svg.style.transformOrigin = ''; dust(m);
  },
  // Salute, then a backflip
  async Connie(m) {
    m.svg.querySelector('.a2')?.setAttribute('visibility', 'hidden'); wear(m, q(21, 15, 3, 4, C) + q(13, 15, 5, 4, '#bd6145') + q(13, 18, 5, 1, '#9c4c34'));
    await wait(1000); skin(m, m.base); m.svg.style.transformOrigin = '50% 62%';
    for (const n of [1, 2]) { const s = anim(m, [{ transform: 'none' }, { transform: 'rotate(-360deg)' }], { duration: 620 }); await put(m, m.x, 34 * px * n ** .5, 310, 'ease-out'); await put(m, m.x, 0, 310, 'ease-in'); await s; dust(m); }
    m.svg.style.transformOrigin = '';
  },
  // One clean shot, then back to the potato
  async Sasha(m) {
    await put(m, Math.min(m.x, innerWidth * .62), 0, 200);
    wear(m, art('6:24-25 7:26 8:27 9:28 10:28 11:29 12:29 13:29 14:29 15:28 16:28 17:27 18:26 19:24-25', '#6d4526') + art('7:24 8:24 9:23 10:23 11:22 12:22 13:22 14:23 15:23 16:24 17:24 18:24', '#e8e4d6'));
    await wait(650); const s = mid(m), x0 = s.x + 14 * px, y = s.y - 2 * px;
    await frames(480, p => { const x = x0 + (innerWidth - x0 + 60) * p; show(30, () => { beam(x - 9 * px, y, x, y, '#caa674'); dot(x + px, y, '#e4e9ec', px * 2); dot(x - 9 * px, y, '#f4f1e6', px * 2); }); bit({ x: x - 10 * px, y, c: '#dfe5e1', life: 200 }); });
    skin(m, m.base); await wait(250);
    for (let i = 0; i < 4; i++) { const r = m.el.getBoundingClientRect(); for (let j = 0; j < 7; j++) bit({ x: r.left + 4 * px, y: r.top + 13 * px, vx: R(-.1, .08), vy: R(-.16, -.02), g: .0007, c: pick(['#c9a063', '#e3c48e', '#8f6a37']), life: 480 }); await anim(m, [{ transform: 'none' }, { transform: 'translateY(4px)' }, { transform: 'none' }], { duration: 260, easing: 'steps(2)' }); }
  },
  // Wings
  async Falco(m) {
    const o = mid(m); burst(o.x, o.y, 40, ['#ffe98a', '#fffbe6', '#efe3c2'], .35);
    const wing = f => [[-12, 5, 9], [-14, 7, 14], [-12, 9, 13], [-9, 11, 11], [-5, 13, 8]].map(([x, y, w], i) => q(f ? 28 - x - w : x, y, w, 2, i % 2 ? '#f4ead0' : '#e2d2a6') + q(f ? 26 - x : x, y, 2, 2, '#b3965c')).join('');
    skin(m, `<g class="wing">${wing(0)}</g><g class="wing">${wing(1)}</g>${m.base}`);
    const A = Math.min(300, innerWidth * .26), c = clampX(m.x, A), H = Math.min(roof(), innerHeight * .42);
    await put(m, c, 60, 420, 'ease-out');
    await frames(3400, p => { put(m, c + Math.sin(p * 12.57) * A, 60 + Math.sin(p * Math.PI) * (H - 60) + Math.sin(p * 25) * 12, 0); m.svg.style.rotate = Math.cos(p * 12.57) * 10 + 'deg'; if (Math.random() < .12) { const f = mid(m); bit({ x: f.x, y: f.y, vy: .05, vx: R(-.04, .04), c: '#f4ead0', s: px * 2, life: 1300 }); } });
    m.svg.style.rotate = ''; skin(m, m.base); await land(m);
  },
  // The charge: up on a white horse, across the Wall with the blade out, rear, and ride home
  async Erwin(m) {
    const W = '#f4f1e8', S = '#d6d0c2', M = '#b9b09e', K = '#2b2622', L = '#6b4426';
    const leg = (x, dx, y = 28) => q(x, y, 3, 4, S) + q(x + dx, y + 4, 3, 3, W) + q(x + dx, y + 7, 3, 1, K);
    const horse = `<g class="horse"><g class="trot"><g class="hl1">${leg(3, -2) + leg(8, 2) + leg(18, -2) + leg(23, 3)}</g><g class="hl2">${leg(4, 2) + leg(7, -1) + leg(19, 2) + leg(22, -1)}</g>
      ${q(-2, 21, 5, 2, M) + q(-4, 23, 4, 4, M) + q(-4, 27, 2, 2, M)}${q(2, 21, 24, 8, W) + q(3, 28, 22, 1, S) + q(22, 15, 6, 8, W) + q(25, 12, 6, 6, W) + q(31, 14, 3, 4, S) + q(26, 10, 2, 2, W) + q(21, 12, 3, 9, M) + q(23, 11, 3, 2, M)}
      ${q(28, 14, 1, 1, K) + q(33, 15, 1, 1, K) + q(29, 13, 1, 5, L) + q(22, 18, 7, 1, L) + q(8, 21, 12, 3, L) + q(12, 24, 2, 4, L)}</g></g>`;
    const blade = q(25, 4, 1, 12, '#dfe5e8') + q(24, 15, 3, 1, '#7a5a34'), face = d => { m.svg.style.scale = d < 0 ? '-1 1' : ''; };
    const ride = async (x, v) => { face(x - m.x); const n = Math.max(1, Math.ceil(Math.abs(x - m.x) / 26)), d = (x - m.x) / n; for (let i = 0; i < n; i++) { dust(m, 10); await put(m, m.x + d, 10 * px, Math.abs(d) / v); } };
    const home = m.x; m.svg.style.transformOrigin = '50% 100%'; burst(mid(m).x, mid(m).y + 14 * px, 18, STEAM, .2);
    skin(m, m.base + horse); await put(m, m.x, 10 * px, 220, 'ease-out'); await wait(350);
    wear(m, blade); await ride(clampX(home - Math.min(520, innerWidth * .34)), .42);
    face(1); await anim(m, [{ rotate: '0deg' }, { rotate: '-24deg', offset: .35 }, { rotate: '-24deg', offset: .7 }, { rotate: '0deg' }], { duration: 900, easing: 'ease-in-out' });
    const o = mid(m); burst(o.x, o.y, 26, ['#f6df9b', '#8fbf8a', '#fff'], .25);
    await ride(home, .5); face(1); await wait(350); skin(m, m.base); await land(m);
  },
  // Signal flare
  async Gabi(m) {
    wear(m, q(23, 8, 2, 7, '#5b6369') + q(23, 7, 2, 1, '#8b959c') + q(22, 14, 4, 2, '#7a4a2c')); await wait(500);
    const r = m.el.getBoundingClientRect(), x0 = r.left + 24 * px, y0 = r.top + 6 * px, y1 = Math.max(60, innerHeight * .14), G = ['#7fc46a', '#5fa551', '#a7dd8f'];
    burst(x0, y0, 14, ['#ffe98a', '#fff'], .2);
    let u = 0;
    await frames(1100, p => { for (; u <= p; u += .014) { const x = x0 + Math.sin(u * 5) * 16 - u * 40, y = y0 + (y1 - y0) * (1 - (1 - u) ** 2); bit({ x: x + R(-3, 3), y: y + R(0, 16), vx: R(-.012, .012), c: pick(G), s: px * pick([2, 3]), life: R(1700, 2700) }); } });
    burst(x0 - 55, y1, 55, G, .16, { life: 1800 }); await wait(700);
  },
};

async function perform(m) {
  m.busy = true; m.wandering = false; hush();
  try { if (m.y) await land(m); await moves[m.name](m); }
  finally {
    skin(m, m.base); m.svg.style.rotate = m.svg.style.scale = m.svg.style.transformOrigin = '';
    await goHome(m); m.busy = false;
  }
}

// Picking up and dropping
for (const m of mates) {
  m.svg = m.el.querySelector('svg'); m.base = m.svg.innerHTML;
  let from = null, prev = 0, tilt = 0;
  const follow = e => { tilt = tilt * .75 + Math.max(-28, Math.min(28, (e.clientX - prev) * 1.6)) * .25; prev = e.clientX; m.svg.style.rotate = tilt + 'deg'; put(m, e.clientX - 14 * px, Math.max(0, innerHeight - GH - e.clientY - 21 * px), 0); };
  m.el.addEventListener('pointerdown', e => { m.dragged = false; if (e.button || (m.busy && !m.wandering)) return; from = [e.clientX, e.clientY]; prev = e.clientX; try { m.el.setPointerCapture(e.pointerId); } catch {} });
  addEventListener('pointermove', e => {
    if (!from) return;
    if (!m.held) { if (Math.hypot(e.clientX - from[0], e.clientY - from[1]) < 6) return; m.held = m.busy = m.dragged = true; m.wandering = false; hush(); m.el.classList.remove('walk'); m.el.classList.add('held'); }
    follow(e);
  });
  const drop = async () => { if (!from) return; from = null; if (!m.held) return; m.held = false; tilt = 0; m.svg.style.rotate = ''; m.el.classList.remove('held'); await put(m, clampX(m.x), m.y, 0); await land(m); perform(m); };
  addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
}
