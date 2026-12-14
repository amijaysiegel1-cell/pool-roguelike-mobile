// Franchise data: teams, players, schedule, standings, playoffs, upgrades, saving.
import { rnd, irnd, clamp, pick, shuffle, gauss } from './util.js';

export const TEAMS = [
  { city: 'HARBOR', name: 'HAWKS', abbr: 'HAR', c1: '#1f3a68', c2: '#f39237', helmet: '#1f3a68', pants: '#e9e4d8' },
  { city: 'IRONVALE', name: 'MINERS', abbr: 'IRV', c1: '#3b3b44', c2: '#e8b931', helmet: '#e8b931', pants: '#3b3b44' },
  { city: 'MESA', name: 'SCORPIONS', abbr: 'MES', c1: '#c2522d', c2: '#f3d9a4', helmet: '#f3d9a4', pants: '#c2522d' },
  { city: 'BAYOU', name: 'GATORS', abbr: 'BAY', c1: '#226b45', c2: '#f2c230', helmet: '#226b45', pants: '#f2c230' },
  { city: 'SUMMIT', name: 'YETIS', abbr: 'SUM', c1: '#5fb3dd', c2: '#ffffff', helmet: '#ffffff', pants: '#2d5f8a' },
  { city: 'METRO', name: 'COMETS', abbr: 'MET', c1: '#5b3aa0', c2: '#d6d6e6', helmet: '#d6d6e6', pants: '#5b3aa0' },
  { city: 'PRAIRIE', name: 'BISON', abbr: 'PRA', c1: '#6e4a2f', c2: '#efe2c4', helmet: '#6e4a2f', pants: '#efe2c4' },
  { city: 'COASTAL', name: 'SHARKS', abbr: 'COA', c1: '#169aa4', c2: '#1d1d22', helmet: '#169aa4', pants: '#f4f4f4' },
  { city: 'PINE RIDGE', name: 'LUMBERJACKS', abbr: 'PRL', c1: '#c23b2e', c2: '#1e3d2a', helmet: '#1e3d2a', pants: '#f0ead6' },
  { city: 'NEON CITY', name: 'KNIGHTS', abbr: 'NEO', c1: '#24242e', c2: '#ff3ea5', helmet: '#24242e', pants: '#ff3ea5' },
  { city: 'CANYON', name: 'COYOTES', abbr: 'CAN', c1: '#7a2430', c2: '#dca35e', helmet: '#dca35e', pants: '#7a2430' },
  { city: 'NORTHGATE', name: 'OWLS', abbr: 'NGO', c1: '#2453c4', c2: '#ffd23f', helmet: '#2453c4', pants: '#ffffff' },
];

const FIRST = ['JAKE', 'MARCUS', 'TYLER', 'DEVON', 'CHRIS', 'ANDRE', 'RYAN', 'JALEN', 'COLE', 'TREY', 'MASON', 'DARIUS', 'EVAN', 'KYLE', 'JORDAN', 'TERRELL', 'BRANDON', 'LUKE', 'ISAIAH', 'CALEB', 'OMAR', 'DANTE', 'REGGIE', 'SETH', 'VICTOR', 'MILES', 'NATE', 'ZACH', 'LANCE', 'HECTOR', 'TOMMY', 'BRYCE', 'QUINN', 'ROMAN', 'DEREK', 'JAMAL', 'PAULO', 'EZRA', 'GRANT', 'SAM', 'TOBIAS', 'KENJI', 'MALIK', 'OWEN'];
const LAST = ['MILLER', 'CARTER', 'BROOKS', 'WALKER', 'HAYES', 'REED', 'BELL', 'PRICE', 'WARD', 'FOSTER', 'GRAY', 'HUGHES', 'MYERS', 'PERRY', 'BUTLER', 'BARNES', 'FISHER', 'COLEMAN', 'SIMMONS', 'PATTERSON', 'REYNOLDS', 'HAMILTON', 'GRAHAM', 'KIM', 'WALLACE', 'WEST', 'HAYNES', 'OKAFOR', 'RIVERA', 'NGUYEN', 'SANTOS', 'DUBOIS', 'KOWALSKI', 'LINDQVIST', 'MORALES', 'PARK', 'ABARA', 'STONE', 'FINCH', 'VOSS', 'TATE', 'BOONE'];

