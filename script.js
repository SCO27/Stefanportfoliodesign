(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
const TAU = Math.PI * 2, { sin, cos, abs, max, min, floor, hypot, PI } = Math;
const C = { red: '#f22a1f', blue: '#2b1df7', pink: '#f8c4de', yellow: '#fdd31d', paper: '#e9ebe3', ink: '#17141b', lime: '#f2ff5e', green: '#17804a', lilac: '#c29cff' };
const NARROW = '900 extra-condensed 200px Archivo, "Arial Black", Arial, sans-serif';
const HEAVY = '900 200px Archivo, "Arial Black", Arial, sans-serif';

const root = document.documentElement, track = $('#track'), stage = $('#stage'), tl = $('#tl'), clips = $('#clips'),
  head = $('#head'), dotEl = $('#dot'), wipe = $('#wipe'), cur = $('#cur'), player = $('#player'), pvideo = $('#pvideo');
let still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(hover:hover) and (pointer:fine)').matches;

/* ---------- sections, scenes and the timeline ---------- */
const sections = $$('[data-name]').map(el => ({ el, name: el.dataset.name, field: el.dataset.field, ink: el.dataset.ink, from: 0, to: 1, jump: 0 }));
for (const s of sections) { s.el.style.setProperty('--field', s.field); s.el.style.setProperty('--ink', s.ink); }
const scenes = sections.filter(s => s.el.classList.contains('scene'));
scenes.forEach((s, i) => {
  s.i = i; s.in = $('.in', s.el); s.body = s.in.lastElementChild; s.cv = $('.bg', s.el); s.cx = s.cv?.getContext('2d');
  s.film = $('.film', s.el); s.video = $('video', s.el); s.start = 0; s.len = s.over = s.p = s.k = 0; s.q = s.a = i ? 0 : 1;
});
for (const s of sections) {
  const li = document.createElement('li'), a = document.createElement('a');
  a.href = '#' + s.el.id; a.textContent = s.name; a.style.background = s.el.dataset.clip || s.field; a.style.color = s.el.dataset.clip ? C.ink : s.ink;
  li.append(a); clips.append(li); s.li = li;
}

let vw = 1, vh = 1, sh = 1, barH = 56, back = 1, pg = 0, lastW = 0, lastH = 0;
const pageTop = el => el.getBoundingClientRect().top + scrollY;

function layout(force) {
  if (!force && innerWidth === lastW && abs(innerHeight - lastH) < 130) return; // a phone's address bar is not a resize
  lastW = innerWidth; lastH = innerHeight; vw = root.clientWidth;
  const here = scenes[pg], f = clamp((scrollY - here.start) / (here.len || 1));
  root.classList.toggle('still', still);
  barH = tl.offsetHeight;
  if (still) {
    track.style.height = '';
    vh = stage.firstElementChild.offsetHeight; sh = vh;
    for (const s of scenes) { s.q = 1; s.p = .5; s.start = pageTop(s.el); s.el.style.clipPath = s.in.style.clipPath = 'none'; s.el.classList.add('on'); s.body.style.transform = ''; if (s.film) s.film.style.transform = ''; }
  } else {
    vh = stage.offsetHeight; sh = scenes[0].body.offsetHeight; back = vh * .08;
    let at = 0;
    for (const s of scenes) { // how far to scroll on each page before the next one snaps open
      s.over = s.film || !s.i ? 0 : max(0, s.body.offsetHeight - sh);
      s.len = vh * (s.el === makes ? 1.5 : s.i === scenes.length - 1 ? .35 : fine ? .6 : s.i ? .4 : .5) + s.over; s.start = at; at += s.len;
    }
    track.style.height = at + vh + 'px'; scrollTo({ top: here.start + here.len * f, behavior: 'instant' }); y = scrollY;
  }
  const end = max(1, root.scrollHeight - innerHeight);
  for (const s of scenes) { if (still) { s.from = max(0, s.start - vh * .5); s.jump = min(s.start, end); } else { s.from = s.start; s.jump = s.i ? s.start + vh * .12 : 0; } }
  scenes.forEach((s, i) => s.to = scenes[i + 1] ? scenes[i + 1].from : still ? max(s.from + 1, end) : s.start + s.len);
  if (still) heroStep(0, 0);
  for (const s of scenes) { s.live = null; s.cp = null; if (s.cv) { size(s.cv, still); if (still) paint(s, 2.6); } }
  fits.forEach(f => f()); drawEditor(); size(strip, true);
}
function size(cv, on) {
  const d = min(devicePixelRatio || 1, still ? 1 : 1.5), w = on ? cv.clientWidth : 0, h = on ? cv.clientHeight : 0;
  if (cv.width !== floor(w * d) || cv.height !== floor(h * d)) { cv.width = floor(w * d); cv.height = floor(h * d); }
  cv.w = w; cv.h = h; cv.d = d;
}

/* ---------- type fitted edge to edge, measured from its ink ---------- */
const mc = document.createElement('canvas').getContext('2d');
function ink(str, font) {
  mc.font = font; const m = mc.measureText(str);
  return { l: m.actualBoundingBoxLeft, r: m.actualBoundingBoxRight, a: m.actualBoundingBoxAscent, d: m.actualBoundingBoxDescent, w: m.width };
}
const fits = $$('svg[data-fit]').map(svg => {
  const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  t.textContent = svg.dataset.fit; t.setAttribute('style', 'font:900 200px Archivo,"Arial Black",Arial,sans-serif;font-stretch:62.5%');
  svg.append(t); svg.setAttribute('preserveAspectRatio', 'none');
  return () => { const b = ink(svg.dataset.fit, NARROW); svg.setAttribute('viewBox', `${-b.l} ${-b.a} ${b.l + b.r} ${b.a + b.d}`); };
});

/* ---------- hero: the dot hops, the letters take the hit ---------- */
const hero = { rest: [.8, .96, .72, .9, .76, .98], from: 0, to: 0, t: 0, dur: .42, dwell: 0, y0: -80, x: 0, y: -80, vx: 0, vy: 0, trail: [], hits: 0, sq: 0, want: -1, wantT: 0, L: [] };
hero.L = [...'STEFAN'].map((ch, i) => ({ ch, h: .03, v: 0, w: 1, wv: 0, awake: false, x: 0, cw: 0, top: 0, rest: hero.rest[i] }));
let ptr = { x: -1, y: -1, t: -9 };
function heroStep(dt, now) {
  const W = vw, base = min(innerHeight, sh + 90) - barH, copy = scenes[0].copyB || 260, copyR = scenes[0].copyR || W, R = hero.R = clamp(W * .026, 13, 36);
  const low = max(150, base - copy - R * 2 - min(120, base * .1)), high = max(low, base - 96 - R * 4), room = x => lerp(low, high, smooth(clamp((x - copyR + W * .04) / (W * .1))));
  const near = ptr.y > 90 && now - ptr.t < 1.6 && s0live;
  let sum = 0;
  for (const [i, l] of hero.L.entries()) {
    const mid = l.x + l.cw / 2, pull = near ? max(0, 1 - abs(ptr.x - mid) / (W * .22)) : 0;
    const rest = l.awake ? l.rest * (1 - pull * .02) + pull * .06 : .03;
    l.v += ((rest - l.h) * 260 - l.v * 13) * dt; l.h = max(.02, l.h + l.v * dt);
    const wt = 1 + pull * .7 + (i === hero.to && hero.dwell > 0 ? .35 : 0);
    l.wv += ((wt - l.w) * 200 - l.wv * 16) * dt; l.w = max(.4, l.w + l.wv * dt); sum += l.w;
  }
  const gap = max(3, W * .006), pad = max(8, W * .012), span = W - pad * 2 - gap * 5;
  let x = pad;
  for (const l of hero.L) { l.cw = span * l.w / sum; l.x = x; x += l.cw + gap; l.top = base - l.h * room(l.x + l.cw / 2); }
  const a = hero.L[hero.from], b = hero.L[hero.to], px = hero.x, py = hero.y;
  hero.sq += (0 - hero.sq) * min(1, dt * 12);
  if (dotMix > .5) return void (hero.trail.length = 0, hero.burst = null);
  if (hero.dwell > 0) {
    hero.dwell -= dt; hero.x = b.x + b.cw / 2; hero.y = b.top - R * .8;
    if (hero.dwell <= 0) {
      hero.from = hero.to; hero.y0 = null;
      if (hero.hits < 6) hero.to = hero.hits;
      else if (near) hero.to = hero.L.reduce((k, l, i) => abs(ptr.x - l.x - l.cw / 2) < abs(ptr.x - hero.L[k].x - hero.L[k].cw / 2) ? i : k, 0);
      else { const n = (hero.hits - 6) % 10; hero.to = n < 5 ? 4 - n : n - 4; }
      hero.t = 0; hero.dur = hero.hits < 6 ? .27 : .56 + abs(hero.to - hero.from) * .05;
    }
  } else {
    hero.t += dt / hero.dur; const t = min(1, hero.t);
    const x0 = a.x + a.cw / 2, y0 = hero.y0 ?? a.top - R, x1 = b.x + b.cw / 2, y1 = b.top - R;
    let lift = hero.y0 !== null ? 0 : (hero.hits < 6 ? low * .25 : min(190, low * .42)) + abs(y0 - y1) * .25;
    if (hero.y0 === null) lift = clamp(min(x0, x1) < copyR + R * 2 ? min(lift, (y0 + y1) / 2 - copy - R * 1.9 - 24) : min(lift, (y0 + y1) / 2 - 80 - R), 46, 400);
    hero.x = lerp(x0, x1, t); hero.y = lerp(y0, y1, hero.y0 !== null ? t * t : t) - 4 * lift * t * (1 - t);
    if (t >= 1) { // landing
      hero.hits++; hero.dwell = .085; hero.sq = 1; b.awake = true; b.v -= hero.hits <= 6 ? -4 : 5.2;
      const k = hero.to; for (const n of [k - 1, k + 1]) if (hero.L[n]?.awake) hero.L[n].v += 1.1;
      hero.trail.length = 0; hero.burst = { x: b.x + b.cw / 2, y: b.top, t: 0 };
    }
  }
  hero.vx = (hero.x - px) / max(dt, .001); hero.vy = (hero.y - py) / max(dt, .001);
  if (hero.dwell <= 0) hero.trail.push([hero.x, hero.y]);
  if (hero.trail.length > 90) hero.trail.shift();
  if (hero.burst) hero.burst.t += dt * 2.6;
}
function heroDraw(c, w, h) {
  c.fillStyle = C.pink; c.font = NARROW;
  const base = min(innerHeight, sh + 90) - barH;
  for (const l of hero.L) {
    l.m ||= ink(l.ch, NARROW); const m = l.m, H = base - l.top;
    c.save(); c.translate(l.x, base); c.scale(l.cw / (m.l + m.r), H / (m.a + m.d)); c.fillText(l.ch, m.l, -m.d); c.restore();
  }
  if (still || dotMix > .02) return;
  c.strokeStyle = c.fillStyle = '#fff'; c.lineWidth = 2;
  hero.trail.forEach(([x, y], i) => { if (i % 3 === 0) c.fillRect(x - 1.5, y - 1.5, 3, 3); });
  const b = hero.burst;
  if (b && b.t < 1) for (let k = 0; k < 7; k++) {
    const an = PI + (k + .5) / 7 * PI, r0 = hero.R * (1.6 + b.t * 1.6), r1 = r0 + hero.R * 1.1 * (1 - b.t);
    c.beginPath(); c.moveTo(b.x + cos(an) * r0, b.y + sin(an) * r0); c.lineTo(b.x + cos(an) * r1, b.y + sin(an) * r1); c.stroke();
  }
  { // selection box and live coordinates, as in "Make it move"
    const R = hero.R * 1.55, x = hero.x, y = hero.y;
    c.lineWidth = 1.5; c.strokeRect(x - R, y - R, R * 2, R * 2);
    for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) c.fillRect(x + i * R - 3, y + j * R - 3, 6, 6);
    c.font = '600 13px Archivo, Arial, sans-serif'; c.textAlign = x > w - 130 ? 'right' : 'left';
    c.fillText(`x:${floor(x)} y:${floor(y)}`, x > w - 130 ? x + R : x - R, y - R - 9); c.textAlign = 'left';
  }
}

