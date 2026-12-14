import { drawText } from './font.js';
import { shade } from './util.js';

// ---------------------------------------------------------------------------
// World: yards. x 0..120 along the field (end zones 0-10, 110-120). y 0..53.33
// from the far sideline (top of screen) to the near sideline (bottom).
// The camera is an angled broadcast view: the far side is narrower (perspective).
// ---------------------------------------------------------------------------
export const FW = 53.33;
export const FC = FW / 2;
export const Y0 = -7, Y1 = 60;          // rows of the ground that get drawn
export const K0 = 0.7, K1 = 1.0;        // horizontal scale at the far / near edge
export const PX = 8;                    // px per yard along x at the near edge
export const PZ = 4;                    // px per yard of height
const TPX = 8, TPY = 4;                 // ground texture resolution
const TX0 = -34, TX1 = 154;             // ground texture x range
const KS = 0.62;                        // stands scale (behind the far sideline)
const SX0 = -80, SX1 = 200;
export const STANDS_H = 64;
const OUTLINE = '#15121f';

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}

export class View {
  constructor(W, H) {
    this.W = W; this.H = H;
    this.top = Math.round(H * 0.21);
    const span = Y1 - Y0;
    this.a = (K1 - K0) / (2 * span);
    this.PY = (H - 1 - this.top) / (K0 * span + this.a * span * span);
  }
  k(y) { return K0 + ((K1 - K0) * (y - Y0)) / (Y1 - Y0); }
  row(y) { const u = y - Y0; return this.top + this.PY * (K0 * u + this.a * u * u); }
  yAt(r) {
    const c = (r - this.top) / this.PY;
    return (-K0 + Math.sqrt(K0 * K0 + 4 * this.a * c)) / (2 * this.a) + Y0;
  }
  sx(x, y, camX, z = 0) { return this.W / 2 + (x - camX) * PX * this.k(y) + z * PZ * 0.12; }
  sy(y, z = 0) { return this.row(y) - z * PZ * this.k(y); }
  halfYards(y) { return this.W / (2 * PX * this.k(y)); }
  camRange() { const h = this.halfYards(Y0) + 1; return [TX0 + h, TX1 - h]; }
}

