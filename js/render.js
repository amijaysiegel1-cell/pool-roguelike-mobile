import { drawText } from './font.js';
import { shade } from './util.js';

// World units are yards. x: 0..120 (end zones 0-10 and 110-120), y: 0..53.33 sideline to sideline.
export const PX = 6;      // screen px per yard along the field
export const PY = 3.2;    // screen px per yard across the field (oblique broadcast view)
export const PZ = 4;      // screen px per yard of height
export const SKEW = 0.3;  // height leans slightly right so goalposts read in 3D
export const FW = 53.33;
export const FC = FW / 2;
export const FIELD_PH = Math.round(FW * PY);
export const WX0 = -30, WX1 = 150;
export const FIELD_TOP_PAD = 6, FIELD_BOT_PAD = 18;
const OUTLINE = '#15121f';

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// ---------- field ----------
export function buildField(teamL, teamR) {
  const w = (WX1 - WX0) * PX, h = FIELD_PH + FIELD_TOP_PAD + FIELD_BOT_PAD;
  const c = makeCanvas(w, h), g = c.getContext('2d');
  const gx = (x) => Math.round((x - WX0) * PX);
  const gy = (y) => Math.round(FIELD_TOP_PAD + y * PY);
  // surrounding turf
  g.fillStyle = '#3d7d35'; g.fillRect(0, 0, w, h);
  for (let x = WX0; x < WX1; x += 2) {
    g.fillStyle = (Math.floor(x / 2) % 2) ? '#3a7832' : '#3f8137';
    g.fillRect(gx(x), 0, PX * 2, h);
  }
  // mowing stripes
  for (let x = 10; x < 110; x += 5) {
    g.fillStyle = (Math.floor(x / 5) % 2) ? '#4e9a3e' : '#57a645';
    g.fillRect(gx(x), gy(0), gx(x + 5) - gx(x), FIELD_PH);
  }
  // end zones
  const ez = (x0, team) => {
    g.fillStyle = shade(team.c1, 0.85);
    g.fillRect(gx(x0), gy(0), gx(x0 + 10) - gx(x0), FIELD_PH);
    g.fillStyle = shade(team.c1, 0.75);
    for (let i = 0; i < FIELD_PH; i += 6) g.fillRect(gx(x0), gy(0) + i, gx(x0 + 10) - gx(x0), 2);
    const name = team.name;
    const sc = name.length <= 8 ? 2 : 1;
    const step = sc === 2 ? 16 : 11;
    const total = name.length * step;
    let y = gy(FC) - total / 2 + 1;
    for (const ch of name) {
      drawText(g, ch, gx(x0 + 5), y, '#00000055', sc, 'center');
      drawText(g, ch, gx(x0 + 5) - 1, y - 1, team.c2, sc, 'center');
      y += step;
    }
  };
  ez(0, teamL); ez(110, teamR);
  // yard lines
  g.fillStyle = '#f2efe4';
  for (let x = 10; x <= 110; x += 5) {
    const thick = x === 10 || x === 110 ? 2 : 1;
    g.fillRect(gx(x) - (thick > 1 ? 1 : 0), gy(0), thick, FIELD_PH);
  }
  // hash marks
  for (let x = 11; x < 110; x++) {
    if (x % 5 === 0) continue;
    for (const hy of [0.6, 23.6, 29.73, FW - 1.2]) g.fillRect(gx(x), gy(hy), 1, 2);
  }
  // boundary
  g.fillRect(gx(0), gy(0) - 2, gx(120) - gx(0), 2);
  g.fillRect(gx(0), gy(FW), gx(120) - gx(0), 2);
  g.fillRect(gx(0) - 2, gy(0) - 2, 2, FIELD_PH + 4);
  g.fillRect(gx(120), gy(0) - 2, 2, FIELD_PH + 4);
  // numbers
  for (let x = 20; x <= 100; x += 10) {
    const n = x <= 60 ? x - 10 : 110 - x;
    drawText(g, String(n), gx(x) + 1, gy(9), '#f2efe4', 1, 'center');
    drawText(g, String(n), gx(x) + 1, gy(FW - 9) - 6, '#f2efe4', 1, 'center');
    // little direction arrows
    if (n !== 50) {
      const ax = x < 60 ? gx(x) - 9 : gx(x) + 10;
      const d = x < 60 ? -1 : 1;
      for (const ay of [gy(9) + 3, gy(FW - 9) - 3]) {
        g.fillRect(ax, ay, 1, 1); g.fillRect(ax - d, ay - 1, 1, 3);
      }
    }
  }
  // midfield logo: big helmet-colour diamond with abbreviation
  const mx = gx(60), my = gy(FC);
  diamond(g, mx, my, 24, 12, shade(teamL.c1, 0.95), teamL.c2);
  drawText(g, teamL.abbr, mx + 1, my - 3, teamL.c2, 1, 'center', '#00000066');
  // sideline / bench area
  const by = gy(FW) + 4;
  g.fillStyle = '#2f6a2a'; g.fillRect(0, by, w, h - by);
  g.fillStyle = '#f2efe4';
  for (let x = WX0; x < WX1; x += 2) g.fillRect(gx(x), by + 1, PX, 1);
  g.fillStyle = shade(teamL.c1, 0.8); g.fillRect(gx(42), by + 5, gx(56) - gx(42), 5);
  g.fillStyle = shade(teamR.c1, 0.8); g.fillRect(gx(64), by + 5, gx(78) - gx(64), 5);
  g.fillStyle = '#00000044'; g.fillRect(gx(42), by + 10, gx(56) - gx(42), 2); g.fillRect(gx(64), by + 10, gx(78) - gx(64), 2);
  return c;
}