/* ---------- one backdrop per film, each built from a move in that film ---------- */
const rnd = (n => () => (n = (n * 16807) % 2147483647) / 2147483647)(7);
const candles = Array.from({ length: 96 }, () => ({ x: rnd() * 2 - 1, y: rnd(), z: .25 + rnd() * rnd() * 1.6, h: .5 + rnd(), up: rnd() > .5, s: .5 + rnd() * .8 }));
const tiles = Array.from({ length: 400 }, () => ({ s: floor(rnd() * 7), a: floor(rnd() * 5), b: 1 + floor(rnd() * 4), r: floor(rnd() * 4), o: rnd() * 9 }));
const TP = [C.red, C.blue, C.yellow, '#f48cc0', C.ink, '#25c281', '#ffffff'];
const fx = {
  jitter(c, w, h, t, p) { // the stretched type wall
    const m = ink('JITTER', HEAVY), n = 5, ws = []; let sum = 0, y = 0;
    for (let i = 0; i < n; i++) { const v = .22 + (.5 + .5 * sin(t * 1.1 - i * 1.25 + p * 5)) ** 2; ws.push(v); sum += v; }
    c.font = HEAVY; c.fillStyle = C.ink; const W = max(w * .62, 420), step = W * 1.04;
    ws.forEach((v, i) => {
      const H = h * v / sum, off = ((t * 60 + p * 500) * (i % 2 ? 1 : -1) + i * 170) % step;
      for (let x = off - step * (off > 0 ? 1 : 0); x < w; x += step) {
        c.save(); c.translate(x, y + H - 4); c.scale(W / (m.l + m.r), (H - 8) / (m.a + m.d)); c.fillText('JITTER', m.l, -m.d); c.restore();
      }
      y += H;
    });
  },
  ryt(c, w, h, t, p, f) { // cards fanned into a spinning ring
    const g = c.createLinearGradient(-.5, -.8, .5, .8); g.addColorStop(0, '#8f9dff'); g.addColorStop(.5, '#f3b6dd'); g.addColorStop(1, '#8fb0ff');
    const R = hypot(f.w, f.h) * .5;
    for (const [k, n, r, dir] of [[0, 30, 1.2, 1], [1, 24, .84, -1]]) for (let i = 0; i < n; i++) {
      const a = i / n * TAU + (t * .22 + p * 2.2) * dir, s = R * (.23 + .035 * sin(t * 2 + i * .8)) * clearOf(f, w, f.x + cos(a) * R * r); if (s < 1) continue;
      c.save(); c.translate(f.x, f.y); c.rotate(a); c.translate(R * (r + .05 * sin(t * 1.3 + k)), 0); c.rotate(PI / 2 + .3 * dir); c.scale(s, s);
      c.fillStyle = '#0a0096'; c.beginPath(); c.roundRect(-.29, -.5, .64, 1.02, .06); c.fill();
      c.fillStyle = g; c.beginPath(); c.roundRect(-.32, -.5, .64, 1, .06); c.fill();
      c.fillStyle = '#fff'; c.fillRect(-.22, -.4, .15, .11); c.fillRect(.1, -.4, .1, .34);
      c.restore();
    }
  },
  astro(c, w, h, t, p, f) { // the slanted tunnel behind the X
    const cols = ['#7a12c9', '#ff4fae', '#ffb45e', '#3d0a86', '#ff2d92'], n = 15, u = t * .8 + p * 6, fr = u % 1, id = floor(u);
    for (let j = n; j >= 0; j--) {
      const k = (j + fr) / n, s = f.w * (.12 + 1.35 * k ** 1.7), hh = s * .3, sk = s * .19;
      c.strokeStyle = cols[(((j - id) % 5) + 5) % 5]; c.lineWidth = 2 + 26 * k * k; c.lineJoin = 'round';
      c.save(); c.translate(f.x, f.y); c.rotate(-.12 + .06 * sin(t * .5 + k * 3));
      c.beginPath(); c.moveTo(-s / 2 + sk, -hh); c.lineTo(s / 2 + sk, -hh); c.lineTo(s / 2 - sk, hh); c.lineTo(-s / 2 - sk, hh); c.closePath(); c.stroke(); c.restore();
    }
    if (w > 820 && w > sh) { const e = f.x + f.w / 2 + w * .014, k = h * .07; c.fillStyle = '#1d0540'; c.beginPath(); c.moveTo(e + k, 0); c.lineTo(w, 0); c.lineTo(w, h); c.lineTo(e - k, h); c.fill(); }
  },
  moomoo(c, w, h, t, p, f) { // candlesticks falling upwards
    const side = f.x > w * .55, wide = w > 820;
    for (const k of candles) {
      const y = (((k.y + (t * .05 + p * .5) * k.z) % 1.3) + 1.3) % 1.3 - .15, sx = f.x + k.x * w * .62 * (1 + k.z * .25), b = min(w, 1300) * .022 * k.z, H = b * 3.4 * k.h * (.75 + .25 * sin(t * k.s * 2 + k.x * 9));
      const Y = h - y * h, dx = side && wide ? clamp((sx - w * .3) / (w * .14)) : 1; if (!dx) continue;
      c.globalAlpha = dx * clamp(.3 + k.z * .55); c.lineWidth = 1 + k.z * 1.6; c.strokeStyle = c.fillStyle = k.up ? '#4fe39b' : '#ff2458';
      c.beginPath(); c.moveTo(sx, Y - H * .95); c.lineTo(sx, Y - H / 2); c.moveTo(sx, Y + H / 2); c.lineTo(sx, Y + H * .95); c.stroke();
      k.up ? c.strokeRect(sx - b / 2, Y - H / 2, b, H) : c.fillRect(sx - b / 2, Y - H / 2, b, H);
    }
    c.globalAlpha = 1;
  },
  deuce(c, w, h, t, p) { // court, fence and a rally
    const H = sh, fy = H * .56, cy = H * .66, bend = H * .07;
    const band = (y, col, b) => { c.fillStyle = col; c.beginPath(); c.moveTo(0, y - b); c.quadraticCurveTo(w / 2, y + b, w, y - b); c.lineTo(w, h); c.lineTo(0, h); c.fill(); };
    band(fy, '#2c5434', bend); c.strokeStyle = '#1b3a22'; c.lineWidth = 2;
    for (let i = 0; i <= 26; i++) { const k = i / 26, yy = b => b - bend + 4 * bend * k * (1 - k); c.beginPath(); c.moveTo(w * k, yy(fy) - 12); c.lineTo(w * k + 2, yy(cy) + 4); c.stroke(); }
    band(cy, '#8f948d', bend * .8); band(cy + H * .035, '#46a09e', bend * .8);
    c.strokeStyle = '#f6f7ee'; c.lineWidth = max(3, w * .005); const vx = w / 2, vy = H * .4;
    for (const k of [-.95, -.32, .32, .95]) { const yb = h, yt = cy + H * .09 - abs(k) * bend * .3, at = y => vx + k * w * .55 * (y - vy) / (cy - vy); c.beginPath(); c.moveTo(at(yt), yt); c.lineTo(at(yb), yb); c.stroke(); }
    c.beginPath(); c.moveTo(0, H * .79); c.quadraticCurveTo(w / 2, H * .79 + bend, w, H * .79); c.stroke();
    const R = clamp(w * .021, 13, 32), at = u => { const n = floor(u), f = u - n, d = n % 2 ? 1 - f : f, f2 = f < .66 ? f / .66 : (f - .66) / .34, lift = f < .66 ? H * .5 : H * .17; return [lerp(w * -.06, w * 1.06, d), H * .84 - 4 * lift * f2 * (1 - f2) - R, f]; };
    const u = t * .55 + p; const [x, y] = at(u);
    c.fillStyle = 'rgba(18,50,45,.35)'; c.beginPath(); c.ellipse(x, H * .845, R * 1.2, R * .28, 0, 0, TAU); c.fill();
    for (let i = 16; i; i--) { const [a, b] = at(u - i * .011); c.globalAlpha = (1 - i / 17) * .6; c.fillStyle = '#d7f51c'; c.beginPath(); c.arc(a, b, R * (1 - i / 20), 0, TAU); c.fill(); }
    c.globalAlpha = 1; c.fillStyle = '#d7f51c'; c.strokeStyle = '#35400c'; c.lineWidth = 2; c.beginPath(); c.arc(x, y, R, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = '#8fa80a'; for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + t * 6; c.beginPath(); c.arc(x + cos(a) * R * .55, y + sin(a) * R * .55, R * .15, 0, TAU); c.fill(); }
  },
  move(c, w, h, t, p, f) { // the morphing burst
    const cols = [C.green, C.lilac, '#fff7ff'], N = 6, u = t * .5 + p * 3, fr = u % 1, id = floor(u), Rm = hypot(max(f.x, w - f.x), max(f.y, h - f.y)) * .95;
    const star = (r, k, rot) => { const n = 14, d = .16 + .1 * sin(t * .9 + k); c.beginPath(); for (let i = 0; i <= n * 2; i++) { const a = i / (n * 2) * TAU + rot, q = r * (i % 2 ? 1 - d : 1 + d); i ? c.lineTo(f.x + cos(a) * q, f.y + sin(a) * q) : c.moveTo(f.x + cos(a) * q, f.y + sin(a) * q); } c.closePath(); };
    for (let j = N; j >= 0; j--) { const k = (j + fr) / N; star(Rm * 1.25 * k ** 1.15, j * .7 - id * .7, t * .12 * ((j - id) % 2 ? -1 : 1) + (j - id) * .22); c.fillStyle = cols[(((j - id) % 3) + 3) % 3]; c.fill(); }
  },
  creativity(c, w, h, t, p, f) { // tiles that click round a quarter turn at a time
    const wide = w > 820 && w > sh, x0 = 0, cols = 5, s = (wide ? f.tx - w * .025 : w) / cols, rows = Math.ceil(h / s);
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const k = tiles[(i * 23 + j) % 400], cyc = t * .45 + k.o + p * 3, n = floor(cyc), q = smooth(clamp((cyc - n) * 4)), bg = TP[k.a], fg = TP[(k.a + k.b) % 7];
      c.save(); c.translate(x0 + (i + .5) * s, (j + .5) * s); c.beginPath(); c.rect(-s / 2, -s / 2, s + .6, s + .6); c.clip(); c.fillStyle = bg; c.fillRect(-s / 2, -s / 2, s + 1, s + 1);
      c.rotate((k.r + n - 1 + q) * PI / 2); c.fillStyle = c.strokeStyle = fg; const e = s / 2; c.beginPath();
      if (k.s === 0) { c.moveTo(-e, -e); c.arc(-e, -e, s, 0, PI / 2); c.fill(); }
      else if (k.s === 1) { c.arc(0, -e, e, 0, PI); c.fill(); }
      else if (k.s === 2) { c.arc(0, 0, e * .72, 0, TAU); c.fill(); c.fillStyle = TP[(k.a + k.b + 2) % 7]; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, e * .72, 0, PI / 2); c.fill(); }
      else if (k.s === 3) for (let z = -2; z < 3; z += 2) c.fillRect(z * s / 5 - s / 10, -e, s / 5, s);
      else if (k.s === 4) for (let z = 3; z; z--) { c.fillStyle = z % 2 ? fg : bg; c.beginPath(); c.moveTo(-e, -e); c.arc(-e, -e, s * z / 3, 0, PI / 2); c.fill(); }
      else if (k.s === 5) { c.moveTo(-e, -e); c.lineTo(e, -e); c.lineTo(-e, e); c.fill(); }
      else { c.arc(-e, 0, e, -PI / 2, PI / 2); c.fill(); c.beginPath(); c.arc(e, 0, e, PI / 2, PI * 1.5); c.fill(); }
      c.restore();
    }
  }
};
const clearOf = (f, w, x) => w > 820 && w > sh ? clamp((x - (f.x - f.w / 2) + w * .015) / (w * .06)) : 1; // keeps the text side empty
function paint(s, t) {
  const { cv, cx: c } = s; if (!cv.width) return;
  c.setTransform(cv.d, 0, 0, cv.d, 0, 0); c.clearRect(0, 0, cv.w, cv.h);
  if (!s.film) return heroDraw(c, cv.w, cv.h);
  const F = s.film, f = { w: F.offsetWidth, h: F.offsetHeight }; f.x = F.offsetLeft + f.w / 2; f.y = F.offsetTop + f.h / 2; f.tx = $('.info', s.el).offsetLeft;
  fx[s.el.id](c, cv.w, cv.h, t, s.p, f);
}

