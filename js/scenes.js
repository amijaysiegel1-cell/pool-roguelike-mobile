// Title, exhibition, team picker, settings, team editor, match wrapper and results.
import { Base, drawBackdrop, teamTile, teamGrid, topLines, bigTitle } from './base.js';
import { drawText, drawOutlined, textWidth } from './font.js';
import { panel, fade, COL, bar } from './ui.js';
import { shade, clamp } from './util.js';
import { getSprite, drawHelmet, drawPlayerIcon } from './render.js';
import { BASE_TEAMS, exhibitionTeam, teamRatings, lineup, identity, saveCustom, DEFAULT_SETTINGS, pname, teamName, divName, saveSettings } from './data.js';
import { loadFranchise, saveFranchise, deleteFranchise, applyIdentity, FKEY } from './league.js';
import { Match, DIFF } from './match.js';
import { FranchiseMenuScene } from './franchise.js';

// ------------------------------------------------------------------ title
export class TitleScene extends Base {
  draw(ctx) {
    const g = this.g, W = g.W, H = g.H;
    drawBackdrop(ctx, g, this.t, null, 0.35);
    bigTitle(ctx, W, 26, this.t);
    drawText(ctx, 'RETRO FOOTBALL', W / 2, 98, COL.dim, 1, 'center');
    const bw = 150, x = W / 2 - bw / 2;
    let y = 114;
    if (this.btn(ctx, x, y, bw, 22, 'FRANCHISE')) g.setScene(new FranchiseMenuScene(g));
    y += 26;
    if (this.btn(ctx, x, y, bw, 22, 'EXHIBITION', { color: COL.blue })) g.setScene(new ExhibitionScene(g));
    y += 26;
    if (this.btn(ctx, x, y, 73, 20, 'TEAM EDITOR', { color: COL.panel2 })) g.setScene(new EditorScene(g));
    if (this.btn(ctx, x + 77, y, 73, 20, 'SETTINGS', { color: COL.panel2 })) g.setScene(new SettingsScene(g, () => g.setScene(new TitleScene(g))));
    // decorative helmets
    const L = identity(BASE_TEAMS[0]), R = identity(BASE_TEAMS[9]);
    drawHelmet(ctx, L, 18, H - 54, 2);
    drawHelmet(ctx, R, W - 64, H - 54, 2, -1);
    drawText(ctx, 'V2.1', W - 4, H - 10, '#ffffff44', 1, 'right');
    if (g.canFullscreen && !g.fsFailed) { if (this.btn(ctx, W - 84, 4, 80, 16, g.isFullscreen() ? 'EXIT FULL SCREEN' : 'FULL SCREEN', { color: COL.panel2 })) g.toggleFullscreen(); }
    else if (!g.standalone && !g.isFullscreen() && 'ontouchstart' in window) drawText(ctx, 'FULL SCREEN: OPEN IN YOUR PHONE BROWSER, THEN ADD TO HOME SCREEN', W / 2, H - 20, '#ffffff88', 1, 'center');
    drawText(ctx, g.settings.sound ? 'SOUND ON' : 'SOUND OFF', 4, H - 10, '#ffffff66', 1);
    if (g.input.tap && g.input.tap.x < 70 && g.input.tap.y > H - 16) { g.input.tap = null; g.toggleSound(); }
  }
}

