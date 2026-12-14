// Teams, players, ratings, contracts and saved settings.
import { rnd, irnd, clamp, pick, gauss, withSeed, avg } from './util.js';

// 32 city teams: two conferences of four divisions. Teams go by their city; a nickname is optional (team editor).
const T = (city, abbr, c1, c2, helmet, pants, tier, extra = {}) => ({ city, name: '', abbr, c1, c2, helmet, pants, tier, ...extra });
export const BASE_TEAMS = [
  // EAST - NORTH
  T('HARBOR', 'HAR', '#1f3a68', '#f39237', '#1f3a68', '#e9e4d8', 74),
  T('IRONVALE', 'IRV', '#2c2c34', '#e8b931', '#e8b931', '#2c2c34', 70, { mask: '#2c2c34' }),
  T('NORTHGATE', 'NGT', '#2453c4', '#ffd23f', '#2453c4', '#ffffff', 69),
  T('GLACIER', 'GLA', '#5fb3dd', '#1b2a4a', '#ffffff', '#1b2a4a', 63, { stripe: 'double' }),
  // EAST - SOUTH
  T('BAYOU', 'BAY', '#226b45', '#f2c230', '#226b45', '#f2c230', 72),
  T('SUNPORT', 'SUN', '#f08a24', '#1b2a4a', '#f08a24', '#ffffff', 62),
  T('CRESCENT BAY', 'CRB', '#169aa4', '#f26d5b', '#ffffff', '#169aa4', 66, { mask: '#169aa4' }),
  T('MAGNOLIA', 'MAG', '#7a2430', '#efe2c4', '#efe2c4', '#7a2430', 68, { stripe: 'none' }),
  // EAST - CENTRAL
  T('METRO', 'MET', '#5b3aa0', '#d6d6e6', '#d6d6e6', '#5b3aa0', 76),
  T('FORGE CITY', 'FRG', '#8b1e1e', '#c9c9c9', '#c9c9c9', '#1c1c1c', 75, { mask: '#202020' }),
  T('STONEBRIDGE', 'STB', '#6f7782', '#2fa84f', '#6f7782', '#ffffff', 64, { stripe: 'double' }),
  T('KINGSPORT', 'KNG', '#d4312e', '#ffffff', '#d4312e', '#ffffff', 71, { mask: '#ffffff' }),
  // EAST - COAST
  T('COASTAL', 'COA', '#1e8a9a', '#1d1d22', '#1e8a9a', '#f4f4f4', 71),
  T('RIVERTON', 'RIV', '#0e6fa8', '#9be3f5', '#ffffff', '#0e6fa8', 64, { stripe: 'none' }),
  T('LAKESHORE', 'LKS', '#1b2a4a', '#b8c0cc', '#b8c0cc', '#1b2a4a', 67),
  T('ASHFORD', 'ASH', '#5a3a22', '#f08a24', '#f08a24', '#ffffff', 61),
  // WEST - NORTH
  T('PINE RIDGE', 'PRL', '#c23b2e', '#1e3d2a', '#1e3d2a', '#f0ead6', 65),
  T('SUMMIT', 'SUM', '#4aa3df', '#ffffff', '#ffffff', '#2d5f8a', 68, { stripe: 'double' }),
  T('TIMBER FALLS', 'TMB', '#1e5a32', '#ffffff', '#1e5a32', '#ffffff', 70, { mask: '#ffffff' }),
  T('COPPER HILL', 'COP', '#b86b3a', '#1d1c24', '#b86b3a', '#1d1c24', 66),
  // WEST - SOUTH
  T('MESA', 'MES', '#c2522d', '#f3d9a4', '#f3d9a4', '#c2522d', 66),
  T('CANYON', 'CAN', '#8f2b3c', '#dca35e', '#dca35e', '#8f2b3c', 67),
  T('DRY CREEK', 'DRY', '#f2c230', '#1d1c24', '#1d1c24', '#f2c230', 63, { mask: '#f2c230' }),
  T('SOL VISTA', 'SOL', '#ef7f22', '#18a5a7', '#18a5a7', '#ffffff', 69),
  // WEST - CENTRAL
  T('PRAIRIE', 'PRA', '#6e4a2f', '#efe2c4', '#6e4a2f', '#efe2c4', 63),
  T('GRANITE BAY', 'GRB', '#5e6670', '#d4312e', '#5e6670', '#d4312e', 73, { stripe: 'double' }),
  T('THUNDER VALLEY', 'THV', '#1f2d6b', '#ffd23f', '#ffd23f', '#1f2d6b', 77),
  T('REDWOOD', 'RWD', '#7d1f1a', '#e8b931', '#7d1f1a', '#e8b931', 72),
  // WEST - COAST
  T('NEON CITY', 'NEO', '#24242e', '#ff3ea5', '#24242e', '#ff3ea5', 78, { mask: '#ff3ea5' }),
  T('STARFALL', 'STF', '#2a2350', '#c9c9d9', '#c9c9d9', '#2a2350', 74),
  T('WESTHAVEN', 'WHV', '#2a8c5a', '#1b2a4a', '#1b2a4a', '#ffffff', 65),
  T('BLACKWATER', 'BLK', '#151518', '#1fb5a8', '#151518', '#151518', 70, { mask: '#1fb5a8' }),
];
export const CONF = ['EAST', 'WEST'];
export const DIVS = ['NORTH', 'SOUTH', 'CENTRAL', 'COAST'];
// Conference and division are stored on franchise teams (older saves have 16 teams); these give the defaults.
export const confOf = (t) => (typeof t === 'object' ? (t.conf ?? (t.id < 16 ? 0 : 1)) : t < 16 ? 0 : 1);
export const divOf = (t) => (typeof t === 'object' ? (t.div ?? Math.floor((t.id % 16) / 4)) : Math.floor((t % 16) / 4));
export const divName = (t) => CONF[confOf(t)] + ' ' + DIVS[divOf(t)];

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
  return { city: t.city, name: t.name || '', abbr: t.abbr, c1: t.c1, c2: t.c2, helmet: t.helmet, pants: t.pants, mask: t.mask || '#c8c8c8', stripe: t.stripe || 'single', logo: t.logo || t.abbr[0] };
}

