// Teams, players, ratings, contracts and saved settings.
import { rnd, irnd, clamp, pick, gauss, withSeed, avg } from './util.js';

export const BASE_TEAMS = [
  { city: 'HARBOR', name: 'HAWKS', abbr: 'HAR', c1: '#1f3a68', c2: '#f39237', helmet: '#1f3a68', pants: '#e9e4d8', tier: 74 },
  { city: 'IRONVALE', name: 'MINERS', abbr: 'IRV', c1: '#3b3b44', c2: '#e8b931', helmet: '#e8b931', pants: '#3b3b44', tier: 70 },
  { city: 'MESA', name: 'SCORPIONS', abbr: 'MES', c1: '#c2522d', c2: '#f3d9a4', helmet: '#f3d9a4', pants: '#c2522d', tier: 66 },
  { city: 'BAYOU', name: 'GATORS', abbr: 'BAY', c1: '#226b45', c2: '#f2c230', helmet: '#226b45', pants: '#f2c230', tier: 72 },
  { city: 'SUMMIT', name: 'YETIS', abbr: 'SUM', c1: '#5fb3dd', c2: '#ffffff', helmet: '#ffffff', pants: '#2d5f8a', tier: 68, stripe: 'double' },
  { city: 'METRO', name: 'COMETS', abbr: 'MET', c1: '#5b3aa0', c2: '#d6d6e6', helmet: '#d6d6e6', pants: '#5b3aa0', tier: 76 },
  { city: 'PRAIRIE', name: 'BISON', abbr: 'PRA', c1: '#6e4a2f', c2: '#efe2c4', helmet: '#6e4a2f', pants: '#efe2c4', tier: 63 },
  { city: 'COASTAL', name: 'SHARKS', abbr: 'COA', c1: '#169aa4', c2: '#1d1d22', helmet: '#169aa4', pants: '#f4f4f4', tier: 71 },
  { city: 'PINE RIDGE', name: 'LUMBERJACKS', abbr: 'PRL', c1: '#c23b2e', c2: '#1e3d2a', helmet: '#1e3d2a', pants: '#f0ead6', tier: 65 },
  { city: 'NEON CITY', name: 'KNIGHTS', abbr: 'NEO', c1: '#24242e', c2: '#ff3ea5', helmet: '#24242e', pants: '#ff3ea5', tier: 78, mask: '#ff3ea5' },
  { city: 'CANYON', name: 'COYOTES', abbr: 'CAN', c1: '#7a2430', c2: '#dca35e', helmet: '#dca35e', pants: '#7a2430', tier: 67 },
  { city: 'NORTHGATE', name: 'OWLS', abbr: 'NGO', c1: '#2453c4', c2: '#ffd23f', helmet: '#2453c4', pants: '#ffffff', tier: 69 },
  { city: 'RIVERTON', name: 'RAPIDS', abbr: 'RIV', c1: '#0e6fa8', c2: '#9be3f5', helmet: '#ffffff', pants: '#0e6fa8', tier: 64, stripe: 'none' },
  { city: 'SUNPORT', name: 'PELICANS', abbr: 'SUN', c1: '#f08a24', c2: '#1b2a4a', helmet: '#f08a24', pants: '#ffffff', tier: 62 },
  { city: 'GRANITE BAY', name: 'GOLEMS', abbr: 'GRB', c1: '#6f7782', c2: '#d4312e', helmet: '#6f7782', pants: '#d4312e', tier: 73, stripe: 'double' },
  { city: 'FORGE CITY', name: 'HAMMERS', abbr: 'FRG', c1: '#8b1e1e', c2: '#c9c9c9', helmet: '#c9c9c9', pants: '#1c1c1c', tier: 75, mask: '#202020' },
];
export const CONF = ['EAST', 'WEST'];
export const confOf = (id) => (id < 8 ? 0 : 1);