// ------------------------------------------------------------------ team picker
export class TeamPickScene extends Base {
  constructor(g, title, onPick, onBack, opts = {}) {
    super(g);
    this.title = title; this.onPick = onPick; this.onBack = onBack; this.opts = opts;
    this.teams = opts.teams || BASE_TEAMS.map((_, i) => exhibitionTeam(i, g.custom));
    this.sel = opts.sel ?? 0;
    this.ratings = this.teams.map((t) => teamRatings(t));
  }
  draw(ctx) {
    const g = this.g, W = g.W, H = g.H;
    drawBackdrop(ctx, g, this.t, null, 0.7);
    if (this.header(ctx, this.title)) return this.onBack();
    const grid = teamGrid(W, this.teams.length, 26, 29);
    grid.cells.forEach((c, i) => {
      const dis = this.opts.disabled === i;
      teamTile(ctx, g, this.teams[i], c.x, c.y, c.w, c.h, i === this.sel);
      if (dis) { ctx.fillStyle = '#000a'; ctx.fillRect(c.x, c.y, c.w, c.h); }
      if (!dis && this.hitRect(c.x, c.y, c.w, c.h)) this.sel = i;
    });
    // details
    const t = this.teams[this.sel], r = this.ratings[this.sel];
    const py = grid.bottom + 3, ph = H - py - 28;
    panel(ctx, 6, py, W - 12, ph);
    ctx.fillStyle = t.c1; ctx.fillRect(7, py + 1, 5, ph - 2);
    ctx.fillStyle = t.c2; ctx.fillRect(12, py + 1, 2, ph - 2);
    drawHelmet(ctx, t, 18, py + 6, 2);
    drawPlayerIcon(ctx, t, 66, py + Math.max(2, ph - 46), 2, 'stand', 2);
    const tx = 104;
    drawText(ctx, teamName(t), tx, py + 5, '#ffffff', 2);
    drawText(ctx, divName(t) + '   OVR ' + r.ovr, tx, py + 21, COL.gold, 1);
    const stat = (lbl, v, y) => { drawText(ctx, lbl, tx, y, COL.dim, 1); bar(ctx, tx + 22, y + 1, Math.round((v - 40) / 6), 10, v >= 75 ? COL.green : v >= 65 ? COL.gold : COL.red, 5); drawText(ctx, String(v), tx + 82, y, '#ffffff', 1); };
    stat('OFF', r.off, py + 31); stat('DEF', r.def, py + 39);
    if (ph > 54) stat('ST', r.st, py + 47);
    const L = lineup(t);
    const stars = [L.QB[0], L.RB[0], L.WR[0], L.DL[0], L.LB[0], L.CB[0]];
    const kx = Math.max(tx + 112, W - 150);
    let sy = py + 5;
    if (kx + 140 <= W) {
      drawText(ctx, 'KEY PLAYERS', kx, sy, COL.gold, 1); sy += 10;
      for (const p of stars) { if (sy > py + ph - 9) break; drawText(ctx, `${p.pos.padEnd(3)} ${pname(p)}`.slice(0, 19), kx, sy, '#ffffff', 1); drawText(ctx, String(p.ovr), W - 12, sy, COL.gold, 1, 'right'); sy += 9; }
    }
    if (this.btn(ctx, W / 2 - 60, H - 25, 120, 20, this.opts.confirm || 'SELECT')) this.onPick(this.sel, this.teams[this.sel]);
  }
  hitRect(x, y, w, h) {
    const tp = this.g.input.tap;
    if (tp && tp.x >= x && tp.x < x + w && tp.y >= y && tp.y < y + h) { this.g.input.tap = null; return true; }
    return false;
  }
}

// ------------------------------------------------------------------ exhibition
const MODES = [
  { id: 'quick', name: 'QUICK GAME', desc: ['A FULL GAME AGAINST ANY TEAM.', 'KICKOFFS, RETURNS, OFFENSE AND DEFENSE.'] },
  { id: 'twomin', name: 'TWO-MINUTE DRILL', desc: ['DOWN 21-17, 2:00 LEFT, BALL ON YOUR 20.', 'TWO TIMEOUTS. DRIVE FOR THE WIN.'], sc: { q: 4, clock: 120, us: 17, them: 21, poss: 'user', x: 30, timeouts: 2 } },
  { id: 'comeback', name: 'COMEBACK', desc: ['DOWN 24-10 WITH A FULL 4TH QUARTER TO GO.', 'CAN YOU FORCE OVERTIME?'], sc: { q: 4, us: 10, them: 24, poss: 'user', x: 35 } },
  { id: 'goalline', name: 'GOAL-LINE STAND', desc: ['UP 20-16, THEY HAVE 1ST & GOAL AT YOUR 5.', 'PLAY DEFENSE AND HOLD THEM OFF.'], sc: { q: 4, clock: 30, us: 20, them: 16, poss: 'opp', x: 105, mode: 'drill', oneDrive: true, timeouts: 0 } },
  { id: 'ot', name: 'OVERTIME THRILLER', desc: ['TIED 24-24 AFTER FOUR QUARTERS.', 'SUDDEN DEATH: NEXT SCORE WINS.'], sc: { ot: true, us: 24, them: 24 } },
  { id: 'fg', name: 'FIELD GOAL CHALLENGE', desc: ['KICKS FROM 20 YARDS OUT TO 64.', 'THE WIND PICKS UP. THREE MISSES AND YOU ARE OUT.'], sc: { mode: 'fg' }, solo: true },
  { id: 'practice', name: 'OFFENSE PRACTICE', desc: ['NO CLOCK, NO SCORE. RUN ANY PLAY', 'AGAINST A LIVE DEFENSE.'], sc: { mode: 'practice', poss: 'user', x: 35 } },
  { id: 'dpractice', name: 'DEFENSE PRACTICE', desc: ['NO CLOCK, NO SCORE. LEARN TO PLAY', 'DEFENSE: STEER, DIVE AND JUMP ROUTES.'], sc: { mode: 'dpractice', poss: 'opp', x: 35 } },
];