// ---------------------------------------------------------------------------
// Ground texture (flat, top-down); drawn row by row with perspective.
// ---------------------------------------------------------------------------
export function buildGround(teamL, teamR, opts = {}) {
  const w = (TX1 - TX0) * TPX, h = (Y1 - Y0) * TPY;
  const c = makeCanvas(w, h), g = c.getContext('2d');
  const gx = (x) => Math.round((x - TX0) * TPX);
  const gy = (y) => Math.round((y - Y0) * TPY);
  const g1 = opts.snow ? '#9fbf9a' : '#4f9e3d', g2 = opts.snow ? '#aecbaa' : '#5aac47';
  // outer turf
  g.fillStyle = opts.snow ? '#8fb08a' : '#418a34'; g.fillRect(0, 0, w, h);
  for (let x = TX0; x < TX1; x += 5) {
    g.fillStyle = (Math.floor(x / 5) & 1) ? (opts.snow ? '#8aab86' : '#3e8532') : (opts.snow ? '#93b48e' : '#448e37');
    g.fillRect(gx(x), 0, 5 * TPX, h);
  }
  // mowing stripes
  for (let x = 10; x < 110; x += 5) {
    g.fillStyle = (x / 5) & 1 ? g1 : g2;
    g.fillRect(gx(x), gy(0), 5 * TPX, gy(FW) - gy(0));
  }
  // end zones
  const ez = (x0, team) => {
    g.fillStyle = shade(team.c1, 0.92); g.fillRect(gx(x0), gy(0), 10 * TPX, gy(FW) - gy(0));
    g.fillStyle = shade(team.c1, 0.8);
    for (let i = 0; i < 10; i += 2) g.fillRect(gx(x0 + i), gy(0), TPX, gy(FW) - gy(0));
    const name = team.name.toUpperCase();
    const sc = name.length <= 9 ? 2 : 1;
    const step = sc === 2 ? 18 : 12;
    let y = gy(FC) - (name.length * step) / 2;
    for (const ch of name) {
      drawText(g, ch, gx(x0 + 5) + 1, y + 1, '#00000055', sc, 'center');
      drawText(g, ch, gx(x0 + 5), y, team.c2, sc, 'center');
      y += step;
    }
  };
  ez(0, teamL); ez(110, teamR);
  const line = opts.snow ? '#ffffff' : '#f3f1e8';
  g.fillStyle = line;
  for (let x = 10; x <= 110; x += 5) {
    const goal = x === 10 || x === 110;
    g.fillRect(gx(x) - (goal ? 1 : 0), gy(0), goal ? 3 : 2, gy(FW) - gy(0));
  }
  for (let x = 11; x < 110; x++) {
    if (x % 5 === 0) continue;
    for (const hy of [0.3, 23.6, 29.73, FW - 1.3]) g.fillRect(gx(x), gy(hy), 2, 4);
  }
  // boundaries
  g.fillRect(gx(0) - 2, gy(0) - 4, gx(120) - gx(0) + 4, 4);
  g.fillRect(gx(0) - 2, gy(FW), gx(120) - gx(0) + 4, 4);
  g.fillRect(gx(0) - 2, gy(0), 3, gy(FW) - gy(0));
  g.fillRect(gx(120) - 1, gy(0), 3, gy(FW) - gy(0));
  // numbers
  for (let x = 20; x <= 100; x += 10) {
    const n = String(x <= 60 ? x - 10 : 110 - x);
    for (const ny of [7.5, FW - 11]) {
      drawText(g, n, gx(x) + 1, gy(ny), line, 2, 'center');
    }
  }
  // midfield logo
  const mx = gx(60), my = gy(FC);
  g.fillStyle = teamL.c2;
  ellipse(g, mx, my, 50, 30, teamL.c2);
  ellipse(g, mx, my, 46, 26, teamL.c1);
  drawText(g, teamL.abbr, mx + 1, my - 6, '#00000066', 2, 'center');
  drawText(g, teamL.abbr, mx, my - 7, teamL.c2, 2, 'center');
  // near sideline: coaching box, track and benches
  g.fillStyle = opts.snow ? '#c9d6c6' : '#346f2b'; g.fillRect(0, gy(FW) + 4, w, h);
  g.fillStyle = line;
  for (let x = TX0; x < TX1; x += 2) g.fillRect(gx(x), gy(FW + 2), TPX, 2);
  g.fillStyle = opts.snow ? '#b3b9c2' : '#5b4a3c'; g.fillRect(0, gy(FW + 3.6), w, gy(Y1) - gy(FW + 3.6));
  const bench = (x0, x1, team) => {
    g.fillStyle = shade(team.c1, 0.7); g.fillRect(gx(x0), gy(FW + 5.2), gx(x1) - gx(x0), 8);
    g.fillStyle = team.c1; g.fillRect(gx(x0), gy(FW + 4.8), gx(x1) - gx(x0), 4);
    g.fillStyle = '#00000044'; g.fillRect(gx(x0), gy(FW + 5.2) + 8, gx(x1) - gx(x0), 3);
  };
  bench(36, 54, teamL); bench(66, 84, teamR);
  // far side margin
  g.fillStyle = opts.snow ? '#b9c4b6' : '#3a7c2f'; g.fillRect(0, 0, w, gy(-1.6));
  if (opts.snow) {
    for (let i = 0; i < 2600; i++) { g.fillStyle = Math.random() < 0.5 ? '#ffffff' : '#e6eef2'; g.fillRect(Math.random() * w, Math.random() * h, 2, 1); }
  }
  return c;
}

function ellipse(g, cx, cy, rx, ry, col) {
  g.fillStyle = col;
  for (let i = -ry; i <= ry; i++) {
    const hw = Math.round(rx * Math.sqrt(1 - (i * i) / (ry * ry)));
    g.fillRect(cx - hw, cy + i, hw * 2, 1);
  }
}

export function drawGround(ctx, view, tex, camX) {
  const W = view.W;
  for (let r = view.top; r < view.H; r++) {
    const y = view.yAt(r + 0.5);
    if (y > Y1) break;
    const ty = Math.floor((y - Y0) * TPY);
    const hy = view.halfYards(y);
    ctx.drawImage(tex, (camX - hy - TX0) * TPX, ty, 2 * hy * TPX, 1, 0, r, W, 1);
  }
}

