import { PX, PY, PZ, SKEW, FW, FC, FIELD_PH, WX0, FIELD_TOP_PAD, FIELD_BOT_PAD, CROWD_H, buildField, buildCrowd, getSprite, drawHelmet, pxLine, pxCircle } from './render.js';
import { drawText, drawOutlined, textWidth } from './font.js';
import { sfx, cheer } from './audio.js';
import { button, panel, fade, COL, inside } from './ui.js';
import { simDrive, quickScore, shortName } from './season.js';
import { rnd, clamp, gauss, pick, ordinal, fmtClock, shade } from './util.js';

const RUNOFF = 20;           // game seconds that run between plays when the clock keeps running
const ELIG = ['WR1', 'WR2', 'WR3', 'TE', 'RB'];
const DIFF = {
  rookie: { spd: 0.9, tack: -0.1, react: 0.12, int: -0.1, off: -0.9, sim: -0.6 },
  pro: { spd: 1, tack: 0, react: 0, int: 0, off: 0, sim: 0 },
  legend: { spd: 1.07, tack: 0.07, react: -0.06, int: 0.06, off: 0.8, sim: 0.5 },
};
// Routes: [forward yards, inside yards] waypoints relative to the receiver's start.
const ROUTES = {
  go: [[30, 0]], slant: [[2, 0], [14, 9]], out: [[8, 0], [8.5, -12]], dig: [[11, 0], [12, 15]],
  post: [[11, 0], [32, 10]], corner: [[11, 0], [28, -11]], curl: [[9, 0], [7.6, 1.2]],
  hitch: [[5.5, 0], [4.6, 0]], flat: [[1, -5], [3, -14]], seam: [[28, 1]], drag: [[2.5, 0], [4, 22]],
  wheel: [[1, -7], [4, -11], [30, -11]], whip: [[4, 3], [4.5, -6]],
};
const STOP_ROUTES = new Set(['curl', 'hitch']);
const PLAYS = {
  quick: [
    { WR1: 'slant', WR2: 'out', WR3: 'hitch', TE: 'drag', RB: 'flat' },
    { WR1: 'hitch', WR2: 'slant', WR3: 'whip', TE: 'flat', RB: 'block' },
    { WR1: 'out', WR2: 'curl', WR3: 'slant', TE: 'curl', RB: 'flat' },
  ],
  deep: [
    { WR1: 'go', WR2: 'post', WR3: 'corner', TE: 'seam', RB: 'block' },
    { WR1: 'post', WR2: 'go', WR3: 'dig', TE: 'curl', RB: 'wheel' },
    { WR1: 'corner', WR2: 'dig', WR3: 'go', TE: 'seam', RB: 'flat' },
  ],
};
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function seek(p, tx, ty, f = 1, arrive = false) {
  const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
  if (d < 0.05) { p.dvx = 0; p.dvy = 0; return d; }
  let s = p.spd * f;
  if (arrive) s = Math.min(s, d * 3.2);
  p.dvx = (dx / d) * s; p.dvy = (dy / d) * s;
  return d;
}

export class Match {
  constructor(game, cfg) {
    this.g = game; this.cfg = cfg;
    this.team = cfg.team; this.opp = cfg.opp;
    this.D = DIFF[game.settings.difficulty] || DIFF.pro;
    this.QLEN = game.settings.qlen || 240;
    this.score = { u: 0, o: 0 };
    this.q = 1; this.clock = this.QLEN;
    this.field = buildField(this.team, this.opp);
    this.crowd = [buildCrowd(this.team, this.opp, 0), buildCrowd(this.team, this.opp, 1)];
    this.cam = { x: 20, tx: 20, shake: 0 };
    this.parts = []; this.pops = []; this.banner = null; this.wait = null;
    this.players = []; this.offense = []; this.defense = [];
    this.ball = { state: 'none', x: 35, y: FC, z: 0 };
    this.stats = { passAtt: 0, passComp: 0, passYds: 0, rushYds: 0, sacks: 0, ints: 0, tds: 0, players: {} };
    this.ctrl = { steer: 0, jukeT: -1, jukeDir: 0, diveT: 0, aim: null, touch: null, auto: null };
    this.paused = false; this.cheerT = 0; this.t = 0;
    this.userFirst = Math.random() < 0.5;
    this.los = 35; this.down = 1; this.firstX = 45; this.twoPt = false;
    this.playsRun = 0; this.carries = 0;
    this.state = 'intro'; this.stateT = 0;
    this.buildLineup(60, 1);
    this.cam.x = this.cam.tx = 60 - this.viewYds() * 0.5;
    this.setBanner(cfg.label || 'KICKOFF', this.team.name + ' VS ' + this.opp.name, 2.4);
    sfx.whistle();
    this.later(2.6, () => {
      this.setBanner('COIN TOSS', this.userFirst ? 'YOU RECEIVE' : this.opp.name + ' RECEIVE', 1.5);
      this.later(1.7, () => (this.userFirst ? this.startUserDrive(this.kickReturnSpot()) : this.oppDrive(85, 'KICKOFF')));
    });
  }

  viewYds() { return this.g.W / PX; }
  fieldTop() { return this.g.H - FIELD_PH - FIELD_BOT_PAD; }
  later(t, fn) { this.wait = { t, fn }; }
  setBanner(text, sub = '', dur = 1.6, color = '#ffffff') { this.banner = { text, sub, t: 0, dur, color }; }
  pop(text, x, y, color = '#ffffff') { this.pops.push({ text, x, y, z: 3, t: 0, color }); }
  kickReturnSpot() { return Math.round(rnd(30, 42)); }

  // ------------------------------------------------------------------ lineup
  mkP(side, role, x, y, face, team, extra = {}) {
    return Object.assign({
      side, role, x, y, bx: x, by: y, vx: 0, vy: 0, dvx: 0, dvy: 0, spd: 6.5, agi: 8, face, team,
      skin: Math.floor(Math.random() * 5), anim: Math.random() * 4, stun: 0, down: false,
      eng: null, engT: 0, blockCD: 0, tackCD: 0, react: 0, mode: 'idle', route: null, wp: 0,
      blocker: false, str: 5, hnd: 5,
    }, extra);
  }

  buildLineup(L, dir) {
    const userOff = dir === 1;
    const oT = userOff ? this.team : this.opp, dT = userOff ? this.opp : this.team;
    const off = [], def = [];
    const O = (role, back, dy) => { const p = this.mkP('O', role, L - dir * back, FC + dy, dir, oT); off.push(p); return p; };
    const Dd = (role, depth, dy) => { const p = this.mkP('D', role, L + dir * depth, FC + dy, -dir, dT); def.push(p); return p; };
    O('LT', 0.9, -3.3); O('LG', 0.8, -1.65); O('C', 0.7, 0); O('RG', 0.8, 1.65); O('RT', 0.9, 3.3);
    O('QB', 4.5, 0); O('RB', 5.6, 1.8); O('WR1', 0.9, -17); O('WR2', 0.9, 17); O('WR3', 1.6, -10); O('TE', 1.0, 5.2);
    Dd('DE1', 1.1, -4.6); Dd('DT1', 1.1, -1.3); Dd('DT2', 1.1, 1.3); Dd('DE2', 1.1, 4.6);
    Dd('LB1', 4.6, -7); Dd('MLB', 4.4, 0); Dd('LB2', 4.6, 6);
    Dd('CB1', 6, -17); Dd('CB2', 6, 17); Dd('S1', 12, -8.5); Dd('S2', 12, 8.5);
    this.offense = off; this.defense = def; this.players = off.concat(def);
    this.O = Object.fromEntries(off.map((p) => [p.role, p]));
    this.Dm = Object.fromEntries(def.map((p) => [p.role, p]));
    if (userOff) this.applyRatings();
    this.ball = { state: 'spot', x: L, y: FC, z: 0.3 };
  }

  applyRatings() {
    const R = this.cfg.roster, D = this.D;
    const od = this.cfg.oppDef;
    for (const p of this.offense) {
      let pl = null;
      if (p.role === 'QB') pl = R.QB; else if (p.role === 'RB') pl = R.RB; else if (p.role === 'TE') pl = R.TE;
      else if (p.role.startsWith('WR')) pl = R[p.role];
      if (pl) {
        const a = pl.attrs;
        p.pl = pl; p.skin = pl.skin;
        p.spd = p.role === 'QB' ? 5.6 + (a.spd || 4) * 0.27 : 5.8 + (a.spd || 5) * 0.3;
        p.hnd = a.hnd || 4; p.str = a.str || 5; p.arm = a.arm || 5; p.acc = a.acc || 5;
        p.agi = p.role === 'QB' ? 8 : 9.5;
        p.elig = p.role !== 'QB';
      } else {
        p.spd = 5.4; p.agi = 6; p.blocker = true; p.str = this.cfg.ol;
      }
    }
    for (const d of this.defense) {
      const r = d.role;
      let base = r.startsWith('D') ? 6.1 : r.includes('LB') ? 6.95 : 7.2;
      d.spd = (base + (od - 5) * 0.12) * D.spd;
      d.agi = r.startsWith('C') || r.startsWith('S') ? 5.2 + od * 0.22 : 6;
    }
  }