/* ---------- jumps: the dot fills the screen, then drops into place ---------- */
let y = scrollY, vel = 0, dot = { x: 0, y: 0 }, dotMix = 0, s0live = true, busy = false, playing = false, autoY = 0, now = 0;
const pageAt = pos => max(0, scenes.findLastIndex(s => pos >= s.from));
const headX = (k, pos) => { const s = scenes[k]; return s.li.offsetLeft + s.li.offsetWidth * clamp((pos - s.from) / (s.to - s.from || 1)); };
function settle(k) { pg = k; gate = null; for (const s of scenes) { s.a = s.q = s.i <= k ? 1 : 0; s.k = 0; } }
function goTo(s) {
  setPlay(false); const to = s.jump;
  if (still || busy) return void scrollTo({ top: to, behavior: 'instant' });
  if (s.i === pg) return void scrollTo({ top: to, behavior: 'smooth' });
  if (abs(s.i - pg) === 1) { scrollTo({ top: to, behavior: 'instant' }); y = to; return; } // a neighbour simply snaps
  busy = true; const R = hypot(vw, innerHeight), at = (r, x, yy) => ({ clipPath: `circle(${r}px at ${x}px ${yy}px)` }), a = { ...dot };
  wipe.animate([at(0, a.x, a.y), at(R, a.x, a.y)], { duration: 360, easing: 'cubic-bezier(.7,0,.4,1)', fill: 'forwards' }).finished.then(() => {
    scrollTo({ top: to, behavior: 'instant' }); y = to; settle(s.i);
    const b = s.i ? { x: headX(s.i, to), y: innerHeight - barH + 7 } : { x: vw / 2, y: innerHeight * .5 };
    const out = wipe.animate([at(R, b.x, b.y), at(0, b.x, b.y)], { duration: 460, delay: 60, easing: 'cubic-bezier(.6,0,.1,1)', fill: 'both' });
    return out.finished;
  }).finally(() => { wipe.getAnimations().forEach(a => a.cancel()); busy = false; });
}