function diamond(g, cx, cy, rw, rh, fill, edge) {
  for (let i = -rh; i <= rh; i++) {
    const half = Math.round(rw * (1 - Math.abs(i) / rh));
    g.fillStyle = edge; g.fillRect(cx - half - 1, cy + i, half * 2 + 3, 1);
    g.fillStyle = fill; g.fillRect(cx - half + 1, cy + i, Math.max(0, half * 2 - 1), 1);
  }
}

// ---------- stadium crowd ----------
const SHIRTS = ['#e6e6e6', '#d94b4b', '#3b6fd1', '#f2c94c', '#2b2b2b', '#8a5cc2', '#e07b39'];
const SKIN = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#5c3a21'];
export const CROWD_H = 120;

export function buildCrowd(teamA, teamB, frame) {
  const w = (WX1 - WX0) * PX, h = CROWD_H;
  const c = makeCanvas(w, h), g = c.getContext('2d');
  let seed = 1234567;
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  g.fillStyle = '#1a1630'; g.fillRect(0, 0, w, h);
  // ad boards at the bottom
  const boardH = 10;
  g.fillStyle = '#0e0c1c'; g.fillRect(0, h - boardH, w, boardH);
  const ads = ['PIXEL GRIDIRON', 'GO ' + teamA.name, 'FIZZ COLA', 'GO ' + teamB.name, 'BIG PLAY TV', 'RETRO BURGER'];
  let ax = 0, ai = 0;
  while (ax < w) {
    const txt = ads[ai % ads.length];
    const bw = txt.length * 6 + 16;
    const col = [teamA.c1, '#c0392b', teamB.c1, '#1f6fb2', '#d68910', '#16a085'][ai % 6];
    g.fillStyle = col; g.fillRect(ax + 1, h - boardH + 1, bw - 2, boardH - 2);
    g.fillStyle = shade(col, 0.7); g.fillRect(ax + 1, h - 2, bw - 2, 1);
    drawText(g, txt, ax + bw / 2, h - boardH + 2, '#ffffff', 1, 'center');
    ax += bw; ai++;
  }
  // stands rows
  const rowH = 6;
  let row = 0;
  for (let y = h - boardH - rowH; y > -rowH; y -= rowH, row++) {
    const dark = Math.min(0.75, row * 0.045);
    g.fillStyle = shade('#3a3358', 1 - dark); g.fillRect(0, y + rowH - 1, w, 1);
    for (let x = (row % 2) * 2; x < w; x += 4) {
      if (r() < 0.08) continue; // empty seat
      const teamFan = r();
      let shirt = teamFan < 0.4 ? teamA.c1 : teamFan < 0.55 ? teamB.c1 : teamFan < 0.7 ? teamA.c2 : SHIRTS[Math.floor(r() * SHIRTS.length)];
      const skin = SKIN[Math.floor(r() * SKIN.length)];
      const up = frame === 1 && r() < 0.55 ? 1 : 0;
      const f = 1 - dark;
      g.fillStyle = shade(shirt, f); g.fillRect(x, y + 2 - up, 3, 3);
      g.fillStyle = shade(skin, f); g.fillRect(x + 1, y - up, 2, 2);
      if (up) { g.fillStyle = shade(skin, f); g.fillRect(x, y - 2, 1, 2); g.fillRect(x + 3, y - 2, 1, 2); }
    }
  }
  // railing
  g.fillStyle = '#8c88a8'; g.fillRect(0, h - boardH - 1, w, 1);
  return c;
}