  // ------------------------------------------------------------------ drive flow
  startUserDrive(x) {
    this.los = clamp(Math.round(x), 11, 109);
    this.down = 1; this.firstX = Math.min(this.los + 10, 110); this.twoPt = false;
    this.toPresnap();
    this.setBanner('1ST & ' + (this.firstX >= 110 ? 'GOAL' : 10), this.team.name + ' BALL', 1.3);
  }

  toPresnap() {
    this.buildLineup(this.los, 1);
    this.state = 'presnap'; this.stateT = 0;
    this.ctrl = { steer: 0, jukeT: -1, jukeDir: 0, diveT: 0, aim: null, touch: null, auto: null };
    this.cam.tx = this.los - this.viewYds() * 0.32;
  }

  snap(type) {
    this.playType = type;
    this.state = 'live'; this.stateT = 0; this.playT = 0;
    this.phase = type === 'run' ? 'handoff' : 'pocket';
    this.catcher = null; this.scramble = false;
    const O = this.O, Dm = this.Dm;
    this.ball = { state: 'held', holder: O.QB, x: O.QB.x, y: O.QB.y, z: 1 };
    sfx.hike(); this.playsRun++;
    // offense assignments
    const concept = type === 'run' ? null : pick(PLAYS[type]);
    for (const role of ELIG) {
      const p = O[role];
      const rname = concept ? concept[role] : null;
      p.route = null; p.wp = 0; p.blocker = false;
      if (type === 'run') { p.mode = role === 'RB' ? 'mesh' : 'block'; if (role !== 'RB') p.blocker = true; continue; }
      if (!rname || rname === 'block') { p.mode = 'protect'; p.blocker = true; continue; }
      const s = p.y < FC ? 1 : -1;
      p.route = ROUTES[rname].map(([dx, dy]) => ({ x: p.x + dx, y: clamp(p.y + dy * s, 1.5, FW - 1.5) }));
      p.routeStop = STOP_ROUTES.has(rname);
      p.mode = 'route';
    }
    O.QB.mode = type === 'run' ? 'handoff' : 'drop';
    // defense
    const blitz = type !== 'run' && Math.random() < 0.22;
    for (const d of this.defense) { d.mode = 'rush'; d.cover = null; d.react = 0; }
    Dm.CB1.mode = 'man'; Dm.CB1.cover = O.WR1;
    Dm.CB2.mode = 'man'; Dm.CB2.cover = O.WR2;
    Dm.LB1.mode = 'man'; Dm.LB1.cover = O.WR3;
    Dm.LB2.mode = 'man'; Dm.LB2.cover = O.TE;
    Dm.S1.mode = 'zone'; Dm.S2.mode = 'zone';
    if (blitz) Dm.MLB.mode = 'rush';
    else if (O.RB.mode === 'route') { Dm.MLB.mode = 'man'; Dm.MLB.cover = O.RB; }
    else Dm.MLB.mode = 'spy';
    if (type === 'run') {
      for (const d of this.defense) if (d.mode !== 'rush') d.readT = rnd(0.28, 0.55) + this.D.react;
    }
    // line play
    const pairs = [['LT', 'DE1'], ['LG', 'DT1'], ['RG', 'DT2'], ['RT', 'DE2']];
    for (const [o, d] of pairs) this.engage(O[o], Dm[d], type === 'run' ? this.runBlockDur() : this.blockDur(O[o], true));
    if (type === 'run') {
      this.holeY = FC + pick([-2.5, 2.5, -5, 5, -9, 9]);
      for (const k of ['LT', 'LG', 'C', 'RG', 'RT']) O[k].mode = 'runblock';
    }
  }

  blockDur(o, line) {
    const ol = this.cfg.ol, od = this.cfg.oppDef;
    if (line) return Math.max(0.7, 1.5 + (ol - od) * 0.22 + rnd(0, 2.6) - this.D.react * 3);
    return Math.max(0.35, 0.55 + ((o.str || 5) - 5) * 0.06 + rnd(0, 1.1));
  }

  runBlockDur() {
    return Math.max(0.5, 1.0 + (this.cfg.ol - this.cfg.oppDef) * 0.15 + rnd(0, 1.5));
  }

  engage(o, d, dur) {
    o.eng = d; d.eng = o; o.engT = d.engT = dur;
  }

  // ------------------------------------------------------------------ input
  pointerDown(x, y) {
    if (this.paused || this.inPauseBtn(x, y)) return;
    const c = this.ctrl;
    if (this.state === 'live') {
      if (this.phase === 'pocket' && this.ball.holder === this.O.QB) {
        c.aim = { sx: x, sy: y, cx: x, cy: y, t: performance.now() };
      } else if (this.phase === 'run' && this.ball.state === 'held' && this.ball.holder?.side === 'O') {
        c.touch = { sx: x, sy: y, ly: y, lt: performance.now(), t: performance.now(), juked: false, moved: 0 };
      }
    } else if (this.state === 'kick' && !this.kick.ball) {
      c.aim = { sx: x, sy: y, cx: x, cy: y, t: performance.now() };
    }
  }

  pointerMove(x, y) {
    const c = this.ctrl;
    if (c.aim) { c.aim.cx = x; c.aim.cy = y; }
    if (c.touch && this.state === 'live') {
      const tc = c.touch, now = performance.now();
      const dy = y - tc.sy;
      tc.moved = Math.max(tc.moved, Math.hypot(x - tc.sx, dy));
      const vel = (y - tc.ly) / Math.max(1, now - tc.lt); // px per ms
      if (!tc.juked && now - tc.t < 260 && Math.abs(dy) > 12 && Math.abs(vel) > 0.12) {
        this.juke(Math.sign(dy));
        tc.juked = true;
        tc.sy = y; // re-anchor steering after the flick
      }
      c.steer = clamp((y - tc.sy) / 20, -1, 1);
      tc.ly = y; tc.lt = now;
    }
  }

  pointerUp(x, y) {
    const c = this.ctrl;
    const now = performance.now();
    if (c.aim && this.state === 'live') {
      const a = c.aim; c.aim = null;
      const len = Math.hypot(a.sx - a.cx, a.sy - a.cy);
      if (this.phase !== 'pocket' || this.ball.holder !== this.O.QB) return;
      if (len < 8 && now - a.t < 320) this.startScramble();
      else if (len >= 10) this.throwBall(a);
    } else if (c.aim && this.state === 'kick') {
      const a = c.aim; c.aim = null;
      if (Math.hypot(a.sx - a.cx, a.sy - a.cy) > 14) this.launchKick(a);
    }
    if (c.touch) {
      const tc = c.touch; c.touch = null; c.steer = 0;
      if (this.state === 'live' && tc.moved < 9 && now - tc.t < 260) this.dive();
    }
  }

  keyDown(k) {
    if (this.state !== 'live' || this.phase !== 'run') return;
    if (k === ' ') this.dive();
    if (k === 'a' || k === 'q') this.juke(-1);
    if (k === 'z' || k === 'd') this.juke(1);
  }

  // ------------------------------------------------------------------ actions
  aimTarget(a) {
    const qb = this.O.QB;
    const K = 3.0;
    let wx = ((a.sx - a.cx) * K) / PX, wy = ((a.sy - a.cy) * K) / PY;
    const d = Math.hypot(wx, wy);
    const maxD = 36 + (qb.arm || 5) * 3.2;
    if (d > maxD) { wx *= maxD / d; wy *= maxD / d; }
    return { x: qb.x + wx, y: clamp(qb.y + wy, -1, FW + 1), d: Math.min(d, maxD) };
  }

  underPressure() {
    const qb = this.O.QB;
    return this.defense.some((d) => !d.eng && d.stun <= 0 && dist(d, qb) < 2.6);
  }

  throwBall(a) {
    const qb = this.O.QB;
    const tgt = this.aimTarget(a);
    if (tgt.d < 2) return;
    const acc = qb.acc || 5;
    const sigma = (0.25 + tgt.d * 0.017) * (1.55 - acc * 0.1) * (this.underPressure() ? 1.6 : 1);
    const tx = tgt.x + gauss() * sigma, ty = tgt.y + gauss() * sigma;
    const T = 0.3 + tgt.d / (19 + (qb.arm || 5) * 0.9);
    const h = 0.6 + tgt.d * 0.11;
    this.ball = { state: 'air', x: qb.x + 0.4, y: qb.y, z: 2, x0: qb.x + 0.4, y0: qb.y, tx, ty, T, t: 0, h };
    this.phase = 'air';
    this.stats.passAtt++;
    this.passer = qb;
    sfx.throw();
    // the receiver best placed to reach the ball goes for it
    let best = null, bd = 1e9;
    for (const r of ELIG.map((k) => this.O[k])) {
      if (r.mode === 'protect' && r.role === 'RB') continue;
      const px = r.x + r.vx * T * 0.6, py = r.y + r.vy * T * 0.6;
      const d = Math.hypot(px - tx, py - ty);
      if (d < bd) { bd = d; best = r; }
    }
    this.ball.intended = bd < T * best.spd + 3.5 ? best : null;
    for (const d of this.defense) {
      if (d.eng || d.mode === 'rush') continue;
      const reach = Math.hypot(d.x - tx, d.y - ty) / d.spd;
      if (reach < T + 0.25) { d.mode = 'ball'; d.react = rnd(0.12, 0.32) + this.D.react; }
    }
  }

  startScramble() {
    this.scramble = true;
    this.toRunPhase(this.O.QB, 0.15);
    this.pop('SCRAMBLE!', this.O.QB.x, this.O.QB.y, '#ffd23f');
  }

