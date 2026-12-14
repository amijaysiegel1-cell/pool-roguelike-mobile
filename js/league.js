// Franchise mode: league, simulation with box scores, standings, playoffs, injuries,
// contracts and salary cap, draft, free agency, trades, facilities, staff, owner and fans,
// awards, history, records and the Hall of Fame.
import { rnd, irnd, clamp, pick, gauss, shuffle, avg, sum } from './util.js';
import {
  BASE_TEAMS, makeTeam, makePlayer, lineup, teamRatings, autoDepth, fixDepth, payroll, salaryFor, refresh,
  pname, fullName, teamName, confOf, divOf, POSITIONS, ROSTER_COUNTS, STARTERS, ATTRS, WEIGHTS, setPidCounter, baseTeam, identity, byId,
} from './data.js';

export const FKEY = 'pixelgridiron.v2.franchise';
export const ROSTER_MAX = 40, ROSTER_MIN = 30;
export const FAC = {
  training: { name: 'TRAINING', desc: ['YOUNG PLAYERS DEVELOP FASTER', 'TRAINING COSTS LESS'] },
  medical: { name: 'MEDICAL', desc: ['FEWER INJURIES', 'FASTER RECOVERY'] },
  stadium: { name: 'STADIUM', desc: ['MORE CREDITS PER GAME', 'FANS GROW FASTER'] },
  scouting: { name: 'SCOUTING', desc: ['SHARPER DRAFT GRADES', 'SEE PROSPECT POTENTIAL'] },
};
export const STAFF_ROLES = { oc: 'OFF. COORDINATOR', dc: 'DEF. COORDINATOR', st: 'SPECIAL TEAMS' };
const COACH_FIRST = ['BUCK', 'MARV', 'DALE', 'RICK', 'TONY', 'WALT', 'GENE', 'HAL', 'LOU', 'RAY', 'SID', 'VERN', 'ART', 'CHUCK', 'DON', 'FRANK'];
const COACH_LAST = ['HOLLIS', 'DRAPER', 'KOSTER', 'BANKS', 'MCCRAE', 'PRUITT', 'OAKES', 'LINDLEY', 'CARVER', 'STROUD', 'BAILEY', 'WINTERS'];

// ---------------------------------------------------------------- creation
export function newFranchise(userId, settings, custom = {}) {
  const teams = BASE_TEAMS.map((b, i) => makeTeam(i, baseTeam(i, custom)));
  const fr = {
    v: 3, year: 2027, week: 0, phase: 'season', offStep: null,
    userId, teams, schedule: [], results: [], playoff: null,
    credits: 12, facilities: { training: 1, medical: 1, stadium: 1, scouting: 1 },
    staff: { oc: coach(2), dc: coach(2), st: coach(1) }, staffPool: [],
    owner: 65, fans: 45, news: [], history: [], hof: [], records: {}, retired: [],
    draftClass: [], freeAgents: [], picks: [], tradeLog: [],
    cfg: { weeks: Math.min(teams.length - 1, settings.seasonLen || 14), playoffTeams: settings.playoffTeams || 12, cap: settings.cap || 200, ownerPressure: settings.ownerPressure !== false, injuryRate: settings.injuryRate ?? 1, progression: settings.progression ?? 1 },
    fired: false, seasonsCoached: 0, coachRecord: { w: 0, l: 0, t: 0, titles: 0, playoffs: 0 },
  };
  for (const t of teams) for (const p of t.roster) p.draftYear = fr.year - (p.age - 21);
  makeSchedule(fr);
  makePicks(fr, fr.year + 1);
  makePicks(fr, fr.year + 2);
  fr.freeAgents = genFreeAgents(Math.round(teams.length * 0.9));
  fr.staffPool = genStaffPool();
  fitCaps(fr);
  news(fr, 'WELCOME TO THE ' + teamName(userTeam(fr)) + '. THE OWNER EXPECTS ' + expectText(fr) + '.');
  return fr;
}

function coach(lvl) { return { name: pick(COACH_FIRST) + ' ' + pick(COACH_LAST), lvl }; }
function genStaffPool() {
  const out = [];
  for (const role of Object.keys(STAFF_ROLES)) for (let i = 0; i < 3; i++) { const c = coach(irnd(1, 5)); out.push({ role, ...c, cost: c.lvl * 7 }); }
  return out;
}

// Keep every team under the cap when the league is generated.
function fitCaps(fr) {
  fr.initialPay = fr.teams.map((t) => payroll(t));
  for (const t of fr.teams) {
    let pay = payroll(t);
    const target = fr.cfg.cap * 0.97;
    if (pay > target) for (const p of t.roster) p.contract.sal = Math.round(p.contract.sal * (target / pay) * 10) / 10;
  }
}

export const userTeam = (fr) => fr.teams[fr.userId];
export function news(fr, text) { fr.news.unshift({ year: fr.year, week: fr.week, text }); if (fr.news.length > 80) fr.news.length = 80; }

export function rankOf(fr, id) {
  const sorted = fr.teams.map((t) => ({ id: t.id, r: teamRatings(t).ovr })).sort((a, b) => b.r - a.r);
  return sorted.findIndex((s) => s.id === id) + 1;
}
export function expectText(fr) {
  const r = rankOf(fr, fr.userId) / fr.teams.length; // 0..1, lower is better
  return r <= 0.19 ? 'A CHAMPIONSHIP' : r <= 0.44 ? 'A PLAYOFF RUN' : r <= 0.69 ? 'A WINNING SEASON' : 'SIGNS OF PROGRESS';
}
function expectedWinPct(fr) { const r = rankOf(fr, fr.userId); return clamp(0.78 - ((r - 1) * 0.64) / fr.teams.length, 0.2, 0.8); }

// ---------------------------------------------------------------- schedule
function makeSchedule(fr) {
  const n = fr.teams.length, weeks = Math.min(n - 1, fr.cfg.weeks);
  const ids = shuffle([...Array(n).keys()]);
  const rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const g = [];
    for (let i = 0; i < n / 2; i++) {
      const a = ids[i], b = ids[n - 1 - i];
      g.push((r + i) % 2 ? [a, b] : [b, a]);
    }
    rounds.push(g);
    ids.splice(1, 0, ids.pop());
  }
  // Division weeks: everyone plays each of their three division rivals once (needs divisions of four).
  const divs = {};
  for (const t of fr.teams) (divs[confOf(t) * 4 + divOf(t)] ||= []).push(t.id);
  const groups = Object.values(divs);
  let out = shuffle(rounds);
  if (weeks >= 6 && groups.every((d) => d.length === 4)) {
    const dw = [[[0, 1], [2, 3]], [[0, 2], [1, 3]], [[0, 3], [1, 2]]].map((pairs, k) => groups.flatMap((d) => pairs.map(([a, b]) => (k % 2 ? [d[a], d[b]] : [d[b], d[a]]))));
    const isDiv = (m) => groups.some((d) => d.includes(m[0]) && d.includes(m[1]));
    // prefer cross-division rounds for the rest so division games are not doubled up
    out = out.sort((x, y) => x.filter(isDiv).length - y.filter(isDiv).length).slice(0, weeks - 3);
    out = shuffle(out);
    // spread the division weeks: one early, one mid, one at the end
    out.splice(Math.floor(out.length * 0.2), 0, dw[0]);
    out.splice(Math.floor(out.length * 0.6), 0, dw[1]);
    out.push(dw[2]);
  }
  fr.schedule = out.slice(0, weeks);
  fr.results = fr.schedule.map(() => []);
}

export function userGame(fr) {
  if (fr.phase === 'season') {
    const wk = fr.schedule[fr.week];
    const g = wk && wk.find((m) => m.includes(fr.userId));
    return g ? { home: g[0], away: g[1], label: 'WEEK ' + (fr.week + 1) } : null;
  }
  if (fr.phase === 'playoffs' && fr.playoff && !fr.playoff.done) {
    const g = fr.playoff.games.find((m) => m.includes(fr.userId));
    return g ? { home: g[0], away: g[1], label: fr.playoff.roundName, playoff: true } : null;
  }
  return null;
}