// ---------- player sprites ----------
// 7 x 12 body facing right. H helmet, h stripe, m facemask, s skin, J jersey, j trim, P pants, k shoes, b ball
const BODY = [
  '..HhH..',
  '.HHhHH.',
  '.HHhHmm',
  '.HHHssm',
  'JJJjJJJ',
  'JJjjjJJ',
  'sJJjJJs',
  'sJJJJJs',
  '.PPPPP.',
  '.PP.PP.',
];
const LEGS = [
  ['.kk.kk.', '.k...k.'],
  ['kk...kk', 'k.....k'],
  ['..kkk..', '..k.k..'],
];
const BALL_ROWS = ['sJJjJbb', 'sJJJJbb'];

const spriteCache = new Map();

function gridToCanvas(rows, pal) {
  const h = rows.length, w = rows[0].length;
  const c = makeCanvas(w + 2, h + 2), g = c.getContext('2d');
  const filled = (r, cc) => r >= 0 && r < h && cc >= 0 && cc < w && rows[r][cc] !== '.';
  for (let r = -1; r <= h; r++) {
    for (let cc = -1; cc <= w; cc++) {
      if (filled(r, cc)) {
        g.fillStyle = pal[rows[r][cc]] || '#ff00ff';
        g.fillRect(cc + 1, r + 1, 1, 1);
      } else if (filled(r - 1, cc) || filled(r + 1, cc) || filled(r, cc - 1) || filled(r, cc + 1)) {
        g.fillStyle = OUTLINE;
        g.fillRect(cc + 1, r + 1, 1, 1);
      }
    }
  }
  return c;
}

function rotateRows(rows) { // head ends up on the right (falling forward when facing right)
  const h = rows.length, w = rows[0].length;
  const out = [];
  for (let y = 0; y < w; y++) {
    let s = '';
    for (let x = 0; x < h; x++) s += rows[h - 1 - x][y];
    out.push(s);
  }
  return out;
}

export function getSprite(team, skin, frame, face, ball, down) {
  const key = team.abbr + team.c1 + '|' + skin + '|' + frame + '|' + face + '|' + (ball ? 1 : 0) + '|' + (down ? 1 : 0);
  let c = spriteCache.get(key);
  if (c) return c;
  let rows = BODY.slice();
  if (ball) { rows[6] = BALL_ROWS[0]; rows[7] = BALL_ROWS[1]; }
  rows = rows.concat(LEGS[frame]);
  if (down) rows = rotateRows(rows);
  if (face < 0) rows = rows.map((r) => r.split('').reverse().join(''));
  const pal = {
    H: team.helmet, h: team.c2, m: '#d0d0d0', s: SKIN[skin % SKIN.length],
    J: team.c1, j: team.c2, P: team.pants, k: '#24232b', b: '#8a4b1f',
  };
  c = gridToCanvas(rows, pal);
  spriteCache.set(key, c);
  return c;
}

const HELMET = [
  '.....HHHHHH.......',
  '...HHHHHHHHHH.....',
  '..HhhhhhhhhhHH....',
  '.HHHHHHHHHHHHHH...',
  '.HHHHHHHHHHHHHHH..',
  'HHHHHHHHHHHHHmmmmm',
  'HHHHHHeHHHHHHm..m.',
  'HHHHHeeeHHHHHmmmmm',
  'HHHHHHeHHHHHHm..m.',
  '.HHHHHHHHHHHHmmmm.',
  '..HHHHHHHHHHH.....',
  '...HHHHHHHH.......',
];
export function getHelmet(team, face = 1) {
  const key = 'helm|' + team.abbr + team.c1 + face;
  let c = spriteCache.get(key);
  if (c) return c;
  let rows = HELMET;
  if (face < 0) rows = rows.map((r) => r.split('').reverse().join(''));
  c = gridToCanvas(rows, { H: team.helmet, h: team.c2, m: '#d6d6d6', e: '#1b1b1b' });
  spriteCache.set(key, c);
  return c;
}

export function drawHelmet(ctx, team, x, y, scale = 1, face = 1) {
  const c = getHelmet(team, face);
  ctx.drawImage(c, Math.round(x), Math.round(y), c.width * scale, c.height * scale);
}

// Bresenham line of 1px rects
export function pxLine(ctx, x0, y0, x1, y1, color) {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  ctx.fillStyle = color;
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (let i = 0; i < 2000; i++) {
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