  toRunPhase(c, react = 0.2) {
    this.phase = 'run';
    this.ball.state = 'held'; this.ball.holder = c;
    c.agi = 14; c.mode = 'carry'; c.blocker = false;
    if (c.eng) { c.eng.eng = null; c.eng = null; }
    for (const d of this.defense) {
      if (d.mode !== 'rush') d.react = Math.max(d.react, react + rnd(0, 0.3) + this.D.react);
      d.mode = 'pursue';
    }
    for (const o of this.offense) if (o !== c) { o.mode = 'block'; o.blocker = true; }
    this.carries++;
  }

  juke(dir) {
    const c = this.ctrl;
    if (c.jukeT > -0.25 || c.diveT > 0) return;
    c.jukeT = 0.26; c.jukeDir = dir;
    sfx.juke();
  }

  dive() {
    const c = this.ctrl;
    if (c.diveT > 0 || this.phase !== 'run') return;
    c.diveT = 0.32;
    this.ball.holder.diving = true;
  }

  // ------------------------------------------------------------------ update
  update(dt) {
    if (this.paused) return;
    this.t += dt; this.stateT += dt;
    if (this.banner) { this.banner.t += dt; if (this.banner.t > this.banner.dur) this.banner = null; }
    if (this.wait) { this.wait.t -= dt; if (this.wait.t <= 0) { const f = this.wait.fn; this.wait = null; f(); } }
    this.cheerT = Math.max(0, this.cheerT - dt);
    for (const p of this.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vz -= 20 * dt; if (p.z < 0) { p.z = 0; p.vx *= 0.5; p.vy *= 0.5; p.vz *= -0.3; } p.life -= dt; }
    this.parts = this.parts.filter((p) => p.life > 0);
    for (const p of this.pops) p.t += dt;
    this.pops = this.pops.filter((p) => p.t < 1.1);
    this.cam.shake = Math.max(0, this.cam.shake - dt * 8);

    if (this.state === 'live') this.updateLive(dt);
    else if (this.state === 'dead') this.updateDead(dt);
    else if (this.state === 'kickfly') this.updateKick(dt);
    else if (this.state === 'punt') this.updatePunt(dt);
    else if (this.state === 'sim') this.updateSim(dt);
    else if (this.state === 'presnap' || this.state === 'kick') {
      for (const p of this.players) p.anim = 0;
    }
    // camera
    const v = this.viewYds();
    this.cam.x += (this.cam.tx - this.cam.x) * Math.min(1, dt * 4);
    this.cam.x = clamp(this.cam.x, WX0 + 2, 150 - v - 2);
  }

  updateLive(dt) {
    this.playT += dt;
    const b = this.ball;
    for (const p of this.offense) this.aiOff(p, dt);
    for (const d of this.defense) this.aiDef(d, dt);
    this.blocking(dt);
    for (const p of this.players) this.move(p, dt);
    this.separate();
    if (this.state !== 'live') return;
    if (b.state === 'air') this.updateBallAir(dt);
    if (this.state !== 'live') return;
    if (b.state === 'held') {
      const c = b.holder;
      b.x = c.x; b.y = c.y; b.z = 1;
      if (c.side === 'O') {
        if (this.phase === 'handoff' && c === this.O.QB) { /* waiting for the mesh */ }
        if (c.y < 0 || c.y > FW) { this.endPlay('oob', c.x); return; }
        if (c.x >= 110) { this.endPlay('td', c.x); return; }
        this.checkTackles(c);
      }
    }
    // camera target
    const v = this.viewYds();
    if (b.state === 'air') this.cam.tx = (b.x + b.tx) / 2 - v * 0.45;
    else if (this.phase === 'pocket' || this.phase === 'handoff') this.cam.tx = this.O.QB.x - v * 0.25;
    else this.cam.tx = b.x - v * 0.38;
  }

  updateDead(dt) {
    for (const p of this.players) {
      p.dvx = 0; p.dvy = 0;
      this.move(p, dt);
    }
    if (this.ball.state === 'loose') {
      const b = this.ball;
      b.t += dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z = Math.max(0, b.z + b.vz * dt); b.vz -= 20 * dt;
      if (b.z <= 0 && b.vz < 0) { b.vz = -b.vz * 0.4; b.vx *= 0.6; b.vy *= 0.6; }
    }
  }