// ---------------------------------------------------------------- sim engine
export function unit(t, boost) {
  boost ||= { off: 0, def: 0, st: 0 };
  const L = lineup(t);
  const b = (p, k, add) => clamp((p.r[k] || 40) + add, 1, 99);
  const o = boost.off, d = boost.def, s = boost.st;
  return {
    t, L,
    qbAcc: b(L.QB[0], 'acc', o), qbArm: b(L.QB[0], 'arm', o), qbAwr: b(L.QB[0], 'awr', o),
    pblk: avg(L.OL, (p) => b(p, 'blk', o) * 0.7 + b(p, 'str', o) * 0.3),
    rblk: avg([...L.OL, ...L.TE], (p) => b(p, 'blk', o) * 0.6 + b(p, 'str', o) * 0.4),
    rb: (L.RB[0].ovr + o) * 0.6 + b(L.RB[0], 'spd', o) * 0.4,
    rush: avg(L.DL, (p) => b(p, 'str', d) * 0.5 + b(p, 'spd', d) * 0.2 + b(p, 'tkl', d) * 0.3),
    cov: avg([...L.CB, ...L.CB, ...L.S, ...L.LB], (p) => b(p, 'cov', d) * 0.7 + b(p, 'spd', d) * 0.3),
    runD: avg([...L.DL, ...L.LB, ...L.LB], (p) => b(p, 'tkl', d) * 0.6 + b(p, 'str', d) * 0.4),
    kpw: b(L.K[0], 'kpw', s), kac: b(L.K[0], 'kac', s), ppw: b(L.P[0], 'kpw', s),
    targets: [[L.WR[0], 0.26], [L.WR[1], 0.21], [L.WR[2], 0.15], [L.TE[0], 0.17], [L.RB[0], 0.16]],
    strat: t.strategy || { pass: 50, aggr: 50 },
  };
}

export function bump(box, p, k, v = 1) {
  if (!p) return;
  const s = (box[p.id] ||= { gp: 1 });
  s[k] = (s[k] || 0) + v;
}
function pickW(list) {
  const tot = sum(list, (x) => x[1]);
  let r = Math.random() * tot;
  for (const x of list) { r -= x[1]; if (r <= 0) return x[0]; }
  return list[0][0];
}
const expo = (m) => -Math.log(1 - Math.random()) * m;
export function fgProb(dist, kpw, kac) {
  const max = 40 + kpw * 0.25;
  if (dist > max + 3) return 0;
  const base = 0.99 - Math.max(0, dist - 20) * (0.011 + (85 - kac) * 0.00025);
  return clamp(base - Math.max(0, dist - max) * 0.15, 0.02, 0.99);
}
export function maxFG(kpw) { return Math.round(40 + kpw * 0.25); }

// One play. Returns { yds, type, td?, to?, inc?, sack?, oob?, time }
function simPlay(O, D, x, box, call) {
  const passRate = clamp(0.5 + (O.strat.pass - 50) * 0.006, 0.25, 0.8);
  const isPass = call === 'pass' || (call !== 'run' && Math.random() < passRate);
  const qb = O.L.QB[0];
  if (isPass) {
    bump(box, qb, 'pa');
    const sackP = clamp(0.065 + (D.rush - O.pblk) * 0.004 - (O.qbAwr - 65) * 0.001, 0.015, 0.17);
    if (Math.random() < sackP) {
      bump(box, qb, 'pa', -1);
      const who = pick([...D.L.DL, ...D.L.DL, ...D.L.LB]);
      bump(box, who, 'sck'); bump(box, who, 'tkl');
      return { yds: -irnd(3, 9), type: 'sack', time: irnd(26, 36) };
    }
    const rec = pickW(O.targets.map(([p, w]) => [p, w * (0.6 + p.ovr / 180)]));
    const depthR = Math.random();
    const depth = depthR < 0.5 ? 0 : depthR < 0.83 ? 1 : 2;
    const compP = clamp(0.69 + (O.qbAcc - 70) * 0.006 + ((rec.r.hnd || 50) - 70) * 0.003 - (D.cov - 70) * 0.005 - [0, 0.1, 0.25][depth], 0.18, 0.9);
    const intP = clamp(0.02 + (D.cov - O.qbAcc) * 0.0008 + depth * 0.012, 0.004, 0.07);
    if (Math.random() < intP) {
      const who = pick([...D.L.CB, ...D.L.S, ...D.L.LB]);
      bump(box, qb, 'pint'); bump(box, who, 'int');
      return { yds: [6, 14, 26][depth], type: 'int', to: true, time: irnd(8, 14) };
    }
    if (Math.random() > compP) return { yds: 0, type: 'inc', inc: true, time: irnd(5, 8) };
    let yds = Math.round([2.5, 8.5, 20][depth] + expo([3, 4.5, 8][depth]) + ((rec.r.spd || 60) - D.cov) * 0.04 + gauss());
    if (Math.random() < 0.035 + ((rec.r.spd || 60) - D.cov) * 0.001) yds += irnd(10, 45);
    yds = Math.max(-2, yds);
    const td = x + yds >= 110;
    if (td) yds = 110 - x;
    bump(box, qb, 'pc'); bump(box, qb, 'py', yds); bump(box, rec, 'rec'); bump(box, rec, 'rcy', yds);
    if (td) { bump(box, qb, 'ptd'); bump(box, rec, 'rctd'); }
    else bump(box, pick([...D.L.CB, ...D.L.S, ...D.L.LB]), 'tkl');
    if (!td && Math.random() < 0.006) return fumble(O, D, rec, yds, box);
    return { yds, type: 'pass', td, oob: Math.random() < 0.25, time: irnd(24, 38) };
  }
  const rb = Math.random() < 0.08 ? qb : Math.random() < 0.25 ? (O.t.roster.filter((q) => q.pos === 'RB' && q.inj <= 0 && q !== O.L.RB[0])[0] || O.L.RB[0]) : O.L.RB[0];
  bump(box, rb, 'ra');
  let yds = Math.round(gauss() * 3 + 3.3 + (O.rb - D.runD) * 0.05 + (O.rblk - D.runD) * 0.04);
  if (Math.random() < 0.04) yds += Math.round(rnd(6, 20) + ((rb.r.spd || 60) - 60) * 0.35);
  yds = Math.max(-4, yds);
  const td = x + yds >= 110;
  if (td) yds = 110 - x;
  bump(box, rb, 'ry', yds);
  if (td) bump(box, rb, 'rtd');
  else bump(box, pick([...D.L.DL, ...D.L.LB, ...D.L.LB, ...D.L.S]), 'tkl');
  if (!td && Math.random() < 0.009) return fumble(O, D, rb, yds, box);
  return { yds, type: 'run', td, oob: Math.random() < 0.12, time: irnd(26, 38) };
}
function fumble(O, D, who, yds, box) {
  bump(box, who, 'fum');
  const rec = pick([...D.L.DL, ...D.L.LB, ...D.L.CB]);
  bump(box, rec, 'ff');
  return { yds, type: 'fumble', to: true, time: irnd(20, 30) };
}