export class ExhibitionScene extends Base {
  constructor(g) { super(g); this.sel = 0; }
  draw(ctx) {
    const g = this.g, W = g.W, H = g.H;
    drawBackdrop(ctx, g, this.t, null, 0.7);
    if (this.header(ctx, 'EXHIBITION')) return g.setScene(new TitleScene(g));
    const lw = 150;
    const tap = this.list(ctx, 'modes', 6, 27, lw, H - 33, MODES.length, 24, (i, x, y, w, h) => {
      const m = MODES[i];
      panel(ctx, x, y + 1, w - 4, h - 3, i === this.sel ? COL.panel2 : COL.panel, i === this.sel ? COL.gold : COL.edge);
      drawText(ctx, m.name, x + 6, y + 8, i === this.sel ? COL.gold : '#ffffff', 1);
    });
    if (tap >= 0) this.sel = tap;
    const m = MODES[this.sel];
    const px = lw + 12, pw = W - px - 6;
    panel(ctx, px, 27, pw, H - 33);
    drawOutlined(ctx, m.name, px + pw / 2, 36, COL.gold, '#000', 2);
    m.desc.forEach((d, i) => drawText(ctx, d, px + pw / 2, 62 + i * 11, '#ffffff', 1, 'center'));
    const S = g.settings;
    drawText(ctx, `DIFFICULTY: ${DIFF[S.difficulty].label}   QUARTERS: ${Math.round(S.qlen / 60)} MIN`, px + pw / 2, 96, COL.dim, 1, 'center');
    drawText(ctx, `DEFENSE: ${S.defense === 'play' ? 'PLAYED' : 'SIMULATED'}   WEATHER: ${S.weather.toUpperCase()}`, px + pw / 2, 107, COL.dim, 1, 'center');
    if (this.btn(ctx, px + pw / 2 - 50, 122, 100, 16, 'CHANGE SETTINGS', { color: COL.panel2 })) g.setScene(new SettingsScene(g, () => g.setScene(this)));
    if (this.btn(ctx, px + pw / 2 - 60, H - 34, 120, 22, 'PLAY')) this.start(m);
  }
  start(m) {
    const g = this.g;
    const back = () => g.setScene(this);
    g.setScene(new TeamPickScene(g, 'CHOOSE YOUR TEAM', (ui) => {
      if (m.solo) return this.launch(m, ui, (ui + 1) % BASE_TEAMS.length);
      g.setScene(new TeamPickScene(g, 'CHOOSE YOUR OPPONENT', (oi) => this.launch(m, ui, oi), back, { disabled: ui, sel: (ui + 9) % BASE_TEAMS.length, confirm: 'KICK OFF' }));
    }, back));
  }
  launch(m, ui, oi) {
    const g = this.g;
    const user = exhibitionTeam(ui, g.custom), opp = exhibitionTeam(oi, g.custom);
    const cfg = {
      user, opp, scenario: m.sc ? { ...m.sc } : null,
      onEnd: (res) => g.setScene(new ResultScene(g, { user, opp, res, title: m.name, onDone: () => g.setScene(this) })),
      onQuit: () => g.setScene(this),
    };
    if (m.sc && m.sc.q === 4 && m.sc.clock == null) cfg.scenario.clock = g.settings.qlen;
    g.setScene(new MatchScene(g, cfg));
  }
}

// ------------------------------------------------------------------ match wrapper
export class MatchScene {
  constructor(g, cfg) {
    this.g = g; this.res = 'match';
    g.W = g.W || 400;
    this.match = new Match(g, cfg);
  }
  update(dt) { this.match.update(dt); }
  draw(ctx) { this.match.draw(ctx); }
  pointerDown(x, y) { this.match.pointerDown(x, y); }
  pointerMove(x, y) { this.match.pointerMove(x, y); }
  pointerUp(x, y) { this.match.pointerUp(x, y); }
  keyDown(k) { this.match.keyDown(k); }
}