const FIRST = ['JAKE', 'MARCUS', 'TYLER', 'DEVON', 'CHRIS', 'ANDRE', 'RYAN', 'JALEN', 'COLE', 'TREY', 'MASON', 'DARIUS', 'EVAN', 'KYLE', 'JORDAN', 'TERRELL', 'BRANDON', 'LUKE', 'ISAIAH', 'CALEB', 'OMAR', 'DANTE', 'REGGIE', 'SETH', 'VICTOR', 'MILES', 'NATE', 'ZACH', 'LANCE', 'HECTOR', 'TOMMY', 'BRYCE', 'QUINN', 'ROMAN', 'DEREK', 'JAMAL', 'PAULO', 'EZRA', 'GRANT', 'SAM', 'TOBIAS', 'KENJI', 'MALIK', 'OWEN', 'AARON', 'BEN', 'CURTIS', 'DION', 'ELI', 'FELIX', 'GAVIN', 'HUGO', 'IVAN', 'JOEL', 'KOFI', 'LEON', 'MATEO', 'NICO', 'OSCAR', 'PRESTON', 'RAFAEL', 'SHANE', 'TRENT', 'URIAH', 'VANCE', 'WES', 'XAVIER', 'YUSUF', 'ZION', 'ABEL', 'BRODY', 'CYRUS', 'DRAKE', 'EMMETT', 'FORD', 'GIDEON', 'HANK', 'IKE', 'JUDE', 'KAI', 'LIAM', 'MAX', 'NOAH', 'OTIS', 'PIERCE', 'REX', 'SILAS', 'TATE', 'VINCE', 'WADE'];
const LAST = ['MILLER', 'CARTER', 'BROOKS', 'WALKER', 'HAYES', 'REED', 'BELL', 'PRICE', 'WARD', 'FOSTER', 'GRAY', 'HUGHES', 'MYERS', 'PERRY', 'BUTLER', 'BARNES', 'FISHER', 'COLEMAN', 'SIMMONS', 'PATTERSON', 'REYNOLDS', 'HAMILTON', 'GRAHAM', 'KIM', 'WALLACE', 'WEST', 'HAYNES', 'OKAFOR', 'RIVERA', 'NGUYEN', 'SANTOS', 'DUBOIS', 'KOWALSKI', 'LINDQVIST', 'MORALES', 'PARK', 'ABARA', 'STONE', 'FINCH', 'VOSS', 'TATE', 'BOONE', 'ADEYEMI', 'BLACKWOOD', 'CRANE', 'DALTON', 'ELLIS', 'FLYNN', 'GARRISON', 'HOLLOWAY', 'IVERSON', 'JENSEN', 'KNOX', 'LAWSON', 'MERCER', 'NASH', 'OSEI', 'PRUITT', 'QUARLES', 'RHODES', 'SUTTON', 'TORRES', 'UPTON', 'VARGAS', 'WINSLOW', 'YATES', 'ZIMMER', 'ASHFORD', 'BRADDOCK', 'CHAMBERS', 'DRUMMOND', 'EATON', 'FAIRLEY', 'GOODE', 'HOLT', 'INGRAM', 'JOYNER', 'KEMP', 'LACY', 'MOSS', 'NOBLE', 'OWUSU', 'PENN', 'RIGGS', 'SHAW', 'THORNE', 'VANCE', 'WOLFE', 'YOUNG'];