// Simulate a drive. x is in the offense's coordinates (own goal line 10, scoring 110).
// clock = { left, half } seconds left in the half; returns { res, x, pts, time, plays }
export function simDrive(O, D, x, clock, box, opt = {}) {
  let down = 1, togo = 10, plays = 0, used = 0;
  const trailing = opt.trailing || 0;
  while (true) {
    const hurry = clock.left - used < 130 && trailing > 0;
    if (clock.left - used <= 0) return { res: 'end', x, pts: 0, time: used, plays };
    // fourth down
    if (down === 4) {
      const dist = 110 - x + 17;
      const fp = fgProb(dist, O.kpw, O.kac);
      const aggr = (O.strat.aggr || 50) / 100;
      const late = clock.left - used < 120 && opt.lastHalf;
      const needTD = late && trailing > 3;
      const go = needTD || (togo <= 1 && x > 55 && Math.random() < 0.3 + aggr * 0.5) || (togo <= 3 && x > 80 && fp < 0.4 && Math.random() < aggr);
      if (!go && fp > 0.35 && !(needTD && trailing > 3)) {
        used += 5;
        const k = O.L.K[0];
        bump(box, k, 'fga');
        if (Math.random() < fp) { bump(box, k, 'fgm'); return { res: 'fg', x, pts: 3, time: used, plays, dist }; }
        return { res: 'missfg', x: Math.max(x - 7, 30), pts: 0, time: used, plays, dist };
      }
      if (!go) {
        used += 10;
        const p = O.L.P[0];
        let net = Math.round(36 + (O.ppw - 60) * 0.3 + gauss() * 5);
        bump(box, p, 'punts'); bump(box, p, 'puntYds', net);
        const land = x + net;
        if (land >= 110) return { res: 'punt', x: 110, los: x, pts: 0, time: used, plays, recvX: 30 };
        return { res: 'punt', x: land, los: x, pts: 0, time: used, plays, recvX: clamp(120 - land + irnd(-2, 8), 11, 60) };
      }
    }
    const call = hurry && Math.random() < 0.8 ? 'pass' : null;
    const r = simPlay(O, D, x, box, call);
    plays++;
    used += hurry ? Math.min(r.time, r.inc ? 5 : 14) : r.time;
    if (r.to) return { res: r.type === 'int' ? 'int' : 'fumble', x: clamp(x + r.yds, 11, 109), pts: 0, time: used, plays };
    x += r.yds;
    if (r.td) return { res: 'td', x: 110, pts: 6, time: used, plays };
    if (x <= 10) return { res: 'safety', x: 10, pts: 0, time: used, plays };
    togo -= r.yds;
    if (togo <= 0) { down = 1; togo = Math.min(10, 110 - x); box.__fd = (box.__fd || 0) + 1; }
    else if (++down > 4) return { res: 'downs', x, pts: 0, time: used, plays };
  }
}

// Full game between two teams. Returns { hs, as, box, ts }
export function simGame(home, away, opt = {}) {
  const box = {};
  const U = [unit(home, opt.boostH), unit(away, opt.boostA)];
  const score = [0, 0];
  const ts = [{ yds: 0, py: 0, ry: 0, to: 0, fd: 0, top: 0 }, { yds: 0, py: 0, ry: 0, to: 0, fd: 0, top: 0 }];
  let poss = Math.random() < 0.5 ? 0 : 1;
  const firstRecv = poss;
  const HALF = opt.halfLen || 1800;
  let ot = false;
  for (let half = 0; half < 3; half++) {
    if (half === 2) { if (score[0] !== score[1] || opt.noOT) break; ot = true; }
    const clock = { left: half === 2 ? 600 : HALF };
    if (half === 1) poss = 1 - firstRecv;
    let x = kickReturn(U[poss], box);
    while (clock.left > 0) {
      const O = U[poss], D = U[1 - poss];
      const before = { ...snapshotYds(box, O.L) };
      const r = simDrive(O, D, x, clock, box, { trailing: score[1 - poss] - score[poss], lastHalf: half >= 1 });
      clock.left -= r.time;
      ts[poss].top += r.time;
      const after = snapshotYds(box, O.L);
      ts[poss].py += after.py - before.py; ts[poss].ry += after.ry - before.ry;
      ts[poss].fd += box.__fd || 0; box.__fd = 0;
      if (r.res === 'td') {
        score[poss] += 6;
        const k = O.L.K[0];
        const two = opt.twoPt && score[poss] - score[1 - poss] === -1;
        if (two) { if (Math.random() < 0.47) score[poss] += 2; }
        else { bump(box, k, 'xpa'); if (Math.random() < 0.93 + (O.kac - 70) * 0.002) { score[poss] += 1; bump(box, k, 'xpm'); } }
        if (ot) break;
        poss = 1 - poss; x = kickReturn(U[poss], box);
      } else if (r.res === 'fg') {
        score[poss] += 3;
        if (ot) break;
        poss = 1 - poss; x = kickReturn(U[poss], box);
      } else if (r.res === 'safety') {
        score[1 - poss] += 2; poss = 1 - poss; x = 45;
      } else if (r.res === 'punt') { poss = 1 - poss; x = r.recvX; }
      else if (r.res === 'end') break;
      else { if (r.res === 'int' || r.res === 'fumble') ts[poss].to++; poss = 1 - poss; x = 120 - r.x; }
    }
    if (ot && score[0] !== score[1]) break;
  }
  for (let i = 0; i < 2; i++) ts[i].yds = ts[i].py + ts[i].ry;
  return { hs: score[0], as: score[1], box, ts, ot };
}
function snapshotYds(box, L) {
  const ids = [...L.QB, ...L.RB, ...L.WR, ...L.TE];
  let py = 0, ry = 0;
  for (const p of L.QB) py += box[p.id]?.py || 0;
  for (const p of ids) ry += box[p.id]?.ry || 0;
  return { py, ry };
}
function kickReturn(U, box) {
  if (Math.random() < 0.55) return 35;
  const yds = clamp(Math.round(22 + gauss() * 6 + (U.L.RB[1] || U.L.RB[0]).r.spd * 0.03), 8, 60);
  if (Math.random() < 0.004) { bump(box, U.L.WR[2], 'krtd'); return 109; }
  bump(box, U.L.WR[2], 'kry', yds);
  return clamp(5 + yds, 11, 70);
}

// ---------------------------------------------------------------- week flow
export function applyGame(fr, home, away, res, opts = {}) {
  const H = fr.teams[home], A = fr.teams[away];
  if (opts.playoff && res.hs === res.as) { if (Math.random() < 0.5) res.hs += 3; else res.as += 3; res.ot = true; }
  const recordGame = !opts.playoff;
  if (recordGame) {
    H.pf += res.hs; H.pa += res.as; A.pf += res.as; A.pa += res.hs;
    if (res.hs > res.as) { H.w++; A.l++; H.streak = Math.max(1, H.streak + 1); A.streak = Math.min(-1, A.streak - 1); }
    else if (res.as > res.hs) { A.w++; H.l++; A.streak = Math.max(1, A.streak + 1); H.streak = Math.min(-1, H.streak - 1); }
    else { H.tie++; A.tie++; H.streak = 0; A.streak = 0; }
  }
  // player stats
  for (const t of [H, A]) {
    const L = lineup(t);
    const played = new Set(Object.values(L).flat().map((p) => p.id));
    for (const p of t.roster) {
      const s = res.box[p.id];
      if (!s && !played.has(p.id)) continue;
      p.stats.gp = (p.stats.gp || 0) + 1;
      if (s) for (const k in s) if (k !== 'gp') p.stats[k] = (p.stats[k] || 0) + s[k];
      if (opts.playoff) { p.career.po = (p.career.po || 0) + 1; }
    }
  }
  // injuries
  if (fr.cfg.injuryRate > 0 && opts.injuries !== false) {
    for (const t of [H, A]) {
      const L = lineup(t);
      for (const p of Object.values(L).flat()) {
        if (p.inj > 0 || Math.random() > 0.016 * fr.cfg.injuryRate) continue;
        let wks = Math.random() < 0.12 ? irnd(6, 14) : irnd(1, 4);
        if (t.id === fr.userId) wks = Math.max(1, Math.round(wks * (1 - (fr.facilities.medical - 1) * 0.12)));
        p.inj = wks; p.injName = pick(['ANKLE', 'KNEE', 'HAMSTRING', 'SHOULDER', 'CONCUSSION', 'WRIST', 'RIBS', 'GROIN', 'FOOT']);
        if (t.id === fr.userId || wks >= 6) news(fr, `${t.abbr} ${p.pos} ${fullName(p)} OUT ${wks} WK${wks > 1 ? 'S' : ''} (${p.injName})`);
      }
    }
  }
  const g = { h: home, a: away, hs: res.hs, as: res.as, ot: res.ot, top: topPerformer(fr, res.box, H, A) };
  if (opts.playoff) fr.playoff.results.push(g);
  else fr.results[fr.week].push(g);
  // big games make the news
  const margin = Math.abs(res.hs - res.as);
  if (home === fr.userId || away === fr.userId || margin >= 28 || Math.random() < 0.15) {
    const w = res.hs >= res.as ? H : A, l = w === H ? A : H;
    const ws = Math.max(res.hs, res.as), ls = Math.min(res.hs, res.as);
    if (g.top) news(fr, `${w.abbr} ${ws}-${ls} ${l.abbr}: ${g.top}`);
  }
  if (home === fr.userId || away === fr.userId) userAfterGame(fr, home === fr.userId ? res.hs : res.as, home === fr.userId ? res.as : res.hs, opts);
  return g;
}