// ------------------------------------------------------------------ results / box score
export class ResultScene extends Base {
  constructor(g, o) { super(g); this.o = o; }
  draw(ctx) {
    const g = this.g, W = g.W, H = g.H, o = this.o, r = o.res;
    drawBackdrop(ctx, g, this.t, null, 0.75);
    this.header(ctx, o.title || 'FINAL', false, o.right || '');
    if (r.mode === 'fg') {
      drawOutlined(ctx, 'KICKS MADE: ' + r.fgc.made, W / 2, 60, COL.gold, '#000', 3);
      if (this.btn(ctx, W / 2 - 60, H - 30, 120, 22, 'CONTINUE')) o.onDone();
      return;
    }
    const U = o.user, O = o.opp;
    const won = r.us > r.them;
    panel(ctx, 6, 26, W - 12, 44);
    drawHelmet(ctx, U, 14, 32, 2);
    drawHelmet(ctx, O, W - 58, 32, 2, -1);
    drawText(ctx, U.abbr, 62, 34, '#ffffff', 1);
    drawText(ctx, O.abbr, W - 62, 34, '#ffffff', 1, 'right');
    drawText(ctx, String(r.us), W / 2 - 24, 36, won ? COL.gold : '#ffffff', 3, 'right');
    drawText(ctx, String(r.them), W / 2 + 24, 36, !won && r.us !== r.them ? COL.gold : '#ffffff', 3, 'left');
    drawText(ctx, r.ot ? 'FINAL/OT' : 'FINAL', W / 2, 40, COL.dim, 1, 'center');
    if (o.extra) drawText(ctx, o.extra, W / 2, 58, COL.gold, 1, 'center');
    // team stats
    const ts = r.ts;
    const colW = Math.floor((W - 18) / 2);
    panel(ctx, 6, 74, 150, H - 108);
    const rows = [['TOTAL', ts.user.py + ts.user.ry, ts.opp.py + ts.opp.ry], ['PASSING', ts.user.py, ts.opp.py], ['RUSHING', ts.user.ry, ts.opp.ry], ['1ST DOWNS', ts.user.fd, ts.opp.fd], ['TURNOVERS', ts.user.to, ts.opp.to], ['PLAYS', ts.user.plays, ts.opp.plays]];
    drawText(ctx, U.abbr, 100, 80, U.c2 === '#ffffff' ? '#fff' : COL.gold, 1, 'right');
    drawText(ctx, O.abbr, 146, 80, COL.gold, 1, 'right');
    rows.forEach(([l, a, b], i) => {
      drawText(ctx, l, 12, 92 + i * 11, COL.dim, 1);
      drawText(ctx, String(a), 100, 92 + i * 11, '#ffffff', 1, 'right');
      drawText(ctx, String(b), 146, 92 + i * 11, '#ffffff', 1, 'right');
    });
    // leaders
    const px = 160, pw = W - px - 6;
    panel(ctx, px, 74, pw, H - 108);
    let y = 80;
    for (const [t, lbl] of [[U, U.abbr], [O, O.abbr]]) {
      drawText(ctx, lbl + ' TOP PERFORMERS', px + 6, y, COL.gold, 1); y += 10;
      for (const l of topLines(t, r.box, 3)) {
        drawText(ctx, l.name, px + 6, y, '#ffffff', 1); y += 9;
        drawText(ctx, l.line.slice(0, Math.floor((pw - 16) / 6)), px + 14, y, COL.dim, 1); y += 10;
      }
      y += 2;
    }
    void colW;
    if (this.btn(ctx, W / 2 - 60, H - 30, 120, 22, 'CONTINUE')) o.onDone();
  }
}