// ---------------------------------------------------------------------------
// Stands behind the far sideline
// ---------------------------------------------------------------------------
const SHIRTS = ['#e6e6e6', '#d94b4b', '#3b6fd1', '#f2c94c', '#2b2b2b', '#8a5cc2', '#e07b39', '#56b870'];
const SKIN = ['#f3c99a', '#e0ac69', '#c68642', '#8d5524', '#5c3a21'];
export function buildStands(teamA, teamB, frame, night) {
  const w = (SX1 - SX0) * PX * KS, h = STANDS_H;
  const c = makeCanvas(w, h), g = c.getContext('2d');
  let seed = 98765;
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const dim = night ? 0.7 : 1;
  g.fillStyle = shade('#2a2347', dim); g.fillRect(0, 0, w, h);
  const boardH = 9;
  // tiers
  const rowH = 5;
  let row = 0;
  for (let y = h - boardH - 3 - rowH; y > -rowH; y -= rowH, row++) {
    const f = (1 - Math.min(0.6, row * 0.05)) * dim;
    g.fillStyle = shade('#4a4170', f); g.fillRect(0, y + rowH - 1, w, 1);
    if (row === 4) { g.fillStyle = shade('#1c1733', f); g.fillRect(0, y, w, rowH); continue; } // aisle
    for (let x = (row & 1) * 2; x < w; x += 4) {
      if (r() < 0.07) continue;
      const t = r();
      const shirt = t < 0.38 ? teamA.c1 : t < 0.55 ? teamB.c1 : t < 0.68 ? teamA.c2 : SHIRTS[Math.floor(r() * SHIRTS.length)];
      const skin = SKIN[Math.floor(r() * SKIN.length)];
      const up = frame === 1 && r() < 0.6 ? 1 : 0;
      g.fillStyle = shade(shirt, f); g.fillRect(x, y + 2 - up, 3, 3);
      g.fillStyle = shade(skin, f); g.fillRect(x + 1, y - up, 2, 2);
      if (up && r() < 0.6) { g.fillRect(x, y - 2, 1, 2); g.fillRect(x + 3, y - 2, 1, 2); }
    }
  }
  // front wall + ad boards
  g.fillStyle = shade('#14112a', dim); g.fillRect(0, h - boardH - 3, w, 3);
  g.fillStyle = shade('#9a96b8', dim); g.fillRect(0, h - boardH - 3, w, 1);
  const ads = ['PIXEL GRIDIRON', 'GO ' + teamA.name, 'FIZZ COLA', 'GO ' + teamB.name, 'BIG PLAY TV', 'RETRO BURGER', 'TOUCHDOWN TIRES'];
  const cols = [teamA.c1, '#c0392b', teamB.c1, '#1f6fb2', '#d68910', '#16a085', '#7d3c98'];
  let ax = 0, ai = 0;
  while (ax < w) {
    const txt = ads[ai % ads.length];
    const bw = txt.length * 6 + 14;
    const col = cols[ai % cols.length];
    g.fillStyle = '#0c0a18'; g.fillRect(ax, h - boardH, bw, boardH);
    g.fillStyle = shade(col, dim); g.fillRect(ax + 1, h - boardH + 1, bw - 2, boardH - 2);
    drawText(g, txt, ax + bw / 2, h - boardH + 1, '#ffffff', 1, 'center');
    ax += bw; ai++;
  }
  return c;
}

export function drawStands(ctx, view, stands, camX, night, t) {
  const W = view.W;
  const ox = Math.round(W / 2 - (camX - SX0) * PX * KS);
  const y = view.top - STANDS_H + 1;
  // sky / upper deck
  ctx.fillStyle = night ? '#070616' : '#7fb8e6';
  ctx.fillRect(0, 0, W, Math.max(0, y + 2));
  if (y > 0) {
    ctx.fillStyle = night ? '#120f26' : '#3a3260';
    ctx.fillRect(0, Math.max(0, y - 6), W, 7);
    // light towers
    for (let lx = ((ox % 120) + 120) % 120 - 120; lx < W + 120; lx += 120) {
      ctx.fillStyle = '#3a3550'; ctx.fillRect(lx + 2, Math.max(0, y - 14), 2, 10);
      ctx.fillStyle = night ? '#fff6c8' : '#d8d6e8'; ctx.fillRect(lx, Math.max(0, y - 18), 6, 4);
    }
  }
  ctx.drawImage(stands, ox, y);
}