export const POSITIONS = ['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'CB', 'S', 'K', 'P'];
export const ROSTER_COUNTS = { QB: 2, RB: 2, WR: 5, TE: 2, OL: 5, DL: 5, LB: 4, CB: 4, S: 2, K: 1, P: 1 };
export const STARTERS = { QB: 1, RB: 1, WR: 3, TE: 1, OL: 3, DL: 3, LB: 2, CB: 2, S: 1, K: 1, P: 1 };
export const ATTRS = ['spd', 'agi', 'str', 'hnd', 'arm', 'acc', 'blk', 'tkl', 'cov', 'kpw', 'kac', 'awr'];
export const ATTR_NAMES = { spd: 'SPEED', agi: 'AGILITY', str: 'STRENGTH', hnd: 'HANDS', arm: 'ARM', acc: 'ACCURACY', blk: 'BLOCKING', tkl: 'TACKLING', cov: 'COVERAGE', kpw: 'KICK POWER', kac: 'KICK ACC', awr: 'AWARENESS' };
// Overall rating weights by position.
export const WEIGHTS = {
  QB: { arm: 0.3, acc: 0.35, awr: 0.2, spd: 0.05, agi: 0.1 },
  RB: { spd: 0.3, agi: 0.3, str: 0.15, hnd: 0.15, awr: 0.1 },
  WR: { spd: 0.35, hnd: 0.35, agi: 0.2, awr: 0.1 },
  TE: { hnd: 0.3, blk: 0.3, str: 0.2, spd: 0.1, awr: 0.1 },
  OL: { blk: 0.5, str: 0.4, awr: 0.1 },
  DL: { str: 0.4, tkl: 0.3, spd: 0.15, awr: 0.15 },
  LB: { tkl: 0.35, spd: 0.2, cov: 0.2, str: 0.1, awr: 0.15 },
  CB: { cov: 0.4, spd: 0.35, agi: 0.15, awr: 0.1 },
  S: { cov: 0.3, tkl: 0.3, spd: 0.25, awr: 0.15 },
  K: { kpw: 0.5, kac: 0.5 },
  P: { kpw: 0.6, kac: 0.4 },
};
// Baseline of the stats a position does not depend on (a QB still has some speed).
const BASE = {
  QB: { spd: 52, agi: 55, str: 45, hnd: 45 }, RB: { str: 55, blk: 40, hnd: 55 }, WR: { str: 42, blk: 35 },
  TE: { agi: 50, spd: 58 }, OL: { spd: 42, agi: 40, tkl: 30 }, DL: { agi: 48, blk: 30, cov: 25 },
  LB: { agi: 55, hnd: 40 }, CB: { tkl: 50, hnd: 52, str: 40 }, S: { agi: 58, hnd: 50, str: 50 },
  K: { spd: 40, str: 35 }, P: { spd: 40, str: 35 },
};
export const ROLE_DESC = { QB: 'QUARTERBACK', RB: 'RUNNING BACK', WR: 'WIDE RECEIVER', TE: 'TIGHT END', OL: 'OFFENSIVE LINE', DL: 'DEFENSIVE LINE', LB: 'LINEBACKER', CB: 'CORNERBACK', S: 'SAFETY', K: 'KICKER', P: 'PUNTER' };

let pidCounter = 1;
export function setPidCounter(n) { pidCounter = Math.max(pidCounter, n); }
export function nextPid() { return pidCounter++; }

export function calcOvr(p) {
  const w = WEIGHTS[p.pos];
  let s = 0;
  for (const k in w) s += (p.r[k] || 40) * w[k];
  return Math.round(clamp(s, 20, 99));
}
export function refresh(p) { p.ovr = calcOvr(p); return p; }

const NUMS = { QB: [1, 19], RB: [20, 49], WR: [10, 19], TE: [80, 89], OL: [60, 79], DL: [90, 99], LB: [40, 59], CB: [20, 39], S: [20, 49], K: [1, 9], P: [1, 9] };

// quality ~ the overall the player should come out near
export function makePlayer(pos, quality, age = null, potExtra = 0) {
  const r = {};
  const w = WEIGHTS[pos];
  for (const a of ATTRS) {
    if (w[a]) r[a] = clamp(Math.round(quality + gauss() * 6), 25, 99);
    else r[a] = clamp(Math.round((BASE[pos][a] ?? 35) + gauss() * 7), 15, 85);
  }
  if (pos === 'OL' || pos === 'DL') r.spd = clamp(r.spd ?? 45, 25, 78);
  age = age ?? irnd(22, 32);
  const p = {
    id: nextPid(), first: pick(FIRST), last: pick(LAST), pos, age,
    num: irnd(NUMS[pos][0], NUMS[pos][1]), skin: irnd(0, 4),
    r, pot: 0, ovr: 0, morale: 70, inj: 0, injName: '',
    contract: { yrs: irnd(1, 4), sal: 1 },
    stats: {}, career: {}, seasons: [], awards: [],
  };
  refresh(p);
  const young = Math.max(0, 27 - age);
  p.pot = clamp(Math.round(p.ovr + young * rnd(0.8, 3.2) + potExtra + gauss() * 3), p.ovr, 99);
  p.contract.sal = salaryFor(p);
  return p;
}

export function salaryFor(p) {
  const base = Math.max(0, p.ovr - 48) / 10;
  let s = 0.6 + Math.pow(base, 2.15) * 1.25;
  if (p.pos === 'QB') s *= 1.7;
  if (p.pos === 'K' || p.pos === 'P') s *= 0.35;
  if (p.pos === 'OL' || p.pos === 'DL') s *= 0.9;
  if (p.age >= 31) s *= 0.8;
  return Math.round(clamp(s, 0.6, 45) * 10) / 10;
}

export function makeRoster(tier) {
  const roster = [];
  for (const pos of POSITIONS) {
    for (let i = 0; i < ROSTER_COUNTS[pos]; i++) {
      const starter = i < STARTERS[pos];
      const q = starter ? tier + gauss() * 5 + (i === 0 ? 2 : 0) : tier - 9 + gauss() * 5;
      roster.push(makePlayer(pos, q));
    }
  }
  return roster;
}

export function identity(t) {
  return { city: t.city, name: t.name, abbr: t.abbr, c1: t.c1, c2: t.c2, helmet: t.helmet, pants: t.pants, mask: t.mask || '#c8c8c8', stripe: t.stripe || 'single', logo: t.logo || t.abbr[0] };
}

export function makeTeam(id, base, withRoster = true) {
  const t = { id, ...identity(base), tier: base.tier, roster: [], depth: {}, strategy: { pass: 50, aggr: 50, blitz: 40 }, w: 0, l: 0, tie: 0, pf: 0, pa: 0, streak: 0 };
  if (withRoster) { t.roster = makeRoster(base.tier); autoDepth(t); }
  return t;
}

// Exhibition teams: same roster every time for a team (seeded), with any editor changes applied.
export function exhibitionTeam(id, custom) {
  const base = { ...BASE_TEAMS[id], ...(custom?.[id] || {}) };
  return withSeed(1000 + id * 7919, () => makeTeam(id, base));
}

export function autoDepth(t) {
  t.depth = {};
  for (const pos of POSITIONS) {
    t.depth[pos] = t.roster.filter((p) => p.pos === pos).sort((a, b) => b.ovr - a.ovr).map((p) => p.id);
  }
}
export function fixDepth(t) {
  for (const pos of POSITIONS) {
    const ids = new Set(t.roster.filter((p) => p.pos === pos).map((p) => p.id));
    const cur = (t.depth[pos] || []).filter((id) => ids.has(id));
    for (const p of t.roster) if (p.pos === pos && !cur.includes(p.id)) cur.push(p.id);
    t.depth[pos] = cur;
  }
}
export function byId(t, id) { return t.roster.find((p) => p.id === id); }
// Healthy players at a position in depth-chart order; falls back to anyone healthy.
export function starters(t, pos, n = STARTERS[pos]) {
  fixDepth(t);
  const out = [];
  for (const id of t.depth[pos]) { const p = byId(t, id); if (p && p.inj <= 0) out.push(p); if (out.length >= n) return out; }
  const fill = { QB: ['RB', 'WR'], RB: ['WR', 'TE'], WR: ['TE', 'RB', 'CB'], TE: ['WR', 'OL'], OL: ['DL', 'TE'], DL: ['OL', 'LB'], LB: ['S', 'DL'], CB: ['S', 'WR'], S: ['CB', 'LB'], K: ['P'], P: ['K'] }[pos];
  for (const fp of fill) {
    for (const p of t.roster.filter((q) => q.pos === fp && q.inj <= 0).sort((a, b) => a.ovr - b.ovr)) {
      if (!out.includes(p)) out.push(p);
      if (out.length >= n) return out;
    }
  }
  while (out.length < n) out.push(t.roster.find((p) => !out.includes(p)) || t.roster[0]);
  return out;
}

export function lineup(t) {
  const L = {};
  for (const pos of POSITIONS) L[pos] = starters(t, pos);
  return L;
}

export function teamRatings(t) {
  const L = lineup(t);
  const o = avg([...L.QB, ...L.QB, ...L.RB, ...L.WR, ...L.TE, ...L.OL], (p) => p.ovr);
  const d = avg([...L.DL, ...L.LB, ...L.CB, ...L.S], (p) => p.ovr);
  const st = avg([...L.K, ...L.P], (p) => p.ovr);
  return { off: Math.round(o), def: Math.round(d), st: Math.round(st), ovr: Math.round(o * 0.48 + d * 0.42 + st * 0.1) };
}

export function payroll(t) { return Math.round(t.roster.reduce((s, p) => s + p.contract.sal, 0) * 10) / 10; }
export const pname = (p) => (p ? p.first[0] + '. ' + p.last : '-');
export const fullName = (p) => p.first + ' ' + p.last;
export const teamName = (t) => t.city + ' ' + t.name;

// ----------------------------------------------------------------- settings
const SKEY = 'pixelgridiron.v2.settings';
export const DEFAULT_SETTINGS = {
  difficulty: 'pro', qlen: 180, defense: 'play', autoSwitch: true, injuries: true, fumbles: true,
  weather: 'random', time: 'random', ot: true,
  aimSens: 1, invertAim: false, swipeSens: 1, landing: true, hints: true, lefty: false, routes: true,
  master: 0.8, sfx: 1, crowd: 0.6, music: 0.5, sound: true,
  shake: true, names: true, res: 'normal', fps: false,
  seasonLen: 14, playoffTeams: 6, cap: 200, ownerPressure: true, autoSave: true, injuryRate: 1, progression: 1,
};
export function loadSettings() {
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SKEY) || '{}') }; } catch (e) { return { ...DEFAULT_SETTINGS }; }
}
export function saveSettings(s) { try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch (e) {} }

const CKEY = 'pixelgridiron.v2.custom';
export function loadCustom() { try { return JSON.parse(localStorage.getItem(CKEY) || '{}'); } catch (e) { return {}; } }
export function saveCustom(c) { try { localStorage.setItem(CKEY, JSON.stringify(c)); } catch (e) {} }
export function baseTeam(id, custom) { return { ...BASE_TEAMS[id], ...(custom?.[id] || {}) }; }