// ------------------------------------------------------------------ settings
const BOOL = [[true, 'ON'], [false, 'OFF']];
const VOL = [[0, 'OFF'], [0.25, '25%'], [0.5, '50%'], [0.75, '75%'], [1, '100%']];
const SETTINGS_TABS = [
  ['GAMEPLAY', [
    ['difficulty', 'DIFFICULTY', [['rookie', 'ROOKIE'], ['pro', 'PRO'], ['allstar', 'ALL-STAR'], ['legend', 'LEGEND']], 'HOW GOOD THE CPU PLAYS'],
    ['qlen', 'QUARTER LENGTH', [[120, '2 MIN'], [180, '3 MIN'], [240, '4 MIN'], [300, '5 MIN'], [480, '8 MIN']], 'GAME CLOCK PER QUARTER'],
    ['defense', 'DEFENSE', [['play', 'PLAY IT'], ['sim', 'SIMULATE']], 'PLAY DEFENSE OR SIM OPPONENT DRIVES'],
    ['autoSwitch', 'AUTO-SWITCH DEFENDER', BOOL, 'JUMP TO THE DEFENDER NEAREST THE BALL'],
    ['ot', 'OVERTIME', BOOL, 'TIED GAMES GO TO SUDDEN DEATH'],
    ['fumbles', 'FUMBLES', BOOL, 'BALL CARRIERS CAN LOSE THE BALL'],
    ['injuries', 'INJURIES', BOOL, 'PLAYERS CAN GET HURT (FRANCHISE)'],
    ['weather', 'WEATHER', [['random', 'RANDOM'], ['clear', 'CLEAR'], ['rain', 'RAIN'], ['snow', 'SNOW'], ['wind', 'WINDY']], 'RAIN = DROPS, SNOW = SLOWER, WIND = KICKS DRIFT'],
    ['time', 'KICKOFF TIME', [['random', 'RANDOM'], ['day', 'DAY'], ['night', 'NIGHT']], 'DAY OR NIGHT GAMES'],
  ]],
  ['CONTROLS', [
    ['aimSens', 'AIM SENSITIVITY', [[0.7, 'LOW'], [1, 'NORMAL'], [1.3, 'HIGH'], [1.6, 'MAX']], 'HOW FAR A DRAG THROWS'],
    ['invertAim', 'INVERT AIM', BOOL, 'PUSH TOWARD THE TARGET INSTEAD OF PULLING BACK'],
    ['swipeSens', 'STEER SENSITIVITY', [[0.7, 'LOW'], [1, 'NORMAL'], [1.4, 'HIGH']], 'HOW HARD A SWIPE TURNS THE RUNNER'],
    ['landing', 'LANDING MARKER', BOOL, 'SHOW WHERE PASSES AND KICKS COME DOWN'],
    ['routes', 'SHOW ROUTES', BOOL, 'DRAW PASS ROUTES BEFORE THE SNAP'],
    ['hints', 'CONTROL HINTS', BOOL, 'ON-SCREEN TIPS'],
    ['lefty', 'LEFT-HANDED', BOOL, 'MIRROR THE SWITCH / ONSIDE BUTTONS'],
  ]],
  ['AUDIO', [
    ['sound', 'SOUND', BOOL, 'ALL GAME AUDIO'],
    ['master', 'MASTER VOLUME', VOL, ''],
    ['sfx', 'EFFECTS VOLUME', VOL, 'HITS, KICKS, WHISTLES'],
    ['crowd', 'CROWD VOLUME', VOL, 'STADIUM NOISE'],
  ]],
  ['DISPLAY', [
    ['res', 'PIXEL SIZE', [['chunky', 'CHUNKY'], ['normal', 'NORMAL'], ['sharp', 'SHARP']], 'SIZE OF THE IN-GAME PIXELS'],
    ['shake', 'SCREEN SHAKE', BOOL, 'SHAKE ON BIG HITS'],
    ['names', 'PLAYER NAMES', BOOL, 'NAME OVER THE BALL CARRIER'],
    ['autoFS', 'AUTO FULL SCREEN', BOOL, 'GO FULL SCREEN ON THE FIRST TOUCH'],
    ['fps', 'SHOW FPS', BOOL, ''],
  ]],
  ['FRANCHISE', [
    ['seasonLen', 'SEASON LENGTH', [[8, '8 GAMES'], [10, '10 GAMES'], [14, '14 GAMES'], [17, '17 GAMES']], 'STARTS NEXT SEASON'],
    ['playoffTeams', 'PLAYOFF TEAMS', [[4, '4'], [8, '8'], [12, '12'], [14, '14']], 'STARTS NEXT SEASON'],
    ['cap', 'SALARY CAP', [[160, '$160M'], [200, '$200M'], [240, '$240M'], [400, 'NO CAP']], 'TEAM PAYROLL LIMIT'],
    ['ownerPressure', 'CAN BE FIRED', BOOL, 'THE OWNER FIRES LOSING COACHES'],
    ['injuryRate', 'INJURY RATE', [[0, 'OFF'], [0.5, 'LOW'], [1, 'NORMAL'], [1.6, 'HIGH']], ''],
    ['progression', 'PROGRESSION', [[0.6, 'SLOW'], [1, 'NORMAL'], [1.5, 'FAST']], 'HOW FAST PLAYERS IMPROVE'],
  ]],
  ['DATA', []],
];