export function makeTeam(id, base, withRoster = true) {
  const t = { id, conf: confOf(id), div: divOf(id), ...identity(base), tier: base.tier, roster: [], depth: {}, strategy: { pass: 50, aggr: 50, blitz: 40 }, w: 0, l: 0, tie: 0, pf: 0, pa: 0, streak: 0 };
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
export const teamName = (t) => (t.name ? t.city + ' ' + t.name : t.city);

// ----------------------------------------------------------------- settings
const SKEY = 'pixelgridiron.v2.settings';
export const DEFAULT_SETTINGS = {
  difficulty: 'pro', qlen: 180, defense: 'play', autoSwitch: true, injuries: true, fumbles: true,
  weather: 'random', time: 'random', ot: true,
  aimSens: 1, invertAim: false, swipeSens: 1, landing: true, hints: true, lefty: false, routes: true,
  master: 0.8, sfx: 1, crowd: 0.6, music: 0.5, sound: true,
  shake: true, names: true, res: 'normal', fps: false, autoFS: true,
  seasonLen: 14, playoffTeams: 12, cap: 200, ownerPressure: true, autoSave: true, injuryRate: 1, progression: 1,
};
export function loadSettings() {
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SKEY) || '{}') }; } catch (e) { return { ...DEFAULT_SETTINGS }; }
}
export function saveSettings(s) { try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch (e) {} }

const CKEY = 'pixelgridiron.v3.custom'; // v2 edits were for the old 16-team lineup
export function loadCustom() { try { return JSON.parse(localStorage.getItem(CKEY) || '{}'); } catch (e) { return {}; } }
export function saveCustom(c) { try { localStorage.setItem(CKEY, JSON.stringify(c)); } catch (e) {} }
export function baseTeam(id, custom) { return { ...BASE_TEAMS[id], ...(custom?.[id] || {}) }; }