/* ---------- pages: scrolling only decides which page is up, the move itself always finishes ---------- */
const SNAP = .75, unsmooth = q => .5 - sin(Math.asin(1 - 2 * q) / 3);
let gate = null, input = { t: -9, touch: false, d: 0 }, dir = 1, movedT = -9, lastSy = 0, holdT = 0;
addEventListener('wheel', e => { const d = abs(e.deltaY); if (gate && d < input.d) gate.t = min(gate.t0 + 2, max(gate.t, now + .35)); input = { t: now, touch: false, d }; }, { passive: true });
addEventListener('touchstart', () => { gate = null; input = { t: now, touch: true, d: 0 }; }, { passive: true });
addEventListener('touchmove', () => { input.t = now; }, { passive: true });
function turnPages(dt, sy) {
  if (gate) { // one push, one page: leftover momentum is held at the page just opened
    if (now > gate.t) gate = null; else if (sy > gate.hi || sy < gate.lo) { sy = clamp(sy, gate.lo, gate.hi); scrollTo({ top: sy, behavior: 'instant' }); }
  }
  if (abs(sy - lastSy) > .5) { dir = sy > lastSy ? 1 : -1; movedT = now; } lastSy = sy;
  let to = pg;
  while (scenes[to + 1] && sy >= scenes[to + 1].start) to++;
  while (to && sy < scenes[to].start - back) to--;
  if (to !== pg && now >= holdT) {
    const d = to > pg ? 1 : -1; if (abs(to - pg) > 2) settle(to - d);
    pg += d; holdT = now + .3; const s = scenes[d > 0 ? pg : pg + 1]; s.a = unsmooth(s.q); s.k = 0;
    if (!playing && !scrub && now - input.t < (input.touch ? 2.5 : .5)) gate = { t0: now, t: now + (input.touch ? 1 : .55), lo: d > 0 ? -1 : s.start - back - vh * .15, hi: d > 0 ? s.start + vh * .15 : 1e9 };
  }
  const moving = now - movedT < .35;
  for (const s of scenes) {
    if (!s.i) continue;
    // the dot swells as you near the edge of a page, and lets go again if you stop
    const lean = !moving ? 0 : s.i === pg + 1 && dir > 0 ? .26 * clamp((sy - s.start) / (vh * .2) + 1) : s.i === pg && dir < 0 ? .1 * clamp((s.start + vh * .12 - sy) / (vh * .12 + back)) : 0;
    s.k = lerp(s.k, lean, 1 - Math.exp(-dt * 9)); if (s.k < .002) s.k = 0;
    s.a = clamp(s.a + (s.i <= pg ? dt : -dt) / SNAP); s.q = s.i <= pg ? min(smooth(s.a), 1 - s.k) : max(smooth(s.a), s.k);
  }
  return sy;
}
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]'); if (!a) return;
  const s = sections.find(s => '#' + s.el.id === a.getAttribute('href')); if (!s) return;
  e.preventDefault(); if (tl.contains(a) && scrubbed) return; goTo(s); history.replaceState(null, '', a.getAttribute('href'));
});
// Keyboard focus inside a film that is still hidden brings that film up.
stage.addEventListener('focusin', e => {
  if (still || !e.target.matches(':focus-visible')) return;
  const s = scenes.find(s => s.el.contains(e.target)); stage.scrollTop = 0; if (s) s.in.scrollTop = 0;
  if (s && s.i !== pg) { scrollTo({ top: s.jump, behavior: 'instant' }); y = s.jump; }
});