export class SettingsScene extends Base {
  constructor(g, onBack) { super(g); this.onBack = onBack; this.tab = 0; }
  draw(ctx) {
    const g = this.g, W = g.W, H = g.H, S = g.settings;
    drawBackdrop(ctx, g, this.t, null, 0.78);
    if (this.header(ctx, 'SETTINGS')) { g.saveSettings(); this.syncFranchise(); return this.onBack(); }
    this.tab = this.tabs(ctx, SETTINGS_TABS.map((t) => t[0]), this.tab, 6, 25, W - 12);
    const [name, rows] = SETTINGS_TABS[this.tab];
    if (name === 'DATA') return this.drawData(ctx);
    const y0 = 44;
    const tap = this.list(ctx, 'set' + this.tab, 6, y0, W - 12, H - y0 - 4, rows.length, 24, (i, x, y, w, h) => {
      const [key, label, opts, desc] = rows[i];
      panel(ctx, x, y + 1, w - 4, h - 2, i % 2 ? COL.panel : '#262046');
      drawText(ctx, label, x + 6, desc ? y + 4 : y + 8, '#ffffff', 1);
      if (desc) drawText(ctx, desc, x + 6, y + 13, COL.dim, 1);
      const cur = opts.findIndex((o) => o[0] === S[key]);
      const lbl = cur >= 0 ? opts[cur][1] : String(S[key]);
      const bw = 70;
      panel(ctx, x + w - bw - 8, y + 3, bw, h - 6, COL.gold, COL.edge);
      drawText(ctx, '< ' + lbl + ' >', x + w - 8 - bw / 2, y + 8, COL.ink, 1, 'center');
    });
    if (tap >= 0) {
      const [key, , opts] = rows[tap];
      const cur = opts.findIndex((o) => o[0] === S[key]);
      S[key] = opts[(cur + 1) % opts.length][0];
      g.saveSettings();
      if (key === 'res') g.resize();
    }
    this.drawToast(ctx);
  }
  syncFranchise() {
    const fr = loadFranchise();
    if (!fr) return;
    const S = this.g.settings;
    Object.assign(fr.cfg, { weeks: Math.min(fr.teams.length - 1, S.seasonLen), playoffTeams: S.playoffTeams, cap: S.cap, ownerPressure: S.ownerPressure, injuryRate: S.injuries ? S.injuryRate : 0, progression: S.progression });
    saveFranchise(fr);
  }
  drawData(ctx) {
    const g = this.g, W = g.W;
    const x = W / 2 - 90, w = 180;
    let y = 52;
    const confirm = (key, label, fn) => {
      const armed = this.armed === key;
      if (this.btn(ctx, x, y, w, 20, armed ? 'TAP AGAIN TO CONFIRM' : label, { color: armed ? COL.red : COL.panel2 })) { if (armed) { fn(); this.armed = null; } else this.armed = key; }
      y += 25;
    };
    confirm('rs', 'RESET SETTINGS', () => { g.settings = { ...DEFAULT_SETTINGS }; g.saveSettings(); this.say('SETTINGS RESET'); });
    confirm('rt', 'RESET TEAM EDITS', () => { g.custom = {}; saveCustom({}); this.say('TEAMS RESTORED'); });
    confirm('df', 'DELETE FRANCHISE SAVE', () => { deleteFranchise(); this.say('FRANCHISE DELETED'); });
    if (this.btn(ctx, x, y, w, 20, 'EXPORT SAVE (COPY TEXT)', { color: COL.blue })) {
      let f = null; try { f = localStorage.getItem(FKEY); } catch (e) {}
      const data = { f, c: g.custom, s: g.settings };
      g.ask('COPY THIS TEXT AND KEEP IT SOMEWHERE SAFE', btoa(unescape(encodeURIComponent(JSON.stringify(data)))), { multiline: true, copy: true });
    }
    y += 25;
    if (this.btn(ctx, x, y, w, 20, 'IMPORT SAVE (PASTE TEXT)', { color: COL.blue })) {
      g.ask('PASTE A SAVE EXPORTED FROM PIXEL GRIDIRON', '', { multiline: true }).then((txt) => {
        if (!txt) return;
        try {
          const d = JSON.parse(decodeURIComponent(escape(atob(txt.trim()))));
          if (d.f) localStorage.setItem(FKEY, d.f);
          if (d.c) { g.custom = d.c; saveCustom(d.c); }
          if (d.s) { g.settings = { ...DEFAULT_SETTINGS, ...d.s }; g.saveSettings(); }
          this.say('SAVE IMPORTED', COL.green);
        } catch (e) { this.say('THAT TEXT IS NOT A VALID SAVE', COL.red); }
      });
    }
    this.drawToast(ctx);
  }
}

// ------------------------------------------------------------------ team editor
const PALETTE = ['#ffffff', '#d6d6e6', '#9aa0aa', '#6f7782', '#3b3b44', '#24242e', '#101014', '#e9e4d8', '#f3d9a4', '#dca35e', '#c69214', '#e8b931', '#f2c230', '#ffd23f', '#f39237', '#f08a24', '#e05a1e', '#c2522d', '#d4312e', '#c23b2e', '#8b1e1e', '#7a2430', '#ff3ea5', '#b0307a', '#5b3aa0', '#3b2a80', '#1f3a68', '#1b2a4a', '#2453c4', '#0e6fa8', '#5fb3dd', '#9be3f5', '#169aa4', '#1e8a6a', '#226b45', '#1e3d2a', '#5aa83a', '#a6d046', '#6e4a2f', '#4a3020'];
const COLOR_KEYS = [['c1', 'JERSEY'], ['c2', 'TRIM'], ['helmet', 'HELMET'], ['pants', 'PANTS'], ['mask', 'MASK']];