// ---------------------------------------------------------------------------
// Player sprites: 12 x 18 (plus outline), facing right.
// H helmet, h stripe, g second stripe, m facemask, s skin, J jersey, S pad
// highlight, j number/trim, w gloves, P pants, p pants stripe, k socks, B shoes
// b ball, L lace
// ---------------------------------------------------------------------------
const BODY = [
  '....HHHH....',
  '...HhhhhH...',
  '..HHHHHHHH..',
  '..HHHHHHmmm.',
  '..HHHHHssmsm',
  '..HHHHHssmmm',
  '...HHHHHss..',
  '..JJJJJJJJ..',
  '.JSSJJJJSSJ.',
  '.JJJJjjJJJJ.',
  'sJJJjjjjJJJs',
  'sJJJJjjJJJJs',
  'wJJJJJJJJJJw',
  '..PPPPPPPP..',
  '..PPpPPpPP..',
];
const LEGS = [
  ['..PPP..PPP..', '..kkk..kkk..', '..BBB..BBBB.'],
  ['.PPP....PPP.', '.kk......kk.', 'BBB......BBB'],
  ['...PPPPPP...', '....kkkk....', '....BBBBB...'],
  ['..PPP..PPP..', '.kkk....kkk.', 'BBB.....BBB.'],
];
const spriteCache = new Map();

function gridToCanvas(rows, pal, outline = OUTLINE) {
  const h = rows.length, w = rows[0].length;
  const c = makeCanvas(w + 2, h + 2), g = c.getContext('2d');
  const filled = (r, cc) => r >= 0 && r < h && cc >= 0 && cc < w && rows[r][cc] !== '.';
  for (let r = -1; r <= h; r++) {
    for (let cc = -1; cc <= w; cc++) {
      if (filled(r, cc)) { g.fillStyle = pal[rows[r][cc]] || '#ff00ff'; g.fillRect(cc + 1, r + 1, 1, 1); }
      else if (outline && (filled(r - 1, cc) || filled(r + 1, cc) || filled(r, cc - 1) || filled(r, cc + 1))) {
        g.fillStyle = outline; g.fillRect(cc + 1, r + 1, 1, 1);
      }
    }
  }
  return c;
}

function rotateRows(rows) {
  const h = rows.length, w = rows[0].length, out = [];
  for (let y = 0; y < w; y++) {
    let s = '';
    for (let x = 0; x < h; x++) s += rows[h - 1 - x][y];
    out.push(s);
  }
  return out;
}

const setAt = (row, i, ch) => row.slice(0, i) + ch + row.slice(i + 1);

// pose: 0-3 run frames, 'stand', 'throw', 'kick'
export function getSprite(team, skin, pose, face, ball, down) {
  const key = teamKey(team) + skin + '|' + pose + '|' + face + '|' + (ball ? 1 : 0) + '|' + (down ? 1 : 0);
  let c = spriteCache.get(key);
  if (c) return c;
  let rows = BODY.slice();
  const stripe = team.stripe || 'single';
  if (stripe === 'none') rows[1] = '...HHHHHH...';
  else if (stripe === 'double') { rows[1] = '...HhHHhH...'; }
  if (ball) { rows[10] = 'sJJJjjjjJbLb'; rows[11] = 'sJJJJjjJJbbb'; }
  if (pose === 'throw') {
    rows[3] = 'bb' + rows[3].slice(2);
    rows[4] = 'Lb' + rows[4].slice(2);
    rows[5] = 's.' + rows[5].slice(2);
    rows[6] = 's..' + rows[6].slice(3);
    rows[10] = '.' + rows[10].slice(1); rows[11] = '.' + rows[11].slice(1); rows[12] = '.' + rows[12].slice(1);
  }
  let legs = LEGS[typeof pose === 'number' ? pose : pose === 'kick' ? 1 : 0];
  if (pose === 'kick') legs = ['..PPP.PPP...', '..kkk...kkk.', '..BBB....BBB'];
  rows = rows.concat(legs);
  if (down) rows = rotateRows(rows);
  if (face < 0) rows = rows.map((r) => r.split('').reverse().join(''));
  const pal = {
    H: team.helmet, h: team.c2, g: '#ffffff', m: team.mask || '#c8c8c8', s: SKIN[skin % SKIN.length],
    J: team.c1, S: shade(team.c1, 1.25), j: team.c2, w: '#ececec', P: team.pants, p: team.c1,
    k: team.socks || shade(team.c1, 0.85), B: '#1d1c24', b: '#8a4b1f', L: '#ffffff',
  };
  c = gridToCanvas(rows, pal);
  spriteCache.set(key, c);
  if (spriteCache.size > 3000) spriteCache.clear();
  return c;
}