/* scrubbing the timeline */
let scrub = null, scrubbed = false;
tl.addEventListener('pointerdown', e => { if (e.target.closest('#play') || e.button) return; scrub = { x: e.clientX, id: e.pointerId }; scrubbed = false; });
addEventListener('pointermove', e => {
  if (!scrub || e.pointerId !== scrub.id) return;
  if (!scrubbed && abs(e.clientX - scrub.x) < 6) return;
  if (!scrubbed) { scrubbed = true; root.classList.add('scrub'); setPlay(false); }
  const r = clips.getBoundingClientRect(), s = sections.find(s => e.clientX < s.li.getBoundingClientRect().right) || sections.at(-1), b = s.li.getBoundingClientRect();
  scrollTo({ top: e.clientX < r.left ? 0 : lerp(s.from, s.to, clamp((e.clientX - b.left) / b.width)), behavior: 'instant' });
});
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { scrub = null; root.classList.remove('scrub'); });
tl.addEventListener('dragstart', e => e.preventDefault());

/* play the page like a film */
function setPlay(on) {
  if (on === playing) return; playing = on; root.classList.toggle('playing', on); $('#play').setAttribute('aria-label', on ? 'Stop playing the page' : 'Play the page');
  if (on) { autoY = scrollY; if (pg === scenes.length - 1) { autoY = 0; scrollTo({ top: 0, behavior: 'instant' }); } }
}
$('#play').onclick = () => setPlay(!playing);
for (const n of ['wheel', 'touchmove']) addEventListener(n, () => setPlay(false), { passive: true });
addEventListener('keydown', e => { if (/^(Arrow|Page|Home|End)/.test(e.key) || (e.key === ' ' && e.target === document.body)) setPlay(false); });

