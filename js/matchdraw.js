// Drawing and on-screen controls for the match (mixed into Match.prototype).
import { View, FW, FC, buildGround, drawGround, buildStands, drawStands, getSprite, drawHelmet, pxLine, pxCircle, makeCanvas } from './render.js';
import { drawText, drawOutlined, textWidth } from './font.js';
import { button, panel, fade, COL, inside } from './ui.js';
import { fmtClock, ordinal, clamp, shade, rnd } from './util.js';
import { pname } from './data.js';
import { fgProb, maxFG } from './league.js';

const OFF_CALLS_UI = [
  { id: 'dive', label: 'HB DIVE', kind: 'run', style: 'inside' },
  { id: 'toss', label: 'HB TOSS', kind: 'run', style: 'outside' },
  { id: 'quick', label: 'QUICK PASS', kind: 'pass', concept: 'quick' },
  { id: 'deep', label: 'DEEP SHOT', kind: 'pass', concept: 'deep' },
  { id: 'pa', label: 'PLAY ACTION', kind: 'pass', concept: 'pa' },
  { id: 'screen', label: 'HB SCREEN', kind: 'pass', concept: 'screen' },
];
const DEF_UI = [
  { id: 'runstop', label: 'RUN STOP' }, { id: 'zone', label: 'ZONE' }, { id: 'man', label: 'MAN' },
  { id: 'blitz', label: 'BLITZ' }, { id: 'prevent', label: 'PREVENT' },
];