function topPerformer(fr, box, H, A) {
  let best = null, bs = 0;
  for (const t of [H, A]) for (const p of t.roster) {
    const s = box[p.id]; if (!s) continue;
    const v = (s.py || 0) / 25 + (s.ptd || 0) * 4 + (s.ry || 0) / 10 + (s.rtd || 0) * 6 + (s.rcy || 0) / 10 + (s.rctd || 0) * 6 + (s.sck || 0) * 4 + (s.int || 0) * 5;
    if (v > bs) {
      bs = v;
      const line = s.py ? `${s.pc}/${s.pa} ${s.py} YDS ${s.ptd || 0} TD` : s.ry > (s.rcy || 0) ? `${s.ry} RUSH YDS ${s.rtd || 0} TD` : s.rcy ? `${s.rec} REC ${s.rcy} YDS` : s.sck ? `${s.sck} SACKS` : `${s.int} INT`;
      best = `${t.abbr} ${p.pos} ${pname(p)} ${line}`;
    }
  }
  return best;
}

function userAfterGame(fr, us, them, opts) {
  const win = us > them, tie = us === them;
  const st = fr.facilities.stadium;
  const cr = 3 + (win ? 4 : tie ? 2 : 0) + st + Math.floor(fr.fans / 30) + (opts.playoff && win ? 6 : 0);
  fr.credits += cr;
  fr.lastCredits = cr;
  const exp = expectedWinPct(fr);
  fr.owner = clamp(fr.owner + (win ? 3 + (1 - exp) * 4 : tie ? 0 : -2 - exp * 4), 0, 100);
  fr.fans = clamp(fr.fans + (win ? 1.5 + st * 0.3 : tie ? 0 : -1.2) + (win && opts.playoff ? 3 : 0), 0, 100);
  fr.coachRecord[win ? 'w' : tie ? 't' : 'l']++;
  const t = userTeam(fr);
  for (const p of t.roster) {
    const starter = Object.values(lineup(t)).flat().includes(p);
    p.morale = clamp(p.morale + (win ? 2 : tie ? 0 : -1.5) + (starter ? 0.5 : -0.4), 0, 100);
  }
}

export function simWeekOthers(fr) {
  const wk = fr.schedule[fr.week];
  for (const [h, a] of wk) {
    if (h === fr.userId || a === fr.userId) continue;
    applyGame(fr, h, a, simGame(fr.teams[h], fr.teams[a]));
  }
}
export function userBoost(fr) {
  const s = fr.staff;
  return { off: (s.oc.lvl - 1) * 1.5, def: (s.dc.lvl - 1) * 1.5, st: (s.st.lvl - 1) * 2 };
}
export function simUserGame(fr) {
  const g = userGame(fr);
  const H = fr.teams[g.home], A = fr.teams[g.away];
  const b = userBoost(fr);
  return simGame(H, A, { boostH: g.home === fr.userId ? b : null, boostA: g.away === fr.userId ? b : null, noOT: false });
}

// called after the user's game (played or simmed) has been applied
export function advanceWeek(fr) {
  if (fr.phase === 'season') {
    simWeekOthers(fr);
    for (const t of fr.teams) {
      for (const p of t.roster) if (p.inj > 0) { p.inj--; if (p.inj === 0) p.injName = ''; }
      if (t.id !== fr.userId) aiWeekly(fr, t);
    }
    weeklyProgress(fr);
    fr.week++;
    if (fr.week >= fr.schedule.length) startPlayoffs(fr);
  } else if (fr.phase === 'playoffs') {
    for (const [h, a] of fr.playoff.games) {
      if (fr.playoff.results.some((r) => r.h === h && r.a === a)) continue;
      applyGame(fr, h, a, simGame(fr.teams[h], fr.teams[a]), { playoff: true });
    }
    for (const t of fr.teams) for (const p of t.roster) if (p.inj > 0) { p.inj--; if (!p.inj) p.injName = ''; }
    nextPlayoffRound(fr);
  }
  if (fr.owner <= 0 && fr.cfg.ownerPressure && fr.phase !== 'season') fire(fr);
}

function weeklyProgress(fr) {
  if (fr.week % 3 !== 2) return;
  for (const t of fr.teams) {
    const train = t.id === fr.userId ? fr.facilities.training : 2;
    for (const p of t.roster) {
      if (p.age > 27 || p.ovr >= p.pot) continue;
      if (Math.random() < 0.25 + train * 0.08) growOne(p, 1);
    }
  }
}
function growOne(p, amt) {
  const keys = Object.keys(WEIGHTS[p.pos]);
  const k = pick(keys);
  p.r[k] = clamp(p.r[k] + amt, 1, 99);
  refresh(p);
}

function aiWeekly(fr, t) {
  // replace long-term injured starters from free agency when short-handed
  for (const pos of POSITIONS) {
    const healthy = t.roster.filter((p) => p.pos === pos && p.inj <= 0).length;
    if (healthy < STARTERS[pos] && t.roster.length < ROSTER_MAX) {
      const fa = fr.freeAgents.filter((p) => p.pos === pos).sort((a, b) => b.ovr - a.ovr)[0];
      if (fa && payroll(t) + fa.ask <= fr.cfg.cap) signPlayer(fr, t, fa, fa.ask, 1, true);
    }
  }
  autoDepth(t);
}

function fire(fr) {
  fr.fired = true;
  news(fr, 'THE OWNER HAS FIRED YOU.');
}

// ---------------------------------------------------------------- standings & playoffs
export function standings(fr, conf = null, div = null) {
  let list = fr.teams.slice();
  if (conf !== null) list = list.filter((t) => confOf(t) === conf);
  if (div !== null) list = list.filter((t) => divOf(t) === div);
  const pct = (t) => (t.w + t.tie * 0.5) / Math.max(1, t.w + t.l + t.tie);
  return list.sort((a, b) => pct(b) - pct(a) || (b.pf - b.pa) - (a.pf - a.pa) || b.pf - a.pf);
}

function startPlayoffs(fr) {
  const confSize = fr.teams.filter((t) => confOf(t) === 0).length;
  const per = clamp(Math.floor(fr.cfg.playoffTeams / 2), 1, confSize);
  const seeds = [0, 1].map((c) => playoffSeeds(fr, c, per));
  fr.phase = 'playoffs';
  fr.playoff = { seeds, alive: seeds.map((s) => s.slice()), round: 0, games: [], results: [], done: false, champion: null, roundName: '' };
  const madeIt = seeds.flat().includes(fr.userId);
  if (madeIt) { fr.coachRecord.playoffs++; fr.owner = clamp(fr.owner + 8, 0, 100); fr.fans = clamp(fr.fans + 5, 0, 100); news(fr, 'CLINCHED A PLAYOFF SPOT!'); }
  else {
    const r = rankOf(fr, fr.userId);
    const rr = r / fr.teams.length;
    fr.owner = clamp(fr.owner - (rr <= 0.38 ? 14 : rr <= 0.63 ? 7 : 2), 0, 100);
    news(fr, 'MISSED THE PLAYOFFS.');
  }
  seasonAwards(fr);
  setupPlayoffRound(fr);
}

// Division winners take the top seeds (when there is room for all four), then the best records.
export function playoffSeeds(fr, c, per = Math.floor(fr.cfg.playoffTeams / 2)) {
  const all = standings(fr, c);
  const divs = [...new Set(all.map((t) => divOf(t)))];
  if (per < divs.length || divs.length < 2) return all.slice(0, per).map((t) => t.id);
  const winners = divs.map((d) => standings(fr, c, d)[0]);
  const rest = all.filter((t) => !winners.includes(t));
  const sortBy = (l) => l.slice().sort((a, b) => all.indexOf(a) - all.indexOf(b));
  return [...sortBy(winners), ...rest.slice(0, per - winners.length)].map((t) => t.id);
}