export function teamKey(t) { return t.abbr + t.c1 + t.c2 + t.helmet + t.pants + (t.mask || '') + (t.stripe || '') + (t.logo || ''); }

const HELMET = [
  '.......HHHHHH.......',
  '.....HHHHHHHHHH.....',
  '...HHHhhhhhhhhHHH...',
  '..HHHHHHHHHHHHHHHH..',
  '.HHHHHHHHHHHHHHHHHH.',
  '.HHHHHHHHHHHHHHmmmmm',
  'HHHHHHHHHHHHHHHm..m.',
  'HHHHHHHHHHHHHHHmmmmm',
  'HHHHHHHHHHHHHHHm..m.',
  'HHHHHHHHHHHHHHHmmmmm',
  '.HHHHHHHHHHHHHHm..m.',
  '.HHHHHHHHHHHHHmmmmm.',
  '..HHHHHHHHHHHH......',
  '...HHHHHHHHH........',
];
export function getHelmet(team, face = 1) {
  const key = 'helm|' + teamKey(team) + face;
  let c = spriteCache.get(key);
  if (c) return c;
  let rows = HELMET.slice();
  const stripe = team.stripe || 'single';
  if (stripe === 'none') rows[2] = '...HHHHHHHHHHHHHH...';
  if (stripe === 'double') rows[3] = '..HHHggggggggHHHHH..';
  c = gridToCanvas(rows, { H: team.helmet, h: team.c2, g: '#ffffff', m: team.mask || '#cfcfcf' });
  const g = c.getContext('2d');
  const logo = (team.logo || team.abbr[0] || '').slice(0, 1);
  if (logo) {
    drawText(g, logo, 6, 5, shade(team.helmet, 0.55), 1, 'left');
    drawText(g, logo, 5, 4, team.c2 === team.helmet ? '#ffffff' : team.c2, 1, 'left');
  }
  if (face < 0) {
    const m = makeCanvas(c.width, c.height), mg = m.getContext('2d');
    mg.translate(c.width, 0); mg.scale(-1, 1); mg.drawImage(c, 0, 0);
    c = m;
  }
  spriteCache.set(key, c);
  return c;
}

export function drawHelmet(ctx, team, x, y, scale = 1, face = 1) {
  const c = getHelmet(team, face);
  ctx.drawImage(c, Math.round(x), Math.round(y), c.width * scale, c.height * scale);
  return c.width * scale;
}

export function drawPlayerIcon(ctx, team, x, y, scale = 1, pose = 'stand', skin = 1, face = 1) {
  const c = getSprite(team, skin, pose, face, false, false);
  ctx.drawImage(c, Math.round(x), Math.round(y), c.width * scale, c.height * scale);
}

export function pxLine(ctx, x0, y0, x1, y1, color) {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  ctx.fillStyle = color;
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (let i = 0; i < 3000; i++) {
    ctx.fillRect(x0, y0, 1, 1);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

export function pxCircle(ctx, cx, cy, r, color, ry = r) {
  ctx.fillStyle = color;
  const n = Math.max(12, Math.round(r * 6));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    ctx.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * ry), 1, 1);
  }
}