export const POS_ATTRS = {
  QB: ['arm', 'acc', 'spd'],
  RB: ['spd', 'str', 'hnd'],
  WR: ['spd', 'hnd', 'str'],
  TE: ['hnd', 'str', 'spd'],
  K: ['kpw', 'kac'],
};
export const ATTR_NAMES = { arm: 'ARM', acc: 'ACCURACY', spd: 'SPEED', str: 'STRENGTH', hnd: 'HANDS', kpw: 'LEG POWER', kac: 'KICK ACC' };
export const ROSTER_SLOTS = ['QB', 'RB', 'WR1', 'WR2', 'WR3', 'TE', 'K'];
export const slotPos = (slot) => slot.replace(/\d/, '');

let uid = 1;
export function makePlayer(pos, quality = 5, age = null) {
  const attrs = {};
  for (const a of POS_ATTRS[pos]) attrs[a] = clamp(Math.round(quality + gauss() * 1.3), 1, 10);
  return {
    id: Date.now().toString(36) + (uid++) + Math.floor(Math.random() * 1e4),
    first: pick(FIRST), last: pick(LAST), pos,
    age: age ?? irnd(21, 30), skin: irnd(0, 4), num: irnd(1, 99),
    attrs, season: blankStats(), career: blankStats(),
  };
}
export function blankStats() {
  return { gp: 0, passYds: 0, passTD: 0, int: 0, comp: 0, att: 0, rushYds: 0, rushTD: 0, rec: 0, recYds: 0, recTD: 0, fgm: 0, fga: 0 };
}
export function ovr(p) {
  const a = POS_ATTRS[p.pos].map((k) => p.attrs[k]);
  return Math.round((a.reduce((s, v) => s + v, 0) / a.length) * 10);
}
export const shortName = (p) => p.first[0] + '. ' + p.last;

// ---------- schedule ----------
function roundRobin(n) {
  const ids = [...Array(n).keys()];
  const rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const games = [];
    for (let i = 0; i < n / 2; i++) {
      const a = ids[i], b = ids[n - 1 - i];
      games.push((r + i) % 2 ? [a, b] : [b, a]); // [home, away]
    }
    rounds.push(games);
    ids.splice(1, 0, ids.pop());
  }
  return shuffle(rounds);
}

export function newFranchise(teamId) {
  const roster = {
    QB: makePlayer('QB', 5.5, 24), RB: makePlayer('RB', 5), WR1: makePlayer('WR', 5.5), WR2: makePlayer('WR', 5),
    WR3: makePlayer('WR', 4.5), TE: makePlayer('TE', 4.5), K: makePlayer('K', 5),
  };
  const fr = {
    v: 1, teamId, year: 1, week: 0, credits: 6, ol: 5, def: 5,
    roster, phase: 'season', lastResult: null, history: [],
    league: TEAMS.map((t, i) => ({ id: i, off: rnd(3.8, 7.2), def: rnd(3.8, 7.2), w: 0, l: 0, pf: 0, pa: 0 })),
    schedule: roundRobin(TEAMS.length).map((games) => games.map(([h, a]) => ({ h, a, hs: null, as: null }))),
    playoff: null, fa: [],
  };
  refreshFreeAgents(fr);
  return fr;
}

export function userRatings(fr) {
  const r = fr.roster;
  const o = (p) => ovr(p) / 10;
  const off = 0.3 * o(r.QB) + 0.15 * o(r.RB) + 0.25 * ((o(r.WR1) + o(r.WR2) + o(r.WR3)) / 3) + 0.1 * o(r.TE) + 0.2 * fr.ol;
  return { off, def: fr.def };
}
export function teamRatings(fr, id) {
  return id === fr.teamId ? userRatings(fr) : fr.league[id];
}

function sideScore(off, def) {
  let pts = 0;
  const d = off - def;
  for (let i = 0; i < 9; i++) {
    const r = Math.random();
    const pTD = clamp(0.21 + d * 0.03, 0.05, 0.5);
    if (r < pTD) pts += Math.random() < 0.95 ? 7 : 6;
    else if (r < pTD + 0.14) pts += 3;
  }
  return pts;
}
export function quickScore(offA, defA, offB, defB) {
  let a = sideScore(offA + 0.2, defB), b = sideScore(offB, defA);
  if (a === b) (Math.random() < 0.5 ? (a += 3) : (b += 3));
  return [a, b];
}

function record(fr, h, a, hs, as) {
  const H = fr.league[h], A = fr.league[a];
  H.pf += hs; H.pa += as; A.pf += as; A.pa += hs;
  if (hs > as) { H.w++; A.l++; } else { A.w++; H.l++; }
}