export const drawMethods = {
  initGraphics() {
    const left = this.T.user, right = this.T.opp;
    this.groundTex = buildGround(left, right, { snow: this.weather === 'snow' });
    this.standsTex = [buildStands(left, right, 0, this.night), buildStands(left, right, 1, this.night)];
    this.flakes = [];
    for (let i = 0; i < 120; i++) this.flakes.push({ x: Math.random(), y: Math.random(), s: rnd(0.6, 1.4) });
    this.bench = [];
    for (let i = 0; i < 7; i++) this.bench.push({ tk: 'user', x: 37 + i * 2.6 + rnd(-0.5, 0.5), y: FW + 5.6 + rnd(-0.3, 0.6), skin: (i * 3) % 5, face: Math.random() < 0.5 ? 1 : -1, ph: Math.random() * 6 });
    for (let i = 0; i < 7; i++) this.bench.push({ tk: 'opp', x: 67 + i * 2.6 + rnd(-0.5, 0.5), y: FW + 5.6 + rnd(-0.3, 0.6), skin: (i * 2 + 1) % 5, face: Math.random() < 0.5 ? 1 : -1, ph: Math.random() * 6 });
  },

  ensureView() {
    const W = this.g.W, H = this.g.H;
    if (!this.view || this.view.W !== W || this.view.H !== H) this.view = new View(W, H);
    return this.view;
  },

  toScreen(e, z = 0) {
    const v = this.ensureView();
    const rx = this.rx(e.x);
    return { x: v.sx(rx, e.y, this.cam.x, z), y: v.sy(e.y, z) };
  },

  updateCamera(dt) {
    const v = this.ensureView();
    let tx = this.cam.target ?? this.cam.x;
    const b = this.ball;
    const dirReal = (e) => (this.rx(e.x + 1) > this.rx(e.x) ? 1 : -1) * (e.side === 'O' ? 1 : -1);
    if (this.state === 'live') {
      if (this.carrier) tx = this.rx(this.carrier.x) + dirReal(this.carrier) * 7;
      else if (b.state === 'air') tx = this.rx(b.x) + (this.rx(b.tx) - this.rx(b.x)) * 0.3;
      else if (b.state === 'kick') tx = this.rx(b.landed ? b.x : b.x + (b.lx - b.x) * 0.3);
      else if (this.O.QB) tx = this.rx(this.O.QB.x) + (this.flip ? -10 : 10);
    } else if (this.state === 'fgfly') {
      tx = this.rx(Math.min(b.x, 116)) + (this.flip ? 4 : -4);
    }
    const [lo, hi] = v.camRange();
    tx = clamp(tx, lo, hi);
    this.cam.x += (tx - this.cam.x) * Math.min(1, dt * 3.2);
    this.cam.x = clamp(this.cam.x, lo, hi);
  },

  // ------------------------------------------------------------------ main draw
  draw(ctx) {
    const g = this.g, W = g.W, H = g.H, v = this.ensureView();
    this.uiRects = [];
    const shake = this.cam.shake > 0 ? Math.round(rnd(-1, 1) * this.cam.shake) : 0;
    ctx.save();
    ctx.translate(0, shake);
    drawStands(ctx, v, this.standsTex[this.cheering() ? Math.floor(this.t * 6) % 2 : 0], this.cam.x, this.night, this.t);
    drawGround(ctx, v, this.groundTex, this.cam.x);
    if (this.night) { ctx.fillStyle = 'rgba(10,12,48,0.22)'; ctx.fillRect(0, v.top, W, H - v.top); }
    if (this.weather === 'rain') { ctx.fillStyle = 'rgba(30,40,70,0.16)'; ctx.fillRect(0, 0, W, H); }
    this.drawLines(ctx);
    this.drawPostsAt(ctx, 0, false);
    this.drawBench(ctx);
    this.drawEntities(ctx);
    this.drawPostsAt(ctx, 120, true);
    this.drawPops(ctx);
    ctx.restore();
    this.drawWeather(ctx);
    this.drawFx(ctx);
    this.drawHUD(ctx);
    this.drawStateUI(ctx);
    this.drawBanner(ctx);
    if (this.paused) this.drawPause(ctx);
    else this.pauseButton(ctx);
  },

  cheering() { return this.banner && this.banner.t < 2.5; },

  btn(ctx, x, y, w, h, label, opt) {
    this.uiRects.push([x, y, w, h]);
    return button(this.g, ctx, x, y, w, h, label, opt);
  },
  uiHit(x, y) { return (this.uiRects || []).some(([a, b, w, h]) => inside(a, b, w, h, x, y)); },

  groundLine(ctx, xr, color, w = 2) {
    const v = this.view;
    for (let i = 0; i < w; i++) pxLine(ctx, v.sx(xr, 0, this.cam.x) + i, v.sy(0), v.sx(xr, FW, this.cam.x) + i, v.sy(FW), color);
  },

  drawLines(ctx) {
    if (this.kind !== 'scrimmage' && this.kind !== 'twopt') return;
    if (!['call', 'presnap', 'live', 'dead', 'aiwait'].includes(this.state) || this.los == null) return;
    this.groundLine(ctx, this.rx(this.los), '#4aa3ff', 2);
    const fd = this.los + this.togo;
    if (fd < 110 && this.kind !== 'twopt') this.groundLine(ctx, this.rx(fd), '#ffd23f', 2);
  },

  drawPostsAt(ctx, xr, near) {
    const v = this.view;
    const sx = (y, z) => v.sx(xr, y, this.cam.x, z), sy = (y, z) => v.sy(y, z);
    const col = '#ffd23f', dark = '#b88a12';
    const x0 = sx(FC, 0);
    if (x0 < -40 || x0 > v.W + 40) return;
    // base pole
    ctx.fillStyle = dark; ctx.fillRect(Math.round(x0) - 1, Math.round(sy(FC, 3.3)), 3, Math.round(sy(FC, 0) - sy(FC, 3.3)));
    ctx.fillStyle = col; ctx.fillRect(Math.round(x0), Math.round(sy(FC, 3.3)), 1, Math.round(sy(FC, 0) - sy(FC, 3.3)));
    const a = { x: sx(FC - 3.1, 3.3), y: sy(FC - 3.1, 3.3) }, b = { x: sx(FC + 3.1, 3.3), y: sy(FC + 3.1, 3.3) };
    pxLine(ctx, a.x, a.y, b.x, b.y, col); pxLine(ctx, a.x + 1, a.y, b.x + 1, b.y, col);
    for (const yy of [FC - 3.1, FC + 3.1]) {
      const p0 = { x: sx(yy, 3.3), y: sy(yy, 3.3) }, p1 = { x: sx(yy, 10), y: sy(yy, 10) };
      pxLine(ctx, p0.x, p0.y, p1.x, p1.y, col); pxLine(ctx, p0.x + 1, p0.y, p1.x + 1, p1.y, dark);
    }
    void near;
  },

  drawBench(ctx) {
    const v = this.view;
    for (const b of this.bench) {
      const sx = v.sx(b.x, b.y, this.cam.x), sy = v.sy(b.y);
      if (sx < -20 || sx > v.W + 20) continue;
      const jump = this.cheering() && ((this.banner.color === '#ffd23f') === (b.tk === 'user')) ? Math.abs(Math.sin(this.t * 9 + b.ph)) * 3 : 0;
      const spr = getSprite(this.T[b.tk], b.skin, 'stand', b.face, false, false);
      ctx.drawImage(spr, Math.round(sx - spr.width / 2), Math.round(sy - spr.height + 2 - jump));
    }
  },

  entPose(e) {
    if (e.pose) return e.pose;
    if (e.lunge > 0) return e.jump > 0 ? 'celebrate' : 'dive';
    if (e.diveT > 0) return 'dive';
    if (e.eng) return e.side === 'O' ? 'block' : 'tackle';
    if (e.moving) return Math.floor(e.anim) % 4;
    return 'stand';
  },

  drawEntities(ctx) {
    const v = this.view;
    const list = this.players.slice().sort((a, b) => a.y - b.y);
    const b = this.ball;
    // shadows first
    for (const e of list) {
      const s = this.toScreen(e);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(Math.round(s.x - 4), Math.round(s.y), 9, 2);
    }
    // ball shadow / landing marker
    if (b.state === 'air' || b.state === 'kick' || b.state === 'fg' || b.state === 'loose' || b.state === 'snap') {
      const s = this.toScreen(b);
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(Math.round(s.x - 2), Math.round(s.y), 4, 1);
      if (this.S.landing && (b.state === 'air' || (b.state === 'kick' && !b.landed))) {
        const tx = b.state === 'air' ? b.tx : b.lx, ty = b.state === 'air' ? b.ty : b.ly;
        const t = this.toScreen({ x: tx, y: ty });
        const c = b.state === 'air' && !this.userOnO ? '#ff6b5e' : '#ffd23f';
        pxCircle(ctx, t.x, t.y, 4, c, 2);
      }
    }
    // route preview before the snap
    if (this.state === 'presnap' && this.userOnO && this.S.routes && this.play?.kind === 'pass') {
      for (const k of ['WR1', 'WR2', 'X', 'RB']) {
        const e = this.O[k];
        if (!e?.wp?.length) continue;
        let p0 = this.toScreen(e);
        for (const w of e.wp) {
          const p1 = this.toScreen(w);
          this.dotted(ctx, p0.x, p0.y - 1, p1.x, p1.y - 1, '#ffffffdd');
          p0 = p1;
        }
        ctx.fillStyle = '#ffd23f'; ctx.fillRect(Math.round(p0.x) - 2, Math.round(p0.y) - 3, 4, 4);
      }
    }
    if (this.play?.kind === 'run' && this.state === 'presnap' && this.userOnO && this.S.routes) {
      const h = { x: this.los + 1, y: this.ballY + (this.play.style === 'inside' ? 1.6 : 9) * this.play.dir };
      const p0 = this.toScreen(this.O.RB), p1 = this.toScreen(h);
      this.dotted(ctx, p0.x, p0.y - 1, p1.x, p1.y - 1, '#ffd23faa');
    }
    let ballDrawn = b.state === 'held' || b.state === 'none';
    for (const e of list) {
      // draw the ball in flight at its depth
      if (!ballDrawn && b.y < e.y) { this.drawBall(ctx); ballDrawn = true; }
      const s = this.toScreen(e);
      const face = this.flip ? -e.face : e.face;
      const holding = b.state === 'held' && b.holder === e;
      const spr = e.down ? getSprite(this.T[e.tk], e.pl.skin ?? 1, e.dove ? 'dive' : 'stand', face, false, !e.dove) : getSprite(this.T[e.tk], e.pl.skin ?? 1, this.entPose(e), face, holding, false);
      const dx = Math.round(s.x - spr.width / 2), dy = Math.round(s.y - spr.height + 2);
      ctx.drawImage(spr, dx, dy);
      if (holding && e.down) { ctx.fillStyle = '#8a4b1f'; ctx.fillRect(Math.round(s.x) + 2, Math.round(s.y) - 3, 3, 2); }
      // markers
      if (e === this.uc) {
        ctx.fillStyle = '#ffd23f';
        const ty = dy - 5;
        ctx.fillRect(Math.round(s.x) - 2, ty, 5, 1); ctx.fillRect(Math.round(s.x) - 1, ty + 1, 3, 1); ctx.fillRect(Math.round(s.x), ty + 2, 1, 1);
        pxCircle(ctx, s.x, s.y, 5, '#ffd23f', 2);
      } else if (holding && e.tk === 'user' && this.state === 'live') {
        ctx.fillStyle = '#ffffff';
        const ty = dy - 5;
        ctx.fillRect(Math.round(s.x) - 2, ty, 5, 1); ctx.fillRect(Math.round(s.x) - 1, ty + 1, 3, 1); ctx.fillRect(Math.round(s.x), ty + 2, 1, 1);
      }
      if (this.S.names && (e === this.uc || (holding && this.state === 'live' && this.phase === 'run'))) {
        drawText(ctx, pname(e.pl), Math.round(s.x), dy - 12, '#ffffff', 1, 'center', '#000000');
      }
    }
    if (!ballDrawn) this.drawBall(ctx);
    // particles
    for (const p of this.parts) {
      const x = v.sx(p.x, p.y, this.cam.x), y = v.sy(p.y, p.z);
      ctx.fillStyle = p.col; ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
    }
  },

  dotted(ctx, x0, y0, x1, y1, col) {
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 3));
    ctx.fillStyle = col;
    for (let i = 0; i <= n; i += 1) { if (i % 3 === 2) continue; const u = i / n; ctx.fillRect(Math.round(x0 + (x1 - x0) * u), Math.round(y0 + (y1 - y0) * u), 2, 1); }
  },

  drawBall(ctx) {
    const b = this.ball;
    if (b.state === 'held' || b.state === 'none') return;
    const s = this.toScreen(b, b.z || 0);
    const x = Math.round(s.x), y = Math.round(s.y);
    ctx.fillStyle = '#1a1212'; ctx.fillRect(x - 3, y - 2, 6, 4);
    ctx.fillStyle = '#8a4b1f'; ctx.fillRect(x - 2, y - 1, 4, 2);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(x - 1, y - 1, 2, 1);
  },

  drawPops(ctx) {
    const v = this.view;
    for (const p of this.pops) {
      const x = v.sx(p.x, p.y, this.cam.x), y = v.sy(p.y) - 26 - p.t * 14 - (p.row || 0) * 9;
      drawOutlined(ctx, p.text, Math.round(x), Math.round(y), p.color, '#000000', 1);
    }
  },

  drawWeather(ctx) {
    const W = this.g.W, H = this.g.H;
    if (this.weather === 'rain') {
      ctx.fillStyle = 'rgba(190,210,255,0.55)';
      for (const f of this.flakes) {
        const y = ((f.y + this.t * 1.6 * f.s) % 1) * H, x = ((f.x - this.t * 0.25) % 1 + 1) % 1 * W;
        ctx.fillRect(Math.round(x), Math.round(y), 1, 4);
      }
    } else if (this.weather === 'snow') {
      ctx.fillStyle = '#ffffff';
      for (const f of this.flakes) {
        const y = ((f.y + this.t * 0.18 * f.s) % 1) * H, x = (((f.x + Math.sin(this.t + f.y * 9) * 0.01) % 1) + 1) % 1 * W;
        ctx.fillRect(Math.round(x), Math.round(y), f.s > 1 ? 2 : 1, f.s > 1 ? 2 : 1);
      }
    }
  },

  drawFx(ctx) {
    const dt = 1 / 60;
    for (const f of this.fx) { f.y += f.vy * dt; f.x += f.vx * dt; f.life -= dt; ctx.fillStyle = f.col; ctx.fillRect(Math.round(f.x), Math.round(f.y), 2, 2); }
    this.fx = this.fx.filter((f) => f.life > 0);
  },

  // ------------------------------------------------------------------ HUD
  drawHUD(ctx) {
    const W = this.g.W;
    const U = this.T.user, O = this.T.opp;
    // bold pixel text: drawn twice, one pixel apart
    const bold = (txt, x, y, col, sc = 1, al = 'left') => { drawText(ctx, txt, x + 1, y + 1, '#000000', sc, al); drawText(ctx, txt, x, y, col, sc, al); drawText(ctx, txt, x + 1, y, col, sc, al); };
    const h = 22, w = Math.min(W - 36, 300), x = Math.round((W - w) / 2) - 10, y = 2;
    ctx.fillStyle = '#000000'; ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = '#16142a'; ctx.fillRect(x, y, w, h);
    const tw = 70, sw = 26;
    const team = (t, sx, score, right, tk) => {
      ctx.fillStyle = t.c1; ctx.fillRect(sx, y, tw, h);
      ctx.fillStyle = t.c2; ctx.fillRect(sx, y + h - 3, tw, 3);
      drawHelmet(ctx, t, right ? sx + tw - 22 : sx + 1, y + 2, 1, right ? -1 : 1);
      bold(t.abbr, right ? sx + tw - 26 : sx + 24, y + 4, t.c2 === t.c1 ? '#ffffff' : t.c2, 1, right ? 'right' : 'left');
      const poss = this.poss === tk && (this.kind === 'scrimmage' || this.kind === 'twopt') && this.state !== 'over';
      if (poss) { ctx.fillStyle = '#ffd23f'; ctx.fillRect(right ? sx + tw - 30 : sx + 24, y + 13, 5, 3); }
      for (let i = 0; i < 3; i++) { ctx.fillStyle = i < this.timeouts[tk] ? '#ffffff' : '#00000066'; ctx.fillRect(right ? sx + tw - 40 - i * 5 : sx + 32 + i * 5, y + 14, 4, 2); }
      // score box
      const bx = right ? sx - sw : sx + tw;
      ctx.fillStyle = '#0b0916'; ctx.fillRect(bx, y, sw, h);
      bold(String(score), bx + sw / 2, y + 4, '#ffffff', 2, 'center');
    };
    team(U, x, this.score.user, false, 'user');
    team(O, x + w - tw, this.score.opp, true, 'opp');
    const mid = x + w / 2;
    const qtxt = this.mode === 'practice' ? 'PRACTICE' : this.mode === 'fg' ? 'KICKS' : this.q > 4 ? 'OT' : ordinal(this.q);
    let clk = this.clock - (this.state === 'call' || this.state === 'presnap' ? this.pendingRunoff || 0 : 0);
    bold(qtxt, mid, y + 3, '#ffd23f', 1, 'center');
    bold(this.mode === 'practice' || this.mode === 'fg' ? '--' : fmtClock(Math.max(0, clk)), mid, y + 12, '#ffffff', 1, 'center');
    // down & distance tag
    if ((this.kind === 'scrimmage' || this.kind === 'twopt') && this.los != null && ['call', 'presnap', 'live', 'dead', 'aiwait'].includes(this.state)) {
      const goal = this.los + this.togo >= 110;
      const dd = this.kind === 'twopt' ? 'TWO-POINT TRY' : `${ordinal(this.down)} & ${goal ? 'GOAL' : Math.max(1, Math.round(this.togo))}`;
      const txt = dd + '  ' + this.yardText(this.los);
      const tw2 = textWidth(txt) + 8;
      ctx.fillStyle = '#000000'; ctx.fillRect(Math.round(mid - tw2 / 2) - 1, y + h + 1, tw2 + 3, 12);
      ctx.fillStyle = '#d4312e'; ctx.fillRect(Math.round(mid - tw2 / 2), y + h + 2, tw2 + 1, 10);
      bold(txt, mid, y + h + 3, '#ffffff', 1, 'center');
    }
    if (this.mode === 'fg' && this.fgc) {
      const txt = `MADE ${this.fgc.made}   MISSES ${this.fgc.miss}/3`;
      drawText(ctx, txt, mid, y + h + 3, '#ffffff', 1, 'center', '#000000');
    }
  },

  pauseButton(ctx) {
    const W = this.g.W;
    if (this.state === 'over') return;
    if (this.btn(ctx, W - 24, 3, 20, 17, '', { color: COL.panel2, icon: (c, cx, cy) => { c.fillStyle = '#fff'; c.fillRect(cx - 4, cy - 4, 3, 8); c.fillRect(cx + 1, cy - 4, 3, 8); } })) this.paused = true;
  },

  // ------------------------------------------------------------------ state-specific UI
  drawStateUI(ctx) {
    if (this.paused) return;
    const g = this.g, W = g.W, H = g.H;
    const st = this.state;
    if (st === 'call') return this.userOnO ? this.drawOffCall(ctx) : this.drawDefCall(ctx);
    if (st === 'presnap') {
      if (this.userOnO) {
        this.bottomShade(ctx, 38);
        const pulse = Math.floor(this.t * 3) % 2;
        drawOutlined(ctx, 'TAP TO HIKE', W / 2, H - 20, pulse ? '#ffffff' : '#ffd23f', '#000000', 2);
        if (this.S.hints && this.play?.kind === 'pass') drawText(ctx, 'THEN DRAG BACK AND RELEASE TO THROW', W / 2, H - 30, '#ffffff', 1, 'center', '#000000');
        if (this.S.hints && this.play?.kind === 'run') drawText(ctx, 'SWIPE UP/DOWN TO STEER, FLICK TO JUKE, TAP TO DIVE', W / 2, H - 30, '#ffffff', 1, 'center', '#000000');
        if (g.input.tap && !this.uiHit(g.input.tap.x, g.input.tap.y)) { g.input.tap = null; this.snap(); }
      } else if (this.S.hints) {
        drawText(ctx, 'TAP A DEFENDER TO CONTROL HIM', W / 2, H - 22, '#ffffff', 1, 'center', '#000000');
        drawText(ctx, 'DRAG TO MOVE  -  TAP TO DIVE / JUMP', W / 2, H - 12, '#ffd23f', 1, 'center', '#000000');
      }
      return;
    }
    if (st === 'live') {
      if (this.aim && this.userOnO) this.drawAim(ctx);
      if (this.joy) this.drawJoy(ctx);
      if (!this.userOnO || (this.kind !== 'scrimmage' && this.poss === 'opp')) {
        if (this.uc && this.btn(ctx, this.S.lefty ? W - 56 : 4, H - 22, 52, 18, 'SWITCH', { color: COL.blue })) this.switchDefender();
      }
      if (this.kind === 'punt' && this.poss === 'user' && this.ball.state === 'kick' && !this.ball.landed && !this.fair) {
        if (this.btn(ctx, W / 2 - 40, H - 24, 80, 20, 'FAIR CATCH', { color: COL.blue })) { this.fair = true; this.pop('FAIR CATCH', this.returner.x, this.returner.y); }
      }
      if (this.carrier?.tk === 'user' && this.kind !== 'scrimmage' && this.carrier.x <= 10 && this.S.hints) drawOutlined(ctx, 'TAP TO TAKE A KNEE', W / 2, H - 16, '#ffd23f', '#000000', 1);
      if (this.S.hints && this.userOnO && this.phase === 'pocket' && this.ball.holder === this.O.QB && this.playT < 3 && !this.aim) drawText(ctx, 'DRAG BACK TO AIM - TAP TO SCRAMBLE', W / 2, H - 12, '#ffffff', 1, 'center', '#000000');
      return;
    }
    if (st === 'kickaim') return this.drawKickAim(ctx);
    if (st === 'patchoice') return this.drawPAT(ctx);
    if (st === 'sim') return this.drawSim(ctx);
    if (st === 'over') return this.drawOver(ctx);
  },

  cardIcon(ctx, id, x, y, w, h) {
    const cx = x + w / 2, cy = y + 7;
    ctx.fillStyle = '#ffffff';
    const o = (px, py) => { ctx.fillRect(px - 1, py - 1, 3, 3); };
    const line = (a, b, c, d) => pxLine(ctx, a, b, c, d, '#ffffff');
    o(cx - 8, cy); o(cx, cy - 4); o(cx, cy + 4);
    if (id === 'dive') { line(cx - 8, cy, cx + 8, cy); line(cx + 8, cy, cx + 6, cy - 2); line(cx + 8, cy, cx + 6, cy + 2); }
    else if (id === 'toss') { line(cx - 8, cy, cx - 4, cy + 5); line(cx - 4, cy + 5, cx + 9, cy + 5); line(cx + 9, cy + 5, cx + 7, cy + 3); }
    else if (id === 'quick') { line(cx, cy - 4, cx + 5, cy - 4); line(cx + 5, cy - 4, cx + 7, cy - 1); line(cx, cy + 4, cx + 4, cy + 4); line(cx + 4, cy + 4, cx + 4, cy + 6); }
    else if (id === 'deep') { line(cx, cy - 4, cx + 12, cy - 4); line(cx, cy + 4, cx + 9, cy + 4); line(cx + 9, cy + 4, cx + 12, cy + 1); }
    else if (id === 'pa') { line(cx - 8, cy, cx - 3, cy); line(cx, cy - 4, cx + 11, cy - 6); line(cx, cy + 4, cx + 6, cy + 4); }
    else if (id === 'screen') { line(cx - 8, cy, cx - 10, cy + 6); line(cx, cy - 4, cx + 12, cy - 4); line(cx, cy + 4, cx + 12, cy + 4); }
  },

  drawOffCall(ctx) {
    const g = this.g, W = g.W, H = g.H;
    if (this.expiring) return this.drawExpiring(ctx);
    const ph = 60, py = H - ph;
    ctx.fillStyle = '#0b0916d9'; ctx.fillRect(0, py, W, ph);
    ctx.fillStyle = COL.gold; ctx.fillRect(0, py, W, 1);
    const n = 6, gap = 4, cw = Math.min(76, Math.floor((W - 8 - gap * (n - 1)) / n)), tot = n * cw + (n - 1) * gap;
    const x0 = Math.round((W - tot) / 2);
    drawText(ctx, 'CALL A PLAY', x0, py + 3, COL.gold, 1);
    const isTwo = this.kind === 'twopt';
    OFF_CALLS_UI.forEach((c, i) => {
      const x = x0 + i * (cw + gap), y = py + 12;
      if (this.btn(ctx, x, y, cw, 26, '', { color: c.kind === 'run' ? '#2f7d3a' : '#2d5ec4', icon: (cc) => { this.cardIcon(cc, c.id, x, y, cw, 26); const SHORT = { dive: 'DIVE', toss: 'TOSS', quick: 'QUICK', deep: 'DEEP', pa: 'PLAY ACT', screen: 'SCREEN' }; const lbl = textWidth(c.label) + 4 <= cw ? c.label : SHORT[c.id] || c.label; drawText(cc, lbl, x + cw / 2, y + 16, '#ffffff', 1, 'center'); } })) this.callPlay(c);
    });
    // specials
    const y2 = py + 42, bw = 70;
    let bx = x0;
    if (!isTwo) {
      const U = this.LU.user;
      const dist = 110 - this.los + 17;
      const k = U.K[0];
      const fp = fgProb(dist, k.r.kpw + this.boost.user.st, k.r.kac + this.boost.user.st);
      if (this.btn(ctx, bx, y2, bw, 16, 'PUNT', { color: '#6b5d8f' })) this.userSpecial('punt');
      bx += bw + 4;
      if (this.btn(ctx, bx, y2, bw + 14, 16, 'FG ' + dist + ' YDS', { color: '#6b5d8f', disabled: dist > maxFG(k.r.kpw) + 10 })) this.userSpecial('fg');
      bx += bw + 18;
      if (this.btn(ctx, bx, y2, bw - 10, 16, 'KNEEL', { color: '#6b5d8f' })) this.userSpecial('kneel');
      bx += bw - 6;
      void fp;
    }
    if (this.mode !== 'practice' && this.btn(ctx, bx, y2, bw + 6, 16, 'TIMEOUT ' + this.timeouts.user, { color: '#8f3d3d', disabled: this.timeouts.user <= 0 || !(this.pendingRunoff > 0) })) this.userSpecial('timeout');
  },

  drawDefCall(ctx) {
    const g = this.g, W = g.W, H = g.H;
    if (this.expiring) return this.drawExpiring(ctx);
    const ph = 60, py = H - ph;
    ctx.fillStyle = '#0b0916d9'; ctx.fillRect(0, py, W, ph);
    ctx.fillStyle = '#ff6b5e'; ctx.fillRect(0, py, W, 1);
    const n = 5, gap = 4, cw = Math.min(84, Math.floor((W - 8 - gap * (n - 1)) / n)), tot = n * cw + (n - 1) * gap;
    const x0 = Math.round((W - tot) / 2);
    drawText(ctx, 'DEFENSIVE CALL', x0, py + 3, '#ff6b5e', 1);
    drawText(ctx, this.T.opp.abbr + ' BALL', x0 + tot, py + 3, '#ffffff', 1, 'right');
    const sub = { runstop: 'STACK THE BOX', zone: 'SAFE COVERAGE', man: 'TIGHT COVERAGE', blitz: 'SEND 5 RUSHERS', prevent: 'NO BIG PLAYS' };
    DEF_UI.forEach((c, i) => {
      const x = x0 + i * (cw + gap), y = py + 12;
      const fit = (l, sh) => (textWidth(l) + 4 <= cw ? l : sh);
      const shortL = { runstop: 'RUN STOP', zone: 'ZONE', man: 'MAN', blitz: 'BLITZ', prevent: 'PREVENT' }, shortS = { runstop: 'STACK BOX', zone: 'SAFE', man: 'TIGHT', blitz: '5 RUSH', prevent: 'NO BIG' };
      if (this.btn(ctx, x, y, cw, 26, fit(c.label, shortL[c.id] || c.label) + '\n' + fit(sub[c.id], shortS[c.id] || ''), { color: c.id === 'blitz' ? '#b8432f' : '#3d3a6b' })) this.callDefense(c.id);
    });
    if (this.mode !== 'practice' && this.btn(ctx, x0, py + 42, 86, 16, 'TIMEOUT ' + this.timeouts.user, { color: '#8f3d3d', disabled: this.timeouts.user <= 0 || !(this.pendingRunoff > 0) })) this.userSpecial('timeout');
    if (this.S.defense === 'sim' && false) {}
  },

  drawExpiring(ctx) {
    const W = this.g.W, H = this.g.H;
    const w = 220, h = 56, x = (W - w) / 2, y = H - h - 6;
    panel(ctx, x, y, w, h);
    drawText(ctx, 'THE CLOCK WILL RUN OUT', W / 2, y + 6, COL.gold, 1, 'center');
    if (this.btn(ctx, x + 8, y + 22, 98, 24, 'TIMEOUT (' + this.timeouts.user + ')', { color: COL.blue })) { this.callTimeout('user'); this.expiring = false; }
    if (this.btn(ctx, x + w - 106, y + 22, 98, 24, 'LET IT RUN', { color: '#8f3d3d' })) { this.expiring = false; this.applyRunoff(); }
  },

  drawAim(ctx) {
    const a = this.aim, qb = this.O.QB;
    if (!qb) return;
    const t = this.aimTarget(a);
    const v = this.view;
    const s0 = this.toScreen(qb, 2), s1 = this.toScreen(t);
    const n = 16;
    for (let i = 1; i < n; i++) {
      const u = i / n;
      const wx = qb.x + (t.x - qb.x) * u, wy = qb.y + (t.y - qb.y) * u;
      const z = 2 - u + 4 * (0.5 + t.d * 0.1) * u * (1 - u);
      const p = this.toScreen({ x: wx, y: wy }, z);
      ctx.fillStyle = i % 2 ? '#ffffff' : '#ffd23f';
      ctx.fillRect(Math.round(p.x), Math.round(p.y), 2, 2);
    }
    pxCircle(ctx, s1.x, s1.y, 6, '#ffd23f', 3);
    pxCircle(ctx, s1.x, s1.y, 3, '#ffffff', 1.5);
    // drag line
    pxLine(ctx, a.sx, a.sy, a.cx, a.cy, '#ffffff66');
    void s0; void v;
  },

  drawJoy(ctx) {
    const j = this.joy;
    pxCircle(ctx, j.ox, j.oy, 16, '#ffffff66');
    let dx = j.x - j.ox, dy = j.y - j.oy;
    const m = Math.hypot(dx, dy);
    if (m > 16) { dx *= 16 / m; dy *= 16 / m; }
    ctx.fillStyle = '#ffd23f99';
    ctx.fillRect(Math.round(j.ox + dx) - 3, Math.round(j.oy + dy) - 3, 7, 7);
  },

  drawKickAim(ctx) {
    const g = this.g, W = g.W, H = g.H;
    const kind = this.aimKind;
    this.bottomShade(ctx, 42);
    if (kind === 'fg') {
      const f = this.fg;
      const k = this.O.QB;
      drawOutlined(ctx, (f.type === 'xp' ? 'EXTRA POINT' : f.dist + ' YARD FIELD GOAL'), W / 2, H - 34, COL.gold, '#000000', 1);
      const wtxt = f.wind ? `WIND ${Math.abs(f.wind)} ${f.wind > 0 ? 'V' : '^'}` : 'NO WIND';
      drawText(ctx, wtxt, W / 2, H - 24, '#ffffff', 1, 'center', '#000000');
      if (!this.aim) drawText(ctx, 'DRAG BACK FROM ANYWHERE, AIM AND RELEASE', W / 2, H - 12, '#ffffff', 1, 'center', '#000000');
      if (this.aim) {
        const { ang, power } = this.fgParams(this.aim);
        const D = power * (40 + f.kpw * 0.25 + 9);
        const n = 14;
        for (let i = 1; i <= n; i++) {
          const s = (Math.min(D, f.dist + 4) * i) / n;
          const p = this.toScreen({ x: f.spot + s * Math.cos(ang), y: FC + s * Math.sin(ang) }, Math.max(0, 4 * (3 + D * 0.22) * (s / D) * (1 - s / D)));
          ctx.fillStyle = i % 2 ? '#ffffff' : '#ffd23f'; ctx.fillRect(Math.round(p.x), Math.round(p.y), 2, 2);
        }
        this.powerBar(ctx, power, D >= f.dist + 3 ? '#3fae5a' : '#e8554e');
      }
      void k;
      return;
    }
    const isKO = kind === 'kickoff';
    drawOutlined(ctx, isKO ? (this.onside ? 'ONSIDE KICK' : 'KICKOFF') : 'PUNT', W / 2, H - 34, COL.gold, '#000000', 1);
    if (!this.aim) drawText(ctx, 'DRAG BACK AND RELEASE TO KICK', W / 2, H - 22, '#ffffff', 1, 'center', '#000000');
    if (isKO && this.btn(ctx, this.S.lefty ? 4 : W - 74, H - 24, 70, 20, this.onside ? 'ONSIDE: ON' : 'ONSIDE', { color: this.onside ? '#b8432f' : COL.panel2 })) this.onside = !this.onside;
    if (this.aim) {
      const { power, ang, D } = this.bigKickParams(this.aim);
      const lx = this.kickX - Math.cos(ang) * D, ly = this.ball.y + Math.sin(ang) * D;
      const p = this.toScreen({ x: lx, y: ly });
      pxCircle(ctx, p.x, p.y, 6, '#ffd23f', 3);
      drawText(ctx, Math.round(D) + ' YDS', Math.round(p.x), Math.round(p.y) - 14, '#ffffff', 1, 'center', '#000000');
      this.powerBar(ctx, power, '#3fae5a');
    }
  },

  powerBar(ctx, power, col) {
    const W = this.g.W, H = this.g.H;
    const w = 90, x = W / 2 - w / 2, y = H - 10;
    ctx.fillStyle = '#0b0916'; ctx.fillRect(x - 1, y - 1, w + 2, 6);
    ctx.fillStyle = col; ctx.fillRect(x, y, Math.round(w * power), 4);
  },

  drawPAT(ctx) {
    const W = this.g.W, H = this.g.H;
    const w = 220, h = 52, x = (W - w) / 2, y = H - h - 6;
    panel(ctx, x, y, w, h);
    drawText(ctx, 'POINT AFTER TOUCHDOWN', W / 2, y + 5, COL.gold, 1, 'center');
    if (this.btn(ctx, x + 8, y + 18, 98, 26, 'KICK\nEXTRA POINT', { color: COL.green })) this.setupFG('xp');
    if (this.btn(ctx, x + w - 106, y + 18, 98, 26, 'GO FOR\nTWO', { color: '#b8432f' })) this.startTwoPoint('user');
  },

  drawSim(ctx) {
    const W = this.g.W, H = this.g.H, s = this.sim;
    const w = Math.min(300, W - 20), h = 76, x = (W - w) / 2, y = (H - h) / 2 + 10;
    panel(ctx, x, y, w, h);
    drawText(ctx, this.T.opp.abbr + ' ON OFFENSE', x + 6, y + 5, '#ff6b5e', 1);
    drawText(ctx, 'SIMULATED DRIVE', x + w - 6, y + 5, COL.dim, 1, 'right');
    // mini field
    const fx = x + 8, fw = w - 16, fy = y + 20;
    ctx.fillStyle = '#3f8a35'; ctx.fillRect(fx, fy, fw, 18);
    ctx.fillStyle = this.T.user.c1; ctx.fillRect(fx, fy, fw / 12, 18);
    ctx.fillStyle = this.T.opp.c1; ctx.fillRect(fx + fw - fw / 12, fy, fw / 12, 18);
    ctx.fillStyle = '#ffffff55';
    for (let i = 1; i < 12; i++) ctx.fillRect(Math.round(fx + (fw * i) / 12), fy, 1, 18);
    const u = clamp(s.t / s.dur, 0, 1);
    const fromR = 120 - s.from;
    const endE = s.r.res === 'td' ? 110 : s.r.res === 'punt' ? s.r.los : s.r.x;
    const toR = 120 - endE;
    const cur = fromR + (toR - fromR) * u;
    ctx.fillStyle = '#4aa3ff'; ctx.fillRect(Math.round(fx + (fromR / 120) * fw), fy, 1, 18);
    ctx.fillStyle = '#8a4b1f'; ctx.fillRect(Math.round(fx + (cur / 120) * fw) - 2, fy + 7, 4, 3);
    const plays = Math.min(s.r.plays, Math.ceil(u * s.r.plays));
    drawText(ctx, `${plays} PLAYS  ${Math.round(Math.abs(endE - s.from) * u)} YDS`, x + 6, fy + 24, '#ffffff', 1);
    if (u >= 1) {
      const label = { td: 'TOUCHDOWN', fg: 'FIELD GOAL', punt: 'PUNT', int: 'INTERCEPTED!', fumble: 'FUMBLE!', downs: 'STOPPED ON DOWNS', missfg: 'MISSED FIELD GOAL', safety: 'SAFETY', end: 'END OF HALF' }[s.r.res];
      drawText(ctx, label, x + w - 6, fy + 24, ['td', 'fg'].includes(s.r.res) ? '#ff6b5e' : COL.gold, 1, 'right');
    }
    if (this.btn(ctx, x + w - 60, y + h - 18, 54, 14, 'SKIP', { color: COL.panel2 })) s.t = Math.max(s.t, s.dur);
  },

  bottomShade(ctx, h) {
    const W = this.g.W, H = this.g.H;
    const gr = ctx.createLinearGradient(0, H - h, 0, H);
    gr.addColorStop(0, 'rgba(6,8,20,0)'); gr.addColorStop(0.35, 'rgba(6,8,20,0.62)'); gr.addColorStop(1, 'rgba(6,8,20,0.78)');
    ctx.fillStyle = gr; ctx.fillRect(0, H - h, W, h);
  },

  drawBanner(ctx) {
    const b = this.banner;
    if (!b || this.state === 'over') return;
    const W = this.g.W, H = this.g.H;
    const t = b.t, a = Math.min(1, t * 6, (b.dur - t) * 4);
    if (a <= 0) return;
    const y = Math.round(H * 0.4);
    const big = b.text.length <= 12 ? 3 : 2;
    const bh = big * 7 + (b.sub ? 14 : 8);
    const slide = Math.round((1 - Math.min(1, t * 5)) * W * 0.3);
    ctx.globalAlpha = a;
    ctx.fillStyle = '#0b0916'; ctx.fillRect(0, y - 4, W, bh + 8);
    ctx.fillStyle = b.color; ctx.fillRect(0, y - 4, W, 2); ctx.fillRect(0, y + bh + 2, W, 2);
    drawOutlined(ctx, b.text, W / 2 + slide, y, b.color, '#000000', big);
    if (b.sub) drawText(ctx, b.sub, W / 2 - slide, y + big * 7 + 4, '#ffffff', 1, 'center');
    ctx.globalAlpha = 1;
  },

  drawOver(ctx) {
    const g = this.g, W = g.W, H = g.H, r = this.result;
    if (this.stateT < 0.6) return;
    fade(ctx, W, H, 0.55);
    const w = Math.min(340, W - 16), h = Math.min(170, H - 16), x = (W - w) / 2, y = (H - h) / 2;
    panel(ctx, x, y, w, h);
    if (this.mode === 'fg') {
      drawOutlined(ctx, 'FIELD GOAL CHALLENGE', W / 2, y + 10, COL.gold, '#000', 2);
      drawText(ctx, 'KICKS MADE: ' + this.fgc.made, W / 2, y + 40, '#ffffff', 2, 'center');
      const longest = this.fgc.made ? this.fgc.list[this.fgc.made - 1] : 0;
      drawText(ctx, 'LONGEST: ' + longest + ' YDS', W / 2, y + 62, COL.dim, 1, 'center');
      if (this.btn(ctx, W / 2 - 50, y + h - 30, 100, 22, 'CONTINUE')) this.finish();
      return;
    }
    const title = r.won ? 'VICTORY!' : r.tie ? 'TIE GAME' : 'DEFEAT';
    drawOutlined(ctx, title, W / 2, y + 8, r.won ? COL.gold : r.tie ? '#ffffff' : '#ff6b5e', '#000', 2);
    drawText(ctx, 'FINAL' + (r.ot ? ' / OT' : ''), W / 2, y + 26, COL.dim, 1, 'center');
    drawHelmet(ctx, this.T.user, x + 20, y + 36, 2);
    drawHelmet(ctx, this.T.opp, x + w - 64, y + 36, 2, -1);
    drawText(ctx, String(r.us), x + w / 2 - 20, y + 42, '#ffffff', 3, 'right');
    drawText(ctx, '-', x + w / 2, y + 42, COL.dim, 3, 'center');
    drawText(ctx, String(r.them), x + w / 2 + 20, y + 42, '#ffffff', 3, 'left');
    // team stats
    const ts = this.ts;
    const rows = [['TOTAL YDS', ts.user.py + ts.user.ry, ts.opp.py + ts.opp.ry], ['PASS YDS', ts.user.py, ts.opp.py], ['RUSH YDS', ts.user.ry, ts.opp.ry], ['1ST DOWNS', ts.user.fd, ts.opp.fd], ['TURNOVERS', ts.user.to, ts.opp.to]];
    let yy = y + 76;
    for (const [l, a, b] of rows) {
      drawText(ctx, String(a), x + w / 2 - 50, yy, '#ffffff', 1, 'right');
      drawText(ctx, l, x + w / 2, yy, COL.dim, 1, 'center');
      drawText(ctx, String(b), x + w / 2 + 50, yy, '#ffffff', 1, 'left');
      yy += 10;
    }
    if (this.btn(ctx, W / 2 - 50, y + h - 28, 100, 22, 'CONTINUE')) this.finish();
  },

  drawPause(ctx) {
    const g = this.g, W = g.W, H = g.H;
    fade(ctx, W, H, 0.6);
    const w = 200, h = 140, x = (W - w) / 2, y = (H - h) / 2;
    panel(ctx, x, y, w, h);
    drawOutlined(ctx, 'PAUSED', W / 2, y + 8, COL.gold, '#000', 2);
    if (this.btn(ctx, x + 20, y + 30, w - 40, 20, 'RESUME')) this.paused = false;
    const hw = (w - 44) / 2;
    if (this.btn(ctx, x + 20, y + 54, hw, 20, this.g.settings.sound ? 'SOUND: ON' : 'SOUND: OFF', { color: COL.panel2 })) this.g.toggleSound();
    if (this.btn(ctx, x + 24 + hw, y + 54, hw, 20, this.g.isFullscreen?.() ? 'WINDOW' : 'FULL SCREEN', { color: COL.panel2, disabled: !this.g.canFullscreen })) this.g.toggleFullscreen();
    const canSim = this.mode === 'game' && this.state !== 'over';
    if (this.btn(ctx, x + 20, y + 78, w - 40, 20, 'SIM REST OF GAME', { color: COL.blue, disabled: !canSim })) this.simRest();
    if (this.btn(ctx, x + 20, y + 102, w - 40, 20, this.cfg.franchise ? 'FORFEIT (LOSS)' : 'QUIT', { color: '#8f3d3d' })) {
      if (this.cfg.franchise) { this.score.opp = Math.max(this.score.opp, this.score.user + 1); this.paused = false; this.gameOver(); }
      else this.cfg.onQuit?.();
    }
  },
};
