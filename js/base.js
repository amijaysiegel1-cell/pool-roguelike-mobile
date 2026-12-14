// Shared scene plumbing: scrolling lists, headers, tabs and the stadium backdrop.
import { View, buildGround, buildStands, drawGround, drawStands, getSprite, drawHelmet } from './render.js';
import { drawText, drawOutlined, textWidth } from './font.js';
import { button, hit, panel, COL, inside } from './ui.js';
import { clamp, shade } from './util.js';
import { BASE_TEAMS, identity, pname } from './data.js';

export class Base {
  constructor(g) { this.g = g; this.t = 0; this.scroll = {}; this.areas = {}; this.drag = null; this.toast = null; }
  update(dt) { this.t += dt; if (this.toast) { this.toast.t -= dt; if (this.toast.t <= 0) this.toast = null; } }
  say(text, color = COL.gold, t = 2) { this.toast = { text, color, t }; }
  pointerDown(x, y) {
    for (const k in this.areas) {
      const a = this.areas[k];
      if (a.max > 0 && inside(a.x, a.y, a.w, a.h, x, y)) { this.drag = { k, y, s: this.scroll[k] || 0 }; return; }
    }
  }
  pointerMove(x, y) {
    if (!this.drag) return;
    const a = this.areas[this.drag.k];
    this.scroll[this.drag.k] = clamp(this.drag.s - (y - this.drag.y), 0, a.max);
  }
  pointerUp() { this.drag = null; }
  wheel(dy, x, y) {
    for (const k in this.areas) {
      const a = this.areas[k];
      if (inside(a.x, a.y, a.w, a.h, x, y)) this.scroll[k] = clamp((this.scroll[k] || 0) + dy * 0.4, 0, a.max);
    }
  }
  btn(ctx, x, y, w, h, label, opt) { return button(this.g, ctx, x, y, w, h, label, opt); }

  header(ctx, title, back = true, right = null) {
    const W = this.g.W;
    ctx.fillStyle = '#0b0916'; ctx.fillRect(0, 0, W, 21);
    ctx.fillStyle = COL.gold; ctx.fillRect(0, 21, W, 1);
    drawText(ctx, title, back ? 50 : 6, 7, '#ffffff', 1);
    if (right) drawText(ctx, right, W - 6, 7, COL.gold, 1, 'right');
    return back && this.btn(ctx, 3, 3, 42, 15, '< BACK', { color: COL.panel2 });
  }

  tabs(ctx, names, cur, x, y, w, h = 15) {
    const n = names.length, tw = Math.floor((w - (n - 1) * 2) / n);
    let out = cur;
    names.forEach((nm, i) => {
      if (this.btn(ctx, x + i * (tw + 2), y, tw, h, nm, { color: i === cur ? COL.gold : COL.panel2, active: i === cur })) out = i;
    });
    return out;
  }

  // Scrollable list. drawRow(i, x, y, w, h). Returns tapped row index or -1.
  list(ctx, key, x, y, w, h, n, rh, drawRow) {
    const max = Math.max(0, n * rh - h);
    this.areas[key] = { x, y, w, h, max };
    const s = (this.scroll[key] = clamp(this.scroll[key] || 0, 0, max));
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    let tapped = -1;
    const first = Math.max(0, Math.floor(s / rh)), last = Math.min(n - 1, Math.ceil((s + h) / rh));
    for (let i = first; i <= last; i++) {
      const ry = y + i * rh - s;
      drawRow(i, x, ry, w, rh);
      const t = this.g.input.tap;
      if (t && inside(x, Math.max(y, ry), w, Math.min(rh, y + h - ry), t.x, t.y) && hit(this.g, x, ry, w, rh)) tapped = i;
    }
    ctx.restore();
    if (max > 0) {
      const bh = Math.max(10, (h * h) / (n * rh));
      ctx.fillStyle = '#ffffff22'; ctx.fillRect(x + w - 2, y, 2, h);
      ctx.fillStyle = COL.gold; ctx.fillRect(x + w - 2, Math.round(y + (s / max) * (h - bh)), 2, Math.round(bh));
    }
    return tapped;
  }

  drawToast(ctx) {
    if (!this.toast) return;
    const W = this.g.W, H = this.g.H;
    const w = textWidth(this.toast.text) + 16;
    ctx.fillStyle = '#0b0916'; ctx.fillRect(Math.round(W / 2 - w / 2), H - 30, w, 16);
    ctx.fillStyle = this.toast.color; ctx.fillRect(Math.round(W / 2 - w / 2), H - 30, w, 1);
    drawText(ctx, this.toast.text, W / 2, H - 25, this.toast.color, 1, 'center');
  }
}