export function standings(fr) {
  return fr.league.slice().sort((x, y) => (y.w - x.w) || ((y.pf - y.pa) - (x.pf - x.pa)) || (y.pf - x.pf));
}

// The user's next fixture, or null when there is none to play.
export function nextFixture(fr) {
  if (fr.phase === 'season') {
    const games = fr.schedule[fr.week];
    const g = games.find((x) => x.h === fr.teamId || x.a === fr.teamId);
    const home = g.h === fr.teamId;
    return { opp: home ? g.a : g.h, home, label: 'WEEK ' + (fr.week + 1), game: g };
  }
  if (fr.phase === 'playoffs') {
    const po = fr.playoff;
    const games = po.rounds[po.round];
    const g = games.find((x) => x.h === fr.teamId || x.a === fr.teamId);
    if (!g || g.hs !== null) return null;
    const home = g.h === fr.teamId;
    return { opp: home ? g.a : g.h, home, label: po.round === 0 ? 'SEMIFINAL' : 'THE GRIDIRON CUP', game: g, playoff: true };
  }
  return null;
}

// Apply a finished user game (from the match or a quick sim). Returns a summary for the results screen.
export function completeUserGame(fr, us, them, stats) {
  const fx = nextFixture(fr);
  const win = us > them;
  let credits = win ? 3 : 1;
  const g = fx.game;
  if (fx.home) { g.hs = us; g.as = them; } else { g.hs = them; g.as = us; }
  if (stats) applyStats(fr, stats);
  if (fr.phase === 'season') {
    record(fr, g.h, g.a, g.hs, g.as);
    for (const o of fr.schedule[fr.week]) {
      if (o === g) continue;
      const hr = teamRatings(fr, o.h), ar = teamRatings(fr, o.a);
      [o.hs, o.as] = quickScore(hr.off, hr.def, ar.off, ar.def);
      record(fr, o.h, o.a, o.hs, o.as);
    }
    fr.week++;
    if (fr.week >= fr.schedule.length) startPlayoffs(fr);
  } else {
    credits = win ? 5 : 2;
    finishPlayoffRound(fr);
    if (win && fr.phase === 'done') credits += 8;
  }
  fr.credits += credits;
  refreshFreeAgents(fr);
  fr.lastResult = { us, them, win, opp: fx.opp, label: fx.label, credits };
  return fr.lastResult;
}

export function simUserGame(fr) {
  const fx = nextFixture(fr);
  const me = userRatings(fr), op = fr.league[fx.opp];
  let [a, b] = quickScore(me.off + (fx.home ? 0.2 : 0), me.def, op.off, op.def);
  return completeUserGame(fr, a, b, null);
}

function startPlayoffs(fr) {
  const s = standings(fr).map((t) => t.id);
  fr.phase = 'playoffs';
  fr.playoff = {
    seeds: s.slice(0, 4), round: 0, champion: null,
    rounds: [[{ h: s[0], a: s[3], hs: null, as: null }, { h: s[1], a: s[2], hs: null, as: null }], []],
  };
  if (!s.slice(0, 4).includes(fr.teamId)) simRestOfPlayoffs(fr);
}

function finishPlayoffRound(fr) {
  const po = fr.playoff;
  for (const g of po.rounds[po.round]) {
    if (g.hs === null) {
      const hr = teamRatings(fr, g.h), ar = teamRatings(fr, g.a);
      [g.hs, g.as] = quickScore(hr.off, hr.def, ar.off, ar.def);
    }
  }
  const winners = po.rounds[po.round].map((g) => (g.hs > g.as ? g.h : g.a));
  if (po.round === 0) {
    po.rounds[1] = [{ h: winners[0], a: winners[1], hs: null, as: null }];
    po.round = 1;
    if (!winners.includes(fr.teamId)) finishPlayoffRound(fr);
  } else {
    po.champion = winners[0];
    fr.phase = 'done';
  }
}

export function simRestOfPlayoffs(fr) {
  while (fr.phase === 'playoffs') finishPlayoffRound(fr);
}

function applyStats(fr, stats) {
  for (const slot of ROSTER_SLOTS) {
    const p = fr.roster[slot];
    const s = stats.players[p.id];
    p.season.gp++; p.career.gp++;
    if (!s) continue;
    for (const k in s) {
      if (typeof s[k] === 'number' && k in p.season) { p.season[k] += s[k]; p.career[k] += s[k]; }
    }
  }
}