export class EditorScene extends Base {
  constructor(g) { super(g); this.fr = loadFranchise(); }
  teams() {
    return this.fr ? this.fr.teams : BASE_TEAMS.map((b, i) => ({ ...identity({ ...b, ...(this.g.custom[i] || {}) }), id: i }));
  }
  draw(ctx) {
    const g = this.g, W = g.W, H = g.H;
    drawBackdrop(ctx, g, this.t, null, 0.75);
    if (this.header(ctx, 'TEAM EDITOR', true, this.fr ? 'EDITS APPLY TO YOUR FRANCHISE TOO' : '')) return g.setScene(new TitleScene(g));
    const ts = this.teams();
    const grid = teamGrid(W, ts.length, 28, 38);
    ts.forEach((t, i) => {
      const c = grid.cells[i];
      teamTile(ctx, g, t, c.x, c.y, c.w, c.h, false, g.custom[i] ? 'EDITED' : '');
      const tp = g.input.tap;
      if (tp && tp.x >= c.x && tp.x < c.x + c.w && tp.y >= c.y && tp.y < c.y + c.h) { g.input.tap = null; g.setScene(new TeamEditScene(g, i, this)); }
    });
    drawText(ctx, 'TAP A TEAM TO CHANGE ITS CITY, NICKNAME, COLORS, HELMET AND LOGO', W / 2, grid.bottom + 6, '#ffffff', 1, 'center');
    if (this.fr) drawText(ctx, 'PLAYER NAMES AND NUMBERS CAN BE EDITED FROM THE TEAM PAGE', W / 2, grid.bottom + 17, COL.dim, 1, 'center');
  }
}