/* pause every animation */
function setStill(on) {
  const k = pg; still = on; setPlay(false); const b = $('#pause'); b.textContent = on ? 'Resume motion' : 'Pause motion'; b.setAttribute('aria-pressed', on);
  if (on) { hero.L.forEach(l => { l.awake = true; l.h = l.rest; l.v = 0; l.w = 1; }); hero.hits = max(6, hero.hits); measureHero(); heroStep(0, 0); }
  layout(true); layout(true); scrollTo({ top: scenes[k].jump, behavior: 'instant' }); y = scrollY; settle(k); if (on) scenes.forEach(s => s.q = 1);
}
$('#pause').onclick = () => setStill(!still);
function measureHero() { const p = $('.hero p'); const h = $('.hero h1'), g = document.createRange(); g.selectNodeContents(h); scenes[0].copyB = p.offsetTop + p.offsetHeight; scenes[0].copyR = max(g.getBoundingClientRect().right, p.offsetLeft + p.offsetWidth); }

/* ---------- services wall ---------- */
const makes = $('.makes'), rows = $$('.makes li'); let openRow = -1, wallIdx = 0;
function open(i) { if (i === openRow) return; openRow = i; rows.forEach((r, k) => { r.classList.toggle('open', k === i); $('button', r).setAttribute('aria-expanded', k === i); }); }
rows.forEach((r, i) => { const b = $('button', r); b.onclick = () => open(i); b.onfocus = () => b.matches(':focus-visible') && open(i); if (fine) r.onpointerenter = e => e.pointerType === 'mouse' && abs(vel) < 40 && open(i); });

/* ---------- easing toy ---------- */
const strip = $('#strip'), sx = strip.getContext('2d'), H1 = $('#h1'), H2 = $('#h2'); let bz = [.3, 1.35, .5, 1.05], bzTo = [...bz];
const bez = (a, b, u) => 3 * (1 - u) ** 2 * u * a + 3 * (1 - u) * u * u * b + u ** 3;
function ease(t) { if (t <= 0) return 0; if (t >= 1) return 1; let a = 0, b = 1, u = t; for (let i = 0; i < 18; i++) { bez(bz[0], bz[2], u) < t ? a = u : b = u; u = (a + b) / 2; } return bez(bz[1], bz[3], u); }
const X = v => v * 300, Y = v => 300 - v * 300;
function drawEditor() {
  const [a, b, c, d] = bz, set = (n, o) => { for (const k in o) n.setAttribute(k, o[k]); };
  set($('#bez'), { d: `M0 300C${X(a)} ${Y(b)} ${X(c)} ${Y(d)} 300 0` }); set($('#ghost'), { d: 'M0 300L300 0' });
  set($('#l1'), { x1: 0, y1: 300, x2: X(a), y2: Y(b) }); set($('#l2'), { x1: 300, y1: 0, x2: X(c), y2: Y(d) });
  set(H1, { cx: X(a), cy: Y(b) }); set(H2, { cx: X(c), cy: Y(d) });
}
const press = b => $$('.presets button').forEach(n => n.setAttribute('aria-pressed', n === b));
$$('.presets button').forEach(b => b.onclick = () => { bzTo = b.dataset.c.split(',').map(Number); if (still) { bz = [...bzTo]; drawEditor(); } press(b); });
[H1, H2].forEach((h, i) => {
  const put = (x, yy) => { bzTo[i * 2] = clamp(x); bzTo[i * 2 + 1] = clamp(yy, -.25, 1.35); bz = [...bzTo]; drawEditor(); press(null); };
  h.addEventListener('touchstart', e => e.preventDefault(), { passive: false }); // dragging a handle must not scroll
  h.onpointerdown = e => { h.setPointerCapture(e.pointerId); e.preventDefault(); h.focus({ preventScroll: true }); };
  h.onpointermove = e => { if (!h.hasPointerCapture(e.pointerId)) return; const p = new DOMPoint(e.clientX, e.clientY).matrixTransform($('#editor').getScreenCTM().inverse()); put(p.x / 300, (300 - p.y) / 300); };
  h.onkeydown = e => { const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!k) return; e.preventDefault(); put(bzTo[i * 2] + k[0] * .05, bzTo[i * 2 + 1] + k[1] * .05); };
});
function toy(t) {
  if (bz.some((v, i) => abs(v - bzTo[i]) > .002)) { bz = bz.map((v, i) => lerp(v, bzTo[i], .18)); drawEditor(); }
  const T = 1.25, cyc = (t % (T * 2 + .9)), out = cyc < T + .45, raw = still ? .5 : clamp(out ? cyc / T : (cyc - T - .45) / T), e = ease(raw), k = out ? e : 1 - e;
  size(strip, true); const { w, h, d } = strip; sx.setTransform(d, 0, 0, d, 0, 0); sx.clearRect(0, 0, w, h);
  const m = ink('MOVE', NARROW), g = clamp(w * .04, 16, 64), R = min(h * .13, w * .035), full = (w - g * 2) * .8 - R * 2.4, W = max(14, lerp(full * .1, full, k)), H = h * .9;
  sx.fillStyle = C.ink; sx.font = NARROW; sx.save(); sx.translate(g, h * .95); sx.scale(W / (m.l + m.r), H / (m.a + m.d)); sx.fillText('MOVE', m.l, -m.d); sx.restore();
  sx.fillStyle = C.red; sx.beginPath(); sx.arc(g + W + R * 1.5, h * .95 - R, R, 0, TAU); sx.fill();
  $('#run').setAttribute('cx', X(raw)); $('#run').setAttribute('cy', Y(e));
}