  move(p, dt) {
    if (p.stun > 0) {
      p.stun -= dt;
      p.dvx = 0; p.dvy = 0;
      if (p.stun <= 0 && this.state === 'live') p.down = false;
    }
    if (p.blockCD > 0) p.blockCD -= dt;
    if (p.tackCD > 0) p.tackCD -= dt;
    const k = Math.min(1, dt * p.agi);
    p.vx += (p.dvx - p.vx) * k; p.vy += (p.dvy - p.vy) * k;
    if (p.down && this.state !== 'live') { p.vx *= 0.85; p.vy *= 0.85; }
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p !== this.ball.holder) p.y = clamp(p.y, -3, FW + 3);
    const sp = Math.hypot(p.vx, p.vy);
    p.anim += sp * dt * 1.5;
    if (Math.abs(p.vx) > 0.4) p.face = Math.sign(p.vx);
    p.moving = sp > 0.6;
  }

  separate() {
    const ps = this.players;
    for (let i = 0; i < ps.length; i++) {
      const a = ps[i];
      for (let j = i + 1; j < ps.length; j++) {
        const b = ps[j];
        if (a.eng === b) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > 0.5 || d2 < 1e-6) continue;
        const d = Math.sqrt(d2), push = (0.71 - d) * 0.5;
        const nx = dx / d, ny = dy / d;
        const ca = a === this.ball.holder ? 0.25 : 1, cb = b === this.ball.holder ? 0.25 : 1;
        a.x -= nx * push * ca; a.y -= ny * push * ca;
        b.x += nx * push * cb; b.y += ny * push * cb;
      }
    }
  }

  // ---------------- offense AI
  aiOff(p, dt) {
    if (p.stun > 0) return;
    const b = this.ball, L = this.los;
    if (b.state === 'held' && b.holder === p && this.phase === 'run') return this.ctrlCarrier(p, dt);
    if (p.eng) return; // handled by blocking()
    switch (p.mode) {
      case 'drop': {
        const dd = seek(p, L - 6.5, FC, 0.7, true);
        if (dd < 0.3) { p.dvx = 0; p.dvy = 0; }
        break;
      }
      case 'handoff': p.dvx = 0; p.dvy = 0; break;
      case 'mesh': {
        const qb = this.O.QB;
        seek(p, qb.x + 0.3, qb.y + 0.3, 0.85);
        if (this.playT > 0.3 && dist(p, qb) < 1.1 && b.holder === qb) {
          this.toRunPhase(p, 0.35);
          this.ctrl.auto = { y: this.holeY, t: 0.55 };
          qb.mode = 'idle'; qb.dvx = qb.dvy = 0;
        }
        break;
      }
      case 'route': {
        if (b.state === 'air' && b.intended === p) { seek(p, b.tx, b.ty, 1, true); break; }
        this.followRoute(p);
        break;
      }
      case 'protect': {
        const qb = this.O.QB;
        const threat = this.nearestFree(qb, 6, this.defense);
        if (threat) seek(p, (threat.x + qb.x) / 2, (threat.y + qb.y) / 2, 1);
        else seek(p, qb.x + 1, qb.y + (p.by > FC ? 1.6 : -1.6), 0.8, true);
        break;
      }
      case 'runblock': {
        const t = this.nearestFree(p, 4, this.defense);
        if (t) seek(p, t.x, t.y, 0.8); else seek(p, p.x + 2, p.y, 0.4);
        break;
      }
      case 'block': {
        const c = b.holder && b.holder.side === 'O' ? b.holder : null;
        p.retarget = (p.retarget || 0) - dt;
        if (!p.target || p.retarget <= 0 || p.target.eng || p.target.stun > 0) {
          p.retarget = 0.3;
          let best = null, bd = 1e9;
          for (const d of this.defense) {
            if (d.eng || d.stun > 0 || d.blockCD > 0) continue;
            const dp = dist(p, d);
            if (dp > 9) continue;
            const score = (c ? dist(d, c) : 0) + dp * 0.6;
            if (score < bd) { bd = score; best = d; }
          }
          p.target = best;
        }
        if (p.target) seek(p, p.target.x - 0.3, p.target.y, 1);
        else if (c) seek(p, c.x + 4, c.y + (p.by > FC ? 2 : -2), 0.8);
        else { p.dvx = 0; p.dvy = 0; }
        break;
      }
      default: p.dvx *= 0.8; p.dvy *= 0.8;
    }
    if (p.role === 'QB' && this.phase === 'pocket') {
      // small automatic step away from the closest free rusher
      const t = this.nearestFree(p, 3, this.defense);
      if (t) { p.dvy += Math.sign(p.y - t.y || 1) * 1.6; p.dvx -= 0.6; }
    }
  }

  followRoute(p) {
    const r = p.route;
    if (!r) { p.dvx = 0; p.dvy = 0; return; }
    if (p.wp < r.length) {
      const w = r[p.wp];
      const d = seek(p, w.x, w.y, 1);
      if (d < 0.8) { p.lastDir = { x: p.dvx / p.spd, y: p.dvy / p.spd }; p.wp++; }
    } else if (p.routeStop) {
      p.dvx = 0; p.dvy = 0;
    } else {
      const ld = p.lastDir || { x: 1, y: 0 };
      let vx = ld.x, vy = ld.y;
      if ((p.y < 2 && vy < 0) || (p.y > FW - 2 && vy > 0)) { vy = 0; vx = 1; }
      p.dvx = vx * p.spd; p.dvy = vy * p.spd;
    }
  }

  nearestFree(p, range, list) {
    let best = null, bd = range;
    for (const d of list) {
      if (d.eng || d.stun > 0) continue;
      const dd = dist(p, d);
      if (dd < bd) { bd = dd; best = d; }
    }
    return best;
  }

  ctrlCarrier(c, dt) {
    const ct = this.ctrl;
    if (c.slow > 0) c.slow -= dt;
    const sp = c.spd * (c.slow > 0 ? 0.72 : 1);
    if (ct.diveT > 0) {
      ct.diveT -= dt;
      c.dvx = c.vx = sp * 1.15; c.dvy = c.vy = 0;
      if (ct.diveT <= 0) this.endPlay('tackle', c.x + 0.3, { dive: true });
      return;
    }
    if (ct.jukeT > 0) {
      ct.jukeT -= dt;
      c.dvx = c.vx = sp * 0.55; c.dvy = c.vy = ct.jukeDir * sp * 1.2;
      return;
    }
    ct.jukeT -= dt;
    const keys = this.g.keys;
    let steer = ct.steer + (keys.has('ArrowUp') || keys.has('w') ? -1 : 0) + (keys.has('ArrowDown') || keys.has('s') ? 1 : 0);
    if (ct.auto && ct.auto.t > 0) {
      ct.auto.t -= dt;
      if (Math.abs(steer) < 0.1) steer = clamp((ct.auto.y - c.y) / 2.5, -1, 1);
    }
    steer = clamp(steer, -1, 1);
    const vy = steer * sp * 0.8;
    c.dvx = Math.sqrt(Math.max(0, sp * sp - vy * vy)); c.dvy = vy;
  }

  // ---------------- defense AI
  aiDef(d, dt) {
    if (d.stun > 0) return;
    const b = this.ball;
    const c = b.state === 'held' ? b.holder : null;
    if (d.eng) {
      const t = c || this.O.QB;
      const dx = t.x - d.x, dy = t.y - d.y, l = Math.hypot(dx, dy) || 1;
      d.dvx = (dx / l) * 0.9; d.dvy = (dy / l) * 0.9;
      return;
    }
    if (d.react > 0) { d.react -= dt; return; }
    if (d.readT > 0) { d.readT -= dt; if (d.readT <= 0 && this.phase !== 'air') d.mode = 'pursue'; }
    switch (d.mode) {
      case 'rush': {
        const t = c || this.O.QB;
        seek(d, t.x, t.y, 1);
        break;
      }
      case 'man': {
        const r = d.cover;
        if (!r) { d.mode = 'zone'; break; }
        const cushion = r.x - this.los < 12 ? 1.4 : 0.5;
        seek(d, r.x + r.vx * 0.3 + cushion, r.y + r.vy * 0.3, 1);
        break;
      }
      case 'zone': {
        const top = d.role === 'S1';
        let threat = null;
        for (const k of ELIG) {
          const r = this.O[k];
          if (r.mode !== 'route' || (top ? r.y >= FC : r.y < FC)) continue;
          if (!threat || r.x > threat.x) threat = r;
        }
        const homeY = top ? FC - 9 : FC + 9;
        const tx = Math.max(this.los + 11, threat ? threat.x + 4.5 : this.los + 12);
        const ty = threat ? threat.y * 0.65 + homeY * 0.35 : homeY;
        seek(d, tx, ty, 0.9, true);
        break;
      }
      case 'spy': {
        seek(d, this.los + 4.5, this.O.QB.y, 0.7, true);
        break;
      }
      case 'ball': {
        if (b.state === 'air') seek(d, b.tx, b.ty, 1, true);
        else d.mode = 'pursue';
        break;
      }
      case 'pursue': {
        if (!c) { d.dvx *= 0.9; d.dvy *= 0.9; break; }
        const tl = Math.min(1.1, dist(d, c) / d.spd);
        seek(d, c.x + c.vx * tl * 0.8, c.y + c.vy * tl * 0.8, 1);
        break;
      }
    }
  }

  blocking(dt) {
    for (const d of this.defense) {
      if (!d.eng) continue;
      d.engT -= dt;
      const o = d.eng;
      if (d.engT <= 0 || o.eng !== d || o === this.ball.holder) {
        if (o.eng === d) { o.eng = null; o.blockCD = 0.5; }
        d.eng = null; d.blockCD = 1.4;
        continue;
      }
      // keep the blocker glued in front of the defender
      const dx = o.x - d.x, dy = o.y - d.y, l = Math.hypot(dx, dy) || 1;
      const tx = d.x + (dx / l) * 0.8, ty = d.y + (dy / l) * 0.8;
      o.x += (tx - o.x) * Math.min(1, dt * 10); o.y += (ty - o.y) * Math.min(1, dt * 10);
      o.dvx = d.dvx; o.dvy = d.dvy;
    }
    for (const o of this.offense) {
      if (!o.blocker || o.eng || o.blockCD > 0 || o === this.ball.holder || o.stun > 0) continue;
      for (const d of this.defense) {
        if (d.eng || d.blockCD > 0 || d.stun > 0) continue;
        if (Math.abs(o.x - d.x) < 1.05 && Math.abs(o.y - d.y) < 1.05) {
          const line = o.mode === 'runblock' || o.mode === 'protect' || (!o.elig && this.phase !== 'run');
          this.engage(o, d, this.blockDur(o, line));
          break;
        }
      }
    }
  }

  checkTackles(c) {
    const pocket = this.phase === 'pocket' || this.phase === 'handoff';
    for (const d of this.defense) {
      if (d.stun > 0 || d.eng || d.tackCD > 0) continue;
      if (dist(d, c) > 0.95) continue;
      d.tackCD = 0.8;
      const juking = this.ctrl.jukeT > -0.15 && this.phase === 'run';
      let p = 0.69 + (this.cfg.oppDef - 5) * 0.03 + this.D.tack - ((c.str || 5) - 5) * 0.04;
      if (pocket) p = 0.82 + this.D.tack;
      if (juking) p -= 0.6;
      if (this.ctrl.diveT > 0) p = 1;
      p = clamp(p, 0.05, 0.97);
      if (Math.random() < p) { this.tackle(c, d); return; }
      d.stun = 0.9; d.down = true;
      c.slow = 0.25;
      this.dust(d.x, d.y, 4);
      this.pop(juking ? 'JUKE!' : 'BROKEN TACKLE!', c.x, c.y, '#ffd23f');
      sfx.juke();
      this.cheerT = 0.6; cheer(0.4);
    }
  }

  tackle(c, d) {
    c.down = true; d.down = true; d.stun = 1;
    c.vx *= 0.3; c.vy *= 0.3;
    this.cam.shake = 2;
    this.dust(c.x, c.y, 8);
    sfx.tackle();
    const pocket = this.phase === 'pocket';
    if (!pocket && Math.random() < 0.012) { this.endPlay('fumble', c.x); return; }
    if (c.x <= 10) { this.endPlay('safety', c.x); return; }
    this.endPlay(pocket ? 'sack' : 'tackle', c.x);
  }

  updateBallAir(dt) {
    const b = this.ball;
    b.t += dt;
    const u = Math.min(1, b.t / b.T);
    b.x = b.x0 + (b.tx - b.x0) * u;
    b.y = b.y0 + (b.ty - b.y0) * u;
    b.z = 2 + (1 - 2) * u + 4 * b.h * u * (1 - u);
    if (u >= 1) this.resolveCatch();
  }

  resolveCatch() {
    const b = this.ball;
    const pt = { x: b.tx, y: b.ty };
    let bo = null, dO = 1e9, bd = null, dD = 1e9;
    for (const k of ELIG) {
      const r = this.O[k];
      if (r.stun > 0 || r.eng) continue;
      const d = dist(r, pt);
      if (d < dO) { dO = d; bo = r; }
    }
    for (const d of this.defense) {
      if (d.stun > 0 || d.eng) continue;
      const dd = dist(d, pt);
      if (dd < dD) { dD = dd; bd = d; }
    }
    const rO = 1.3 + (bo ? bo.hnd : 5) * 0.05, rD = 1.05;
    const outOfBounds = b.ty < 0 || b.ty > FW || b.tx > 120;
    if (bd && dD < rD && (dD < dO - 0.15 || dO > rO)) {
      const pInt = clamp(0.3 + (this.cfg.oppDef - 5) * 0.03 + this.D.int, 0.1, 0.6);
      if (!outOfBounds && Math.random() < pInt) {
        bd.mode = 'carry';
        this.ball = { state: 'held', holder: bd, x: bd.x, y: bd.y, z: 1 };
        this.stats.ints++;
        this.endPlay('int', bd.x);
      } else this.incomplete('PASS BROKEN UP', bd);
      return;
    }
    if (bo && dO < rO && !outOfBounds) {
      let pc = 0.84 + (bo.hnd - 5) * 0.03;
      if (dD < 1.8) pc -= 0.22;
      if (dO > rO * 0.75) pc -= 0.1;
      pc = clamp(pc, 0.25, 0.97);
      if (Math.random() < pc) {
        this.catcher = bo;
        this.stats.passComp++;
        sfx.catch();
        this.pop('CATCH!', bo.x, bo.y, '#ffffff');
        this.toRunPhase(bo, 0.15);
        return;
      }
      this.incomplete('DROPPED!', bo);
      return;
    }
    this.incomplete('INCOMPLETE');
  }

  incomplete(text, who) {
    const b = this.ball;
    this.ball = { state: 'loose', x: b.x, y: b.y, z: Math.max(b.z, 0.6), vx: (b.tx - b.x0) * 0.08, vy: (b.ty - b.y0) * 0.08, vz: 3, t: 0 };
    this.endPlay('inc', this.los, { title: text });
  }

  // ------------------------------------------------------------------ play result
  pstat(p) {
    const pl = p.pl;
    if (!pl) return null;
    return (this.stats.players[pl.id] ||= { name: shortName(pl), pos: pl.pos, passYds: 0, passTD: 0, int: 0, comp: 0, att: 0, rushYds: 0, rushTD: 0, rec: 0, recYds: 0, recTD: 0 });
  }

  endPlay(type, x, info = {}) {
    if (this.state !== 'live') return;
    this.state = 'dead'; this.stateT = 0;
    this.ctrl.aim = null; this.ctrl.touch = null; this.ctrl.steer = 0;
    x = clamp(x, -2, 122);
    const L = this.los;
    const yards = Math.round(Math.min(x, 110) - L);
    const c = this.ball.holder;
    const qb = this.O.QB;
    // ---- stats
    const qs = this.pstat(qb);
    if (this.passer) { qs.att++; this.passer = null; }
    if (this.catcher && type !== 'int') {
      const rs = this.pstat(this.catcher);
      qs.comp++; qs.passYds += yards; rs.rec++; rs.recYds += yards;
      this.stats.passYds += yards;
      if (type === 'td') { qs.passTD++; rs.recTD++; }
    } else if (c && c.side === 'O' && ['tackle', 'oob', 'td', 'fumble', 'safety'].includes(type) && this.phase === 'run') {
      const rs = this.pstat(c);
      if (rs) { rs.rushYds += yards; if (type === 'td') rs.rushTD++; }
      this.stats.rushYds += yards;
    }
    if (type === 'int') qs.int++;
    if (type === 'sack') this.stats.sacks++;

    let title = info.title || '', sub = '', next = null, stop = false, nx;
    const good = '#ffd23f', bad = '#ff6b5e';
    let color = '#ffffff';
    if (this.twoPt) {
      if (type === 'td') { this.score.u += 2; title = '2-POINT GOOD!'; color = good; sfx.good(); this.celebrate(); }
      else { title = 'NO GOOD'; color = bad; sfx.bad(); }
      this.twoPt = false;
      next = () => this.kickoffToOpp();
      this.setBanner(title, '', 1.6, color);
      this.later(1.8, () => this.proceed(next));
      return;
    }
    switch (type) {
      case 'td':
        this.score.u += 6; this.stats.tds++;
        title = 'TOUCHDOWN!'; color = good; stop = true;
        sub = yards + ' YARD ' + (this.catcher ? 'PASS' : 'RUN');
        sfx.td(); this.celebrate();
        next = this.q === 5 ? () => this.gameOver() : () => this.toPAT();
        break;
      case 'safety':
        this.score.o += 2; title = 'SAFETY'; color = bad; stop = true; sfx.bad();
        next = () => this.oppDrive(72, 'FREE KICK');
        break;
      case 'int':
        title = 'INTERCEPTED!'; color = bad; stop = true; sfx.bad();
        next = () => this.oppDrive(x >= 110 ? 90 : clamp(Math.round(x), 12, 105), 'TURNOVER');
        break;
      case 'fumble':
        title = 'FUMBLE!'; sub = 'DEFENSE RECOVERS'; color = bad; stop = true; sfx.bad();
        next = () => this.oppDrive(clamp(Math.round(x), 12, 105), 'TURNOVER');
        break;
      case 'inc':
        title = title || 'INCOMPLETE'; stop = true; nx = L; sfx.bad();
        break;
      case 'oob':
        stop = true; nx = x; title = 'OUT OF BOUNDS'; sfx.whistle();
        break;
      case 'sack':
        nx = x; title = 'SACKED!'; color = bad;
        break;
      default:
        nx = x;
    }
    if (nx !== undefined) {
      nx = clamp(Math.round(nx), 1, 109);
      sub = yards > 0 ? '+' + yards + ' YARDS' : yards < 0 ? yards + ' YARDS' : 'NO GAIN';
      if (nx >= this.firstX) {
        this.down = 1; this.los = nx; this.firstX = Math.min(nx + 10, 110);
        if (!info.title || type === 'oob') title = 'FIRST DOWN!';
        color = good; sfx.good(); this.cheerT = 1; cheer(0.6);
      } else {
        this.down++; this.los = nx;
        if (this.down > 4) {
          title = 'TURNOVER ON DOWNS'; color = bad;
          next = () => this.oppDrive(nx, 'TURNOVER');
        }
      }
      if (!next) next = () => this.toPresnap();
      if (yards >= 20) { this.cheerT = 1.4; cheer(1); }
    }
    if (this.q !== 5) this.clock -= this.playT + (stop ? 0 : RUNOFF);
    if (c && c.side === 'O' && type !== 'td' && type !== 'oob' && type !== 'inc') c.down = true;
    if (title || sub) this.setBanner(title || sub, title ? sub : '', 1.5, color);
    const force = type === 'td';
    this.later(type === 'td' ? 2.4 : 1.6, () => this.proceed(next, force));
  }

  celebrate() {
    this.cheerT = 3;
    const cols = [this.team.c1, this.team.c2, '#ffffff', '#ffd23f'];
    const b = this.ball;
    for (let i = 0; i < 60; i++) {
      this.parts.push({ x: b.x + rnd(-6, 6), y: b.y + rnd(-6, 6), z: rnd(6, 14), vx: rnd(-3, 3), vy: rnd(-3, 3), vz: rnd(-2, 6), life: rnd(1.5, 2.6), color: pick(cols), size: 1 });
    }
  }

  dust(x, y, n) {
    for (let i = 0; i < n; i++) this.parts.push({ x, y, z: 0.2, vx: rnd(-3, 3), vy: rnd(-3, 3), vz: rnd(2, 5), life: rnd(0.3, 0.6), color: pick(['#c9b07a', '#8fbf5a', '#e6d7a8']), size: 1 });
  }

  proceed(next, force = false) {
    if (!force && this.q !== 5 && this.clock <= 0) this.endQuarter(next);
    else next();
  }

  endQuarter(next) {
    this.clock = 0;
    this.state = 'break';
    sfx.whistle();
    if (this.q === 1 || this.q === 3) {
      this.q++; this.clock = this.QLEN;
      this.setBanner('END OF Q' + (this.q - 1), '', 1.4);
      this.later(1.5, next);
    } else if (this.q === 2) {
      this.q = 3; this.clock = this.QLEN;
      this.setBanner('HALFTIME', this.team.abbr + ' ' + this.score.u + ' - ' + this.score.o + ' ' + this.opp.abbr, 2.4);
      this.later(2.6, () => (this.userFirst ? this.kickoffToOpp() : this.startUserDrive(this.kickReturnSpot())));
    } else if (this.q === 4) {
      if (this.score.u !== this.score.o) this.gameOver();
      else {
        this.q = 5;
        this.setBanner('OVERTIME', 'NEXT SCORE WINS', 2.2, '#ffd23f');
        this.later(2.4, () => (Math.random() < 0.5 ? this.startUserDrive(this.kickReturnSpot()) : this.kickoffToOpp()));
      }
    }
  }

  toPAT() {
    this.buildLineup(98, 1);
    this.state = 'pat'; this.stateT = 0;
    this.cam.tx = 98 - this.viewYds() * 0.45;
  }

  kickoffToOpp() { this.oppDrive(85, 'KICKOFF'); }

  // ------------------------------------------------------------------ kicking
  setupKick(type) {
    const L = type === 'xp' ? 95 : this.los;
    this.buildLineup(L, 1);
    const spot = L - 7;
    const O = this.O, Dm = this.Dm;
    O.RB.x = spot; O.RB.y = FC + 0.8;
    O.QB.x = spot - 2.6; O.QB.y = FC - 1.7; O.QB.skin = this.cfg.roster.K.skin;
    O.WR1.x = L - 1; O.WR1.y = FC - 5.5; O.WR2.x = L - 1; O.WR2.y = FC + 5.5;
    O.WR3.x = L - 1.6; O.WR3.y = FC - 7; O.TE.x = L - 1.6; O.TE.y = FC + 7;
    const ys = [-7, -3.5, 3.5, 7];
    ['LB1', 'MLB', 'LB2', 'CB1'].forEach((k, i) => { Dm[k].x = L + 1.3; Dm[k].y = FC + ys[i]; });
    Dm.CB2.x = L + 9; Dm.CB2.y = FC - 6; Dm.S1.x = L + 12; Dm.S1.y = FC; Dm.S2.x = L + 9; Dm.S2.y = FC + 6;
    for (const p of this.players) { p.bx = p.x; p.by = p.y; }
    this.kick = { type, L, spot, wind: Math.round(rnd(-1, 1) * (type === 'xp' ? 6 : 12)), ball: null, dist: 120 - spot };
    this.ball = { state: 'spot', x: spot, y: FC, z: 0.2 };
    this.state = 'kick'; this.stateT = 0;
    this.ctrl.aim = null;
    this.cam.tx = spot - 6;
  }

  kickParams(a) {
    const dxs = a.sx - a.cx, dys = a.sy - a.cy;
    let ang = Math.atan2(dys / PY, Math.max(0.5, dxs / PX));
    ang = clamp(ang, -0.6, 0.6);
    const power = clamp(Math.hypot(dxs, dys) / 100, 0.1, 1);
    return { ang, power };
  }

  launchKick(a) {
    const K = this.cfg.roster.K.attrs;
    const { ang, power } = this.kickParams(a);
    const maxD = 44 + K.kpw * 2.2;
    const D = power * maxD;
    let err = gauss() * (0.01 + (10 - K.kac) * 0.0045);
    if (power > 0.92) err += gauss() * 0.06;
    const k = this.kick;
    k.ball = { t: 0, x0: k.spot, y0: FC, ang: ang + err, D, h: 3 + D * 0.22, done: false };
    this.ball = { state: 'kicked', x: k.spot, y: FC, z: 0 };
    this.O.QB.vx = 2;
    this.state = 'kickfly'; this.stateT = 0;
    sfx.kick();
  }

  updateKick(dt) {
    const k = this.kick, kb = k.ball;
    kb.t += dt;
    const s = 30 * kb.t;
    const x = kb.x0 + s * Math.cos(kb.ang);
    const y = kb.y0 + s * Math.sin(kb.ang) + k.wind * 0.075 * kb.t * kb.t;
    const z = s <= kb.D ? 4 * kb.h * (s / kb.D) * (1 - s / kb.D) : 0;
    this.ball.x = x; this.ball.y = y; this.ball.z = z;
    this.cam.tx = Math.min(x, 118) - this.viewYds() * 0.6;
    if (!kb.done && x >= 120) {
      kb.done = true;
      const ok = Math.abs(y - FC) < 3.08 && z > 3.33;
      this.kickResult(ok, z <= 3.33 ? 'SHORT' : y < FC ? 'WIDE LEFT' : 'WIDE RIGHT');
    } else if (!kb.done && s >= kb.D) {
      kb.done = true;
      this.kickResult(false, 'SHORT');
    }
    if (kb.done && s > kb.D) this.ball.z = 0;
  }

  kickResult(ok, why) {
    const k = this.kick;
    const R = this.cfg.roster.K;
    let next;
    const st = (this.stats.players[R.id] ||= { name: shortName(R), pos: 'K', fgm: 0, fga: 0 });
    if (k.type === 'xp') {
      if (ok) { this.score.u += 1; this.setBanner('EXTRA POINT GOOD', '', 1.5, '#ffd23f'); sfx.good(); cheer(0.6); }
      else { this.setBanner('NO GOOD', why, 1.5, '#ff6b5e'); sfx.bad(); }
      next = () => this.kickoffToOpp();
    } else {
      st.fga = (st.fga || 0) + 1;
      if (this.q !== 5) this.clock -= 5;
      if (ok) {
        st.fgm = (st.fgm || 0) + 1;
        this.score.u += 3;
        this.setBanner('FIELD GOAL!', k.dist + ' YARDS', 1.6, '#ffd23f'); sfx.good(); this.cheerT = 2; cheer(1);
        next = this.q === 5 ? () => this.gameOver() : () => this.kickoffToOpp();
      } else {
        this.setBanner('NO GOOD', why, 1.6, '#ff6b5e'); sfx.bad();
        next = () => this.oppDrive(Math.min(k.spot, 90), 'TURNOVER');
      }
    }
    this.later(2.0, () => this.proceed(next));
  }

  doPunt() {
    const K = this.cfg.roster.K.attrs;
    const L = this.los;
    this.buildLineup(L, 1);
    this.O.QB.x = L - 12; this.O.QB.skin = this.cfg.roster.K.skin;
    const D = 38 + (K.kpw - 5) * 1.6 + rnd(-6, 6);
    this.punt = { x0: L - 12, D, t: 0, T: 2.0 };
    this.ball = { state: 'kicked', x: L - 12, y: FC, z: 1 };
    this.state = 'punt'; this.stateT = 0;
    sfx.kick();
  }

  updatePunt(dt) {
    const p = this.punt;
    p.t += dt;
    const u = Math.min(1, p.t / p.T);
    this.ball.x = p.x0 + p.D * u; this.ball.z = 1 + 4 * 15 * u * (1 - u);
    this.cam.tx = this.ball.x - this.viewYds() * 0.5;
    if (u >= 1 && !p.done) {
      p.done = true;
      const land = p.x0 + p.D;
      const xOpp = land >= 110 ? 90 : Math.round(Math.max(land - rnd(0, 9), this.los + 1));
      if (this.q !== 5) this.clock -= 8;
      this.setBanner(land >= 110 ? 'TOUCHBACK' : 'PUNT ' + Math.round(p.D) + ' YARDS', '', 1.3);
      this.later(1.4, () => this.proceed(() => this.oppDrive(xOpp, 'DEFENSE')));
    }
  }

  // ------------------------------------------------------------------ opponent drive (simulated)
  oppDrive(xOpp, label) {
    const avail = this.q === 5 ? 1e9 : this.clock + (this.q === 1 || this.q === 3 ? this.QLEN : 0);
    const res = simDrive(this.cfg.oppOff + this.D.sim, this.cfg.def, xOpp, avail);
    this.sim = { res, i: -1, t: 0, x: xOpp, log: [], done: false, fast: false };
    this.state = 'sim'; this.stateT = 0;
    this.buildLineup(xOpp, -1);
    this.cam.tx = xOpp - this.viewYds() * 0.6;
    this.setBanner(label || 'DEFENSE', this.opp.name + ' BALL', 1.3);
  }

  updateSim(dt) {
    const s = this.sim;
    if (s.done) return;
    s.t += dt * (s.fast ? 5 : 1);
    if (s.t < 1.3) return;
    const step = Math.floor((s.t - 1.3) / 0.6);
    while (s.i < step && s.i < s.res.plays.length - 1) {
      s.i++;
      const p = s.res.plays[s.i];
      s.log.unshift(p.text);
      s.x = p.x;
      this.buildLineup(Math.max(p.x, 10.5), -1);
      for (const pl of this.offense) { pl.vx = -rnd(1, 3); pl.anim = rnd(0, 4); }
      this.cam.tx = p.x - this.viewYds() * 0.6;
      if (/TOUCHDOWN|GOOD/.test(p.text)) { sfx.bad(); } else sfx.click();
    }
    if (s.i >= s.res.plays.length - 1 && (s.t - 1.3) > (s.res.plays.length) * 0.6 + 0.3) this.finishSim();
    if (!s.res.plays.length && s.t > 1.5) this.finishSim();
  }

  finishSim() {
    const s = this.sim, r = s.res;
    s.done = true;
    if (this.q !== 5) {
      this.clock -= r.t;
      while (this.clock <= 0 && (this.q === 1 || this.q === 3)) { this.q++; this.clock += this.QLEN; }
    }
    let next = () => this.startUserDrive(r.ourX), title = '', sub = '', color = '#ffffff';
    const name = this.opp.name;
    switch (r.type) {
      case 'TD': this.score.o += 6 + (r.xp ? 1 : 0); title = name + ' SCORE'; sub = 'TOUCHDOWN' + (r.xp ? '' : ' - XP MISSED'); color = '#ff6b5e'; next = () => this.startUserDrive(this.kickReturnSpot()); break;
      case 'FG': this.score.o += 3; title = name + ' FIELD GOAL'; color = '#ff6b5e'; next = () => this.startUserDrive(this.kickReturnSpot()); break;
      case 'MISS': title = 'FIELD GOAL MISSED!'; sub = 'YOUR BALL'; color = '#ffd23f'; break;
      case 'PUNT': title = 'DEFENSE HOLDS'; sub = name + ' PUNT'; color = '#ffd23f'; break;
      case 'TO': title = 'TURNOVER!'; sub = r.sub; color = '#ffd23f'; cheer(1); sfx.good(); break;
      case 'DOWNS': title = 'STOPPED ON 4TH DOWN!'; sub = 'YOUR BALL'; color = '#ffd23f'; cheer(1); break;
      default: title = 'END OF HALF'; break;
    }
    if (this.q === 5 && (r.type === 'TD' || r.type === 'FG')) next = () => this.gameOver();
    if (r.type === 'TD' || r.type === 'FG') sfx.bad();
    this.state = 'break';
    this.setBanner(title, sub, 1.9, color);
    this.later(2.1, () => this.proceed(next));
  }

  // ------------------------------------------------------------------ end of game
  gameOver() {
    this.state = 'over'; this.stateT = 0;
    if (this.score.u === this.score.o) this.score[Math.random() < 0.5 ? 'u' : 'o'] += 3; // never leave a tie
    const win = this.score.u > this.score.o;
    sfx.whistle();
    if (win) { sfx.td(); this.cheerT = 4; }
    this.banner = null;
  }

  simToEnd() {
    this.paused = false;
    const rem = (this.q >= 5 ? 0 : this.clock + (4 - this.q) * this.QLEN);
    const n = Math.round(rem / 270);
    const me = { off: this.cfg.userOff, def: this.cfg.def };
    for (let i = 0; i < n; i++) {
      const [a, b] = quickScore(me.off, me.def, this.cfg.oppOff, this.cfg.def);
      this.score.u += Math.round(a / 9 * (Math.random() < 0.5 ? 1 : 0.6) / 7) * 7 || (Math.random() < 0.2 ? 3 : 0);
      this.score.o += Math.round(b / 9 * (Math.random() < 0.5 ? 1 : 0.6) / 7) * 7 || (Math.random() < 0.2 ? 3 : 0);
    }
    this.q = 4; this.clock = 0;
    this.wait = null;
    this.gameOver();
  }

  summary() {
    return { us: this.score.u, them: this.score.o, win: this.score.u > this.score.o, stats: this.stats };
  }

  // ------------------------------------------------------------------ drawing
  sx(x, z = 0) { return Math.round((x - this.cam.x) * PX + z * PZ * SKEW + (this.cam.shake ? rnd(-1, 1) * this.cam.shake : 0)); }
  sy(y, z = 0) { return Math.round(this.fieldTop() + y * PY - z * PZ); }

  inPauseBtn(x, y) { return this.state !== 'over' && inside(this.g.W - 17, 0, 17, 14, x, y); }

  draw(ctx) {
    const { W, H } = this.g;
    const ft = this.fieldTop();
    const off = Math.round(-(this.cam.x - WX0) * PX);
    const cf = this.cheerT > 0 ? Math.floor(this.t * 9) % 2 : 0;
    ctx.fillStyle = '#100d20'; ctx.fillRect(0, 0, W, H);
    ctx.drawImage(this.crowd[cf], off, ft - FIELD_TOP_PAD - CROWD_H);
    ctx.drawImage(this.field, off, ft - FIELD_TOP_PAD);
    // line of scrimmage & first-down line
    if (['presnap', 'live', 'dead', 'kick', 'pat'].includes(this.state) && this.state !== 'pat') {
      const los = this.state === 'kick' ? this.kick.L : this.los;
      ctx.fillStyle = '#3fa9f5'; ctx.fillRect(this.sx(los), ft, 1, FIELD_PH);
      if (this.state !== 'kick' && this.firstX < 110) { ctx.fillStyle = '#ffd23f'; ctx.fillRect(this.sx(this.firstX), ft, 1, FIELD_PH); }
    }
    if (this.state === 'sim' || (this.state === 'break' && this.sim && !this.sim.done)) {
      ctx.fillStyle = '#ff6b5e'; ctx.fillRect(this.sx(this.sim.x), ft, 1, FIELD_PH);
    }
    this.drawPost(ctx, 0); this.drawPost(ctx, 120, true);
    // shadows
    for (const p of this.players) {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(this.sx(p.x) - 3, this.sy(p.y), 7, 2);
    }
    const b = this.ball;
    if (b.state === 'air' || b.state === 'loose' || b.state === 'kicked' || b.state === 'spot') {
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(this.sx(b.x) - 1, this.sy(b.y), 3, 1);
    }
    // players by depth
    const sorted = this.players.slice().sort((a, b2) => a.y - b2.y);
    const holder = b.state === 'held' ? b.holder : null;
    let ballDrawn = false;
    for (const p of sorted) {
      if (!ballDrawn && b.state !== 'held' && b.y < p.y) { this.drawBall(ctx); ballDrawn = true; }
      const frame = p.moving ? [1, 0, 2, 0][Math.floor(p.anim) % 4] : 0;
      const spr = getSprite(p.team, p.skin, frame, p.face, p === holder, p.down || p.diving);
      const x = this.sx(p.x), y = this.sy(p.y);
      if (p.down || p.diving) ctx.drawImage(spr, x - (spr.width >> 1), y - spr.height + 2);
      else ctx.drawImage(spr, x - (spr.width >> 1), y - spr.height + 1);
    }
    if (!ballDrawn && b.state !== 'held') this.drawBall(ctx);
    // controlled player marker
    if (this.state === 'live' && holder && holder.side === 'O') {
      const x = this.sx(holder.x), y = this.sy(holder.y) - 17 + Math.round(Math.sin(this.t * 10));
      ctx.fillStyle = '#ffd23f'; ctx.fillRect(x - 2, y, 5, 1); ctx.fillRect(x - 1, y + 1, 3, 1); ctx.fillRect(x, y + 2, 1, 1);
    }
    // particles
    for (const p of this.parts) { ctx.fillStyle = p.color; ctx.fillRect(this.sx(p.x, p.z), this.sy(p.y, p.z), p.size, p.size); }
    this.drawAim(ctx);
    for (const p of this.pops) {
      const a = 1 - p.t / 1.1;
      ctx.globalAlpha = Math.max(0, a);
      drawText(ctx, p.text, this.sx(p.x), this.sy(p.y) - 26 - p.t * 14, p.color, 1, 'center', '#000000');
      ctx.globalAlpha = 1;
    }
    this.drawHUD(ctx);
    this.drawStateUI(ctx);
    this.drawBanner(ctx);
    if (this.paused) this.drawPause(ctx);
  }

  drawBall(ctx) {
    const b = this.ball;
    const x = this.sx(b.x, b.z), y = this.sy(b.y, b.z);
    ctx.fillStyle = '#15121f'; ctx.fillRect(x - 2, y - 2, 5, 4);
    ctx.fillStyle = '#8a4b1f'; ctx.fillRect(x - 1, y - 1, 3, 2);
    ctx.fillStyle = '#f2efe4'; ctx.fillRect(x, y - 1, 1, 1);
  }

  drawPost(ctx, xw, right) {
    const W = this.g.W;
    const bx = this.sx(xw);
    if (bx < -60 || bx > W + 60) return;
    const col = '#ffd23f', dk = '#b8901a';
    const ch = 3.33, up = 10;
    const y1 = FC - 3.08, y2 = FC + 3.08;
    pxLine(ctx, this.sx(xw), this.sy(FC), this.sx(xw, ch), this.sy(FC, ch), dk);
    pxLine(ctx, this.sx(xw, ch), this.sy(y1, ch), this.sx(xw, ch), this.sy(y2, ch), col);
    for (const yy of [y1, y2]) {
      pxLine(ctx, this.sx(xw, ch) + 1, this.sy(yy, ch), this.sx(xw, ch + up) + 1, this.sy(yy, ch + up), dk);
      pxLine(ctx, this.sx(xw, ch), this.sy(yy, ch), this.sx(xw, ch + up), this.sy(yy, ch + up), col);
    }
  }

  drawAim(ctx) {
    const a = this.ctrl.aim;
    if (!a) return;
    if (this.state === 'live' && this.phase === 'pocket') {
      const t = this.aimTarget(a);
      if (t.d < 2) return;
      const qb = this.O.QB;
      const h = 0.6 + t.d * 0.11;
      for (let i = 1; i < 16; i++) {
        const u = i / 16;
        const x = qb.x + (t.x - qb.x) * u, y = qb.y + (t.y - qb.y) * u, z = 2 - u + 4 * h * u * (1 - u);
        ctx.fillStyle = i % 2 ? '#ffffff' : '#ffd23f';
        ctx.fillRect(this.sx(x, z), this.sy(y, z), 1, 1);
      }
      const tx = this.sx(t.x), ty = this.sy(t.y);
      pxCircle(ctx, tx, ty, 4, '#ffd23f', 2);
      pxCircle(ctx, tx, ty, 2, '#ffffff', 1);
      // finger anchor
      pxCircle(ctx, a.sx, a.sy, 3, 'rgba(255,255,255,0.5)');
      pxLine(ctx, a.sx, a.sy, a.cx, a.cy, 'rgba(255,255,255,0.35)');
    } else if (this.state === 'kick') {
      const { ang, power } = this.kickParams(a);
      const k = this.kick;
      const len = power * 46;
      const col = power > 0.92 ? '#ff6b5e' : power > 0.7 ? '#ffd23f' : '#7cf28a';
      for (let i = 2; i < len; i += 2) {
        const x = k.spot + (Math.cos(ang) * i) / PX * 1.0, y = FC + (Math.sin(ang) * i) / PX;
        ctx.fillStyle = col; ctx.fillRect(this.sx(x, 0.3), this.sy(y, 0.3) - Math.round(Math.sin((i / len) * Math.PI) * len * 0.25), 1, 1);
      }
      // power meter
      const W = this.g.W, H = this.g.H;
      const bw = 90, bx = Math.round(W / 2 - bw / 2), by = H - 14;
      panel(ctx, bx - 2, by - 2, bw + 4, 9, '#000000');
      ctx.fillStyle = col; ctx.fillRect(bx, by, Math.round(bw * power), 5);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(bx + Math.round(bw * 0.92), by - 1, 1, 7);
      pxCircle(ctx, a.sx, a.sy, 3, 'rgba(255,255,255,0.5)');
      pxLine(ctx, a.sx, a.sy, a.cx, a.cy, 'rgba(255,255,255,0.35)');
    }
  }

  yardLabel(x) {
    x = Math.round(x);
    if (x === 60) return '50';
    return x < 60 ? 'OWN ' + (x - 10) : 'OPP ' + (110 - x);
  }

  drawHUD(ctx) {
    const W = this.g.W;
    ctx.fillStyle = 'rgba(10,8,22,0.88)'; ctx.fillRect(0, 0, W, 13);
    ctx.fillStyle = '#000000'; ctx.fillRect(0, 13, W, 1);
    const box = (x, team, score) => {
      ctx.fillStyle = team.c1; ctx.fillRect(x, 2, 22, 9);
      ctx.fillStyle = team.c2; ctx.fillRect(x, 10, 22, 1);
      drawText(ctx, team.abbr, x + 11, 3, '#ffffff', 1, 'center', '#00000088');
      drawText(ctx, String(score), x + 25, 3, '#ffffff', 1, 'left');
      return x + 25 + textWidth(String(score)) + 6;
    };
    let x = box(3, this.team, this.score.u);
    box(x, this.opp, this.score.o);
    const q = this.q === 5 ? 'OT' : 'Q' + this.q;
    const clk = this.q === 5 ? '' : ' ' + fmtClock(this.clock);
    drawText(ctx, q + clk, W / 2, 3, '#ffd23f', 1, 'center');
    let right = '';
    if (['presnap', 'live', 'dead'].includes(this.state)) {
      if (this.twoPt) right = '2-PT TRY';
      else right = ordinal(this.down > 4 ? 4 : this.down) + ' & ' + (this.firstX >= 110 ? 'GOAL' : Math.max(1, this.firstX - this.los)) + '  ' + this.yardLabel(this.los);
    } else if (this.state === 'sim' || this.state === 'break') right = 'DEFENSE';
    else if (this.state === 'kick' || this.state === 'kickfly') right = this.kick.type === 'xp' ? 'EXTRA POINT' : this.kick.dist + ' YD FG';
    drawText(ctx, right, W - 21, 3, '#ffffff', 1, 'right');
    if (this.state !== 'over') {
      // pause button
      ctx.fillStyle = '#2b2550'; ctx.fillRect(W - 16, 1, 15, 11);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(W - 11, 3, 2, 7); ctx.fillRect(W - 7, 3, 2, 7);
      if (!this.paused && this.g.input.tap && this.inPauseBtn(this.g.input.tap.x, this.g.input.tap.y)) { this.g.input.tap = null; this.paused = true; sfx.click(); }
    }
  }

  drawStateUI(ctx) {
    const g = this.g, { W, H } = g;
    if (this.paused) return;
    const hint = (t) => {
      const w = textWidth(t) + 10;
      ctx.fillStyle = 'rgba(10,8,22,0.75)'; ctx.fillRect(Math.round(W / 2 - w / 2), H - 13, w, 11);
      drawText(ctx, t, W / 2, H - 11, '#ffffff', 1, 'center');
    };
    if (this.state === 'presnap' && !this.banner) {
      const fourth = this.down === 4 && !this.twoPt;
      const opts = [['QUICK PASS', 'quick', COL.gold], ['DEEP PASS', 'deep', COL.gold], ['RUN', 'run', COL.gold]];
      if (fourth) {
        opts.push(['PUNT', 'punt', COL.blue]);
        if (this.los >= 48) opts.push(['FIELD GOAL', 'fg', COL.blue]);
      }
      const gap = 4, bw = Math.min(82, Math.floor((W - 12 - gap * (opts.length - 1)) / opts.length)), bh = 20;
      const total = opts.length * bw + (opts.length - 1) * gap;
      let x = Math.round(W / 2 - total / 2);
      const y = H - bh - 5;
      for (const [label, id, col] of opts) {
        if (button(g, ctx, x, y, bw, bh, label, { color: col })) {
          if (id === 'punt') this.doPunt();
          else if (id === 'fg') this.setupKick('fg');
          else this.snap(id);
          return;
        }
        x += bw + gap;
      }
    } else if (this.state === 'live' && g.settings.hints && this.playsRun <= 6) {
      if (this.phase === 'pocket') hint('DRAG BACK & RELEASE TO THROW - TAP TO SCRAMBLE');
      else if (this.phase === 'run') hint('HOLD & SLIDE TO STEER - FLICK TO JUKE - TAP TO DIVE');
    } else if (this.state === 'pat' && !this.banner) {
      const bw = 96, gap = 6, y = H - 25;
      if (button(g, ctx, W / 2 - bw - gap / 2, y, bw, 20, 'KICK EXTRA PT')) { this.setupKick('xp'); return; }
      if (button(g, ctx, W / 2 + gap / 2, y, bw, 20, 'GO FOR 2', { color: COL.blue })) {
        this.twoPt = true; this.los = 108; this.down = 1; this.firstX = 110; this.toPresnap();
      }
    } else if (this.state === 'kick') {
      const k = this.kick;
      if (!this.ctrl.aim) hint('DRAG BACK & RELEASE TO KICK');
      // wind indicator
      panel(ctx, 4, 17, 64, 20, 'rgba(10,8,22,0.8)');
      drawText(ctx, 'WIND', 9, 20, COL.dim);
      drawText(ctx, Math.abs(k.wind) + ' MPH', 9, 29, '#ffffff');
      const ax = 56, ay = 27, d = Math.sign(k.wind);
      ctx.fillStyle = '#7cc7ff';
      if (d === 0) ctx.fillRect(ax - 2, ay - 1, 5, 2);
      else { ctx.fillRect(ax, ay - 5, 1, 10); for (let i = 0; i < 3; i++) ctx.fillRect(ax - i, ay + d * (5 - i), i * 2 + 1, 1); }
    } else if (this.state === 'sim' || (this.state === 'break' && this.sim && !this.sim.done)) {
      const s = this.sim;
      if (s && s.log.length) {
        const w = 170;
        panel(ctx, 4, H - 46, w, 42, 'rgba(10,8,22,0.85)');
        drawText(ctx, this.opp.abbr + ' DRIVE', 9, H - 42, this.opp.c2 === '#1d1d22' ? '#ffffff' : this.opp.c2);
        s.log.slice(0, 3).forEach((t, i) => drawText(ctx, t, 9, H - 32 + i * 9, i ? COL.dim : '#ffffff'));
      }
      if (this.state === 'sim') {
        if (button(g, ctx, W - 56, H - 24, 50, 18, s.fast ? 'FAST >>' : 'SKIP >>', { color: COL.blue })) s.fast = true;
      }
    } else if (this.state === 'over') {
      const pw = Math.min(260, W - 20), ph = 128;
      const px = Math.round(W / 2 - pw / 2), py = Math.round(H / 2 - ph / 2) + 8;
      if (this.stateT < 0.6) return;
      panel(ctx, px, py, pw, ph, 'rgba(20,17,39,0.95)');
      const win = this.score.u > this.score.o;
      drawText(ctx, win ? 'VICTORY' : 'DEFEAT', W / 2, py + 6, win ? '#ffd23f' : '#ff6b5e', 2, 'center');
      drawHelmet(ctx, this.team, px + 22, py + 26, 2);
      drawHelmet(ctx, this.opp, px + pw - 22 - 40, py + 26, 2, -1);
      drawText(ctx, this.score.u + ' - ' + this.score.o, W / 2, py + 32, '#ffffff', 3, 'center');
      const st = this.stats;
      const lines = [
        'PASSING  ' + st.passComp + '/' + st.passAtt + '  ' + st.passYds + ' YDS',
        'RUSHING  ' + st.rushYds + ' YDS     SACKED ' + st.sacks + '   INT ' + st.ints,
      ];
      lines.forEach((l, i) => drawText(ctx, l, W / 2, py + 62 + i * 10, COL.dim, 1, 'center'));
      if (button(g, ctx, W / 2 - 50, py + ph - 28, 100, 20, 'CONTINUE')) this.cfg.onEnd(this.summary());
    }
  }

  drawBanner(ctx) {
    const b = this.banner;
    if (!b) return;
    const { W, H } = this.g;
    const inT = Math.min(1, b.t / 0.18), outT = Math.min(1, (b.dur - b.t) / 0.2);
    const k = Math.min(inT, outT);
    const sc = b.text.length > 14 ? 2 : 3;
    const y = Math.round(H * 0.33);
    ctx.globalAlpha = Math.max(0, k);
    ctx.fillStyle = 'rgba(10,8,22,0.55)';
    const bh = b.sub ? 34 + sc * 2 : 22 + sc * 2;
    ctx.fillRect(0, y - 6, W, bh);
    const off = Math.round((1 - inT) * -W * 0.4);
    drawOutlined(ctx, b.text, W / 2 + off, y, b.color, '#15121f', sc, 'center');
    if (b.sub) drawText(ctx, b.sub, W / 2 - off, y + 7 * sc + 6, '#ffffff', 1, 'center', '#000000');
    ctx.globalAlpha = 1;
  }

  drawPause(ctx) {
    const g = this.g, { W, H } = g;
    fade(ctx, W, H, 0.65);
    drawText(ctx, 'PAUSED', W / 2, H / 2 - 54, '#ffffff', 3, 'center');
    const bw = 130, x = W / 2 - bw / 2;
    if (button(g, ctx, x, H / 2 - 22, bw, 20, 'RESUME')) this.paused = false;
    if (button(g, ctx, x, H / 2 + 2, bw, 20, 'SOUND: ' + (g.settings.sound ? 'ON' : 'OFF'), { color: COL.blue })) g.toggleSound();
    if (button(g, ctx, x, H / 2 + 26, bw, 20, 'SIM TO END', { color: COL.red })) this.simToEnd();
  }
}