// ---------- management ----------
export function trainCost(p, attr) { return Math.max(1, p.attrs[attr] - 2); }
export function train(fr, slot, attr) {
  const p = fr.roster[slot];
  const c = trainCost(p, attr);
  if (p.attrs[attr] >= 10 || fr.credits < c) return false;
  fr.credits -= c; p.attrs[attr]++;
  return true;
}
export const unitCost = (v) => v + 1;
export function upgradeUnit(fr, unit) {
  const c = unitCost(fr[unit]);
  if (fr[unit] >= 10 || fr.credits < c) return false;
  fr.credits -= c; fr[unit]++;
  return true;
}
export function refreshFreeAgents(fr) {
  fr.fa = [];
  const positions = shuffle(['QB', 'RB', 'WR', 'WR', 'TE', 'K']).slice(0, 3);
  for (const pos of positions) {
    const p = makePlayer(pos, rnd(4, 7.4));
    p.cost = Math.max(2, Math.round((ovr(p) - 30) / 4));
    fr.fa.push(p);
  }
}
// Which roster slot a free agent would replace: the weakest at that position.
export function faSlot(fr, p) {
  const slots = ROSTER_SLOTS.filter((s) => slotPos(s) === p.pos);
  return slots.sort((a, b) => ovr(fr.roster[a]) - ovr(fr.roster[b]))[0];
}
export function signFA(fr, idx) {
  const p = fr.fa[idx];
  if (!p || fr.credits < p.cost) return false;
  fr.credits -= p.cost;
  const slot = faSlot(fr, p);
  delete p.cost;
  fr.roster[slot] = p;
  fr.fa.splice(idx, 1);
  sortWRs(fr);
  return true;
}
function sortWRs(fr) {
  const wrs = ['WR1', 'WR2', 'WR3'].map((s) => fr.roster[s]).sort((a, b) => ovr(b) - ovr(a));
  ['WR1', 'WR2', 'WR3'].forEach((s, i) => (fr.roster[s] = wrs[i]));
}

// ---------- season rollover ----------
export function newSeason(fr) {
  const report = [];
  const champ = fr.playoff?.champion;
  fr.history.push({ year: fr.year, w: fr.league[fr.teamId].w, l: fr.league[fr.teamId].l, champ: champ === fr.teamId });
  for (const slot of ROSTER_SLOTS) {
    let p = fr.roster[slot];
    p.age++;
    const keys = POS_ATTRS[p.pos];
    if (p.age <= 25 && Math.random() < 0.75) {
      const k = pick(keys); if (p.attrs[k] < 10) { p.attrs[k]++; report.push(shortName(p) + ' IMPROVED ' + ATTR_NAMES[k]); }
    } else if (p.age >= 30 && Math.random() < 0.6) {
      const k = pick(keys); if (p.attrs[k] > 1) { p.attrs[k]--; report.push(shortName(p) + ' LOST ' + ATTR_NAMES[k]); }
    }
    if (p.age >= 35 || (p.age >= 33 && Math.random() < 0.5)) {
      report.push(shortName(p) + ' RETIRED');
      const rookie = makePlayer(p.pos, rnd(4, 6.5), irnd(21, 23));
      report.push('ROOKIE ' + shortName(rookie) + ' JOINS AS ' + slot);
      fr.roster[slot] = rookie;
      p = rookie;
    }
    p.season = blankStats();
  }
  sortWRs(fr);
  if (fr.ol > 3 && Math.random() < 0.35) { fr.ol--; report.push('O-LINE LOST A VETERAN (-1)'); }
  if (fr.def > 3 && Math.random() < 0.35) { fr.def--; report.push('DEFENSE LOST A STARTER (-1)'); }
  for (const t of fr.league) {
    t.off = clamp(t.off + rnd(-0.9, 0.9), 2.5, 8.8);
    t.def = clamp(t.def + rnd(-0.9, 0.9), 2.5, 8.8);
    t.w = t.l = t.pf = t.pa = 0;
  }
  fr.year++; fr.week = 0; fr.phase = 'season'; fr.playoff = null; fr.lastResult = null;
  fr.schedule = roundRobin(TEAMS.length).map((games) => games.map(([h, a]) => ({ h, a, hs: null, as: null })));
  fr.credits += 4;
  report.push('+4 CREDITS FOR THE NEW SEASON');
  refreshFreeAgents(fr);
  return report;
}

