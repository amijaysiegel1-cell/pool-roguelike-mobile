// Match engine. Engine coordinates: the team with the ball (or the receiving team on a kick)
// always attacks +x; own goal line x=10, scoring line x=110. The renderer mirrors x when the
// opponent has the ball, so on screen the user always attacks to the right.
import { FW, FC } from './render.js';
import { sfx, cheer } from './audio.js';
import { lineup, pname, teamName } from './data.js';
import { unit, simDrive, fgProb, maxFG, bump } from './league.js';
import { rnd, irnd, clamp, gauss, pick } from './util.js';
import { drawMethods } from './matchdraw.js';

export const DIFF = {
  rookie: { opp: -9, react: 0.16, tack: -0.1, qb: -0.15, label: 'ROOKIE' },
  pro: { opp: 0, react: 0.05, tack: 0, qb: 0, label: 'PRO' },
  allstar: { opp: 4, react: 0, tack: 0.04, qb: 0.07, label: 'ALL-STAR' },
  legend: { opp: 8, react: -0.05, tack: 0.08, qb: 0.14, label: 'LEGEND' },
};
const ROUTES = {
  go: [[30, 0]], slant: [[2, 0], [14, 9]], out: [[8, 0], [8.5, -12]], dig: [[11, 0], [12, 15]],
  post: [[11, 0], [32, 10]], corner: [[11, 0], [28, -11]], curl: [[9, 0], [7.6, 1.2]],
  hitch: [[5.5, 0], [4.6, 0]], flat: [[1, -5], [3, -14]], seam: [[28, 1]], drag: [[2.5, 0], [4, 22]],
  wheel: [[1, -7], [4, -11], [30, -11]], whip: [[4, 3], [4.5, -6]], screen: [[-2.5, -6], [-2, -9]],
  comeback: [[14, 0], [11, -3]], fade: [[26, -4]],
};
const STOP = new Set(['curl', 'hitch', 'comeback', 'screen']);
const CONCEPTS = {
  quick: [
    { WR1: 'slant', WR2: 'out', X: 'hitch', RB: 'flat' },
    { WR1: 'hitch', WR2: 'slant', X: 'whip', RB: 'block' },
    { WR1: 'out', WR2: 'curl', X: 'slant', RB: 'flat' },
    { WR1: 'curl', WR2: 'hitch', X: 'drag', RB: 'flat' },
  ],
  deep: [
    { WR1: 'go', WR2: 'post', X: 'seam', RB: 'block' },
    { WR1: 'post', WR2: 'go', X: 'dig', RB: 'wheel' },
    { WR1: 'corner', WR2: 'dig', X: 'go', RB: 'flat' },
    { WR1: 'comeback', WR2: 'fade', X: 'post', RB: 'block' },
  ],
  pa: [
    { WR1: 'post', WR2: 'dig', X: 'drag', RB: 'block' },
    { WR1: 'go', WR2: 'comeback', X: 'corner', RB: 'block' },
  ],
  screen: [{ WR1: 'go', WR2: 'go', X: 'drag', RB: 'screen' }],
};
export const OFF_CALLS = [
  { id: 'dive', label: 'HB DIVE', kind: 'run', style: 'inside' },
  { id: 'toss', label: 'HB TOSS', kind: 'run', style: 'outside' },
  { id: 'quick', label: 'QUICK PASS', kind: 'pass', concept: 'quick' },
  { id: 'deep', label: 'DEEP SHOT', kind: 'pass', concept: 'deep' },
  { id: 'pa', label: 'PLAY ACTION', kind: 'pass', concept: 'pa' },
  { id: 'screen', label: 'HB SCREEN', kind: 'pass', concept: 'screen' },
];
export const DEF_CALLS = [
  { id: 'runstop', label: 'RUN STOP' },
  { id: 'zone', label: 'COVER 3 ZONE' },
  { id: 'man', label: 'MAN TO MAN' },
  { id: 'blitz', label: 'ALL-OUT BLITZ' },
  { id: 'prevent', label: 'PREVENT' },
];
const OKEYS = ['QB', 'RB', 'WR1', 'WR2', 'X', 'OL1', 'OL2', 'OL3'];
const DKEYS = ['DL1', 'DL2', 'DL3', 'LB1', 'LB2', 'CB1', 'CB2', 'S'];
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export class Match {
  constructor(game, cfg) {
    this.g = game; this.cfg = cfg;
    this.S = game.settings;
    this.D = DIFF[this.S.difficulty] || DIFF.pro;
    this.T = { user: cfg.user, opp: cfg.opp };
    this.LU = { user: lineup(cfg.user), opp: lineup(cfg.opp) };
    this.boost = { user: cfg.boost || { off: 0, def: 0, st: 0 }, opp: { off: this.D.opp, def: this.D.opp, st: this.D.opp * 0.5 } };
    this.qlen = this.S.qlen || 180;
    this.RUN = this.qlen * 0.075;
    this.score = { user: 0, opp: 0 };
    this.q = 1; this.clock = this.qlen;
    this.timeouts = { user: 3, opp: 3 };
    this.box = {};
    this.ts = { user: { py: 0, ry: 0, fd: 0, to: 0, plays: 0 }, opp: { py: 0, ry: 0, fd: 0, to: 0, plays: 0 } };
    this.players = []; this.O = {}; this.Dm = {};
    this.ball = { state: 'none', x: 60, y: FC, z: 0 };
    this.parts = []; this.pops = []; this.fx = [];
    this.banner = null; this.waits = [];
    this.t = 0; this.stateT = 0; this.paused = false;
    this.cam = { x: 60, shake: 0 };
    this.joy = null; this.touch = null; this.aim = null;
    this.log = [];
    // conditions
    const wpick = this.S.weather === 'random' ? pick(['clear', 'clear', 'clear', 'clear', 'rain', 'snow', 'wind']) : this.S.weather;
    this.weather = cfg.weather || wpick;
    this.night = cfg.night ?? (this.S.time === 'random' ? Math.random() < 0.4 : this.S.time === 'night');
    this.wind = this.weather === 'wind' ? rnd(-1, 1) * 14 : rnd(-1, 1) * 5;
    this.wx = { spd: this.weather === 'snow' ? 0.94 : 1, catch: this.weather === 'rain' ? -0.06 : this.weather === 'snow' ? -0.03 : 0, fum: this.weather === 'rain' ? 2 : 1 };
    this.initGraphics?.();
    this.start();
  }

  // ------------------------------------------------------------------ setup helpers
  other(tk) { return tk === 'user' ? 'opp' : 'user'; }
  get practice() { return this.mode === 'practice' || this.mode === 'dpractice'; }
  get flip() { return this.poss === 'opp'; }
  get userOnO() { return this.poss === 'user'; }
  get oTk() { return this.poss; }
  get dTk() { return this.other(this.poss); }

  start() {
    const sc = this.cfg.scenario || {};
    this.mode = sc.mode || 'game';
    if (sc.q) this.q = sc.q;
    if (sc.clock != null) this.clock = sc.clock;
    if (sc.us != null) this.score.user = sc.us;
    if (sc.them != null) this.score.opp = sc.them;
    if (sc.timeouts != null) this.timeouts.user = this.timeouts.opp = sc.timeouts;
    this.firstRecv = Math.random() < 0.5 ? 'user' : 'opp';
    if (this.mode === 'fg') { this.fgc = { made: 0, miss: 0, list: [20, 25, 30, 33, 36, 40, 43, 46, 49, 52, 55, 58, 61, 64], i: 0 }; this.nextFGC(); return; }
    if (sc.ot) {
      this.q = 5; this.overtime = true; this.clock = this.qlen; this.timeouts = { user: 2, opp: 2 };
      const recv = this.firstRecv;
      this.setBanner('OVERTIME', 'NEXT SCORE WINS - ' + this.T[recv].abbr + ' RECEIVE', 2.2);
      this.later(0.4, () => this.setupKickoff(this.other(recv)));
      return;
    }
    if (sc.poss) { this.drill = sc; this.newDrive(sc.poss, sc.x ?? 35, sc.down, sc.togo); return; }
    this.setBanner('KICKOFF', this.T[this.other(this.firstRecv)].abbr + ' KICK TO ' + this.T[this.firstRecv].abbr, 1.6);
    this.later(0.4, () => this.setupKickoff(this.other(this.firstRecv)));
  }

  mkEnt(side, tk, role, pl, x, y) {
    const b = this.boost[tk];
    const isDef = ['DL', 'LB', 'CB', 'S'].includes(pl.pos);
    const add = (k) => clamp((pl.r[k] || 40) + (k === 'kpw' || k === 'kac' ? b.st : isDef ? b.def : b.off), 1, 99);
    const e = {
      side, tk, role, pl, x, y, vx: 0, vy: 0, dvx: 0, dvy: 0, face: side === 'O' ? 1 : -1,
      spd: (4.4 + add('spd') * 0.05) * this.wx.spd, acc: 5.5 + add('agi') * 0.07,
      str: add('str'), agi: add('agi'), hnd: add('hnd'), arm: add('arm'), qacc: add('acc'), blk: add('blk'), tkl: add('tkl'), cov: add('cov'), awr: add('awr'), kpw: add('kpw'), kac: add('kac'),
      stun: 0, down: false, eng: null, engT: 0, blockCD: 0, tackCD: 0, mode: 'idle', anim: Math.random() * 4, pose: null, poseT: 0, react: 0, lunge: 0, jukeT: -1, slow: 0,
    };
    this.players.push(e);
    return e;
  }

  clearField() { this.players = []; this.O = {}; this.Dm = {}; this.carrier = null; this.uc = null; this.joy = null; this.touch = null; this.aim = null; }

  later(t, fn) { this.waits.push({ t, fn }); }
  setBanner(text, sub = '', dur = 1.6, color = '#ffd23f') { this.banner = { text, sub, t: 0, dur, color }; }
  pop(text, x, y, color = '#ffffff') { const row = this.pops.filter((q) => q.t < 0.7).length; this.pops.push({ text, x: this.rx(x), y, color, t: 0, row }); }
  dust(x, y, n = 6) { x = this.rx(x); for (let i = 0; i < n; i++) this.parts.push({ x, y, z: 0.2, vx: rnd(-2, 2), vy: rnd(-1.5, 1.5), vz: rnd(1, 4), life: rnd(0.3, 0.7), col: this.weather === 'snow' ? '#ffffff' : '#c9b48a' }); }
  stat(p, k, v = 1) { if (p) bump(this.box, p.pl || p, k, v); }
  teamOf(e) { return this.T[e.tk]; }
  yardText(x, tk = this.poss) {
    // x in tk's engine coordinates
    const yd = Math.round(x - 10);
    if (yd === 50) return 'MIDFIELD';
    return yd < 50 ? this.T[tk].abbr + ' ' + yd : this.T[this.other(tk)].abbr + ' ' + (100 - yd);
  }

  // ------------------------------------------------------------------ drives & formations
  newDrive(tk, x, down = 1, togo = null) {
    if (this.practice) { const want = this.mode === 'dpractice' ? 'opp' : 'user'; if (tk !== want) { tk = want; x = 35; this.ballY = FC; } }
    this.poss = tk;
    this.los = clamp(x, 11, 109);
    this.down = down;
    this.togo = togo ?? Math.min(10, 110 - this.los);
    if (!this.ballY) this.ballY = FC;
    this.driveStart = this.los;
    this.drivePlays = 0;
    this.kind = 'scrimmage';
    if (tk === 'opp' && this.S.defense === 'sim' && this.mode === 'game') return this.startSimDrive();
    this.toCall();
  }

  toCall() {
    this.clearField();
    this.state = 'call'; this.stateT = 0;
    this.aiTimeouts();
    this.expiring = this.pendingRunoff > 0 && this.clock - this.pendingRunoff <= 0 && !this.practice;
    if (this.expiring && (this.timeouts.user <= 0 || this.kind === 'twopt')) { this.expiring = false; this.applyRunoff(); if (this.state !== 'call') return; }
    this.play = null; this.defCall = null;
    this.formation(this.los, 'base');
    this.cam.target = this.rx(this.los) + (this.userOnO ? 8 : -8);
    if (this.poss === 'opp') {
      this.oppCall = this.aiOffCall();
      if (this.oppCall.special) { this.state = 'aiwait'; this.later(0.9, () => this.runOppSpecial(this.oppCall.special)); }
    }
  }

  // Build both sides around line of scrimmage L. form: 'base' | 'pass' | 'run'
  formation(L, form, dcall = 'zone') {
    this.clearField();
    const by = this.ballY = clamp(this.ballY || FC, 14, FW - 14);
    const oL = this.LU[this.oTk], dL = this.LU[this.dTk];
    const O = this.O, D = this.Dm, ot = this.oTk, dt = this.dTk;
    const run = form === 'run';
    O.OL1 = this.mkEnt('O', ot, 'OL', oL.OL[0], L - 0.7, by - 1.5);
    O.OL2 = this.mkEnt('O', ot, 'OL', oL.OL[1], L - 0.7, by);
    O.OL3 = this.mkEnt('O', ot, 'OL', oL.OL[2], L - 0.7, by + 1.5);
    O.QB = this.mkEnt('O', ot, 'QB', oL.QB[0], L - 4.5, by);
    O.RB = this.mkEnt('O', ot, 'RB', oL.RB[0], L - 7, by + (run ? 0 : 1.4));
    O.WR1 = this.mkEnt('O', ot, 'WR1', oL.WR[0], L - 0.8, Math.max(3.5, by - 16));
    O.WR2 = this.mkEnt('O', ot, 'WR2', oL.WR[1], L - 0.8, Math.min(FW - 3.5, by + 16));
    O.X = run ? this.mkEnt('O', ot, 'TE', oL.TE[0], L - 0.9, by + 3) : this.mkEnt('O', ot, 'WR3', oL.WR[2], L - 1.2, by - 8);
    const dlY = [by - 2.4, by + 0.4, by + 2.6];
    D.DL1 = this.mkEnt('D', dt, 'DL', dL.DL[0], L + 0.9, dlY[0]);
    D.DL2 = this.mkEnt('D', dt, 'DL', dL.DL[1], L + 0.9, dlY[1]);
    D.DL3 = this.mkEnt('D', dt, 'DL', dL.DL[2], L + 0.9, dlY[2]);
    const lbx = dcall === 'runstop' || dcall === 'blitz' ? L + 2.8 : dcall === 'prevent' ? L + 6 : L + 4.5;
    D.LB1 = this.mkEnt('D', dt, 'LB', dL.LB[0], lbx, by - 3);
    D.LB2 = this.mkEnt('D', dt, 'LB', dL.LB[1], lbx, by + 3);
    const cbx = dcall === 'man' || dcall === 'blitz' || dcall === 'runstop' ? L + 2 : dcall === 'prevent' ? L + 10 : L + 6.5;
    D.CB1 = this.mkEnt('D', dt, 'CB', dL.CB[0], cbx, O.WR1.y + 0.5);
    D.CB2 = this.mkEnt('D', dt, 'CB', dL.CB[1], cbx, O.WR2.y - 0.5);
    D.S = this.mkEnt('D', dt, 'S', dL.S[0], dcall === 'prevent' ? L + 20 : dcall === 'runstop' ? L + 8 : L + 12, by + (dcall === 'man' ? -4 : 0));
    for (const p of this.players) { p.hx = p.x; p.hy = p.y; p.face = p.side === 'O' ? 1 : -1; }
    this.ball = { state: 'spot', x: L, y: by, z: 0.15 };
  }

  rx(x) { return this.flip ? 120 - x : x; }

  // ------------------------------------------------------------------ play calling
  aiOffCall() {
    const tk = this.poss, lead = this.score[tk] - this.score[this.other(tk)];
    const late = this.q >= 4 && this.clock < this.qlen * 0.5;
    const half = this.q === 2 && this.clock < this.qlen * 0.3;
    const strat = this.T[tk].strategy || { pass: 50, aggr: 50 };
    const U = this.LU[tk];
    if (this.kind === 'twopt') return Math.random() < 0.55 ? OFF_CALLS[2] : OFF_CALLS[0];
    // kneel out the clock
    if (late && lead > 0 && this.clock < (4 - this.down + 1) * (this.RUN + 2)) return { id: 'kneel', kind: 'kneel' };
    if (this.down === 4) {
      const dist = 110 - this.los + 17;
      const fp = fgProb(dist, U.K[0].r.kpw + this.boost[tk].st, U.K[0].r.kac + this.boost[tk].st);
      const need = late && lead < 0;
      const needTD = need && lead < -3;
      const lastPlay = (late || half) && this.clock < this.RUN + 4;
      if (lastPlay && fp > 0.15 && (!needTD || this.q === 2) && lead >= -3) return { special: 'fg' };
      const go = needTD || (need && fp < 0.3) || (this.togo <= 1 && this.los > 55 && Math.random() < 0.25 + strat.aggr / 200) || (this.togo <= 2 && this.los > 82 && fp < 0.5);
      if (!go) return { special: fp > 0.4 ? 'fg' : 'punt' };
    }
    if (half && this.clock < this.RUN + 4 && this.los > 70) {
      const fp = fgProb(110 - this.los + 17, U.K[0].r.kpw, U.K[0].r.kac);
      if (fp > 0.3) return { special: 'fg' };
    }
    let passP = 0.45 + (strat.pass - 50) / 160;
    if (this.togo >= 7) passP += 0.25;
    if (this.togo <= 2) passP -= 0.25;
    if (late && lead < 0) passP += 0.3;
    if (late && lead > 0) passP -= 0.3;
    if (Math.random() < clamp(passP, 0.1, 0.92)) {
      const deep = this.togo > 9 || (late && lead < -7) ? 0.55 : 0.25;
      return Math.random() < deep ? OFF_CALLS[3] : Math.random() < 0.15 ? OFF_CALLS[4] : Math.random() < 0.1 ? OFF_CALLS[5] : OFF_CALLS[2];
    }
    return Math.random() < 0.6 ? OFF_CALLS[0] : OFF_CALLS[1];
  }

  aiDefCall() {
    const strat = this.T[this.dTk].strategy || { blitz: 40 };
    const lead = this.score[this.dTk] - this.score[this.oTk];
    if (this.q >= 4 && this.clock < this.qlen * 0.3 && lead > 0 && lead <= 8) return Math.random() < 0.5 ? 'prevent' : 'zone';
    if (this.togo <= 2) return Math.random() < 0.6 ? 'runstop' : 'man';
    if (Math.random() < 0.12 + (strat.blitz || 40) / 400) return 'blitz';
    if (this.togo >= 10) return Math.random() < 0.6 ? 'zone' : 'man';
    return pick(['zone', 'man', 'zone', 'runstop']);
  }

  // user (offense) picked a play
  callPlay(call) {
    if (call.id === 'kneel') { this.play = { kind: 'kneel' }; this.defCall = 'runstop'; }
    else {
      this.play = { ...call };
      if (call.kind === 'pass') this.play.routes = { ...pick(CONCEPTS[call.concept]) };
      if (call.kind === 'run') this.play.dir = Math.random() < 0.5 ? -1 : 1;
      this.defCall = this.aiDefCall();
    }
    this.toPresnap();
  }
  // user (defense) picked a call
  callDefense(id) {
    this.defCall = id;
    this.play = { ...this.oppCall };
    if (this.play.kind === 'pass') this.play.routes = { ...pick(CONCEPTS[this.play.concept]) };
    if (this.play.kind === 'run') this.play.dir = Math.random() < 0.5 ? -1 : 1;
    this.toPresnap();
    this.later(1.3 + (this.S.hints ? 0.5 : 0), () => { if (this.state === 'presnap') this.snap(); });
  }

  toPresnap() {
    const form = this.play.kind === 'run' || this.play.concept === 'pa' || this.play.kind === 'kneel' ? 'run' : 'pass';
    this.formation(this.los, form, this.defCall);
    this.state = 'presnap'; this.stateT = 0;
    if (!this.userOnO) this.uc = this.Dm.LB1;
    this.assignRoutes();
    this.cam.target = this.rx(this.los) + (this.userOnO ? 8 : -8);
  }

  assignRoutes() {
    const p = this.play, O = this.O, by = this.ballY;
    for (const k of ['WR1', 'WR2', 'X', 'RB']) {
      const e = O[k];
      e.route = null; e.wp = [];
      if (p.kind !== 'pass') continue;
      const r = p.routes[k];
      if (!r || r === 'block') { e.mode = 'protect'; continue; }
      const inside = e.y < by ? 1 : e.y > by ? -1 : k === 'RB' ? -1 : 1;
      e.route = r;
      e.wp = ROUTES[r].map(([f, s]) => ({ x: e.x + f, y: clamp(e.y + s * inside, 1, FW - 1) }));
    }
  }

  // ------------------------------------------------------------------ snap & play start
  snap() {
    if (this.state !== 'presnap') return;
    this.applyRunoff();
    if (this.state !== 'presnap') return;
    this.state = 'live'; this.stateT = 0; this.phase = 'snap';
    this.playT = 0;
    this.drivePlays++; this.ts[this.oTk].plays++;
    sfx.hike();
    const O = this.O, Dm = this.Dm, L = this.los, p = this.play;
    this.ball = { state: 'snap', x: L, y: this.ballY, z: 0.5, t: 0 };
    this.passer = null; this.carrier = null; this.intended = null; this.passPlay = false;
    this.qbT = 0; this.qbNext = 0;
    for (const e of this.players) e.mode = 'idle';
    // offense assignments
    for (const k of ['OL1', 'OL2', 'OL3']) O[k].mode = p.kind === 'run' ? 'runblock' : 'passblock';
    if (p.kind === 'kneel') { for (const e of this.players) e.mode = 'idle'; }
    if (p.kind === 'run') {
      O.X.mode = 'runblock'; O.WR1.mode = 'runblock'; O.WR2.mode = 'runblock';
      const hole = p.style === 'inside' ? this.ballY + p.dir * 1.6 : clamp(this.ballY + p.dir * 9, 4, FW - 4);
      this.hole = { x: L + (p.style === 'inside' ? 0.5 : -1.5), y: hole };
      O.RB.mode = 'takehand';
      O.QB.mode = 'handoff';
    } else if (p.kind === 'pass') {
      for (const k of ['WR1', 'WR2', 'X', 'RB']) if (O[k].route) O[k].mode = 'route';
      O.QB.mode = 'drop';
      if (O.X.role === 'TE' && !O.X.route) O.X.mode = 'passblock';
    }
    // defense assignments
    const dc = this.defCall || 'zone';
    for (const k of ['DL1', 'DL2', 'DL3']) Dm[k].mode = 'rush';
    const zoneSpots = {
      LB1: { x: L + 7, y: this.ballY - 7 }, LB2: { x: L + 7, y: this.ballY + 7 },
      CB1: { x: L + 14, y: Math.max(6, this.ballY - 15) }, CB2: { x: L + 14, y: Math.min(FW - 6, this.ballY + 15) },
      S: { x: L + 18, y: this.ballY },
    };
    if (dc === 'prevent') { zoneSpots.CB1.x = zoneSpots.CB2.x = L + 22; zoneSpots.S.x = L + 30; zoneSpots.LB1.x = zoneSpots.LB2.x = L + 10; }
    const setZone = (k) => { Dm[k].mode = 'zone'; Dm[k].zone = zoneSpots[k]; };
    const setMan = (k, tgt) => { Dm[k].mode = 'man'; Dm[k].man = tgt; };
    if (dc === 'zone' || dc === 'prevent') ['LB1', 'LB2', 'CB1', 'CB2', 'S'].forEach(setZone);
    else if (dc === 'man') { setMan('CB1', O.WR1); setMan('CB2', O.WR2); setMan('LB1', O.X); setMan('LB2', O.RB); setZone('S'); }
    else if (dc === 'blitz') { Dm.LB1.mode = 'rush'; Dm.LB2.mode = 'rush'; setMan('CB1', O.WR1); setMan('CB2', O.WR2); setMan('S', O.X); }
    else { // runstop
      Dm.LB1.mode = 'read'; Dm.LB2.mode = 'read'; setMan('CB1', O.WR1); setMan('CB2', O.WR2); Dm.S.mode = 'read';
      Dm.LB1.zone = zoneSpots.LB1; Dm.LB2.zone = zoneSpots.LB2; Dm.S.zone = { x: L + 10, y: this.ballY };
    }
    const userD = !this.userOnO;
    for (const d of this.players) if (d.side === 'D') {
      const ai = d.tk === 'opp';
      d.react = ai ? rnd(0.15, 0.4) + this.D.react : rnd(0.12, 0.35);
      if (p.concept === 'pa' && (d.role === 'LB' || d.role === 'S')) { d.react += 0.35; d.biteT = 0.5; }
    }
    if (p.concept === 'pa') this.fakeT = 0.6;
    this.readT = p.kind === 'run' ? rnd(0.15, 0.4) : rnd(0.35, 0.7);
    if (dc === 'runstop') this.readT *= 0.6;
    this.isRun = p.kind === 'run';
    this.kneel = p.kind === 'kneel';
    if (userD && this.S.autoSwitch && !this.uc) this.uc = Dm.LB1;
    this.qbRead = { delay: rnd(0.5, 1.0) - this.D.qb, hold: 4.2 };
  }

  applyRunoff() {
    const r = this.pendingRunoff || 0;
    this.pendingRunoff = 0;
    if (r <= 0 || this.mode !== 'game' && this.mode !== 'drill') return;
    this.clock -= r;
    if (this.clock <= 0) {
      this.clock = 0;
      this.clearField();
      this.endQuarter(() => this.resumeAfterQuarter());
    }
  }
  resumeAfterQuarter() {
    // continue the same drive (quarters 1 & 3)
    this.toCall();
  }

  // ------------------------------------------------------------------ input
  inUI(x, y) { return this.uiHit ? this.uiHit(x, y) : false; }
  pointerDown(x, y) {
    if (this.paused || this.inUI(x, y)) return;
    const now = performance.now();
    if (this.state === 'presnap' && !this.userOnO) { this.selectDefenderAt(x, y); return; }
    if (this.state === 'kickaim') { this.aim = { sx: x, sy: y, cx: x, cy: y, t: now }; return; }
    if (this.state !== 'live') return;
    const userCarrier = this.carrier && this.carrier.tk === 'user' && this.phase === 'run';
    if (this.userOnO && !userCarrier && this.O.QB && this.ball.holder === this.O.QB && (this.phase === 'pocket' || this.phase === 'drop')) {
      this.aim = { sx: x, sy: y, cx: x, cy: y, t: now };
    } else if (userCarrier) {
      this.touch = { sx: x, sy: y, ly: y, lt: now, t: now, juked: false, moved: 0 };
    } else if (this.uc) {
      this.joy = { ox: x, oy: y, x, y, t: now, moved: 0 };
    }
  }
  pointerMove(x, y) {
    if (this.aim) { this.aim.cx = x; this.aim.cy = y; }
    if (this.joy) { this.joy.x = x; this.joy.y = y; this.joy.moved = Math.max(this.joy.moved, Math.hypot(x - this.joy.ox, y - this.joy.oy)); }
    const tc = this.touch;
    if (tc) {
      const now = performance.now(), dy = y - tc.sy;
      tc.moved = Math.max(tc.moved, Math.hypot(x - tc.sx, dy));
      const vel = (y - tc.ly) / Math.max(1, now - tc.lt);
      if (!tc.juked && now - tc.t < 260 && Math.abs(dy) > 12 && Math.abs(vel) > 0.12) { this.juke(Math.sign(dy)); tc.juked = true; tc.sy = y; }
      this.steer = clamp(((y - tc.sy) / 20) * (this.S.swipeSens || 1), -1, 1);
      tc.ly = y; tc.lt = now;
    }
  }
  pointerUp(x, y) {
    const now = performance.now();
    if (this.aim) {
      const a = this.aim; this.aim = null;
      const len = Math.hypot(a.sx - a.cx, a.sy - a.cy);
      if (this.state === 'kickaim') { if (len > 14) this.launchUserKick(a); }
      else if (this.state === 'live' && (this.phase === 'pocket' || this.phase === 'drop') && this.ball.holder === this.O.QB) {
        if (len < 8 && now - a.t < 320) this.startScramble();
        else if (len >= 10) this.userThrow(a);
      }
    }
    if (this.touch) {
      const tc = this.touch; this.touch = null; this.steer = 0;
      if (this.state === 'live' && tc.moved < 9 && now - tc.t < 260) this.dive();
    }
    if (this.joy) {
      const j = this.joy; this.joy = null;
      if (this.state === 'live' && j.moved < 9 && now - j.t < 260) this.lunge();
    }
  }
  keyDown(k) {
    if (k === 'Escape' || k === 'p') { this.paused = !this.paused; return; }
    if (this.state === 'presnap' && this.userOnO && (k === ' ' || k === 'Enter')) { this.snap(); return; }
    if (this.state !== 'live') return;
    if (k === ' ') { if (this.carrier?.tk === 'user') this.dive(); else if (this.uc) this.lunge(); }
    if (k === 'a' || k === 'q') this.juke(-1);
    if (k === 'z' || k === 'd') this.juke(1);
    if (this.userOnO && this.phase === 'pocket' && this.ball.holder === this.O.QB) {
      const map = { 1: 'WR1', 2: 'WR2', 3: 'X', 4: 'RB' };
      if (map[k]) this.throwTo(this.O.QB, this.O[map[k]]);
      if (k === 'r') this.startScramble();
    }
    if (k === 'Tab' || k === 's') this.switchDefender();
  }

  selectDefenderAt(x, y) {
    let best = null, bd = 16;
    for (const d of this.players) {
      if (d.side !== 'D' || d.tk !== 'user') continue;
      const s = this.toScreen(d);
      const dd = Math.hypot(s.x - x, s.y - 8 - y);
      if (dd < bd) { bd = dd; best = d; }
    }
    if (best) { this.uc = best; sfx.click(); }
  }
  switchDefender() {
    if (this.userOnO || !this.players.length) return;
    const tgt = this.carrier || (this.ball.state === 'air' ? { x: this.ball.tx, y: this.ball.ty } : this.ball);
    let best = null, bd = 1e9;
    for (const d of this.players) {
      if (d.side !== 'D' || d.tk !== 'user' || d === this.carrier) continue;
      const dd = dist(d, tgt) + (d.eng ? 4 : 0) + (d.stun > 0 ? 3 : 0);
      if (dd < bd) { bd = dd; best = d; }
    }
    if (best && best !== this.uc) { this.uc = best; sfx.click(); }
  }

  // ------------------------------------------------------------------ actions
  aimTarget(a) {
    const qb = this.O.QB;
    const K = 3.0 * (this.S.aimSens || 1);
    const inv = this.S.invertAim ? -1 : 1;
    const v = this.view;
    let wx = ((a.sx - a.cx) * inv * K) / 8, wy = ((a.sy - a.cy) * inv * K) / (v ? v.PY * 0.85 : 2.4);
    const d = Math.hypot(wx, wy);
    const maxD = 30 + qb.arm * 0.4;
    if (d > maxD) { wx *= maxD / d; wy *= maxD / d; }
    return { x: qb.x + wx, y: clamp(qb.y + wy, -1, FW + 1), d: Math.min(d, maxD) };
  }
  pressured(qb) { return this.players.some((d) => d.side === 'D' && !d.eng && d.stun <= 0 && dist(d, qb) < 2.4); }
  userThrow(a) {
    const t = this.aimTarget(a);
    if (t.d < 2) return;
    this.throwBall(this.O.QB, t.x, t.y, null);
  }
  throwTo(qb, r, away = false) {
    const v = 17 + qb.arm * 0.12;
    let tx = r.x, ty = r.y;
    for (let i = 0; i < 3; i++) {
      const T = 0.25 + Math.hypot(tx - qb.x, ty - qb.y) / v;
      tx = r.x + r.vx * T * 0.95; ty = r.y + r.vy * T * 0.95;
    }
    if (away) { ty = ty < FC ? -2.5 : FW + 2.5; tx += 3; }
    this.throwBall(qb, tx, clamp(ty, -3, FW + 3), r);
  }
  throwBall(qb, tx, ty, intended) {
    const d = Math.hypot(tx - qb.x, ty - qb.y);
    const press = this.pressured(qb);
    const sigma = (0.2 + d * 0.016) * (1.6 - qb.qacc / 100) * (press ? 1.6 : 1) * (this.weather === 'rain' ? 1.15 : 1) * (this.weather === 'wind' ? 1.2 : 1);
    tx += gauss() * sigma; ty += gauss() * sigma;
    const v = 17 + qb.arm * 0.12;
    const T = 0.25 + d / v;
    this.ball = { state: 'air', x: qb.x + 0.3, y: qb.y, z: 2, x0: qb.x + 0.3, y0: qb.y, tx, ty, T, t: 0, h: 0.5 + d * 0.1, pass: true };
    this.phase = 'air';
    this.passer = qb;
    qb.pose = 'throw'; qb.poseT = 0.3;
    this.stat(qb, 'pa');
    sfx.throw();
    // who is the ball for
    let best = intended, bd = 1e9;
    if (!best) for (const k of ['WR1', 'WR2', 'X', 'RB']) {
      const r = this.O[k];
      if (r.mode === 'protect' || r.mode === 'passblock') continue;
      const dd = Math.hypot(r.x + r.vx * T * 0.6 - tx, r.y + r.vy * T * 0.6 - ty);
      if (dd < bd) { bd = dd; best = r; }
    }
    this.intended = best && (intended || bd < T * best.spd + 3.5) ? best : null;
    if (this.intended) { this.intended.mode = 'catch'; }
    for (const e of this.players) {
      if (e.side !== 'D' || e.eng || e.mode === 'rush') continue;
      const reach = Math.hypot(e.x - tx, e.y - ty) / e.spd;
      if (reach < T + 0.3) { e.mode = 'ball'; e.react = rnd(0.1, 0.3) + (e.tk === 'opp' ? this.D.react : 0); }
    }
    if (!this.userOnO && this.S.autoSwitch && !this.joy) {
      let b = null, bdd = 1e9;
      for (const e of this.players) if (e.side === 'D' && e.tk === 'user' && !e.eng && e.mode !== 'rush') { const dd = Math.hypot(e.x - tx, e.y - ty); if (dd < bdd) { bdd = dd; b = e; } }
      if (b) this.uc = b;
    }
  }

  startScramble() {
    const qb = this.O.QB;
    this.toCarrier(qb, 0.15);
    this.pop('SCRAMBLE!', qb.x, qb.y, '#ffd23f');
  }

  // someone has the ball and is running with it
  toCarrier(c, react = 0.2) {
    this.phase = 'run';
    this.ball = { state: 'held', holder: c, x: c.x, y: c.y, z: 1 };
    this.carrier = c;
    c.mode = 'carry';
    c.startX = c.x;
    if (c.eng) { c.eng.eng = null; c.eng = null; }
    for (const e of this.players) {
      if (e === c) continue;
      const tackler = e.side !== c.side;
      if (tackler) { if (e.mode !== 'rush' || !e.eng) e.mode = 'pursue'; e.react = Math.max(e.react, react + rnd(0, 0.25) + (e.tk === 'opp' ? this.D.react : 0)); }
      else if (!e.eng) e.mode = 'escort';
    }
    // auto-switch the user's defender to whoever can make the play
    if (c.tk !== 'user' && this.S.autoSwitch && !this.joy) {
      let b = null, bd = 1e9;
      for (const e of this.players) if (e.tk === 'user' && e.side !== c.side && e.stun <= 0) { const dd = dist(e, c) + (e.eng ? 3 : 0); if (dd < bd) { bd = dd; b = e; } }
      if (b && (!this.uc || dist(this.uc, c) > bd + 3)) this.uc = b;
    }
    if (c.tk === 'user') { this.uc = null; this.joy = null; }
  }

  juke(dir) {
    const c = this.carrier;
    if (!c || c.tk !== 'user' || this.phase !== 'run') return;
    if (c.jukeT > -0.25 || c.diveT > 0) return;
    c.jukeT = 0.26; c.jukeDir = dir;
    sfx.juke();
  }
  dive() {
    const c = this.carrier;
    if (!c || c.tk !== 'user' || this.phase !== 'run' || c.diveT > 0) return;
    // in the end zone after a kick catch: take a knee for a touchback
    if (this.kind !== 'scrimmage' && c.side === 'O' && c.x <= 10) { this.endPlay({ type: 'touchback' }); return; }
    c.diveT = 0.32;
  }
  lunge() {
    const d = this.uc;
    if (!d || d.stun > 0 || d.lunge > 0 || d.eng) return;
    d.lunge = 0.34;
    let dir = { x: d.vx, y: d.vy };
    const tgt = this.carrier || (this.ball.state === 'held' ? this.ball.holder : null);
    if (tgt && tgt.side !== d.side && dist(d, tgt) < 3.5) dir = { x: tgt.x - d.x, y: tgt.y - d.y };
    if (this.ball.state === 'air' && Math.hypot(this.ball.tx - d.x, this.ball.ty - d.y) < 3) { dir = { x: this.ball.tx - d.x, y: this.ball.ty - d.y }; d.jump = 0.5; }
    const m = Math.hypot(dir.x, dir.y) || 1;
    d.lx = dir.x / m; d.ly = dir.y / m;
    sfx.juke();
  }

  // ------------------------------------------------------------------ update loop
  update(dt) {
    if (this.paused) return;
    this.t += dt; this.stateT += dt;
    if (this.banner) { this.banner.t += dt; if (this.banner.t > this.banner.dur) this.banner = null; }
    for (const w of this.waits.slice()) { w.t -= dt; if (w.t <= 0) { this.waits.splice(this.waits.indexOf(w), 1); w.fn(); } }
    for (const p of this.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vz -= 20 * dt; if (p.z < 0) { p.z = 0; p.vx *= 0.5; p.vy *= 0.5; } p.life -= dt; }
    this.parts = this.parts.filter((p) => p.life > 0);
    for (const p of this.pops) p.t += dt;
    this.pops = this.pops.filter((p) => p.t < 1.1);
    this.cam.shake = Math.max(0, this.cam.shake - dt * 8);
    if (this.state === 'live') this.updateLive(dt);
    else if (this.state === 'dead' || this.state === 'call' || this.state === 'presnap' || this.state === 'aiwait' || this.state === 'kickaim') {
      for (const p of this.players) { this.idleMove(p, dt); this.move(p, dt); }
      if (this.ball.state === 'loose') this.updateLoose(dt);
    } else if (this.state === 'fgfly') this.updateFG(dt);
    else if (this.state === 'sim') this.updateSim(dt);
    this.updateCamera(dt);
  }

  idleMove(p, dt) {
    if (this.state === 'dead') { p.dvx *= 0.9; p.dvy *= 0.9; return; }
    if (p.hx != null) { this.seek(p, p.hx, p.hy, 0.5, true); }
  }

  updateLive(dt) {
    this.playT += dt;
    if (this.kind !== 'twopt' && !this.practice && this.mode !== 'fg') this.clock = Math.max(0, this.clock - dt);
    const b = this.ball;
    if (this.fakeT > 0) this.fakeT -= dt;
    if (b.state === 'snap') {
      b.t += dt;
      const qb = this.O.QB, u = Math.min(1, b.t / 0.22);
      b.x = this.los + (qb.x - this.los) * u; b.y = this.ballY + (qb.y - this.ballY) * u; b.z = 0.5 + u * 0.7;
      if (u >= 1) {
        this.ball = { state: 'held', holder: qb, x: qb.x, y: qb.y, z: 1 };
        this.phase = this.kneel ? 'kneel' : this.isRun ? 'handoff' : 'drop';
        if (this.kneel) { qb.pose = 'kneel'; qb.poseT = 3; this.later(0.5, () => this.endPlay({ type: 'down', x: qb.x, c: qb })); this.phase = 'done'; }
      }
    }
    if (b.state === 'air') this.updateBallAir(dt);
    else if (b.state === 'kick') this.updateKickBall(dt);
    else if (b.state === 'loose') this.updateLoose(dt);
    for (const p of this.players) {
      if (p.stun > 0) { p.stun -= dt; p.dvx = 0; p.dvy = 0; if (p.stun <= 0) p.down = false; }
      if (p.blockCD > 0) p.blockCD -= dt;
      if (p.tackCD > 0) p.tackCD -= dt;
      if (p.react > 0) p.react -= dt;
      if (p.poseT > 0) { p.poseT -= dt; if (p.poseT <= 0) p.pose = null; }
      if (p.stun > 0) continue;
      if (p === this.carrier) this.carrierMove(p, dt);
      else if (p === this.uc && (this.joy || this.keyDir())) this.userDefMove(p, dt);
      else if (p.side === 'O') this.aiO(p, dt);
      else this.aiD(p, dt);
      if (p.lunge > 0) this.lungeMove(p, dt);
    }
    this.blocking(dt);
    for (const p of this.players) this.move(p, dt);
    this.separate();
    if (this.ball.state === 'held') { const h = this.ball.holder; this.ball.x = h.x; this.ball.y = h.y; }
    if (this.state !== 'live') return;
    if (this.carrier && this.phase === 'run') this.checkCarrier();
    else if (this.ball.state === 'held' && this.ball.holder === this.O.QB && (this.phase === 'pocket' || this.phase === 'drop' || this.phase === 'handoff')) this.checkSack();
  }

  seek(p, tx, ty, f = 1, arrive = false) {
    const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
    if (d < 0.05) { p.dvx = 0; p.dvy = 0; return d; }
    let s = p.spd * f;
    if (arrive) s = Math.min(s, d * 3.2);
    p.dvx = (dx / d) * s; p.dvy = (dy / d) * s;
    return d;
  }

  move(p, dt) {
    const k = Math.min(1, dt * p.acc);
    if (!p.eng) { p.vx += (p.dvx - p.vx) * k; p.vy += (p.dvy - p.vy) * k; }
    if (p.down && p.stun <= 0 && this.state !== 'live') { p.vx *= 0.85; p.vy *= 0.85; }
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p !== this.carrier) p.y = clamp(p.y, -4, FW + 4);
    const sp = Math.hypot(p.vx, p.vy);
    p.anim += sp * dt * 1.6;
    if (Math.abs(p.vx) > 0.5 && !p.eng) p.face = Math.sign(p.vx);
    p.moving = sp > 0.6;
  }

  separate() {
    const ps = this.players;
    for (let i = 0; i < ps.length; i++) {
      const a = ps[i];
      for (let j = i + 1; j < ps.length; j++) {
        const b = ps[j];
        if (a.eng === b || a.down || b.down) continue;
        const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
        if (d2 > 0.5 || d2 < 1e-6) continue;
        const d = Math.sqrt(d2), push = (0.71 - d) * 0.5, nx = dx / d, ny = dy / d;
        const ca = a === this.carrier ? 0.25 : 1, cb = b === this.carrier ? 0.25 : 1;
        a.x -= nx * push * ca; a.y -= ny * push * ca; b.x += nx * push * cb; b.y += ny * push * cb;
      }
    }
  }

  // ---------------- user control
  carrierMove(c, dt) {
    if (c.tk !== 'user') return this.aiCarrier(c, dt);
    const dirX = c.side === 'O' ? 1 : -1;
    if (c.slow > 0) c.slow -= dt;
    const sp = c.spd * (c.slow > 0 ? 0.72 : 1);
    if (c.diveT > 0) {
      c.diveT -= dt;
      c.dvx = c.vx = sp * 1.15 * dirX; c.dvy = c.vy = 0;
      if (c.diveT <= 0) { c.down = true; c.dove = true; this.endPlay({ type: 'down', x: c.x + 0.3 * dirX, c, dive: true }); }
      return;
    }
    if (c.jukeT > 0) { c.jukeT -= dt; c.dvx = c.vx = sp * 0.55 * dirX; c.dvy = c.vy = c.jukeDir * sp * 1.2; return; }
    c.jukeT -= dt;
    const keys = this.g.keys;
    let steer = (this.steer || 0) + (keys.has('ArrowUp') || keys.has('w') ? -1 : 0) + (keys.has('ArrowDown') ? 1 : 0);
    // until the user touches, follow the designed path (handoff hole, or the kick catch)
    if (!this.touch && Math.abs(steer) < 0.05 && c.auto && c.auto.t > 0) { c.auto.t -= dt; steer = clamp((c.auto.y - c.y) / 2.5, -1, 1); }
    steer = clamp(steer, -1, 1);
    const vy = steer * sp * 0.82;
    c.dvx = Math.sqrt(Math.max(0, sp * sp - vy * vy)) * dirX; c.dvy = vy;
  }

  keyDir() {
    const k = this.g.keys;
    if (!k || !k.size) return null;
    const x = (k.has('ArrowRight') ? 1 : 0) - (k.has('ArrowLeft') ? 1 : 0), y = (k.has('ArrowDown') ? 1 : 0) - (k.has('ArrowUp') ? 1 : 0);
    return x || y ? { x, y } : null;
  }

  userDefMove(d, dt) {
    const j = this.joy, kd = j ? null : this.keyDir();
    let dx = j ? j.x - j.ox : kd.x * 30, dy = j ? j.y - j.oy : kd.y * 30;
    const m = Math.hypot(dx, dy);
    if (m < 5) { d.dvx *= 0.8; d.dvy *= 0.8; return; }
    // screen direction -> world direction (y squashed by the camera), mirrored when we defend
    let wx = dx / 8, wy = dy / (this.view ? this.view.PY : 2.4);
    if (this.flip) wx = -wx;
    const n = Math.hypot(wx, wy) || 1;
    const f = clamp(m / 26, 0.35, 1);
    d.dvx = (wx / n) * d.spd * f; d.dvy = (wy / n) * d.spd * f;
  }

  lungeMove(p, dt) {
    p.lunge -= dt;
    p.dvx = p.vx = p.lx * p.spd * 1.35; p.dvy = p.vy = p.ly * p.spd * 1.35;
    if (p.lunge <= 0) {
      if (p.jump > 0) { p.jump = 0; return; }
      p.stun = 0.55; p.down = true;
      this.dust(p.x, p.y, 3);
    }
  }

  // ---------------- offense AI
  aiO(p, dt) {
    const b = this.ball, L = this.los;
    const kc = this.kind !== 'scrimmage';
    if (kc) return this.aiKickO(p, dt);
    if (p.react > 0) { p.dvx = 0; p.dvy = 0; return; }
    switch (p.mode) {
      case 'passblock': return this.passBlock(p);
      case 'runblock': return this.runBlock(p);
      case 'protect': return this.passBlock(p, true);
      case 'escort': return this.escort(p);
      case 'pursue': return this.pursue(p);
      case 'route': return this.followRoute(p);
      case 'catch': {
        if (b.state !== 'air') { p.mode = 'route'; return; }
        return this.seek(p, b.tx, b.ty, 1, true);
      }
      case 'drop': {
        const tx = this.play.concept === 'screen' ? L - 7.5 : L - 6.5;
        const d = this.seek(p, tx, this.ballY, 0.8, true);
        if (this.phase === 'drop' && this.ball.holder === p && (d < 0.3 || this.playT > 0.9) && !(this.fakeT > 0)) this.phase = 'pocket';
        if (this.fakeT > 0) { p.dvx *= 0.3; p.dvy = 0; }
        if (this.phase === 'pocket' && p.tk === 'opp') this.qbAI(p, dt);
        else if (this.phase === 'pocket') this.qbPocket(p, dt);
        return;
      }
      case 'handoff': {
        this.seek(p, L - 5, this.ballY + (this.play.dir || 1) * 0.6, 0.5, true);
        const rb = this.O.RB;
        if (this.ball.holder === p && this.phase === 'handoff' && dist(p, rb) < 1.0) {
          this.toCarrier(rb, this.readT);
          rb.auto = { y: this.hole.y, t: 0.55 };
          p.mode = 'escort';
        } else if (this.ball.holder === p && this.phase === 'handoff' && (this.playT > 1.6 || rb.stun > 0 || rb.down)) {
          this.toCarrier(p, this.readT); // the back never got there: the QB keeps it
        }
        return;
      }
      case 'takehand': {
        const qb = this.O.QB;
        if (this.ball.holder === qb) this.seek(p, qb.x - 0.2, qb.y + (this.play.dir || 1) * 0.6, 0.9);
        return;
      }
      default: p.dvx *= 0.8; p.dvy *= 0.8;
    }
  }

  qbPocket(qb, dt) {
    // user QB: hold the pocket, slide away from pressure a little
    let px = 0, py = 0;
    for (const d of this.players) if (d.side === 'D' && !d.eng && d.stun <= 0) { const dd = dist(d, qb); if (dd < 4) { px += (qb.x - d.x) / dd; py += (qb.y - d.y) / dd; } }
    if (px || py) { const m = Math.hypot(px, py); qb.dvx = (px / m) * qb.spd * 0.35; qb.dvy = (py / m) * qb.spd * 0.35; }
    else { qb.dvx *= 0.7; qb.dvy *= 0.7; }
    if (qb.x > this.los - 1) qb.dvx = Math.min(qb.dvx, 0);
  }

  qbAI(qb, dt) {
    this.qbPocket(qb, dt);
    this.qbT += dt;
    if (this.qbT < this.qbRead.delay || this.qbT < this.qbNext) return;
    this.qbNext = this.qbT + 0.18;
    const press = this.pressured(qb);
    let best = null, bv = -1e9, bo = 0;
    for (const k of ['WR1', 'WR2', 'X', 'RB']) {
      const r = this.O[k];
      if (r.mode !== 'route' || r.stun > 0) continue;
      const v = 17 + qb.arm * 0.12;
      const T = 0.25 + dist(qb, r) / v;
      const px = r.x + r.vx * T, py = r.y + r.vy * T;
      if (py < 1 || py > FW - 1) continue;
      let open = 99;
      for (const d of this.players) if (d.side === 'D' && d.mode !== 'rush') { const dd = Math.hypot(d.x - px, d.y - py) - Math.max(0, T - 0.3) * d.spd * 0.45; open = Math.min(open, dd); }
      const gain = px - this.los;
      const val = open + clamp(gain / 9, -0.6, 1.6) + (gain >= this.togo ? 0.6 : 0) + (this.play.concept === 'screen' && k === 'RB' ? 2 : 0);
      if (val > bv) { bv = val; best = r; bo = open; }
    }
    const thresh = 2.9 - this.qbT * 0.55 - (qb.awr - 60) * 0.01;
    if (best && (bo > thresh || (press && bo > 1.1))) { this.throwTo(qb, best); return; }
    if (press && this.qbT > 1.4) {
      if (qb.spd > 7.4 && Math.random() < 0.35) { this.toCarrier(qb, 0.1); return; }
      if (Math.random() < 0.45 && best) { this.throwTo(qb, best, true); return; }
    }
    if (this.qbT > this.qbRead.hold) { if (best && bo > 0.6) this.throwTo(qb, best); else if (best) this.throwTo(qb, best, true); else this.toCarrier(qb, 0.1); }
  }

  passBlock(p, rb = false) {
    const qb = this.O.QB;
    if (p.eng) return;
    // pick the most dangerous free rusher
    let tgt = null, td = rb ? 6 : 3.2;
    for (const d of this.players) {
      if (d.side !== 'D' || d.eng || d.stun > 0 || (d.mode !== 'rush' && d.mode !== 'pursue')) continue;
      const dd = dist(p, d);
      if (dd < td && d.x > p.x - 1.5) { td = dd; tgt = d; }
    }
    if (tgt && p.blockCD <= 0) {
      if (td < 1.0) { this.engage(p, tgt, this.blockDur(p, tgt, true)); return; }
      return this.seek(p, (tgt.x + qb.x) / 2 + 0.4, (tgt.y + qb.y) / 2, 1);
    }
    const hx = rb ? qb.x + 1 : p.hx - 1.2, hy = rb ? qb.y + 1.4 : p.hy;
    this.seek(p, hx, hy, 0.6, true);
  }

  runBlock(p) {
    if (p.eng) return;
    let tgt = null, td = p.role === 'OL' ? 3 : 7;
    for (const d of this.players) {
      if (d.side !== 'D' || d.eng || d.stun > 0) continue;
      const dd = dist(p, d);
      if (dd < td) { td = dd; tgt = d; }
    }
    if (tgt && p.blockCD <= 0) {
      if (td < 1.0) { this.engage(p, tgt, this.blockDur(p, tgt, false)); return; }
      return this.seek(p, tgt.x - 0.5, tgt.y, 0.9);
    }
    this.seek(p, p.x + 2, p.y, 0.5);
  }

  escort(p) {
    const c = this.carrier;
    if (!c || p.eng) return;
    const dirX = c.side === 'O' ? 1 : -1;
    let tgt = null, td = 8;
    for (const d of this.players) {
      if (d.side === c.side || d.eng || d.stun > 0) continue;
      const ahead = (d.x - c.x) * dirX > -2.5;
      const dd = dist(p, d) * 0.7 + dist(d, c) * 0.5;
      if (ahead && dd < td) { td = dd; tgt = d; }
    }
    if (tgt && p.blockCD <= 0) {
      if (dist(p, tgt) < 1.0) { this.engage(p, tgt, this.blockDur(p, tgt, false) * 0.7); return; }
      return this.seek(p, (tgt.x + c.x) / 2, (tgt.y + c.y) / 2, 1);
    }
    this.seek(p, c.x + dirX * 4, c.y + (p.y > c.y ? 3 : -3), 0.8);
  }

  followRoute(p) {
    if (!p.wp.length) {
      if (STOP.has(p.route)) { p.dvx *= 0.7; p.dvy *= 0.7; this.seek(p, p.x, p.y, 0); return; }
      p.dvx = p.spd * 0.9; p.dvy *= 0.9; return;
    }
    if (this.play.concept === 'screen' && p.role === 'RB' && this.playT < 0.4) { p.dvx = 0; p.dvy = 0; return; }
    const w = p.wp[0];
    if (this.seek(p, w.x, w.y, 1) < 0.8) p.wp.shift();
  }

  blockDur(o, d, pass) {
    const diff = (o.blk * 0.7 + o.str * 0.3) - (d.str * 0.6 + d.tkl * 0.2 + d.spd * 2);
    return Math.max(0.4, (pass ? 1.7 : 1.0) + diff * 0.025 + rnd(0, pass ? 2.2 : 1.4) + (o.tk === 'user' ? -this.D.react * 2 : this.D.react * 2));
  }
  engage(o, d, dur) { o.eng = d; d.eng = o; o.engT = d.engT = dur; }

  blocking(dt) {
    for (const o of this.players) {
      const d = o.eng;
      if (!d || o.side !== (this.carrier ? this.carrier.side : 'O')) continue;
      if (d.eng !== o) { o.eng = null; continue; }
      o.engT -= dt;
      const c = this.carrier;
      const target = c && c !== o ? c : this.O.QB || c;
      // defender sheds quicker when the carrier comes close
      if (c && dist(d, c) < 1.4 && Math.random() < dt * (1 + d.tkl / 50)) o.engT = 0;
      if (o.engT <= 0 || d.stun > 0 || o.stun > 0) {
        o.eng = null; d.eng = null; o.blockCD = 0.8;
        if (Math.random() < 0.1) { o.stun = 0.5; o.down = true; }
        continue;
      }
      // the pair drifts: defender pushes toward its target, blocker pushes back
      const dirX = o.side === 'O' && this.kind === 'scrimmage' && this.isRun ? 1 : 0;
      let tx = target ? target.x : d.x, ty = target ? target.y : d.y;
      const dx = tx - d.x, dy = ty - d.y, m = Math.hypot(dx, dy) || 1;
      const win = (d.str - o.blk) / 100;
      const push = 0.9 + win * 3;
      const vx = (dx / m) * push + dirX * 1.2, vy = (dy / m) * push * 0.6;
      d.vx = o.vx = vx; d.vy = o.vy = vy;
      d.dvx = o.dvx = vx; d.dvy = o.dvy = vy;
      // keep them face to face
      const side = o.x < d.x ? -1 : 1;
      const mx = (o.x + d.x) / 2, my = (o.y + d.y) / 2;
      o.x += (mx + side * 0.36 - o.x) * 0.3; d.x += (mx - side * 0.36 - d.x) * 0.3;
      o.y += (my - o.y) * 0.2; d.y += (my - d.y) * 0.2;
      o.face = -side; d.face = side;
    }
  }

  // ---------------- defense AI
  aiD(d, dt) {
    if (this.kind !== 'scrimmage') return this.aiKickD(d, dt);
    const b = this.ball, qb = this.O.QB;
    if (d.eng) return;
    if (d.react > 0 && d.mode !== 'rush') { d.dvx *= 0.85; d.dvy *= 0.85; if (d.biteT > 0) { d.biteT -= dt; d.dvx = -d.spd * 0.5; } return; }
    switch (d.mode) {
      case 'escort': return this.escort(d);
      case 'rush': {
        const t = this.carrier || qb;
        const lead = this.carrier ? 0.3 : 0;
        return this.seek(d, t.x + t.vx * lead, t.y + t.vy * lead, 1);
      }
      case 'man': {
        const r = d.man;
        if (!r) return;
        if (this.isRun && this.playT > this.readT) { d.mode = 'pursue'; return; }
        const cushion = clamp(2 - this.playT * 0.8, 0.4, 2) + (d.cov < 60 ? 0.6 : 0);
        return this.seek(d, r.x + r.vx * 0.25 + cushion, r.y + r.vy * 0.25, 1);
      }
      case 'zone': {
        const z = d.zone;
        if (this.isRun && this.playT > this.readT + 0.2) { d.mode = 'pursue'; return; }
        let tx = z.x + (this.playT < 1 ? 0 : 0), ty = z.y;
        let threat = null, td = 9;
        for (const k of ['WR1', 'WR2', 'X', 'RB']) { const r = this.O[k]; const dd = Math.hypot(r.x - z.x, r.y - z.y); if (r.mode === 'route' && dd < td) { td = dd; threat = r; } }
        if (threat && this.playT > 0.5) { tx = threat.x + 1.5 + threat.vx * 0.3; ty = threat.y + threat.vy * 0.3; tx = clamp(tx, z.x - 5, z.x + 7); ty = clamp(ty, z.y - 8, z.y + 8); }
        // read the quarterback's eyes a little
        if (qb && this.ball.holder === qb && this.playT > 1) ty += clamp(qb.y - ty, -1, 1) * 0.3;
        return this.seek(d, tx, ty, 0.95, true);
      }
      case 'read': {
        if (this.playT > this.readT) { d.mode = this.isRun ? 'pursue' : 'zone'; return; }
        return this.seek(d, d.x - 0.3, d.y, 0.3, true);
      }
      case 'ball': {
        if (b.state !== 'air') { d.mode = 'pursue'; return; }
        return this.seek(d, b.tx, b.ty, 1, true);
      }
      case 'pursue': default: return this.pursue(d);
    }
  }

  pursue(d) {
    const c = this.carrier || (this.ball.state === 'held' ? this.ball.holder : null);
    if (!c) { const b = this.ball; return this.seek(d, b.x, b.y, 0.8); }
    const dd = dist(d, c);
    const t = clamp(dd / d.spd, 0, 1.2) * (0.5 + d.awr / 200);
    this.seek(d, c.x + c.vx * t, c.y + c.vy * t, 1);
  }

  // AI ball carrier: picks the most open lane toward its goal, jukes defenders
  aiCarrier(c, dt) {
    const dirX = c.side === 'O' ? 1 : -1;
    if (c.slow > 0) c.slow -= dt;
    if (c.jukeT > 0) { c.jukeT -= dt; c.dvx = c.spd * 0.55 * dirX; c.dvy = c.jukeDir * c.spd * 1.15; return; }
    c.jukeT -= dt;
    if (c.auto && c.auto.t > 0) { c.auto.t -= dt; this.seek(c, c.x + dirX * 3, c.auto.y, 1); return; }
    const sp = c.spd * (c.slow > 0 ? 0.72 : 1);
    let best = 0, bs = -1e9;
    const tacklers = this.players.filter((d) => d.side !== c.side && d.stun <= 0 && !d.eng);
    for (let a = -1.25; a <= 1.25; a += 0.125) {
      const vx = Math.cos(a) * dirX, vy = Math.sin(a);
      const px = c.x + vx * 4, py = c.y + vy * 4;
      let s = Math.cos(a) * 1.4;
      for (const d of tacklers) {
        const dd = Math.hypot(d.x - px, d.y - py);
        s -= 3.2 / (dd * dd + 0.8);
        const dn = Math.hypot(d.x - c.x - vx * 1.5, d.y - c.y - vy * 1.5);
        s -= 1.2 / (dn * dn + 0.6);
      }
      if (py < 1.2 || py > FW - 1.2) s -= 3;
      if (s > bs) { bs = s; best = a; }
    }
    const tvx = Math.cos(best) * dirX * sp, tvy = Math.sin(best) * sp;
    c.dvx = tvx; c.dvy = tvy;
    // juke the closest man in front
    let near = null, nd = 1.7;
    for (const d of tacklers) { const dd = dist(d, c); if (dd < nd && (d.x - c.x) * dirX > -0.3) { nd = dd; near = d; } }
    if (near && c.jukeT < -0.5 && Math.random() < dt * (c.agi / 30)) { c.jukeT = 0.24; c.jukeDir = near.y > c.y ? -1 : 1; }
  }

  // ---------------- tackles & catches
  checkCarrier() {
    const c = this.carrier;
    const dirX = c.side === 'O' ? 1 : -1;
    if (c.side === 'O' && c.x >= 110) return this.endPlay({ type: 'td', c });
    if (c.side === 'D' && c.x <= 10) return this.endPlay({ type: 'td', c });
    if (c.y < 0 || c.y > FW) return this.endPlay({ type: 'oob', x: c.x, c });
    if (c.x < -1 || c.x > 121) return this.endPlay({ type: 'down', x: clamp(c.x, 0, 120), c });
    for (const d of this.players) {
      if (d.side === c.side || d.stun > 0 || d.eng || d.tackCD > 0) continue;
      const lunging = d.lunge > 0;
      const reach = lunging ? 1.6 : 0.95;
      if (dist(d, c) > reach) continue;
      d.tackCD = 0.7;
      const juking = c.jukeT > -0.15;
      let p = 0.62 + (d.tkl - 70) * 0.006 - (c.str - 70) * 0.003 - (c.agi - 70) * 0.002;
      if (c.tk === 'user') p += this.D.tack; else p -= this.D.tack;
      if (juking) p -= 0.45;
      if (lunging) p += 0.22;
      if (c.diveT > 0) p = 1;
      if (this.kind !== 'scrimmage' && c.side === 'O') p -= 0.05;
      p = clamp(p, 0.05, 0.97);
      if (Math.random() < p) { this.tackle(c, d); return; }
      d.stun = 0.85; d.down = true; d.lunge = 0;
      c.slow = 0.25;
      this.dust(d.x, d.y, 4);
      this.pop(juking ? 'JUKE!' : 'BROKEN TACKLE!', c.x, c.y, '#ffd23f');
      sfx.juke(); cheer(0.3);
    }
    void dirX;
  }

  checkSack() {
    const qb = this.O.QB;
    for (const d of this.players) {
      if (d.side !== 'D' || d.stun > 0 || d.eng || d.tackCD > 0) continue;
      const reach = d.lunge > 0 ? 1.5 : 0.9;
      if (dist(d, qb) > reach) continue;
      d.tackCD = 0.6;
      let p = 0.8 + (d.tkl - 70) * 0.004 - (qb.agi - 60) * 0.003 + (d.lunge > 0 ? 0.15 : 0);
      if (qb.tk === 'user') p += this.D.tack; else p -= this.D.tack;
      if (Math.random() < p) { this.tackle(qb, d, true); return; }
      d.stun = 0.7; d.down = true;
      this.pop('ESCAPED!', qb.x, qb.y, '#ffd23f');
    }
  }

  tackle(c, d, sack = false) {
    c.down = true; d.down = true; d.dove = true; d.stun = 1; c.stun = 1;
    c.vx *= 0.3; c.vy *= 0.3;
    if (this.S.shake) this.cam.shake = 2;
    this.dust(c.x, c.y, 8);
    sfx.tackle();
    this.stat(d, 'tkl');
    if (sack) { this.stat(d, 'sck'); this.pop('SACK!', c.x, c.y, '#ff6b5e'); }
    if (this.S.fumbles && !sack && this.kind === 'scrimmage' && Math.random() < 0.011 * this.wx.fum) return this.endPlay({ type: 'fumble', x: c.x, c, by: d });
    if (sack && this.S.fumbles && Math.random() < 0.03 * this.wx.fum) return this.endPlay({ type: 'fumble', x: c.x, c, by: d });
    this.endPlay({ type: 'down', x: c.x, c, sack });
  }

  updateBallAir(dt) {
    const b = this.ball;
    b.t += dt;
    const u = Math.min(1, b.t / b.T);
    b.x = b.x0 + (b.tx - b.x0) * u; b.y = b.y0 + (b.ty - b.y0) * u;
    b.z = 2 - u + 4 * b.h * u * (1 - u);
    if (u >= 1) this.resolveCatch();
  }

  resolveCatch() {
    const b = this.ball, pt = { x: b.tx, y: b.ty };
    let bo = null, dO = 1e9, bd = null, dD = 1e9;
    for (const e of this.players) {
      if (e.stun > 0 || e.eng || e === this.passer) continue;
      if (e.side === 'O' && e.role !== 'OL') { const d = dist(e, pt); if (d < dO) { dO = d; bo = e; } }
      if (e.side === 'D') { const d = dist(e, pt) - (e.jump > 0 ? 0.6 : 0); if (d < dD) { dD = d; bd = e; } }
    }
    const rO = 1.3 + (bo ? bo.hnd : 50) * 0.005, rD = bd && bd.jump > 0 ? 1.5 : 1.05;
    const oob = b.ty < 0 || b.ty > FW || b.tx > 120;
    const inc = (txt, who) => {
      this.ball = { state: 'loose', x: b.x, y: b.y, z: Math.max(b.z, 0.6), vx: (b.tx - b.x0) * 0.08, vy: (b.ty - b.y0) * 0.08, vz: 3, t: 0 };
      this.endPlay({ type: 'inc', title: txt });
    };
    if (bd && dD < rD && (dD < dO - 0.15 || dO > rO)) {
      let pInt = 0.22 + (bd.cov - 70) * 0.006 + (bd.hnd - 50) * 0.003;
      if (bd.tk === 'opp') pInt += this.D.qb * 0.5; else pInt -= this.D.qb * 0.3;
      if (bd.jump > 0) pInt += 0.3;
      if (!oob && Math.random() < clamp(pInt, 0.05, 0.75)) {
        this.stat(this.passer, 'pint'); this.stat(bd, 'int');
        this.ts[this.oTk].to++;
        this.pop('INTERCEPTED!', bd.x, bd.y, '#ff6b5e');
        sfx.bad();
        bd.jump = 0;
        this.toCarrier(bd, 0.25);
        this.isInt = true;
        cheer(0.8);
      } else { this.pop('BROKEN UP!', bd.x, bd.y, '#ffffff'); inc('PASS BROKEN UP', bd); }
      return;
    }
    if (bo && dO < rO && !oob) {
      let pc = 0.86 + (bo.hnd - 70) * 0.004 + this.wx.catch;
      if (dD < 1.8) pc -= 0.2;
      if (dO > rO * 0.75) pc -= 0.1;
      if (bo.tk === 'opp') pc -= this.D.qb * 0.4;
      pc = clamp(pc, 0.2, 0.97);
      if (Math.random() < pc) {
        this.stat(this.passer, 'pc'); this.stat(bo, 'rec');
        this.catchX = this.los;
        sfx.catch();
        this.pop('CATCH!', bo.x, bo.y, '#ffffff');
        this.toCarrier(bo, 0.15);
        this.passPlay = true;
        return;
      }
      inc('DROPPED!', bo);
      return;
    }
    inc('INCOMPLETE');
  }

  updateLoose(dt) {
    const b = this.ball;
    b.t += dt;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.vz -= 18 * dt;
    if (b.z < 0) { b.z = 0; b.vz = -b.vz * 0.4; b.vx *= 0.6; b.vy *= 0.6; }
  }

  // ------------------------------------------------------------------ play end
  endPlay(r) {
    if (this.state !== 'live') return;
    this.state = 'dead'; this.stateT = 0;
    this.joy = null; this.touch = null; this.aim = null;
    const c = r.c || this.carrier;
    if (c) c.vx *= 0.4;
    for (const p of this.players) { p.eng = null; p.lunge = 0; }
    if (this.kind === 'kickoff' || this.kind === 'punt' || this.kind === 'onside') return this.endKickPlay(r);
    const L = this.los;
    const oTk = this.oTk, dTk = this.dTk;
    const runoff = () => this.practice ? 0 : this.runoffFor(oTk);
    // stats for a ball carrier that finished the play
    const credit = (x) => {
      if (!c || c.side !== 'O') return;
      const yds = Math.round(clamp(x, 0, 110) - (c.startX ?? L));
      const total = Math.round(clamp(x, 0, 110) - L);
      if (this.passPlay && c !== this.O.QB) { this.stat(c, 'rcy', total); this.stat(this.passer, 'py', total); this.ts[oTk].py += total; }
      else if (!r.sack) { this.stat(c, 'ra'); this.stat(c, 'ry', total); this.ts[oTk].ry += total; }
      else { this.ts[oTk].py += total; }
      void yds;
    };
    let next;
    if (r.type === 'td') {
      if (c.side === 'O') {
        credit(110);
        if (this.passPlay) { this.stat(c, 'rctd'); this.stat(this.passer, 'ptd'); } else this.stat(c, 'rtd');
        if (this.kind === 'twopt') { this.score[oTk] += 2; this.setBanner('TWO-POINT GOOD!', '', 1.6); sfx.good(); next = () => this.kickoffAfterScore(oTk); }
        else return this.touchdown(oTk);
      } else {
        this.stat(c, 'dtd');
        if (this.kind === 'twopt') { this.score[dTk] += 2; this.setBanner('DEFENSIVE 2 POINTS', '', 1.6); next = () => this.kickoffAfterScore(oTk); }
        else return this.touchdown(dTk, true);
      }
    } else if (this.kind === 'twopt') {
      this.setBanner('NO GOOD', 'TWO-POINT TRY FAILS', 1.5, '#ff6b5e'); sfx.bad();
      next = () => this.kickoffAfterScore(this.scorer);
    } else if (r.type === 'inc') {
      this.setBanner(r.title || 'INCOMPLETE', '', 1.1, '#ffffff');
      next = () => this.advanceDown(L, 0);
    } else if (r.type === 'fumble') {
      credit(r.x);
      const recD = Math.random() < 0.55;
      this.pop('FUMBLE!', c.x, c.y, '#ff6b5e');
      this.stat(c, 'fum');
      if (recD) {
        this.stat(r.by, 'ff');
        this.ts[oTk].to++;
        this.setBanner('FUMBLE!', 'RECOVERED BY ' + this.T[dTk].abbr, 1.8, '#ff6b5e');
        sfx.bad(); cheer(0.8);
        next = () => this.changePossession(dTk, 120 - clamp(r.x, 11, 109), true);
      } else {
        this.setBanner('FUMBLE!', this.T[oTk].abbr + ' RECOVER', 1.6, '#ffd23f');
        next = () => this.advanceDown(clamp(r.x, 11, 109), runoff(), true);
      }
    } else if (c && c.side === 'D') {
      // interception return ended
      const x = clamp(r.x ?? c.x, 0, 120);
      if (x >= 110) { this.setBanner('INTERCEPTION', 'TOUCHBACK', 1.8, '#ff6b5e'); next = () => this.changePossession(dTk, 30, true); }
      else { this.setBanner('INTERCEPTION!', this.T[dTk].abbr + ' BALL', 1.8, '#ff6b5e'); next = () => this.changePossession(dTk, 120 - x, true); }
    } else {
      // offense carrier down / out of bounds
      const x = r.x ?? c.x;
      credit(x);
      if (x <= 10) {
        this.score[dTk] += 2;
        this.setBanner('SAFETY!', '+2 ' + this.T[dTk].abbr, 2, '#ff6b5e'); sfx.bad();
        next = () => this.setupKickoff(oTk, 90);
      } else {
        const gain = Math.round(x - L);
        const rr = r.type === 'oob' ? 0 : runoff();
        if (r.type === 'oob') this.pop('OUT OF BOUNDS', c.x, c.y, '#ffffff');
        if (r.sack) this.setBanner('SACKED', gain + ' YDS', 1.2, '#ff6b5e');
        next = () => this.advanceDown(clamp(x, 11, 109), rr);
        if (c) this.ballY = clamp(c.y, 14, FW - 14);
      }
    }
    this.later(1.4, () => this.proceed(next));
  }

  runoffFor(oTk) {
    const lead = this.score[oTk] - this.score[this.other(oTk)];
    const late = (this.q === 2 || this.q >= 4) && this.clock < this.qlen * 0.35;
    if (late && lead <= 0) return this.RUN * 0.35;
    if (late && lead > 0 && this.q >= 4) return this.RUN * 1.5;
    return this.RUN;
  }

  advanceDown(x, runoff, keepDown = false) {
    const gain = x - this.los;
    this.pendingRunoff = runoff;
    if (gain >= this.togo) {
      this.los = x; this.down = 1; this.togo = Math.min(10, 110 - x);
      this.ts[this.oTk].fd++;
      if (gain > 0) this.setBanner('FIRST DOWN', '', 1.0, '#ffd23f');
      return this.afterPlay();
    }
    this.los = x; this.togo -= gain; this.down++;
    if (this.down > 4) {
      this.setBanner('TURNOVER ON DOWNS', '', 1.6, '#ff6b5e');
      this.pendingRunoff = 0;
      return this.changePossession(this.dTk, 120 - x, true);
    }
    this.afterPlay();
  }

  afterPlay() {
    if (this.mode === 'drill' && this.drill?.oneDrive) {
      // goal-line stand etc: the drill ends if the drive ends
    }
    this.toCall();
  }

  changePossession(tk, x, turnover = false) {
    if (this.practice) { this.ballY = FC; return this.newDrive('user', 35); }
    if (this.drill?.oneDrive) return this.gameOver();
    this.pendingRunoff = 0;
    this.ballY = FC;
    this.newDrive(tk, x);
  }

  proceed(next) {
    // an expired clock ends the quarter before the next snap or kickoff
    if (this.clock <= 0 && (this.mode === 'game' || this.mode === 'drill') && !this.inPAT) {
      this.clock = 0;
      return this.endQuarter(next);
    }
    next();
  }

  endQuarter(next) {
    this.clearField();
    this.pendingRunoff = 0;
    const q = this.q;
    if (this.drill?.oneDrive || (q >= 4 && this.score.user !== this.score.opp) || (q >= 5 && !this.cfg.playoff) || (q >= 4 && !this.S.ot && !this.cfg.playoff)) return this.gameOver();
    if (q === 2) {
      this.q = 3; this.clock = this.qlen;
      this.timeouts = { user: 3, opp: 3 };
      this.setBanner('HALFTIME', `${this.T.user.abbr} ${this.score.user} - ${this.score.opp} ${this.T.opp.abbr}`, 2.2, '#ffffff');
      this.state = 'banner';
      return this.later(2.4, () => this.setupKickoff(this.firstRecv));
    }
    if (q >= 4) {
      this.q++; this.clock = this.qlen;
      this.timeouts = { user: 2, opp: 2 };
      this.overtime = true;
      const recv = Math.random() < 0.5 ? 'user' : 'opp';
      this.setBanner('OVERTIME', 'NEXT SCORE WINS - ' + this.T[recv].abbr + ' RECEIVE', 2.4, '#ffd23f');
      this.state = 'banner';
      return this.later(2.5, () => this.setupKickoff(this.other(recv)));
    }
    this.q++; this.clock = this.qlen;
    this.setBanner('END OF ' + ['', '1ST', '2ND', '3RD', '4TH'][q] + ' QUARTER', '', 1.6, '#ffffff');
    this.state = 'banner';
    this.later(1.7, next);
  }

  touchdown(tk, defensive = false) {
    this.score[tk] += 6;
    this.scorer = tk;
    this.setBanner('TOUCHDOWN!', teamName(this.T[tk]), 2.4, tk === 'user' ? '#ffd23f' : '#ff6b5e');
    if (tk === 'user') { sfx.td(); this.celebrate(); } else { sfx.bad(); cheer(0.5); }
    for (const p of this.players) if (p.tk === tk && !p.down) { p.pose = 'celebrate'; p.poseT = 2.6; p.dvx = p.dvy = 0; p.mode = 'idle'; }
    if (this.overtime || this.drill?.oneDrive) return this.later(2.4, () => this.gameOver());
    this.later(2.5, () => this.toPAT(tk));
  }

  celebrate() {
    for (let i = 0; i < 40; i++) this.fx.push({ x: rnd(0, this.g.W), y: rnd(-40, 0), vy: rnd(30, 70), vx: rnd(-10, 10), col: pick([this.T.user.c1, this.T.user.c2, '#ffffff', '#ffd23f']), life: rnd(1.5, 3) });
    cheer(1.5);
  }

  // ------------------------------------------------------------------ PAT
  toPAT(tk) {
    this.inPAT = true;
    this.clearField();
    this.poss = tk;
    this.ballY = FC;
    if (this.practice) { this.inPAT = false; return this.newDrive('user', 35); }
    if (tk === 'user') { this.state = 'patchoice'; this.stateT = 0; this.formation(95, 'pass'); return; }
    // AI: go for two when it helps
    const diff = this.score.opp - this.score.user;
    const lateGame = this.q >= 4 && this.clock < this.qlen * 0.5;
    const two = lateGame && [-2, -5, -10, 1, 5, -1].includes(diff) && Math.random() < 0.8;
    if (two) this.startTwoPoint('opp');
    else this.setupFG('xp');
  }
  startTwoPoint(tk) {
    this.poss = tk; this.kind = 'twopt';
    this.los = 108; this.down = 1; this.togo = 2;
    this.setBanner('TWO-POINT TRY', '', 1.0, '#ffffff');
    this.toCall();
    this.kind = 'twopt';
  }
  kickoffAfterScore(tk) {
    this.inPAT = false;
    this.kind = 'scrimmage';
    if (this.drill?.oneDrive || this.practice) return this.practice ? this.newDrive('user', 35) : this.gameOver();
    this.proceed(() => this.setupKickoff(tk));
  }

  // ------------------------------------------------------------------ field goals
  setupFG(type) {
    const tk = this.poss;
    const L = type === 'xp' ? 95 : this.los;
    this.kind = 'fg';
    this.formation(L, 'pass');
    const spot = L - 7;
    const O = this.O, Dm = this.Dm;
    const K = this.LU[tk].K[0];
    O.QB.pl = K; O.QB.role = 'K'; O.QB.x = spot - 2.2; O.QB.y = FC - 1.2;
    O.RB.x = spot; O.RB.y = FC + 0.8; O.RB.role = 'H';
    O.WR1.x = L - 0.8; O.WR1.y = FC - 4.5; O.WR2.x = L - 0.8; O.WR2.y = FC + 4.5; O.X.x = L - 0.9; O.X.y = FC - 3;
    for (const k of ['OL1', 'OL2', 'OL3']) O[k].y = FC + (k === 'OL1' ? -1.5 : k === 'OL2' ? 0 : 1.5);
    const ys = [-5, -2.5, 0, 2.5, 5, -7, 7];
    ['DL1', 'DL2', 'DL3', 'LB1', 'LB2', 'CB1', 'CB2'].forEach((k, i) => { Dm[k].x = L + 1; Dm[k].y = FC + ys[i]; });
    Dm.S.x = L + 12; Dm.S.y = FC;
    for (const p of this.players) { p.hx = p.x; p.hy = p.y; }
    const kpw = clamp(K.r.kpw + this.boost[tk].st, 1, 99), kac = clamp(K.r.kac + this.boost[tk].st, 1, 99);
    this.fg = { type, L, spot, tk, dist: Math.round(120 - spot), kpw, kac, ball: null, wind: Math.round(this.wind * (type === 'xp' ? 0.5 : 1)) };
    this.ball = { state: 'spot', x: spot, y: FC, z: 0.2 };
    this.cam.target = this.rx(spot) + (tk === 'user' ? 10 : -10);
    if (tk === 'user') { this.state = 'kickaim'; this.stateT = 0; this.aimKind = 'fg'; }
    else { this.state = 'aiwait'; this.later(1.1, () => this.aiKickFG()); }
  }

  fgParams(a) {
    const v = this.view;
    const dxs = a.sx - a.cx, dys = a.sy - a.cy;
    let ang = Math.atan2(dys / (v ? v.PY : 2.4), Math.max(0.5, dxs / 8));
    ang = clamp(ang, -0.6, 0.6);
    const power = clamp(Math.hypot(dxs, dys) / 100, 0.1, 1);
    return { ang, power };
  }
  launchUserKick(a) {
    if (this.aimKind === 'fg') return this.kickFG(this.fgParams(a));
    return this.launchBigKick(a);
  }
  kickFG({ ang, power }, forced = null) {
    const f = this.fg;
    const maxD = 40 + f.kpw * 0.25 + 9;
    const D = power * maxD;
    let err = gauss() * (0.01 + (99 - f.kac) * 0.0011);
    if (power > 0.92) err += gauss() * 0.05;
    if (forced) { ang = forced.ang; err = 0; }
    f.ball = { t: 0, x0: f.spot, y0: FC, ang: ang + err, D: forced ? forced.D : D, h: 3 + (forced ? forced.D : D) * 0.22, done: false };
    this.ball = { state: 'fg', x: f.spot, y: FC, z: 0 };
    const k = this.O.QB; k.pose = 'kick'; k.poseT = 0.4; k.dvx = 2;
    this.state = 'fgfly'; this.stateT = 0;
    sfx.kick();
  }
  aiKickFG() {
    const f = this.fg;
    const p = f.type === 'xp' ? clamp(0.94 + (f.kac - 70) * 0.002, 0.85, 0.99) : fgProb(f.dist, f.kpw, f.kac);
    const good = Math.random() < p;
    const need = f.dist + 4;
    // build a trajectory that does what the dice said
    let ang = -f.wind * 0.0025 * (f.dist / 30), D = Math.max(need + rnd(2, 10), f.dist + 3);
    if (!good) { if (Math.random() < 0.6 || f.dist < 40) ang += (pick([-1, 1]) * (3.6 + rnd(0, 2.5))) / f.dist; else D = f.dist - rnd(2, 6); }
    this.kickFG({ ang: 0, power: 1 }, { ang, D });
  }
  updateFG(dt) {
    const f = this.fg, kb = f.ball;
    kb.t += dt;
    const s = 30 * kb.t;
    const x = kb.x0 + s * Math.cos(kb.ang);
    const y = kb.y0 + s * Math.sin(kb.ang) + f.wind * 0.075 * kb.t * kb.t;
    const z = s <= kb.D ? 4 * kb.h * (s / kb.D) * (1 - s / kb.D) : 0;
    this.ball.x = x; this.ball.y = y; this.ball.z = z;
    for (const p of this.players) this.move(p, dt);
    if (!kb.done && x >= 120) {
      kb.done = true;
      const ok = Math.abs(y - FC) < 3.08 && z > 3.33;
      this.fgResult(ok, z <= 3.33 ? 'SHORT' : y < FC ? 'WIDE LEFT' : 'WIDE RIGHT');
    } else if (!kb.done && s >= kb.D) { kb.done = true; this.fgResult(false, 'SHORT'); }
    if (kb.done && s > kb.D) this.ball.z = 0;
  }
  fgResult(ok, why) {
    const f = this.fg, tk = f.tk, K = this.LU[tk].K[0];
    const col = tk === 'user' ? '#ffd23f' : '#ff6b5e';
    let next;
    if (this.mode === 'fg') return this.fgcResult(ok, why);
    if (f.type === 'xp') {
      this.stat(K, 'xpa');
      if (ok) { this.score[tk] += 1; this.stat(K, 'xpm'); this.setBanner('EXTRA POINT GOOD', '', 1.4, col); if (tk === 'user') { sfx.good(); cheer(0.5); } }
      else { this.setBanner('NO GOOD', why, 1.4, '#ffffff'); if (tk === 'user') sfx.bad(); }
      next = () => this.kickoffAfterScore(tk);
    } else {
      this.stat(K, 'fga');
      if (!this.practice) this.clock = Math.max(0, this.clock - 4);
      if (ok) {
        this.stat(K, 'fgm');
        this.score[tk] += 3;
        this.setBanner('FIELD GOAL!', f.dist + ' YARDS', 1.6, col);
        if (tk === 'user') { sfx.good(); cheer(1); } else cheer(0.3);
        next = this.overtime ? () => this.gameOver() : () => this.kickoffAfterScore(tk);
      } else {
        this.setBanner('NO GOOD', why, 1.6, '#ffffff');
        if (tk === 'user') sfx.bad(); else { sfx.good(); cheer(0.7); }
        next = () => { this.kind = 'scrimmage'; this.changePossession(this.other(tk), Math.max(30, 120 - f.spot), true); };
      }
    }
    this.state = 'dead';
    this.later(1.9, () => this.proceed(next));
  }

  // FG challenge mode
  nextFGC() {
    const c = this.fgc;
    if (c.miss >= 3 || c.i >= c.list.length) return this.gameOver();
    const d = c.list[c.i];
    this.poss = 'user';
    this.ballY = FC;
    this.los = 120 - d + 7 - 10 + 10;
    this.los = 127 - d;
    this.setupFG('fg');
    this.fg.wind = Math.round(rnd(-1, 1) * Math.min(14, 3 + c.i * 1.2));
  }
  fgcResult(ok, why) {
    const c = this.fgc;
    if (ok) { c.made++; c.i++; this.setBanner('GOOD!', this.fg.dist + ' YARDS', 1.3); sfx.good(); cheer(0.6); }
    else { c.miss++; this.setBanner('MISS', why + ' - ' + (3 - c.miss) + ' LEFT', 1.3, '#ff6b5e'); sfx.bad(); }
    this.state = 'dead';
    this.later(1.6, () => this.nextFGC());
  }

  // ------------------------------------------------------------------ kickoffs & punts
  // The receiving team is 'O' (attacks +x). The kicking team kicks toward -x.
  setupKickoff(kickTk, kx = 75) {
    this.inPAT = false;
    this.kind = 'kickoff';
    this.clearField();
    this.poss = this.other(kickTk);
    const recv = this.poss;
    const kL = this.LU[kickTk], rL = this.LU[recv];
    const cover = [...kL.LB, ...kL.S, ...kL.CB, ...kL.WR.slice(2), ...kL.TE, ...kL.RB.slice(0, 1)].slice(0, 7);
    const offs = [-21, -14, -7, 0, 7, 14, 21];
    this.Kk = this.mkEnt('D', kickTk, 'K', kL.K[0], kx + 1.6, FC);
    cover.forEach((p, i) => this.mkEnt('D', kickTk, 'COV', p, kx - 0.4, FC + offs[i]));
    const ret = rL.WR[2] || rL.RB[0];
    this.returner = this.mkEnt('O', recv, 'KR', ret, kx - 63, FC);
    const front = [...rL.OL, ...rL.TE, ...rL.LB.slice(0, 1)].slice(0, 5);
    [-16, -8, 0, 8, 16].forEach((o, i) => this.mkEnt('O', recv, 'BLK', front[i], kx - 13, FC + o));
    const back = [rL.RB[1] || rL.RB[0], rL.WR[3] || rL.WR[1]];
    [-6, 6].forEach((o, i) => this.mkEnt('O', recv, 'BLK', back[i], kx - 35, FC + o));
    for (const p of this.players) { p.hx = p.x; p.hy = p.y; p.face = p.side === 'O' ? 1 : -1; }
    this.kickX = kx;
    this.ball = { state: 'tee', x: kx, y: FC, z: 0.3 };
    this.cam.target = this.rx(kx) + (kickTk === 'user' ? -6 : 6);
    if (kickTk === 'user') { this.state = 'kickaim'; this.aimKind = 'kickoff'; this.onside = false; this.stateT = 0; }
    else {
      this.state = 'aiwait';
      const lead = this.score.opp - this.score.user;
      const onside = this.q >= 4 && this.clock < this.qlen * 0.3 && lead < 0 && lead >= -16 && !this.overtime;
      this.later(1.2, () => this.aiBigKick(onside ? 'onside' : 'kickoff'));
    }
  }

  setupPunt(kickTk, L) {
    // L is the line of scrimmage in the kicking team's coordinates
    this.kind = 'punt';
    this.clearField();
    this.poss = this.other(kickTk);
    const Lr = 120 - L, by = clamp(this.ballY || FC, 14, FW - 14);
    const kL = this.LU[kickTk], rL = this.LU[this.poss];
    this.Kk = this.mkEnt('D', kickTk, 'P', kL.P[0], Lr + 13, by);
    const line = [...kL.OL, ...kL.TE, ...kL.LB.slice(0, 1)].slice(0, 5);
    [-3, -1.5, 0, 1.5, 3].forEach((o, i) => this.mkEnt('D', kickTk, 'COV', line[i], Lr + 0.7, by + o));
    this.mkEnt('D', kickTk, 'GUN', kL.CB[0], Lr + 0.7, 4);
    this.mkEnt('D', kickTk, 'GUN', kL.WR[0], Lr + 0.7, FW - 4);
    const ret = rL.WR[2] || rL.CB[0];
    this.returner = this.mkEnt('O', this.poss, 'PR', ret, Math.max(Lr - 42, 7), by);
    const rush = [...rL.DL, ...rL.LB.slice(0, 1)].slice(0, 4);
    [-2.2, -0.75, 0.75, 2.2].forEach((o, i) => this.mkEnt('O', this.poss, 'BLK', rush[i], Lr - 0.8, by + o));
    this.mkEnt('O', this.poss, 'JAM', rL.CB[0], Lr - 1.5, 4);
    this.mkEnt('O', this.poss, 'JAM', rL.CB[1], Lr - 1.5, FW - 4);
    this.mkEnt('O', this.poss, 'BLK', rL.S[0], Lr - 20, by);
    for (const p of this.players) { p.hx = p.x; p.hy = p.y; p.face = p.side === 'O' ? 1 : -1; }
    this.kickX = Lr + 13; this.puntL = Lr;
    this.ball = { state: 'held', holder: this.Kk, x: this.Kk.x, y: by, z: 1 };
    this.cam.target = this.rx(Lr) + (kickTk === 'user' ? -4 : 4);
    if (kickTk === 'user') { this.state = 'kickaim'; this.aimKind = 'punt'; this.stateT = 0; }
    else { this.state = 'aiwait'; this.later(1.1, () => this.aiBigKick('punt')); }
  }

  bigKickParams(a) {
    const v = this.view;
    const dxs = (a.sx - a.cx), dys = (a.sy - a.cy);
    const power = clamp(Math.hypot(dxs, dys) / 110, 0.15, 1);
    let ang = Math.atan2(dys / (v ? v.PY : 2.4), Math.max(0.5, Math.abs(dxs) / 8));
    ang = clamp(ang, -0.5, 0.5);
    const K = this.Kk;
    const maxD = this.aimKind === 'punt' ? 40 + K.kpw * 0.22 : this.onside ? 14 : 58 + K.kpw * 0.16;
    return { power, ang, D: power * maxD };
  }
  launchBigKick(a) {
    const { ang, D } = this.bigKickParams(a);
    const K = this.Kk;
    const err = gauss() * (0.02 + (99 - K.kac) * 0.002);
    // the kicking team kicks toward -x in engine coordinates
    this.kickBall(this.aimKind === 'punt' ? 'punt' : this.onside ? 'onside' : 'kickoff', D * (1 + gauss() * 0.04), ang + err);
  }
  aiBigKick(type) {
    const K = this.Kk;
    if (type === 'onside') return this.kickBall('onside', rnd(10.5, 13), rnd(-0.3, 0.3));
    if (type === 'punt') {
      const D = clamp(36 + (K.kpw - 60) * 0.35 + gauss() * 5, 25, 62);
      return this.kickBall('punt', D, gauss() * 0.12);
    }
    const land = rnd(-4, 12);
    this.kickBall('kickoff', this.kickX - land, gauss() * 0.15);
  }
  kickBall(type, D, ang) {
    this.kind = type === 'punt' ? 'punt' : type === 'onside' ? 'onside' : 'kickoff';
    const K = this.Kk;
    const x0 = this.kickX, y0 = this.ball.y;
    const lx = x0 - Math.cos(ang) * D;
    const ly = y0 + Math.sin(ang) * D;
    const T = type === 'onside' ? 0.9 : type === 'punt' ? 3.3 + D * 0.022 : 2.6 + D * 0.026;
    const h = type === 'onside' ? 0.6 : type === 'punt' ? 10 + D * 0.12 : 8 + D * 0.1;
    this.ball = { state: 'kick', x: x0, y: y0, z: 0.5, x0, y0, lx, ly: ly + this.wind * 0.05 * T, T, t: 0, h, type };
    K.pose = 'kick'; K.poseT = 0.4;
    sfx.kick();
    this.state = 'live'; this.stateT = 0; this.phase = 'kick'; this.playT = 0;
    this.carrier = null;
    for (const p of this.players) { p.mode = p.side === 'D' ? 'cover' : 'kblock'; p.react = rnd(0, 0.25); }
    this.returner.mode = 'field';
    this.fair = false;
    if (this.poss === 'opp') this.uc = this.players.filter((p) => p.side === 'D').sort((a, b) => Math.abs(a.y - FC) - Math.abs(b.y - FC))[1];
    // punts that sail into the end zone are touchbacks; kickoffs that leave the back of it are too
    if (type === 'punt' && D > 0) this.puntD = D;
  }

  updateKickBall(dt) {
    const b = this.ball;
    if (b.landed) {
      // rolling ball
      b.t += dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z = Math.max(0, b.z + b.vz * dt); b.vz -= 18 * dt;
      if (b.z <= 0 && b.vz < 0) { b.vz = -b.vz * 0.35; b.vx *= 0.75; b.vy *= 0.75; }
      b.vx *= 1 - dt * 0.9; b.vy *= 1 - dt * 0.9;
      if (b.type === 'onside') return this.checkOnside();
      // receiving team picks it up, or it dies
      const r = this.returner;
      if (b.x < 0) return this.endPlay({ type: 'touchback' });
      if (b.y < -0.5 || b.y > FW + 0.5) return this.endPlay({ type: 'kickoob', x: b.x });
      if (dist(r, b) < 0.9 && r.stun <= 0 && b.z < 1.2 && b.type === 'kickoff') { this.catchKick(r); return; }
      for (const d of this.players) if (d.side === 'D' && d !== this.Kk && dist(d, b) < 0.9 && b.t > 0.6 && b.type === 'punt') return this.endPlay({ type: 'downed', x: b.x });
      if (b.t > 2.2 && b.type === 'punt') return this.endPlay({ type: 'downed', x: b.x });
      return;
    }
    b.t += dt;
    const u = Math.min(1, b.t / b.T);
    b.x = b.x0 + (b.lx - b.x0) * u; b.y = b.y0 + (b.ly - b.y0) * u;
    b.z = 0.5 + 4 * b.h * u * (1 - u) * (b.type === 'onside' ? 1 : 1);
    const r = this.returner;
    if (b.type !== 'onside' && u > 0.6 && b.z < 2.4 && dist(r, b) < 1.3 && r.stun <= 0) {
      if (this.fair) return this.endPlay({ type: 'faircatch', x: r.x });
      return this.catchKick(r);
    }
    if (u >= 1) {
      b.landed = true; b.t = 0;
      const dx = (b.lx - b.x0) / b.T, dy = (b.ly - b.y0) / b.T;
      b.vx = dx * (b.type === 'onside' ? 0.55 : 0.32); b.vy = dy * 0.3 + rnd(-2, 2); b.vz = b.type === 'onside' ? 4 : 3.5;
      if (b.type === 'kickoff' && b.x < 0) return this.endPlay({ type: 'touchback' });
      if (b.type === 'punt' && b.x < 10) return this.endPlay({ type: 'touchback' });
      if ((b.y < 0 || b.y > FW) && b.type !== 'onside') return this.endPlay({ type: 'kickoob', x: b.x });
    }
  }

  catchKick(r) {
    r.caughtEZ = r.x <= 10;
    this.pop(this.kind === 'punt' ? 'PUNT RETURN' : 'KICK RETURN', r.x, r.y, '#ffffff');
    sfx.catch();
    this.toCarrier(r, 0);
    r.auto = { y: r.y, t: 0.35 };
    r.startX = r.x;
  }

  checkOnside() {
    const b = this.ball;
    if (b.t < 0.5) return;
    let best = null, bd = 1.6;
    for (const p of this.players) { if (p.stun > 0 || p === this.Kk) continue; const d = dist(p, b) + (p.side === 'O' ? -0.15 : 0); if (d < bd) { bd = d; best = p; } }
    if (!best && b.t < 1.8) return;
    if (!best) best = this.players.slice().sort((a, c) => dist(a, b) - dist(c, b))[0];
    const legal = (this.kickX - b.x) >= 10;
    if (best.side === 'D' && legal) return this.endPlay({ type: 'onsideRec', x: b.x });
    return this.endPlay({ type: 'downed', x: b.x });
  }

  aiKickO(p, dt) {
    const b = this.ball;
    if (p.react > 0) { p.dvx *= 0.8; p.dvy *= 0.8; return; }
    if (p === this.returner && p.mode === 'field') {
      if (b.state !== 'kick') return;
      if (b.landed) return this.seek(p, b.x, b.y, 1);
      // fair catch decision for the AI returner
      if (p.tk === 'opp' && b.type === 'punt' && !this.fair && b.t / b.T > 0.75) {
        const near = this.players.some((d) => d.side === 'D' && Math.hypot(d.x - b.lx, d.y - b.ly) < 5.5);
        if (near) { this.fair = true; this.pop('FAIR CATCH', p.x, p.y, '#ffffff'); }
      }
      // let punts that will land inside the 10 bounce into the end zone
      if (b.type === 'punt' && b.lx < 12 && p.tk === 'opp') return this.seek(p, 14, b.ly, 0.6, true);
      if (b.type === 'onside') return this.seek(p, b.x, b.y, 1);
      return this.seek(p, b.lx, b.ly, 1, true);
    }
    if (this.carrier) return this.escort(p);
    if (b.type === 'onside' && b.state === 'kick') return this.seek(p, b.x, b.y, 1);
    // set up the wall: drift back, engage coverage players that come close
    if (p.eng) return;
    let tgt = null, td = p.role === 'JAM' ? 6 : 3.5;
    for (const d of this.players) {
      if (d.side !== 'D' || d.eng || d.stun > 0 || d === this.Kk) continue;
      if (p.role === 'JAM' && d.role !== 'GUN') continue;
      const dd = dist(p, d);
      if (dd < td) { td = dd; tgt = d; }
    }
    if (tgt && p.blockCD <= 0) {
      if (td < 1.0) { this.engage(p, tgt, rnd(0.5, 1.4) + (p.blk - tgt.str) * 0.01); return; }
      return this.seek(p, tgt.x, tgt.y, 1);
    }
    const hx = Math.max(this.returner.x + 6, b.state === 'kick' ? b.lx + 8 : p.x);
    this.seek(p, Math.min(p.hx, hx), p.hy + (this.returner.y - p.hy) * 0.3, 0.7, true);
  }

  aiKickD(d, dt) {
    const b = this.ball;
    if (d.eng) return;
    if (d.side === 'O') return;
    if (d.react > 0) return;
    if (d === this.Kk) { if (this.carrier) return this.pursue(d); return this.seek(d, d.x - 1, d.y, 0.4); }
    if (this.carrier) return this.pursue(d);
    if (b.state === 'kick') {
      if (b.type === 'onside') return this.seek(d, b.x, b.y, 1);
      // lanes: run downfield keeping spacing, then converge on the landing point
      const prog = b.t / b.T;
      const ty = d.hy + (b.ly - d.hy) * clamp(prog * 1.2, 0, 0.85);
      return this.seek(d, b.landed ? b.x : b.lx + 2, ty, 1);
    }
    this.seek(d, d.x - 3, d.y, 0.8);
  }

  endKickPlay(r) {
    const recv = this.poss, kick = this.other(recv);
    const c = r.c || this.carrier;
    let next;
    const isPunt = this.kind === 'punt';
    const retYds = c ? Math.round((r.x ?? c.x) - (c.startX ?? c.x)) : 0;
    if (c && c.side === 'O' && r.type !== 'td') this.stat(c, this.kind === 'punt' ? 'pry' : 'kry', Math.max(0, retYds));
    if (r.type === 'td' && c.side === 'O') {
      this.stat(c, this.kind === 'punt' ? 'prtd' : 'krtd');
      this.stat(c, this.kind === 'punt' ? 'pry' : 'kry', Math.round(110 - (c.startX ?? 10)));
      this.kind = 'scrimmage';
      return this.touchdown(recv);
    }
    if (r.type === 'td') { this.kind = 'scrimmage'; return this.touchdown(kick); }
    if (r.type === 'touchback') { this.setBanner('TOUCHBACK', '', 1.2, '#ffffff'); next = () => this.newDrive(recv, isPunt ? 30 : 35); }
    else if (r.type === 'kickoob') {
      if (isPunt) next = () => this.newDrive(recv, clamp(r.x, 11, 109));
      else { this.setBanner('OUT OF BOUNDS', 'BALL AT THE 40', 1.4, '#ffffff'); next = () => this.newDrive(recv, 50); }
    } else if (r.type === 'faircatch') { this.setBanner('FAIR CATCH', '', 1.2, '#ffffff'); next = () => this.newDrive(recv, clamp(r.x, 11, 109)); }
    else if (r.type === 'downed') { this.setBanner('BALL DOWNED', '', 1.2, '#ffffff'); next = () => this.newDrive(recv, clamp(r.x, 11, 109)); }
    else if (r.type === 'onsideRec') {
      this.setBanner('ONSIDE KICK RECOVERED!', this.T[kick].abbr + ' BALL', 2, kick === 'user' ? '#ffd23f' : '#ff6b5e');
      if (kick === 'user') { sfx.good(); cheer(1); } else sfx.bad();
      next = () => this.newDrive(kick, clamp(120 - r.x, 11, 109));
    } else {
      // carrier down / out of bounds
      const x = r.x ?? c.x;
      if (x <= 10) {
        if (c.caughtEZ && c.x <= 10) { this.setBanner('TOUCHBACK', '', 1.2, '#ffffff'); next = () => this.newDrive(recv, isPunt ? 30 : 35); }
        else { this.score[kick] += 2; this.setBanner('SAFETY!', '', 1.8, '#ff6b5e'); next = () => this.setupKickoff(recv, 90); }
      } else {
        if (retYds >= 30) this.setBanner('BIG RETURN!', retYds + ' YARDS', 1.3, recv === 'user' ? '#ffd23f' : '#ff6b5e');
        if (c) this.ballY = clamp(c.y, 14, FW - 14);
        next = () => this.newDrive(recv, clamp(x, 11, 109));
      }
    }
    this.later(1.4, () => { this.kind = 'scrimmage'; this.proceed(next); });
  }

  // ------------------------------------------------------------------ specials for the user
  userSpecial(id) {
    if (id !== 'timeout' && id !== 'kneel') { this.applyRunoff(); if (this.state !== 'call') return; }
    if (id === 'punt') return this.setupPunt('user', this.los);
    if (id === 'fg') return this.setupFG('fg');
    if (id === 'kneel') return this.callPlay({ id: 'kneel' });
    if (id === 'timeout') return this.callTimeout('user');
  }
  runOppSpecial(id) {
    this.applyRunoff();
    if (this.state !== 'aiwait') return;
    if (id === 'punt') this.setupPunt('opp', this.los);
    else if (id === 'fg') this.setupFG('fg');
  }
  callTimeout(tk) {
    if (this.timeouts[tk] <= 0) return false;
    this.timeouts[tk]--;
    if (this.pendingRunoff > 0) this.clock = this.clock; // the clock stops: no runoff
    this.pendingRunoff = 0;
    this.setBanner('TIMEOUT', this.T[tk].abbr + ' (' + this.timeouts[tk] + ' LEFT)', 1.2, '#ffffff');
    sfx.whistle();
    return true;
  }
  aiTimeouts() {
    // called at the start of a play call: the trailing team stops the clock late
    if (!(this.pendingRunoff > 0) || this.mode !== 'game') return;
    const late = (this.q === 2 || this.q >= 4) && this.clock < this.qlen * 0.3;
    if (!late) return;
    const lead = this.score.opp - this.score.user;
    const oppOnO = this.poss === 'opp';
    if ((oppOnO && lead <= 0) || (!oppOnO && lead < 0 && lead >= -16 && this.q >= 4)) this.callTimeout('opp');
  }

  // ------------------------------------------------------------------ simulated opponent drive
  startSimDrive() {
    this.clearField();
    this.state = 'sim'; this.stateT = 0;
    const O = unit(this.T.opp, this.boost.opp), Dd = unit(this.T.user, this.boost.user);
    const scale = (this.RUN + 5) / 31;
    const clock = { left: Math.max(1, this.clock / scale) };
    const r = simDrive(O, Dd, this.los, clock, this.box, { trailing: this.score.user - this.score.opp, lastHalf: this.q >= 3 });
    r.time *= scale;
    this.sim = { r, from: this.los, t: 0, dur: 2.2 + Math.min(2, r.plays * 0.12) };
  }
  updateSim(dt) {
    const s = this.sim;
    s.t += dt;
    if (s.t < s.dur || s.done) return;
    s.done = true;
    const r = s.r;
    this.clock = Math.max(0, this.clock - r.time);
    const res = r.res;
    const go = (fn) => this.later(0.2, () => this.proceed(fn));
    if (res === 'td') { this.score.opp += 6; this.scorer = 'opp'; this.setBanner('TOUCHDOWN', this.T.opp.name, 1.6, '#ff6b5e'); sfx.bad(); this.later(1.7, () => { const k = this.LU.opp.K[0]; this.stat(k, 'xpa'); if (Math.random() < 0.94) { this.score.opp++; this.stat(k, 'xpm'); } this.kickoffAfterScore('opp'); }); }
    else if (res === 'fg') { this.score.opp += 3; this.setBanner('FIELD GOAL', this.T.opp.name + ' (' + r.dist + ' YDS)', 1.6, '#ff6b5e'); this.later(1.7, () => this.kickoffAfterScore('opp')); }
    else if (res === 'punt') { this.ballY = FC; go(() => this.setupPunt('opp', r.los)); }
    else if (res === 'safety') { this.score.user += 2; this.setBanner('SAFETY!', '', 1.6); go(() => this.setupKickoff('opp', 90)); }
    else if (res === 'end') { this.clock = 0; go(() => this.newDrive('user', 35)); }
    else {
      const label = { int: 'INTERCEPTION!', fumble: 'FUMBLE RECOVERED!', downs: 'TURNOVER ON DOWNS', missfg: 'FIELD GOAL MISSED' }[res];
      if (res === 'int' || res === 'fumble') { this.ts.opp.to++; sfx.good(); cheer(0.8); }
      this.setBanner(label, '', 1.6, '#ffd23f');
      const x = res === 'missfg' ? Math.max(30, 120 - (r.x)) : 120 - r.x;
      this.later(1.7, () => this.proceed(() => this.newDrive('user', clamp(x, 11, 109))));
    }
  }

  // ------------------------------------------------------------------ game end
  gameOver() {
    this.state = 'over'; this.stateT = 0;
    this.clearField();
    sfx.whistle();
    const won = this.score.user > this.score.opp;
    if (won) cheer(1.2);
    this.result = {
      us: this.score.user, them: this.score.opp, won, tie: this.score.user === this.score.opp,
      box: this.box, ts: this.ts, ot: this.q > 4, mode: this.mode, fgc: this.fgc,
    };
  }
  finish() { this.cfg.onEnd?.(this.result); }

  // Simulate whatever is left of the game (from the pause menu).
  simRest() {
    const U = unit(this.T.user, this.boost.user), Op = unit(this.T.opp, this.boost.opp);
    let poss = this.poss === 'opp' ? 'opp' : 'user';
    let x = this.kind === 'scrimmage' && this.los ? this.los : 35;
    let q = this.q, left = this.clock;
    const scale = (this.RUN + 5) / 31;
    let guard = 0;
    while (q <= 4 && guard++ < 60) {
      const O = poss === 'user' ? U : Op, Dd = poss === 'user' ? Op : U;
      const halfLeft = (q === 1 || q === 3 ? left + this.qlen : left) / scale;
      const r = simDrive(O, Dd, x, { left: halfLeft }, this.box, { lastHalf: q >= 3, trailing: this.score[this.other(poss)] - this.score[poss] });
      let t = r.time * scale;
      while (t > 0 && q <= 4) { const use = Math.min(t, left); left -= use; t -= use; if (left <= 0) { q++; left = this.qlen; if (q === 3) { x = 35; poss = this.other(this.firstRecv); continue; } } }
      if (r.res === 'td') { this.score[poss] += 7; poss = this.other(poss); x = 35; }
      else if (r.res === 'fg') { this.score[poss] += 3; poss = this.other(poss); x = 35; }
      else if (r.res === 'punt') { poss = this.other(poss); x = r.recvX; }
      else if (r.res === 'safety') { this.score[this.other(poss)] += 2; x = 45; }
      else if (r.res === 'end') continue;
      else { poss = this.other(poss); x = 120 - r.x; }
    }
    if (this.score.user === this.score.opp && (this.cfg.playoff || this.S.ot)) this.score[Math.random() < 0.5 ? 'user' : 'opp'] += 3;
    this.paused = false;
    this.gameOver();
  }
}

Object.assign(Match.prototype, drawMethods);