/* ---------- film player ---------- */
const films = scenes.filter(s => s.film).map(s => ({ id: s.el.id, title: ($('h2 .sr', s.el) || $('h2', s.el)).textContent })); let playingFilm = 0, opener = null;
function openFilm(id, e) {
  playingFilm = films.findIndex(f => f.id === id); const f = films[playingFilm]; $('#ptitle').textContent = f.title;
  const v = $(`#${id} video`); pvideo.poster = v.poster; pvideo.src = v.dataset.src; setPlay(false);
  if (!player.open) { opener = document.activeElement; const b = e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : { x: vw / 2, y: innerHeight / 2 }; player.style.setProperty('--ox', b.x + 'px'); player.style.setProperty('--oy', b.y + 'px'); player.showModal(); }
  pvideo.play().catch(() => {});
}
document.addEventListener('click', e => { const b = e.target.closest('[data-film]'); if (b) openFilm(b.dataset.film, e); });
$('#pnext').onclick = e => openFilm(films[(playingFilm + 1) % films.length].id, e);
$('#pclose').onclick = () => player.close();
player.addEventListener('close', () => { pvideo.pause(); pvideo.removeAttribute('src'); pvideo.load(); });

/* ---------- pointer ---------- */
const cu = { x: 0, y: 0, vx: 0, vy: 0, s: 0, on: false };
addEventListener('pointermove', e => { ptr = { x: e.clientX, y: e.clientY, t: now }; cu.on = fine && e.pointerType === 'mouse' && !!e.target.closest?.('.film'); }, { passive: true });
addEventListener('pointerdown', e => { ptr = { x: e.clientX, y: e.clientY, t: now }; }, { passive: true });
$('#copy').onclick = async e => {
  const b = e.currentTarget, t = $('#mail').textContent.trim(); let ok = true;
  try { await navigator.clipboard.writeText(t); } catch { ok = false; getSelection().selectAllChildren($('#mail')); }
  b.textContent = ok ? 'Copied' : 'Selected, press Ctrl+C'; setTimeout(() => b.textContent = 'Copy address', 1800);
};
$('#stop').href = $('#mail').href;
$('.ransom').innerHTML = [...'creativity?'].map((ch, i) => { const [b, f] = [[C.red, '#fff'], [C.yellow, C.ink], [C.ink, '#fff'], ['#f48cc0', C.ink], ['#fff', C.blue], ['#25c281', C.ink], [C.blue, '#fff'], ['#fff', C.red], [C.yellow, C.ink], ['#f48cc0', C.ink], [C.red, '#fff']][i]; return `<i style="background:${b};color:${f};rotate:${[-4, 3, -2, 5, -3, 2, -5, 3, -2, 4, -4][i]}deg;translate:0 ${[0, 4, -3, 2, -4, 3, 0, -3, 4, -2, 2][i]}%">${ch}</i>`; }).join('');