function setupPlayoffRound(fr) {
  const P = fr.playoff;
  P.games = [];
  const n = P.alive[0].length;
  if (n === 1 && P.alive[1].length === 1) {
    P.games.push([P.alive[0][0], P.alive[1][0]]);
    P.roundName = 'THE PIXEL BOWL';
    P.final = true;
    return;
  }
  // Seeds stay in order. Byes for the top seeds until the field is a power of two, then 1 v last, 2 v next-to-last...
  let pw = 1;
  while (pw * 2 <= n) pw *= 2;
  for (const c of [0, 1]) {
    const a = P.alive[c];
    if (a.length === pw) for (let i = 0; i < pw / 2; i++) P.games.push([a[i], a[pw - 1 - i]]);
    else { const k = a.length - pw; for (let i = 0; i < k; i++) P.games.push([a[pw - k + i], a[a.length - 1 - i]]); }
  }
  P.roundName = n === 2 ? 'CONFERENCE FINAL' : n === 4 ? 'DIVISIONAL ROUND' : 'WILD CARD';
}

function nextPlayoffRound(fr) {
  const P = fr.playoff;
  const losers = new Set();
  for (const g of P.results.slice(-P.games.length)) losers.add(g.hs > g.as ? g.a : g.h);
  if (P.final) {
    const g = P.results[P.results.length - 1];
    P.champion = g.hs > g.as ? g.h : g.a;
    P.runnerUp = g.hs > g.as ? g.a : g.h;
    P.done = true;
    const ch = fr.teams[P.champion];
    news(fr, `${teamName(ch).toUpperCase()} WIN THE PIXEL BOWL!`);
    if (P.champion === fr.userId) { fr.coachRecord.titles++; fr.owner = clamp(fr.owner + 30, 0, 100); fr.fans = clamp(fr.fans + 15, 0, 100); fr.credits += 20; }
    if (P.champion === fr.userId || P.runnerUp === fr.userId) for (const p of userTeam(fr).roster) p.morale = clamp(p.morale + 10, 0, 100);
    for (const t of fr.teams) for (const p of t.roster) if (t.id === P.champion) p.awards.push(fr.year + ' CHAMPION');
    fr.phase = 'offseason';
    fr.offStep = 'review';
    return;
  }
  for (const c of [0, 1]) P.alive[c] = P.alive[c].filter((id) => !losers.has(id));
  if (losers.has(fr.userId)) { news(fr, 'ELIMINATED IN THE ' + P.roundName + '.'); fr.elimRound = P.roundName; }
  P.round++;
  setupPlayoffRound(fr);
}

export function userPlayoffStatus(fr) {
  const P = fr.playoff;
  if (!P) return '';
  if (P.champion === fr.userId) return 'CHAMPIONS';
  if (P.runnerUp === fr.userId) return 'LOST PIXEL BOWL';
  if (!P.seeds.flat().includes(fr.userId)) return 'MISSED PLAYOFFS';
  if (fr.elimRound) return 'LOST ' + fr.elimRound;
  return 'IN PLAYOFFS';
}

// ---------------------------------------------------------------- awards & records
function merit(p) {
  const s = p.stats;
  const off = (s.py || 0) / 22 + (s.ptd || 0) * 4 - (s.pint || 0) * 3 + (s.ry || 0) / 9 + (s.rtd || 0) * 6 + (s.rcy || 0) / 9 + (s.rctd || 0) * 6;
  const def = (s.tkl || 0) * 1.1 + (s.sck || 0) * 6 + (s.int || 0) * 7 + (s.ff || 0) * 4;
  return { off, def };
}
function seasonAwards(fr) {
  const all = [];
  for (const t of fr.teams) for (const p of t.roster) all.push({ p, t });
  const winBonus = (t) => (t.w / Math.max(1, t.w + t.l + t.tie)) * 40;
  const best = (f, filt = () => true) => all.filter(filt).sort((a, b) => f(b) - f(a))[0];
  const aw = {};
  const mvp = best((x) => merit(x.p).off * (x.p.pos === 'QB' ? 1 : 0.85) + winBonus(x.t));
  const opoy = best((x) => merit(x.p).off, (x) => x.p.id !== mvp.p.id);
  const dpoy = best((x) => merit(x.p).def);
  const roy = best((x) => merit(x.p).off + merit(x.p).def, (x) => x.p.draftYear === fr.year);
  for (const [k, x, label] of [['mvp', mvp, 'MVP'], ['opoy', opoy, 'OFF. PLAYER OF THE YEAR'], ['dpoy', dpoy, 'DEF. PLAYER OF THE YEAR'], ['roy', roy, 'ROOKIE OF THE YEAR']]) {
    if (!x) continue;
    aw[k] = { name: fullName(x.p), pos: x.p.pos, team: x.t.abbr, id: x.p.id, label };
    x.p.awards.push(fr.year + ' ' + (k === 'mvp' ? 'MVP' : k.toUpperCase()));
    if (x.t.id === fr.userId) fr.credits += 5;
  }
  fr.awards = aw;
  news(fr, `${fr.year} MVP: ${aw.mvp.name} (${aw.mvp.team})`);
  // records
  const recs = { py: 'PASS YARDS', ptd: 'PASS TD', ry: 'RUSH YARDS', rcy: 'REC YARDS', sck: 'SACKS', int: 'INTERCEPTIONS', tkl: 'TACKLES' };
  for (const k in recs) {
    for (const { p, t } of all) {
      const v = p.stats[k] || 0;
      if (v > (fr.records[k]?.v || 0)) fr.records[k] = { v, name: fullName(p), team: t.abbr, year: fr.year, label: recs[k] };
    }
  }
}

export function leaders(fr, key, n = 8) {
  const out = [];
  for (const t of fr.teams) for (const p of t.roster) if (p.stats[key]) out.push({ p, t, v: p.stats[key] });
  return out.sort((a, b) => b.v - a.v).slice(0, n);
}

// ---------------------------------------------------------------- offseason
export const OFF_STEPS = ['review', 'progress', 'resign', 'draft', 'fa', 'camp'];
export const OFF_NAMES = { review: 'SEASON REVIEW', progress: 'PROGRESSION & RETIREMENTS', resign: 'RE-SIGN PLAYERS', draft: 'THE DRAFT', fa: 'FREE AGENCY', camp: 'TRAINING CAMP' };

export function offseasonNext(fr) {
  const i = OFF_STEPS.indexOf(fr.offStep);
  if (fr.offStep === 'review') endSeasonBookkeeping(fr);
  if (fr.offStep === 'progress') prepareResign(fr);
  if (fr.offStep === 'resign') { finishResign(fr); prepareDraft(fr); }
  if (fr.offStep === 'draft') { finishDraft(fr); prepareFA(fr); }
  if (fr.offStep === 'fa') finishFA(fr);
  if (fr.offStep === 'camp') { newSeason(fr); return; }
  fr.offStep = OFF_STEPS[i + 1];
  if (fr.offStep === 'progress') progressAndRetire(fr);
}

function endSeasonBookkeeping(fr) {
  const ut = userTeam(fr);
  fr.history.unshift({
    year: fr.year, champ: fr.teams[fr.playoff.champion].abbr, runnerUp: fr.teams[fr.playoff.runnerUp].abbr,
    user: `${ut.w}-${ut.l}${ut.tie ? '-' + ut.tie : ''}`, result: userPlayoffStatus(fr),
    mvp: fr.awards?.mvp ? `${fr.awards.mvp.name} ${fr.awards.mvp.team}` : '-',
    awards: fr.awards,
  });
  fr.seasonsCoached++;
  if (fr.cfg.ownerPressure && fr.owner < 12) fire(fr);
}