// ---------- opponent drive simulation (used while the user's defense is on the field) ----------
// Opponent drives toward x = 10. Returns the play log and how the drive ended.
export function simDrive(off, def, x0, avail) {
  let x = x0, down = 1, fd = Math.max(x0 - 10, 10), t = 0;
  const plays = [];
  const d = off - def;
  for (let n = 0; n < 40; n++) {
    if (t >= avail) return { type: 'END', plays, t: avail, ourX: 35 };
    if (down === 4) {
      const togo = x - fd;
      const kd = Math.round(x + 7);
      const goForIt = togo <= 2 && x <= 70 && x > 40;
      if (!goForIt && kd <= 55) {
        t += 5;
        const p = clamp(1.03 - Math.max(0, kd - 22) * 0.018 + d * 0.01, 0.2, 0.97);
        if (Math.random() < p) { plays.push({ x, text: kd + ' YD FIELD GOAL IS GOOD' }); return { type: 'FG', plays, t, ourX: 35 }; }
        plays.push({ x, text: kd + ' YD FIELD GOAL MISSED' });
        return { type: 'MISS', plays, t, ourX: Math.round(Math.max(x + 7, 30)) };
      }
      if (!goForIt) {
        const net = 36 + Math.random() * 12;
        const land = x - net;
        t += 8;
        plays.push({ x, text: 'PUNT ' + Math.round(net) + ' YARDS' });
        return { type: 'PUNT', plays, t, ourX: land <= 10 ? 30 : Math.round(Math.max(land, 12)) };
      }
    }
    const r = Math.random();
    let gain = 0, text, dt = 27;
    const toP = clamp(0.017 - d * 0.002, 0.006, 0.04);
    const incP = clamp(0.2 - d * 0.012, 0.1, 0.32);
    const bigP = clamp(0.13 + d * 0.015, 0.05, 0.25);
    if (r < toP) {
      t += 10;
      const intc = Math.random() < 0.6;
      plays.push({ x, text: intc ? 'PASS INTERCEPTED!' : 'FUMBLE! WE RECOVER' });
      return { type: 'TO', plays, t, ourX: clamp(Math.round(x), 12, 108), sub: intc ? 'INTERCEPTION' : 'FUMBLE RECOVERY' };
    } else if (r < toP + incP) {
      text = 'INCOMPLETE PASS'; dt = 7;
    } else if (r < toP + incP + bigP) {
      gain = Math.round(12 + Math.random() * 30);
      text = gain + ' YD ' + (Math.random() < 0.7 ? 'PASS' : 'RUN');
    } else if (Math.random() < 0.07) {
      gain = -Math.round(3 + Math.random() * 6);
      text = 'SACKED FOR ' + -gain;
    } else {
      gain = Math.round(5.2 + d * 0.6 + gauss() * 3.6);
      text = gain > 0 ? gain + ' YD ' + (Math.random() < 0.5 ? 'RUN' : 'PASS') : gain === 0 ? 'NO GAIN' : 'LOSS OF ' + -gain;
    }
    t += dt;
    x = Math.min(x - gain, 109);
    if (x <= 10) {
      plays.push({ x: 10, text: 'TOUCHDOWN!' });
      return { type: 'TD', plays, t, ourX: 35, xp: Math.random() < 0.96 };
    }
    plays.push({ x, text });
    if (x <= fd) { down = 1; fd = Math.max(x - 10, 10); }
    else if (++down > 4) return { type: 'DOWNS', plays, t, ourX: clamp(Math.round(x), 12, 108) };
  }
  return { type: 'END', plays, t, ourX: 35 };
}

// ---------- persistence ----------
const SAVE_KEY = 'pixelgridiron.save.v1';
const SET_KEY = 'pixelgridiron.settings.v1';
export function saveFranchise(fr) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(fr)); } catch (e) {}
}
export function loadFranchise() {
  try { const s = localStorage.getItem(SAVE_KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; }
}
export function clearFranchise() {
  try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
}
export function loadSettings() {
  const def = { sound: true, difficulty: 'pro', qlen: 240, hints: true };
  try { return Object.assign(def, JSON.parse(localStorage.getItem(SET_KEY) || '{}')); } catch (e) { return def; }
}
export function saveSettings(s) {
  try { localStorage.setItem(SET_KEY, JSON.stringify(s)); } catch (e) {}
}