/* ---------- main loop ---------- */
let top = scenes[0], prev = performance.now(), wasTop = null; const cRows = $$('.rows>*'), stop = $('#stop'), [wall, feel, last] = scenes.slice(-3); let land = 0;
function setVideo(s, on) {
  const v = s.video; if (!v) return;
  if (on && !v.src) v.src = v.dataset.src;
  if (on && v.paused) v.play().catch(() => {}); else if (!on && !v.paused) v.pause();
}
function frame(ts) {
  requestAnimationFrame(frame);
  const dt = min(.034, (ts - prev) / 1000); prev = ts; now = ts / 1000;
  if (document.hidden) return;
  if (playing) { const s = scenes[pageAt(autoY)]; autoY += dt * (still ? vh * .2 : s.len / (s.film ? 5.5 : s === wall ? 10 : s === feel ? 6 : 3)); scrollTo({ top: autoY, behavior: 'instant' }); if (autoY >= last.to) setPlay(false); }
  let sy = scrollY; if (still) pg = pageAt(sy); else sy = turnPages(dt, sy); const oy = y; y = still ? sy : lerp(y, sy, 1 - Math.exp(-dt * 13)); if (abs(y - sy) < .3) y = sy; vel = lerp(vel, (y - oy) / max(dt, .001), .25);
  const H = innerHeight, hx = headX(pg, sy);

  /* timeline */
  scenes.forEach((s, i) => { if (s.li.classList.contains('now') !== (i === pg)) { s.li.classList.toggle('now', i === pg); i === pg ? s.li.firstChild.setAttribute('aria-current', 'true') : s.li.firstChild.removeAttribute('aria-current'); } });
  head.style.transform = `translateX(${hx}px)`; const pl = { x: hx, y: H - barH + 7 };

  /* the stage */
  if (!still) {
    const Rm = hypot(max(pl.x, vw - pl.x), vh), floorPage = scenes.findLast(s => s.q >= 1); top = scenes.findLast(s => s.q > 0);
    for (const s of scenes) {
      s.p = clamp((y - s.start) / s.len);
      if (s.i) {
        const q = s.q, r = Rm * q ** 1.7, ring = vh * .2 * sin(PI * min(1, q * 1.15)) * (q < .87), v = q >= 1 ? 'none' : `circle(${r}px at ${pl.x}px ${pl.y}px)`, vi = q >= 1 ? 'none' : `circle(${max(0, r - ring)}px at ${pl.x}px ${pl.y}px)`;
        if (s.cp !== v) { s.el.style.clipPath = s.cp = v; s.in.style.clipPath = vi; }
        if (s.on !== q > .5) { s.on = q > .5; s.el.classList.toggle('on', s.on); }
      }
    }
    for (const s of scenes) {
      const live = s.i >= floorPage.i && s.q > 0;
      if (live !== s.live) { s.live = live; if (s.cv) size(s.cv, live); }
      setVideo(s, (live || (s.i === pg + 1 && scenes[pg].p > .2)) && !player.open);
      if (live && s.over) s.body.style.transform = `translateY(${-s.over * clamp((s.p - .1) / .7)}px)`; // taller than a small screen: pan through it
      if (live && s.film) {
        const e = 1 - smooth(clamp(s.q * 1.25 - .25)), k = s.el.classList.contains('flip') ? -1 : 1;
        s.film.style.transform = `translate(${e * 12 * k}vw,${(.5 - s.p) * 26}px) rotate(${e * 9 * k}deg) scale(${1 - e * .25}) skewY(${clamp(vel / 1500, -2.2, 2.2)}deg)`;
        paint(s, now);
      }
    }
    s0live = scenes[0].live;
    if (s0live) { heroStep(dt, now); paint(scenes[0], now); }
  } else { top = scenes.findLast(s => s.start <= sy + 60) || scenes[0]; scenes.forEach(s => setVideo(s, false)); }

  /* header colour follows whatever is behind it */
  let under = scenes[0]; for (const s of scenes) if (still ? s.el.getBoundingClientRect().top < 40 : s.q > .8) under = s;
  if (under !== wasTop) { wasTop = under; root.style.setProperty('--fg', under.ink); root.style.setProperty('--chip', under.field); }

  /* services wall */
  if (!still) { const i = min(rows.length - 1, floor(wall.p * rows.length)); if (i !== wallIdx || openRow < 0) { wallIdx = i; open(i); } } else if (openRow < 0) open(0);

  const seen = s => { if (!still) return s.live; const b = s.el.getBoundingClientRect(); return b.top < H && b.bottom > 0; };
  if (seen(feel)) toy(now);
  const kin = seen(last);
  if (kin && !still) { const a = fine && now - ptr.t < 2 && pg === last.i, t0 = cRows[0].getBoundingClientRect().top, t1 = cRows[2].getBoundingClientRect().bottom; cRows.forEach((r, i) => { const b = r.b ||= { g: 1 }, m = a ? (ptr.y - t0) / max(1, t1 - t0) * 3 - .5 : 1 + 1.25 * sin(now * .9); b.g = lerp(b.g, 1 + 1.5 * max(0, 1 - abs(m - i)), .07); r.style.flexGrow = b.g.toFixed(3); }); }

  /* the dot */
  let x = pl.x, dy = pl.y, r = 9, sq = 0, an = 0; dotMix = still || y >= vh * .45 ? 1 : 0;
  if (!still && y < vh * .45) { // hero to timeline
    const m = dotMix = clamp(y / (vh * .4)), e = smooth(m); x = lerp(hero.x, pl.x, e); dy = lerp(hero.y, pl.y, e * e) - sin(PI * m) * H * .16; r = lerp(hero.R, 9, e);
    if (m < .02) { const sp = hypot(hero.vx, hero.vy); sq = hero.sq > .1 ? -hero.sq * .32 : min(.34, sp / 4200); an = hero.sq > .1 ? PI / 2 : Math.atan2(hero.vy, hero.vx); }
  } else if (still && sy < vh * .5) { const l = hero.L[5]; r = hero.R || 24; x = l.x + l.cw / 2; dy = l.top - r - sy; }
  land = still ? clamp(1 - last.el.getBoundingClientRect().top / (H * .5)) : clamp(land + (pg === last.i ? (last.q > .6) * dt / .7 : -dt / .4));
  if (land) { // timeline to full stop
    const m = land, b = stop.getBoundingClientRect(), e = smooth(m); x = lerp(x, b.left + b.width / 2, e); dy = lerp(dy, b.top + b.height / 2, e) - sin(PI * m) * H * .22; r = lerp(r, b.width / 2, e);
    if (m >= 1 && !still) { const k = abs(sin(now * 2.6)) ; dy -= k * b.height * .12; sq = -.12 * (1 - k) ** 6; an = PI / 2; }
  }
  dot.x = x; dot.y = dy;
  dotEl.style.transform = `translate(${x}px,${dy}px) rotate(${an}rad) scale(${r / 50 * (1 + sq)},${r / 50 * (1 - sq * .75)})`;

  /* the pointer bubble over films */
  if (fine) {
    cu.vx = (ptr.x - cu.x) * .22; cu.vy = (ptr.y - cu.y) * .22; cu.x += cu.vx; cu.y += cu.vy; cu.s = lerp(cu.s, cu.on && !player.open && now - ptr.t < 60 ? 1 : 0, still ? 1 : .2);
    cur.style.transform = `translate(${cu.x}px,${cu.y}px) scale(${cu.s < .01 ? 0 : cu.s})`; if (cu.on && abs(vel) > 30) cu.on = !!document.elementFromPoint(ptr.x, ptr.y)?.closest('.film');
  }
}

/* ---------- start ---------- */
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
function start() {
  measureHero(); if (still) setStill(true); else { layout(true); layout(true); }
  const s = scenes.find(s => '#' + s.el.id === location.hash); if (s) { scrollTo({ top: s.jump, behavior: 'instant' }); y = scrollY; if (!still) settle(s.i); }
  requestAnimationFrame(frame);
}
addEventListener('resize', () => { measureHero(); layout(); });
const refit = () => { hero.L.forEach(l => l.m = null); measureHero(); layout(true); };
Promise.race([Promise.all([document.fonts.load('900 extra-condensed 80px Archivo', 'STEFAN'), document.fonts.load('900 80px Archivo', 'JITTER')]), new Promise(r => setTimeout(r, 500))]).then(start, start);
document.fonts.ready.then(() => setTimeout(refit, 50));
document.fonts.addEventListener?.('loadingdone', refit);
})();