function progressAndRetire(fr) {
  fr.retiredThisYear = [];
  fr.progressReport = [];
  const prog = fr.cfg.progression;
  for (const t of fr.teams) {
    for (const p of t.roster.slice()) {
      // archive season stats
      p.seasons.push({ year: fr.year, team: t.abbr, ...p.stats, ovr: p.ovr });
      for (const k in p.stats) p.career[k] = (p.career[k] || 0) + p.stats[k];
      p.stats = {};
      p.trained = 0;
      p.age++;
      const old = p.ovr;
      const train = t.id === fr.userId ? fr.facilities.training : 2;
      let delta;
      if (p.age <= 24) delta = rnd(1, 6) + train * 0.6;
      else if (p.age <= 27) delta = rnd(-1, 4) + train * 0.4;
      else if (p.age <= 30) delta = rnd(-3, 2);
      else delta = rnd(-7, 0) - (p.age - 31) * 0.8;
      if (p.ovr + delta > p.pot && delta > 0) delta = Math.max(0, p.pot - p.ovr) + rnd(0, 1);
      delta *= delta > 0 ? prog : 1;
      const keys = Object.keys(WEIGHTS[p.pos]);
      for (const k of keys) p.r[k] = clamp(Math.round(p.r[k] + delta * rnd(0.6, 1.4) + gauss() * 0.8), 15, 99);
      if (p.age >= 30) p.r.spd = clamp(p.r.spd - irnd(0, 3), 20, 99);
      refresh(p);
      if (t.id === fr.userId && Math.abs(p.ovr - old) >= 1) fr.progressReport.push({ name: pname(p), pos: p.pos, from: old, to: p.ovr });
      // retirement
      const maxAge = p.pos === 'K' || p.pos === 'P' ? 38 : p.pos === 'QB' ? 37 : 33;
      const pr = p.age < 30 ? 0.005 : clamp((p.age - 29) / (maxAge - 28) * 0.55 + (p.ovr < 60 ? 0.2 : 0), 0, 0.95);
      if (Math.random() < pr) retire(fr, t, p);
    }
  }
  // free agents age and some retire too
  fr.freeAgents = fr.freeAgents.filter((p) => { p.age++; return p.age < 34 || Math.random() < 0.3; });
}

function retire(fr, t, p) {
  t.roster.splice(t.roster.indexOf(p), 1);
  const c = p.career;
  const score = (c.py || 0) / 400 + (c.ptd || 0) * 0.8 + (c.ry || 0) / 120 + (c.rtd || 0) * 1.2 + (c.rcy || 0) / 120 + (c.rctd || 0) * 1.2 + (c.sck || 0) * 1.5 + (c.int || 0) * 2.5 + (c.tkl || 0) * 0.12 + (c.fgm || 0) * 0.4 + p.awards.length * 12;
  const summary = { name: fullName(p), pos: p.pos, team: t.abbr, years: p.seasons.length, age: p.age, score: Math.round(score), awards: p.awards.slice(), career: { ...c } };
  fr.retired.unshift(summary);
  if (fr.retired.length > 60) fr.retired.length = 60;
  if (t.id === fr.userId) fr.retiredThisYear.push(summary);
  if (score >= 120) { fr.hof.unshift({ ...summary, year: fr.year + 1 }); news(fr, `${fullName(p)} (${p.pos}) HEADS TO THE HALL OF FAME.`); }
}

export function askingSalary(fr, p, t = null) {
  let s = salaryFor(p);
  const morale = p.morale ?? 60;
  s *= 1.25 - morale / 250;
  if (t && t.id === fr.userId) s *= 1.05 - (fr.fans / 100) * 0.1;
  return Math.round(clamp(s, 0.6, 50) * 10) / 10;
}

function prepareResign(fr) {
  for (const t of fr.teams) for (const p of t.roster) p.contract.yrs--;
  const ut = userTeam(fr);
  fr.resign = ut.roster.filter((p) => p.contract.yrs <= 0).map((p) => ({ id: p.id, ask: askingSalary(fr, p, ut), yrs: p.age >= 30 ? irnd(1, 2) : irnd(2, 4), decision: null }));
  // AI teams decide now
  for (const t of fr.teams) {
    if (t.id === fr.userId) continue;
    for (const p of t.roster.slice()) {
      if (p.contract.yrs > 0) continue;
      const keep = p.ovr >= 62 && p.age <= 32 && Math.random() < 0.75;
      if (keep && payroll(t) - p.contract.sal + askingSalary(fr, p) <= fr.cfg.cap) {
        p.contract = { yrs: p.age >= 30 ? irnd(1, 2) : irnd(2, 4), sal: askingSalary(fr, p) };
      } else releaseToFA(fr, t, p, true);
    }
  }
}
export function resignPlayer(fr, id, yrs) {
  const ut = userTeam(fr), r = fr.resign.find((x) => x.id === id), p = byId(ut, id);
  if (!r || !p) return 'NOT FOUND';
  const sal = Math.round(r.ask * (1 + (yrs - r.yrs) * 0.04) * 10) / 10;
  if (payrollAfterResign(fr) + sal > fr.cfg.cap) return 'NOT ENOUGH CAP SPACE';
  r.decision = 'sign'; r.sal = sal; r.signedYrs = yrs;
  p.contract = { yrs, sal };
  return null;
}
export function payrollAfterResign(fr) {
  const ut = userTeam(fr);
  return Math.round(sum(ut.roster, (p) => { const r = fr.resign?.find((x) => x.id === p.id); return r && r.decision !== 'sign' ? 0 : p.contract.sal; }) * 10) / 10;
}
function finishResign(fr) {
  const ut = userTeam(fr);
  for (const r of fr.resign || []) {
    if (r.decision === 'sign') continue;
    const p = byId(ut, r.id);
    if (p) { releaseToFA(fr, ut, p, true); news(fr, `${fullName(p)} LEAVES IN FREE AGENCY.`); }
  }
  fr.resign = null;
}

function releaseToFA(fr, t, p, silent = false) {
  t.roster.splice(t.roster.indexOf(p), 1);
  fixDepth(t);
  p.ask = askingSalary(fr, p);
  p.contract = { yrs: 0, sal: 0 };
  p.morale = 60;
  fr.freeAgents.push(p);
  if (!silent) news(fr, `${t.abbr} RELEASE ${p.pos} ${fullName(p)}.`);
}
export function releasePlayer(fr, p) {
  const t = userTeam(fr);
  if (t.roster.length <= ROSTER_MIN) return 'ROSTER TOO SMALL';
  // dead money: half of one year
  fr.deadCap = (fr.deadCap || 0) + Math.round(p.contract.sal * 0.5 * 10) / 10;
  releaseToFA(fr, t, p);
  return null;
}

// ---------------- draft
function makePicks(fr, year) {
  for (let r = 1; r <= 4; r++) for (const t of fr.teams) fr.picks.push({ year, round: r, orig: t.id, owner: t.id });
}
export function pickLabel(fr, pk) { return `${pk.year} R${pk.round}` + (pk.orig !== pk.owner ? ' (' + fr.teams[pk.orig].abbr + ')' : ''); }