export class TeamEditScene extends Base {
  constructor(g, id, parent) {
    super(g);
    this.id = id; this.parent = parent; this.ck = 0; this.view = 'team';
    this.fr = parent.fr;
    this.t0 = identity(this.fr?.teams[id] ? { ...this.fr.teams[id] } : { ...(BASE_TEAMS[id] || BASE_TEAMS[0]), ...(g.custom[id] || {}) });
  }
  team() { return this.t0; }
  commit() {
    const g = this.g;
    g.custom[this.id] = { ...this.t0 };
    saveCustom(g.custom);
    if (this.fr) { applyIdentity(this.fr, g.custom); saveFranchise(this.fr); }
  }
  edit(field, label, max) {
    this.g.ask(label, this.t0[field], { max }).then((v) => {
      if (v === null || (!v && field !== 'name')) return;
      this.t0[field] = field === 'abbr' ? v.replace(/ /g, '').slice(0, 3) : field === 'logo' ? v.slice(0, 1) : v;
      this.commit();
    });
  }
  draw(ctx) {
    const g = this.g, W = g.W, H = g.H, t = this.t0;
    drawBackdrop(ctx, g, this.t, null, 0.8);
    if (this.header(ctx, 'EDIT ' + t.abbr)) return g.setScene(this.parent);
    // preview
    panel(ctx, 6, 26, 140, H - 32);
    ctx.fillStyle = shade(t.c1, 0.9); ctx.fillRect(7, 27, 138, 38);
    const big = (t.name || t.city).slice(0, 11);
    drawText(ctx, big, 76, 40, t.c2 === t.c1 ? '#ffffff' : t.c2, big.length > 9 ? 1 : 2, 'center');
    drawHelmet(ctx, t, 14, 72, 3);
    const spr = getSprite(t, 2, Math.floor(this.t * 6) % 4, 1, true, false);
    ctx.drawImage(spr, 88, 70, spr.width * 3, spr.height * 3);
    drawText(ctx, teamName(t), 76, H - 32, '#ffffff', 1, 'center');
    if (this.view === 'roster') return this.drawRoster(ctx);
    // fields
    const x = 154, w = W - x - 6;
    let y = 28;
    const field = (label, val, fn) => {
      drawText(ctx, label, x, y + 5, COL.dim, 1);
      if (this.btn(ctx, x + 44, y, w - 44, 16, val, { color: COL.panel2 })) fn();
      y += 19;
    };
    field('CITY', t.city, () => this.edit('city', 'CITY NAME', 14));
    field('NICK', t.name || '(NONE)', () => this.edit('name', 'NICKNAME (OPTIONAL - LEAVE EMPTY FOR CITY ONLY)', 14));
    const hw = Math.floor((w - 44) / 3) - 2;
    drawText(ctx, 'ABBR', x, y + 5, COL.dim, 1);
    if (this.btn(ctx, x + 44, y, hw, 16, t.abbr, { color: COL.panel2 })) this.edit('abbr', 'ABBREVIATION (3 LETTERS)', 3);
    if (this.btn(ctx, x + 46 + hw, y, hw, 16, 'LOGO ' + t.logo, { color: COL.panel2 })) this.edit('logo', 'HELMET LOGO LETTER', 1);
    if (this.btn(ctx, x + 48 + hw * 2, y, hw, 16, t.stripe.toUpperCase(), { color: COL.panel2 })) { t.stripe = { single: 'double', double: 'none', none: 'single' }[t.stripe]; this.commit(); }
    y += 21;
    const cw = Math.floor((w - 8) / 5);
    COLOR_KEYS.forEach(([k, lbl], i) => {
      const bx = x + i * (cw + 2);
      if (this.btn(ctx, bx, y, cw, 16, lbl, { color: i === this.ck ? COL.gold : COL.panel2, active: i === this.ck })) this.ck = i;
      ctx.fillStyle = '#0b0916'; ctx.fillRect(bx, y + 17, cw, 5);
      ctx.fillStyle = t[k]; ctx.fillRect(bx + 1, y + 18, cw - 2, 3);
    });
    y += 26;
    const per = 10, sw = Math.floor(w / per), sh = Math.max(8, Math.min(sw - 4, Math.floor((g.H - 28 - y) / 4)));
    PALETTE.forEach((c, i) => {
      const sx = x + (i % per) * sw, sy = y + Math.floor(i / per) * sh;
      const cur = t[COLOR_KEYS[this.ck][0]] === c;
      ctx.fillStyle = cur ? '#ffffff' : '#0b0916'; ctx.fillRect(sx, sy, sw - 2, sh - 2);
      ctx.fillStyle = c; ctx.fillRect(sx + 1, sy + 1, sw - 4, sh - 4);
      const tp = g.input.tap;
      if (tp && tp.x >= sx && tp.x < sx + sw - 2 && tp.y >= sy && tp.y < sy + sh - 2) { g.input.tap = null; t[COLOR_KEYS[this.ck][0]] = c; this.commit(); }
    });
    y += 4 * sh + 4;
    const bw = Math.floor((w - 4) / 2);
    if (this.btn(ctx, x, H - 22, bw, 18, 'RESET TEAM', { color: '#8f3d3d' })) { delete g.custom[this.id]; saveCustom(g.custom); this.t0 = identity(BASE_TEAMS[this.id]); if (this.fr) { Object.assign(this.fr.teams[this.id], this.t0); saveFranchise(this.fr); } }
    if (this.btn(ctx, x + bw + 4, H - 22, bw, 18, 'EDIT PLAYERS', { color: COL.blue, disabled: !this.fr })) this.view = 'roster';
  }
  drawRoster(ctx) {
    const g = this.g, W = g.W, H = g.H;
    const team = this.fr.teams[this.id];
    const x = 154, w = W - x - 6;
    drawText(ctx, 'TAP A PLAYER TO RENAME / RENUMBER', x, 28, COL.gold, 1);
    if (this.btn(ctx, W - 60, 24, 54, 14, 'DONE', { color: COL.panel2 })) this.view = 'team';
    const tap = this.list(ctx, 'ros', x, 42, w, H - 48, team.roster.length, 13, (i, rx, ry, rw) => {
      const p = team.roster[i];
      ctx.fillStyle = i % 2 ? '#211c3d' : '#262046'; ctx.fillRect(rx, ry, rw - 4, 12);
      drawText(ctx, p.pos, rx + 4, ry + 3, COL.dim, 1);
      drawText(ctx, '#' + p.num, rx + 28, ry + 3, COL.gold, 1);
      drawText(ctx, p.first + ' ' + p.last, rx + 54, ry + 3, '#ffffff', 1);
    });
    if (tap >= 0) {
      const p = team.roster[tap];
      g.ask('PLAYER NAME (FIRST LAST)', p.first + ' ' + p.last, { max: 24 }).then((v) => {
        if (v) { const parts = v.split(' ').filter(Boolean); p.first = parts[0] || p.first; p.last = parts.slice(1).join(' ') || p.last; }
        return g.ask('JERSEY NUMBER', String(p.num), { max: 2 });
      }).then((n) => {
        const num = parseInt(n, 10);
        if (num >= 0 && num <= 99) p.num = num;
        saveFranchise(this.fr);
      });
    }
  }
}