// A slowly panning stadium behind the menus.
let BD = null;
export function drawBackdrop(ctx, g, t, teams = null, dim = 0.55) {
  const W = g.W, H = g.H;
  if (!BD || BD.W !== W || BD.H !== H) {
    const a = teams?.[0] || identity(BASE_TEAMS[0]), b = teams?.[1] || identity(BASE_TEAMS[9]);
    BD = { W, H, view: new View(W, H), ground: buildGround(a, b), stands: [buildStands(a, b, 0, true), buildStands(a, b, 1, true)], a, b, runners: [] };
    for (let i = 0; i < 8; i++) BD.runners.push({ team: i % 2 ? b : a, x: 30 + Math.random() * 60, y: 6 + Math.random() * 42, v: 4 + Math.random() * 4, skin: i % 5, dir: i % 2 ? -1 : 1 });
  }
  const v = BD.view;
  const cam = 60 + Math.sin(t * 0.07) * 30;
  drawStands(ctx, v, BD.stands[Math.floor(t * 2) % 2], cam, true, t);
  drawGround(ctx, v, BD.ground, cam);
  ctx.fillStyle = 'rgba(10,12,48,0.25)'; ctx.fillRect(0, v.top, W, H - v.top);
  for (const r of BD.runners.sort((p, q) => p.y - q.y)) {
    r.x += r.dir * r.v / 60;
    if (r.x > 115) r.dir = -1; if (r.x < 5) r.dir = 1;
    const spr = getSprite(r.team, r.skin, Math.floor(t * 10 + r.y) % 4, r.dir, false, false);
    ctx.drawImage(spr, Math.round(v.sx(r.x, r.y, cam) - 7), Math.round(v.sy(r.y) - spr.height + 2));
  }
  ctx.fillStyle = `rgba(8,6,20,${dim})`; ctx.fillRect(0, 0, W, H);
}

export function teamTile(ctx, g, t, x, y, w, h, sel, sub = '') {
  panel(ctx, x, y, w, h, sel ? shade(t.c1, 0.9) : COL.panel, sel ? COL.gold : COL.edge);
  ctx.fillStyle = t.c1; ctx.fillRect(x + 1, y + 1, w - 2, 2);
  const top = h < 36 ? 4 : 5;
  drawHelmet(ctx, t, x + Math.round(w / 2 - 11), y + top, 1);
  drawText(ctx, t.abbr, x + w / 2, y + top + 18, sel ? '#ffffff' : COL.white, 1, 'center');
  if (sub && h >= 36) drawText(ctx, sub, x + w / 2, y + top + 27, COL.dim, 1, 'center');
}

// Positions for a 32-team grid: 8 columns (two divisions per row), 4 rows, a gap between conferences.
export function teamGrid(W, n, y0, th, cols = 8) {
  const gap = 2, divGap = 5, confGap = 4;
  const tw = Math.floor((W - 12 - gap * (cols - 2) - divGap) / cols);
  const x0 = Math.round((W - (cols * tw + gap * (cols - 2) + divGap)) / 2);
  const out = [];
  for (let i = 0; i < n; i++) {
    const c = i % cols, r = Math.floor(i / cols);
    out.push({ x: x0 + c * (tw + gap) + (c >= cols / 2 ? divGap - gap : 0), y: y0 + r * (th + gap) + (r >= 2 ? confGap : 0), w: tw, h: th });
  }
  const last = out[n - 1];
  return { cells: out, bottom: last ? last.y + th : y0 };
}

export function statLine(p, s) {
  if (!s) return '';
  const parts = [];
  if (s.pa) parts.push(`${s.pc || 0}/${s.pa} ${s.py || 0} YDS ${s.ptd || 0} TD${s.pint ? ' ' + s.pint + ' INT' : ''}`);
  if (s.ra) parts.push(`${s.ra} CAR ${s.ry || 0} YDS${s.rtd ? ' ' + s.rtd + ' TD' : ''}`);
  if (s.rec) parts.push(`${s.rec} REC ${s.rcy || 0} YDS${s.rctd ? ' ' + s.rctd + ' TD' : ''}`);
  if (s.tkl || s.sck || s.int) parts.push(`${s.tkl || 0} TKL${s.sck ? ' ' + s.sck + ' SCK' : ''}${s.int ? ' ' + s.int + ' INT' : ''}`);
  if (s.fga || s.xpa) parts.push(`FG ${s.fgm || 0}/${s.fga || 0} XP ${s.xpm || 0}/${s.xpa || 0}`);
  if (s.kry || s.pry) parts.push(`RET ${(s.kry || 0) + (s.pry || 0)} YDS`);
  return parts.join('  ');
}

// Best performers in a box score for one team.
export function topLines(team, box, n = 4) {
  const out = [];
  for (const p of team.roster) {
    const s = box[p.id];
    if (!s) continue;
    const v = (s.py || 0) / 20 + (s.ptd || 0) * 4 + (s.ry || 0) / 8 + (s.rtd || 0) * 6 + (s.rcy || 0) / 8 + (s.rctd || 0) * 6 + (s.tkl || 0) + (s.sck || 0) * 4 + (s.int || 0) * 5 + (s.fgm || 0) * 2 + ((s.kry || 0) + (s.pry || 0)) / 15;
    if (v > 0.5) out.push({ p, s, v });
  }
  return out.sort((a, b) => b.v - a.v).slice(0, n).map((o) => ({ name: o.p.pos + ' ' + pname(o.p), line: statLine(o.p, o.s) }));
}

export function bigTitle(ctx, W, y, t) {
  const bob = Math.round(Math.sin(t * 2) * 1.5);
  drawOutlined(ctx, 'PIXEL', W / 2, y + bob, COL.gold, '#0b0916', 4);
  drawOutlined(ctx, 'GRIDIRON', W / 2, y + 32 + bob, '#ffffff', '#0b0916', 4);
}