function prepareDraft(fr) {
  const year = fr.year + 1;
  const counts = { QB: 6, RB: 7, WR: 12, TE: 5, OL: 11, DL: 11, LB: 8, CB: 9, S: 5, K: 2, P: 2 };
  const scale = fr.teams.length / 16;
  const cls = [];
  for (const pos in counts) for (let i = 0; i < Math.round(counts[pos] * scale); i++) {
    const q = clamp(54 + gauss() * 7 + (Math.random() < 0.06 ? 10 : 0), 40, 80);
    const p = makePlayer(pos, q, irnd(21, 23), rnd(4, 16));
    p.draftYear = year;
    cls.push(p);
  }
  const lvl = fr.facilities.scouting;
  const fog = 13 - lvl * 2.2;
  for (const p of cls) {
    const c = p.ovr + gauss() * fog * 0.5;
    p.scout = { lo: Math.round(clamp(c - fog, 30, 95)), hi: Math.round(clamp(c + fog, 35, 99)), pot: gradeOf(p.pot + gauss() * fog * 0.6) };
  }
  fr.draftClass = cls.sort((a, b) => (b.scout.lo + b.scout.hi) - (a.scout.lo + a.scout.hi));
  // order: worst record first; champion last
  const order = standings(fr).slice().reverse().map((t) => t.id);
  const P = fr.playoff;
  if (P) {
    const move = (id) => { order.splice(order.indexOf(id), 1); order.push(id); };
    const playoffTeams = P.seeds.flat();
    for (const id of playoffTeams) move(id);
    move(P.runnerUp); move(P.champion);
  }
  fr.draftOrder = [];
  for (let r = 1; r <= 4; r++) for (const id of order) {
    const pk = fr.picks.find((x) => x.year === year && x.round === r && x.orig === id);
    fr.draftOrder.push({ round: r, orig: id, owner: pk ? pk.owner : id, player: null });
  }
  fr.draftIdx = 0;
  fr.draftLog = [];
}
export function gradeOf(v) { return v >= 85 ? 'A+' : v >= 80 ? 'A' : v >= 75 ? 'B+' : v >= 70 ? 'B' : v >= 65 ? 'C+' : v >= 60 ? 'C' : v >= 55 ? 'D' : 'F'; }
export function currentPick(fr) { return fr.draftOrder?.[fr.draftIdx] || null; }
// Advance the draft until it is the user's turn (or the draft ends).
export function runDraftUntilUser(fr) {
  while (fr.draftIdx < fr.draftOrder.length) {
    const pk = fr.draftOrder[fr.draftIdx];
    if (pk.owner === fr.userId) return pk;
    aiDraftPick(fr, pk);
  }
  return null;
}
function aiDraftPick(fr, pk) {
  const t = fr.teams[pk.owner];
  const need = (pos) => { const have = t.roster.filter((p) => p.pos === pos).sort((a, b) => b.ovr - a.ovr); const st = have.slice(0, STARTERS[pos]); return have.length < ROSTER_COUNTS[pos] ? 6 : st.length ? Math.max(0, 70 - avg(st, (p) => p.ovr)) * 0.3 : 8; };
  let best = null, bv = -1e9;
  for (const p of fr.draftClass.slice(0, 24)) {
    let v = p.ovr * 0.7 + p.pot * 0.3 + need(p.pos) + rnd(-3, 3);
    if (p.pos === 'K' || p.pos === 'P') v -= 12;
    if (v > bv) { bv = v; best = p; }
  }
  draftPlayer(fr, pk, best);
}
export function draftPlayer(fr, pk, p) {
  const t = fr.teams[pk.owner];
  fr.draftClass.splice(fr.draftClass.indexOf(p), 1);
  p.contract = { yrs: pk.round === 1 ? 4 : 3, sal: [0, 3.2, 1.6, 1.0, 0.7][pk.round] + (pk.round === 1 ? Math.max(0, 16 - fr.draftIdx) * 0.15 : 0) };
  p.contract.sal = Math.round(p.contract.sal * 10) / 10;
  p.morale = 75;
  delete p.ask;
  t.roster.push(p);
  pk.player = p.id;
  fr.draftLog.push({ n: fr.draftIdx + 1, round: pk.round, team: t.abbr, name: pname(p), pos: p.pos, user: t.id === fr.userId });
  fr.draftIdx++;
  if (t.id === fr.userId) news(fr, `DRAFTED ${p.pos} ${fullName(p)} IN ROUND ${pk.round}.`);
}
export function autoDraftUser(fr) {
  const pk = currentPick(fr);
  if (pk && pk.owner === fr.userId) aiDraftPick(fr, pk);
}
function finishDraft(fr) {
  while (fr.draftIdx < fr.draftOrder.length) aiDraftPick(fr, fr.draftOrder[fr.draftIdx]);
  for (const p of fr.draftClass.slice(0, 20)) { p.ask = 0.6; fr.freeAgents.push(p); }
  fr.draftClass = [];
  const year = fr.year + 1;
  fr.picks = fr.picks.filter((x) => x.year > year);
  makePicks(fr, year + 2);
  for (const t of fr.teams) for (const p of t.roster) if (p.scout) delete p.scout;
}

// ---------------- free agency
function genFreeAgents(n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = makePlayer(pick(POSITIONS.filter((x) => x !== 'K' && x !== 'P')), clamp(58 + gauss() * 7, 45, 78), irnd(24, 33));
    p.ask = salaryFor(p); p.contract = { yrs: 0, sal: 0 };
    out.push(p);
  }
  return out;
}
function prepareFA(fr) {
  fr.freeAgents.push(...genFreeAgents(Math.round(fr.teams.length * 0.65)));
  for (const p of fr.freeAgents) { p.ask = askingSalary(fr, p); p.interest = {}; }
  fr.faDay = 1;
  fr.offers = [];
}
// interest = how much the player likes the user's team (0.85..1.15)
export function faInterest(fr, p) {
  const ut = userTeam(fr);
  const win = (ut.w + 1) / (ut.w + ut.l + 2);
  return clamp(0.85 + win * 0.18 + fr.fans / 600 + (fr.facilities.stadium - 1) * 0.015, 0.85, 1.15);
}
export function offerFA(fr, p, sal, yrs) {
  const t = userTeam(fr);
  if (t.roster.length >= ROSTER_MAX) return { ok: false, msg: 'ROSTER FULL (' + ROSTER_MAX + ')' };
  if (payroll(t) + (fr.deadCap || 0) + sal > fr.cfg.cap) return { ok: false, msg: 'OVER THE SALARY CAP' };
  const want = p.ask * (1 + (yrs > 3 && p.age >= 30 ? 0.12 : 0) - (yrs >= 3 && p.age < 29 ? 0.05 : 0));
  if (sal * faInterest(fr, p) >= want) { signPlayer(fr, t, p, sal, yrs); return { ok: true, msg: fullName(p) + ' SIGNED!' }; }
  return { ok: false, msg: `WANTS ABOUT $${(want / faInterest(fr, p)).toFixed(1)}M` };
}
export function signPlayer(fr, t, p, sal, yrs, silent = false) {
  fr.freeAgents.splice(fr.freeAgents.indexOf(p), 1);
  p.contract = { yrs, sal: Math.round(sal * 10) / 10 };
  delete p.ask;
  p.morale = 72;
  t.roster.push(p);
  if (t.id === fr.userId) fixDepth(t); else autoDepth(t);
  if (!silent || t.id === fr.userId) news(fr, `${t.abbr} SIGN ${p.pos} ${fullName(p)} (${yrs} YR, $${p.contract.sal}M)`);
}
export function faAdvanceDay(fr) {
  // AI teams sign players at positions of need
  for (const t of shuffle(fr.teams.slice())) {
    if (t.id === fr.userId) continue;
    for (const pos of shuffle(POSITIONS.slice())) {
      const have = t.roster.filter((p) => p.pos === pos);
      const need = have.length < ROSTER_COUNTS[pos] || (have.length < ROSTER_COUNTS[pos] + 1 && Math.random() < 0.15);
      if (!need || t.roster.length >= ROSTER_MAX - 2) continue;
      const fa = fr.freeAgents.filter((p) => p.pos === pos).sort((a, b) => b.ovr - a.ovr)[0];
      if (fa && payroll(t) + fa.ask <= fr.cfg.cap && Math.random() < 0.6) signPlayer(fr, t, fa, fa.ask, fa.age >= 30 ? 1 : irnd(1, 3), true);
    }
  }
  // remaining asks drop
  for (const p of fr.freeAgents) p.ask = Math.max(0.6, Math.round(p.ask * 0.88 * 10) / 10);
  fr.faDay++;
}
function finishFA(fr) {
  while (fr.faDay <= 3) faAdvanceDay(fr);
  // AI rosters must be complete
  for (const t of fr.teams) if (t.id !== fr.userId) fillRoster(fr, t);
}
export function fillRoster(fr, t) {
  for (const pos of POSITIONS) {
    while (t.roster.filter((p) => p.pos === pos).length < ROSTER_COUNTS[pos]) {
      let fa = fr.freeAgents.filter((p) => p.pos === pos).sort((a, b) => a.ask - b.ask)[0];
      if (!fa) { fa = makePlayer(pos, 50 + gauss() * 4, irnd(22, 27)); fa.ask = 0.6; fr.freeAgents.push(fa); }
      signPlayer(fr, t, fa, Math.min(fa.ask, 1.2), 1, true);
    }
  }
  while (t.roster.length > ROSTER_MAX) {
    const cut = t.roster.slice().sort((a, b) => a.ovr - b.ovr).find((p) => t.roster.filter((q) => q.pos === p.pos).length > ROSTER_COUNTS[p.pos]);
    if (!cut) break;
    releaseToFA(fr, t, cut, true);
  }
  if (t.id !== fr.userId) autoDepth(t); else fixDepth(t);
}

