import { drawText } from './font.js';
import { shade } from './util.js';
import { sfx } from './audio.js';

export const COL = {
  bg: '#141127', panel: '#211c3d', panel2: '#2b2550', edge: '#0b0916',
  gold: '#f6b93b', red: '#e8554e', blue: '#3c6fd8', green: '#3fae5a', ink: '#1a1426', white: '#f4f1ea', dim: '#9b95b8',
};

export function inside(x, y, w, h, px, py) { return px >= x && px < x + w && py >= y && py < y + h; }

// Immediate-mode button: draws itself and returns true on the frame it is tapped.
export function button(g, ctx, x, y, w, h, label, opt = {}) {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  const inp = g.input;
  const dis = !!opt.disabled;
  const pressed = !dis && inp.down && inside(x, y, w, h, inp.x, inp.y) && inside(x, y, w, h, inp.pressX, inp.pressY);
  const base = dis ? '#4a4663' : opt.color || COL.gold;
  const tc = dis ? '#8c88a6' : opt.text || (opt.color && opt.color !== COL.gold ? COL.white : COL.ink);
  const oy = pressed ? 1 : 0;
  ctx.fillStyle = COL.edge; ctx.fillRect(x, y, w, h + 1);
  ctx.fillStyle = shade(base, 0.62); ctx.fillRect(x + 1, y + 1 + oy, w - 2, h - 1 - oy);
  ctx.fillStyle = opt.active ? shade(base, 1.18) : base; ctx.fillRect(x + 1, y + 1 + oy, w - 2, h - 3);
  ctx.fillStyle = shade(base, 1.35); ctx.fillRect(x + 2, y + 1 + oy, w - 4, 1);
  if (opt.icon) opt.icon(ctx, x + w / 2, y + h / 2 + oy);
  else {
    const lines = String(label).split('\n');
    const sc = opt.scale || 1;
    const lh = 9 * sc;
    let ty = y + oy + Math.round((h - 1 - lines.length * lh + 2 * sc) / 2) - 1;
    for (const ln of lines) { drawText(ctx, ln, x + w / 2, ty, tc, sc, 'center'); ty += lh; }
  }
  if (!dis && inp.tap && inside(x, y, w, h, inp.tap.x, inp.tap.y) && inside(x, y, w, h, inp.pressX, inp.pressY)) {
    inp.tap = null;
    sfx.click();
    return true;
  }
  return false;
}

// Tappable invisible region (rows in lists)
export function hit(g, x, y, w, h) {
  const t = g.input.tap;
  if (t && inside(x, y, w, h, t.x, t.y) && inside(x, y, w, h, g.input.pressX, g.input.pressY)) {
    g.input.tap = null; sfx.click(); return true;
  }
  return false;
}

export function panel(ctx, x, y, w, h, fill = COL.panel, edge = COL.edge) {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  ctx.fillStyle = edge; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = fill; ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
  ctx.fillStyle = shade(fill, 1.15); ctx.fillRect(x + 1, y + 1, w - 2, 1);
}

// 10-segment pixel rating bar
export function bar(ctx, x, y, val, max = 10, color = COL.gold, seg = 4) {
  for (let i = 0; i < max; i++) {
    ctx.fillStyle = i < val ? color : '#3a3460';
    ctx.fillRect(x + i * (seg + 1), y, seg, 4);
  }
  return max * (seg + 1);
}

export function fade(ctx, W, H, a = 0.6, col = '0,0,0') {
  ctx.fillStyle = `rgba(${col},${a})`;
  ctx.fillRect(0, 0, W, H);
}