function newSeason(fr) {
  fr.year++;
  fr.week = 0;
  fr.phase = 'season';
  fr.offStep = null;
  fr.playoff = null;
  fr.elimRound = null;
  fr.awards = null;
  fr.deadCap = 0;
  for (const t of fr.teams) {
    t.w = t.l = t.tie = t.pf = t.pa = t.streak = 0;
    for (const p of t.roster) { p.inj = 0; p.injName = ''; p.stats = {}; }
    if (t.id !== fr.userId) autoDepth(t);
  }
  fillRoster(fr, userTeam(fr));
  fr.freeAgents = fr.freeAgents.filter((p) => p.ovr >= 50).slice(0, Math.round(fr.teams.length * 2.5));
  for (const p of fr.freeAgents) p.ask = askingSalary(fr, p);
  makeSchedule(fr);
  fr.staffPool = genStaffPool();
  fr.owner = clamp(fr.owner + 5, 0, 100);
  news(fr, `${fr.year} SEASON BEGINS. THE OWNER EXPECTS ${expectText(fr)}.`);
}

// ---------------- trades
export function playerValue(p) {
  const ageF = p.age <= 24 ? 1.2 : p.age <= 27 ? 1.05 : p.age <= 29 ? 0.9 : p.age <= 31 ? 0.7 : 0.45;
  const posF = p.pos === 'QB' ? 1.6 : p.pos === 'K' || p.pos === 'P' ? 0.35 : p.pos === 'OL' || p.pos === 'S' ? 0.85 : 1;
  const potF = 1 + Math.max(0, p.pot - p.ovr) / 80;
  const v = Math.pow(Math.max(0, p.ovr - 45), 1.8) * ageF * posF * potF;
  return Math.max(5, v - p.contract.sal * 6);
}
export function pickValue(pk) { return [0, 520, 230, 110, 45][pk.round] * (pk.year > 0 ? 1 : 1); }
export function evaluateTrade(fr, partnerId, give, get, givePicks = [], getPicks = []) {
  const ut = userTeam(fr), pt = fr.teams[partnerId];
  const gv = sum(give, playerValue) + sum(givePicks, pickValue);
  const rv = sum(get, playerValue) + sum(getPicks, pickValue);
  const capU = payroll(ut) - sum(give, (p) => p.contract.sal) + sum(get, (p) => p.contract.sal);
  const capP = payroll(pt) - sum(get, (p) => p.contract.sal) + sum(give, (p) => p.contract.sal);
  if (!give.length && !givePicks.length) return { ok: false, msg: 'OFFER SOMETHING' };
  if (!get.length && !getPicks.length) return { ok: false, msg: 'ASK FOR SOMETHING' };
  if (capU > fr.cfg.cap) return { ok: false, msg: 'YOU WOULD BE OVER THE CAP' };
  if (capP > fr.cfg.cap + 2) return { ok: false, msg: pt.abbr + ' WOULD BE OVER THE CAP' };
  if (ut.roster.length - give.length + get.length > ROSTER_MAX) return { ok: false, msg: 'YOUR ROSTER WOULD BE TOO BIG' };
  const starQB = get.find((p) => p.pos === 'QB' && lineup(pt).QB[0].id === p.id);
  const need = starQB ? 1.45 : 1.08;
  const ratio = gv / Math.max(1, rv);
  return { ok: ratio >= need, ratio, gv, rv, msg: ratio >= need ? 'DEAL!' : ratio >= need * 0.8 ? 'CLOSE... ADD A LITTLE MORE' : 'NOT INTERESTED' };
}
export function executeTrade(fr, partnerId, give, get, givePicks = [], getPicks = []) {
  const ut = userTeam(fr), pt = fr.teams[partnerId];
  for (const p of give) { ut.roster.splice(ut.roster.indexOf(p), 1); pt.roster.push(p); }
  for (const p of get) { pt.roster.splice(pt.roster.indexOf(p), 1); ut.roster.push(p); p.morale = 65; }
  for (const pk of givePicks) pk.owner = pt.id;
  for (const pk of getPicks) pk.owner = ut.id;
  fixDepth(ut); autoDepth(pt);
  const txt = `${ut.abbr} TRADE ${[...give.map(pname), ...givePicks.map((k) => pickLabel(fr, k))].join(', ')} TO ${pt.abbr} FOR ${[...get.map(pname), ...getPicks.map((k) => pickLabel(fr, k))].join(', ')}`;
  news(fr, txt);
  fr.tradeLog.unshift({ year: fr.year, text: txt });
}
export function tradeDeadlinePassed(fr) { return fr.phase === 'playoffs' || (fr.phase === 'season' && fr.week >= Math.ceil(fr.schedule.length * 0.65)); }

// ---------------- training, facilities, staff
export function trainCost(fr, p) { return Math.max(1, 2 + Math.floor((p.ovr - 50) / 12) - (fr.facilities.training - 1) * 0.5 | 0); }
export function trainPlayer(fr, p, attr) {
  const cost = trainCost(fr, p);
  if (fr.credits < cost) return 'NOT ENOUGH CREDITS';
  if ((p.trained || 0) >= 3) return 'TRAINED 3 TIMES THIS SEASON';
  if (p.r[attr] >= 99) return 'ALREADY MAXED';
  fr.credits -= cost;
  p.trained = (p.trained || 0) + 1;
  const gain = p.ovr >= p.pot ? 1 : irnd(1, 3);
  p.r[attr] = clamp(p.r[attr] + gain, 1, 99);
  refresh(p);
  if (p.ovr > p.pot) p.pot = p.ovr;
  return null;
}
export const facCost = (lvl) => 10 + lvl * 8;
export function upgradeFacility(fr, k) {
  const lvl = fr.facilities[k];
  if (lvl >= 5) return 'MAX LEVEL';
  if (fr.credits < facCost(lvl)) return 'NOT ENOUGH CREDITS';
  fr.credits -= facCost(lvl);
  fr.facilities[k]++;
  news(fr, FAC[k].name + ' UPGRADED TO LEVEL ' + fr.facilities[k] + '.');
  return null;
}
export function hireStaff(fr, c) {
  if (fr.credits < c.cost) return 'NOT ENOUGH CREDITS';
  fr.credits -= c.cost;
  fr.staff[c.role] = { name: c.name, lvl: c.lvl };
  fr.staffPool.splice(fr.staffPool.indexOf(c), 1);
  news(fr, `HIRED ${c.name} AS ${STAFF_ROLES[c.role]}.`);
  return null;
}

// ---------------- persistence
export function saveFranchise(fr) {
  try { localStorage.setItem(FKEY, JSON.stringify(fr)); return true; } catch (e) { return false; }
}
export function loadFranchise() {
  try {
    const s = localStorage.getItem(FKEY);
    if (!s) return null;
    const fr = JSON.parse(s);
    if (fr.v !== 2 && fr.v !== 3) return null;
    // older saves: 16 teams, no stored conference/division
    for (const t of fr.teams) { if (t.conf == null) t.conf = confOf(t.id < 8 ? 0 : 16); if (t.div == null) t.div = Math.floor((t.id % 8) / 4); }
    let max = 0;
    for (const t of fr.teams) for (const p of t.roster) max = Math.max(max, p.id);
    for (const p of [...fr.freeAgents, ...(fr.draftClass || [])]) max = Math.max(max, p.id);
    setPidCounter(max + 1);
    return fr;
  } catch (e) { return null; }
}
export function deleteFranchise() { try { localStorage.removeItem(FKEY); } catch (e) {} }
export function applyIdentity(fr, custom) {
  for (const t of fr.teams) if (custom[t.id]) Object.assign(t, identity({ ...t, ...custom[t.id] }));
}
