// Franchise screens: hub, roster, player card, team management, league pages, moves and the offseason.
import { Base, drawBackdrop, statLine } from './base.js';
import { drawText, drawOutlined, textWidth } from './font.js';
import { panel, fade, COL, bar } from './ui.js';
import { clamp, shade, fmtMoney } from './util.js';
import { drawHelmet, getSprite } from './render.js';
import { POSITIONS, ATTRS, ATTR_NAMES, WEIGHTS, ROLE_DESC, STARTERS, teamRatings, lineup, payroll, pname, fullName, teamName, byId, fixDepth, confOf, divOf, CONF, DIVS } from './data.js';
import {
  newFranchise, loadFranchise, saveFranchise, deleteFranchise, userTeam, userGame, simUserGame, applyGame, advanceWeek, userBoost,
  standings, leaders, offseasonNext, OFF_STEPS, OFF_NAMES, resignPlayer, payrollAfterResign, runDraftUntilUser, autoDraftUser, draftPlayer, currentPick,
  offerFA, faAdvanceDay, fillRoster, evaluateTrade, executeTrade, tradeDeadlinePassed, pickLabel, trainPlayer, trainCost, upgradeFacility, facCost, hireStaff,
  FAC, STAFF_ROLES, playoffSeeds, releasePlayer, askingSalary, gradeOf, expectText, userPlayoffStatus, ROSTER_MAX, playerValue, applyIdentity,
} from './league.js';
import { TitleScene, TeamPickScene, MatchScene, ResultScene } from './scenes.js';

const rec = (t) => `${t.w}-${t.l}${t.tie ? '-' + t.tie : ''}`;
const potGrade = (p) => gradeOf(p.pot);
const POS_ORDER = Object.fromEntries(POSITIONS.map((p, i) => [p, i]));

// ------------------------------------------------------------------ menu
export class FranchiseMenuScene extends Base {
  constructor(g) { super(g); this.fr = loadFranchise(); }
  draw(ctx) {
    const g = this.g, W = g.W, H = g.H, fr = this.fr;
    drawBackdrop(ctx, g, this.t, null, 0.7);
    if (this.header(ctx, 'FRANCHISE')) return g.setScene(new TitleScene(g));
    const w = 260, x = W / 2 - w / 2;
    if (fr) {
      const t = userTeam(fr);
      panel(ctx, x, 34, w, 70);
      drawHelmet(ctx, t, x + 10, 44, 2);
      drawText(ctx, teamName(t), x + 60, 44, '#ffffff', 1);
      drawText(ctx, `${fr.year} ${fr.phase === 'offseason' ? 'OFFSEASON' : fr.phase === 'playoffs' ? 'PLAYOFFS' : 'WEEK ' + (fr.week + 1)}`, x + 60, 56, COL.gold, 1);
      drawText(ctx, `RECORD ${rec(t)}   SEASONS ${fr.seasonsCoached}   TITLES ${fr.coachRecord.titles}`, x + 60, 68, COL.dim, 1);
      if (fr.fired) drawText(ctx, 'FIRED BY THE OWNER', x + 60, 82, COL.red, 1);
      if (this.btn(ctx, x, 112, w, 22, 'CONTINUE')) g.setScene(new HubScene(g, fr));
    } else {
      drawText(ctx, 'BUILD A DYNASTY. DRAFT, SIGN, TRADE AND COACH', W / 2, 50, '#ffffff', 1, 'center');
      drawText(ctx, 'A 32-TEAM LEAGUE THROUGH SEASONS, PLAYOFFS', W / 2, 62, '#ffffff', 1, 'center');
      drawText(ctx, 'AND THE PIXEL BOWL.', W / 2, 74, '#ffffff', 1, 'center');
    }
    const armed = this.armed;
    if (this.btn(ctx, x, 140, w, 22, fr && armed ? 'TAP AGAIN: THIS ERASES YOUR SAVE' : 'NEW FRANCHISE', { color: fr ? (armed ? COL.red : COL.blue) : COL.gold })) {
      if (fr && !armed) { this.armed = true; return; }
      g.setScene(new TeamPickScene(g, 'CHOOSE YOUR FRANCHISE', (i) => {
        const nf = newFranchise(i, g.settings, g.custom);
        nf.cfg.injuryRate = g.settings.injuries ? g.settings.injuryRate : 0;
        saveFranchise(nf);
        g.setScene(new HubScene(g, nf));
      }, () => g.setScene(this), { confirm: 'TAKE OVER' }));
    }
  }
}

// ------------------------------------------------------------------ hub
const TABS = ['HOME', 'ROSTER', 'TEAM', 'LEAGUE', 'MOVES'];
export class HubScene extends Base {
  constructor(g, fr) {
    super(g);
    this.fr = fr; this.tab = 0; this.sub = { TEAM: 0, LEAGUE: 0, MOVES: 0 }; this.filter = 0; this.lcat = 0;
    this.trade = { partner: (fr.userId + 1) % fr.teams.length, give: new Set(), get: new Set(), givePk: new Set(), getPk: new Set(), verdict: null };
    this.offer = null;
  }
  save() { if (this.g.settings.autoSave !== false) saveFranchise(this.fr); }
  draw(ctx) {
    const g = this.g, W = g.W, H = g.H, fr = this.fr, t = userTeam(fr);
    drawBackdrop(ctx, g, this.t, [t, t], 0.82);
    const phase = fr.phase === 'offseason' ? 'OFFSEASON: ' + OFF_NAMES[fr.offStep] : fr.phase === 'playoffs' ? 'PLAYOFFS' : 'WEEK ' + (fr.week + 1) + ' OF ' + fr.schedule.length;
    if (this.header(ctx, `${t.abbr} ${rec(t)}  ${fr.year}  ${phase}`, true, `${fr.credits} CREDITS`)) { this.save(); return g.setScene(new FranchiseMenuScene(g)); }
    if (fr.fired) return this.drawFired(ctx);
    this.tab = this.tabs(ctx, TABS, this.tab, 4, 24, W - 8);
    const area = { x: 4, y: 42, w: W - 8, h: H - 46 };
    [this.drawHome, this.drawRoster, this.drawTeam, this.drawLeague, this.drawMoves][this.tab].call(this, ctx, area);
    this.drawToast(ctx);
  }

  // ---------------------------------------------------------------- HOME
  drawHome(ctx, a) {
    const fr = this.fr;
    if (fr.phase === 'offseason') return this.drawOffseason(ctx, a);
    const g = this.g, t = userTeam(fr);
    const gm = userGame(fr);
    const lw = Math.floor(a.w * 0.52);
    panel(ctx, a.x, a.y, lw, a.h);
    if (gm) {
      const opp = fr.teams[gm.home === fr.userId ? gm.away : gm.home];
      const home = gm.home === fr.userId;
      drawText(ctx, gm.label + (home ? '  (HOME)' : '  (AWAY)'), a.x + lw / 2, a.y + 6, COL.gold, 1, 'center');
      drawHelmet(ctx, t, a.x + 12, a.y + 20, 2);
      drawHelmet(ctx, opp, a.x + lw - 56, a.y + 20, 2, -1);
      drawText(ctx, 'VS', a.x + lw / 2, a.y + 30, '#ffffff', 2, 'center');
      const tr = teamRatings(t), or = teamRatings(opp);
      drawText(ctx, `${t.abbr} ${rec(t)}`, a.x + 12, a.y + 56, '#ffffff', 1);
      drawText(ctx, `${opp.abbr} ${rec(opp)}`, a.x + lw - 12, a.y + 56, '#ffffff', 1, 'right');
      drawText(ctx, `OVR ${tr.ovr}`, a.x + 12, a.y + 66, COL.dim, 1);
      drawText(ctx, `OVR ${or.ovr}`, a.x + lw - 12, a.y + 66, COL.dim, 1, 'right');
      drawText(ctx, teamName(opp), a.x + lw / 2, a.y + 80, COL.dim, 1, 'center');
      const bw = Math.floor((lw - 18) / 2);
      if (this.btn(ctx, a.x + 6, a.y + 92, bw, 26, 'PLAY GAME')) this.playGame(gm);
      if (this.btn(ctx, a.x + 12 + bw, a.y + 92, bw, 26, 'SIM GAME', { color: COL.blue })) this.simGame(gm);
      if (fr.phase === 'season') {
        const armed = this.armed === 'simall';
        if (this.btn(ctx, a.x + 6, a.y + 124, lw - 12, 16, armed ? 'TAP AGAIN TO SIM THE REST' : 'SIM TO END OF SEASON', { color: armed ? COL.red : COL.panel2 })) { if (armed) { this.armed = null; this.simSeason(); } else this.armed = 'simall'; }
      }
      const inj = t.roster.filter((p) => p.inj > 0 && (t.depth[p.pos] || []).indexOf(p.id) < STARTERS[p.pos]);
      if (inj.length) drawText(ctx, `INJURED STARTERS: ${inj.map((p) => p.pos + ' ' + p.last).slice(0, 3).join(', ')}`.slice(0, Math.floor((lw - 12) / 6)), a.x + 6, a.y + a.h - 12, COL.red, 1);
    } else {
      drawText(ctx, fr.phase === 'playoffs' ? userPlayoffStatus(fr) : 'NO GAME THIS WEEK', a.x + lw / 2, a.y + 30, COL.gold, 1, 'center');
      if (fr.phase === 'playoffs') drawText(ctx, fr.playoff.roundName, a.x + lw / 2, a.y + 44, '#ffffff', 1, 'center');
      if (this.btn(ctx, a.x + 10, a.y + 60, lw - 20, 24, fr.phase === 'playoffs' ? 'SIM PLAYOFF ROUND' : 'SIM WEEK', { color: COL.blue })) { advanceWeek(fr); this.save(); }
    }
    // right column: club status & news
    const rx = a.x + lw + 4, rw = a.w - lw - 4;
    panel(ctx, rx, a.y, rw, 62);
    const meter = (lbl, v, y, col) => { drawText(ctx, lbl, rx + 6, y, COL.dim, 1); bar(ctx, rx + 60, y + 1, Math.round(v / 10), 10, col, Math.max(3, Math.floor((rw - 70) / 10) - 1)); };
    meter('OWNER', fr.owner, a.y + 6, fr.owner > 40 ? COL.green : fr.owner > 20 ? COL.gold : COL.red);
    meter('FANS', fr.fans, a.y + 17, COL.blue);
    drawText(ctx, `CAP ${fmtMoney(payroll(t))} / ${fmtMoney(fr.cfg.cap)}`, rx + 6, a.y + 29, '#ffffff', 1);
    drawText(ctx, 'GOAL: ' + expectText(fr), rx + 6, a.y + 40, COL.gold, 1);
    drawText(ctx, `COACH ${fr.coachRecord.w}-${fr.coachRecord.l}  TITLES ${fr.coachRecord.titles}`, rx + 6, a.y + 51, COL.dim, 1);
    drawText(ctx, 'LATEST NEWS', rx + 2, a.y + 67, COL.gold, 1);
    this.newsList(ctx, rx, a.y + 77, rw, a.h - 77, 'homenews');
  }

  newsList(ctx, x, y, w, h, key) {
    const fr = this.fr;
    const max = Math.floor((w - 12) / 6);
    const lines = [];
    for (const n of fr.news) {
      const words = n.text.split(' ');
      let cur = '';
      const out = [];
      for (const wd of words) { if ((cur + ' ' + wd).trim().length > max) { out.push(cur); cur = wd; } else cur = (cur + ' ' + wd).trim(); }
      if (cur) out.push(cur);
      out.forEach((l, i) => lines.push({ l, first: i === 0 }));
    }
    this.list(ctx, key, x, y, w, h, lines.length, 10, (i, rx, ry) => {
      const ln = lines[i];
      if (ln.first) { ctx.fillStyle = COL.gold; ctx.fillRect(rx + 2, ry + 3, 2, 2); }
      drawText(ctx, ln.l, rx + 7, ry + 1, ln.first ? '#ffffff' : '#d8d4ec', 1);
    });
  }

  playGame(gm) {
    const g = this.g, fr = this.fr;
    const user = userTeam(fr), opp = fr.teams[gm.home === fr.userId ? gm.away : gm.home];
    g.setScene(new MatchScene(g, {
      user, opp, boost: userBoost(fr), franchise: true, playoff: !!gm.playoff,
      onEnd: (res) => this.finishGame(gm, res),
    }));
  }
  finishGame(gm, res) {
    const g = this.g, fr = this.fr;
    const home = gm.home === fr.userId;
    const r = { hs: home ? res.us : res.them, as: home ? res.them : res.us, box: res.box, ot: res.ot };
    applyGame(fr, gm.home, gm.away, r, { playoff: gm.playoff, injuries: g.settings.injuries });
    this.showResult(gm, res);
  }
  simGame(gm) {
    const fr = this.fr;
    const r = simUserGame(fr);
    const home = gm.home === fr.userId;
    applyGame(fr, gm.home, gm.away, r, { playoff: gm.playoff, injuries: this.g.settings.injuries });
    const tsOf = (side) => ({ py: 0, ry: 0, fd: 0, to: 0, plays: 0 });
    const res = { us: home ? r.hs : r.as, them: home ? r.as : r.hs, box: r.box, ot: r.ot, ts: { user: tsOf(), opp: tsOf() } };
    // team stats from the box score
    for (const [k, team] of [['user', userTeam(fr)], ['opp', fr.teams[home ? gm.away : gm.home]]]) {
      for (const p of team.roster) { const s = r.box[p.id]; if (!s) continue; res.ts[k].py += s.py || 0; res.ts[k].ry += s.ry || 0; res.ts[k].plays += (s.pa || 0) + (s.ra || 0); res.ts[k].to += (s.pint || 0) + (s.fum || 0); }
    }
    this.showResult(gm, res);
  }
  showResult(gm, res) {
    const g = this.g, fr = this.fr;
    const opp = fr.teams[gm.home === fr.userId ? gm.away : gm.home];
    g.setScene(new ResultScene(g, {
      user: userTeam(fr), opp, res, title: gm.label, extra: `+${fr.lastCredits || 0} CREDITS   OWNER ${Math.round(fr.owner)}   FANS ${Math.round(fr.fans)}`,
      onDone: () => { advanceWeek(fr); this.save(); g.setScene(this); },
    }));
  }
  simSeason() {
    const fr = this.fr;
    while (fr.phase === 'season' && !fr.fired) {
      const gm = userGame(fr);
      if (gm) applyGame(fr, gm.home, gm.away, simUserGame(fr), { injuries: this.g.settings.injuries });
      advanceWeek(fr);
    }
    this.save();
    this.say('REGULAR SEASON COMPLETE');
  }

  drawFired(ctx) {
    const g = this.g, W = g.W, H = g.H, fr = this.fr;
    panel(ctx, W / 2 - 140, 40, 280, 130);
    drawOutlined(ctx, "YOU'RE FIRED", W / 2, 52, COL.red, '#000', 3);
    drawText(ctx, `THE OWNER HAS LOST CONFIDENCE AFTER ${fr.seasonsCoached} SEASON${fr.seasonsCoached === 1 ? '' : 'S'}.`, W / 2, 84, '#ffffff', 1, 'center');
    drawText(ctx, `CAREER: ${fr.coachRecord.w}-${fr.coachRecord.l}  PLAYOFFS ${fr.coachRecord.playoffs}  TITLES ${fr.coachRecord.titles}`, W / 2, 98, COL.gold, 1, 'center');
    if (this.btn(ctx, W / 2 - 80, 120, 160, 20, 'START A NEW FRANCHISE')) { deleteFranchise(); g.setScene(new FranchiseMenuScene(g)); }
    if (this.btn(ctx, W / 2 - 80, 144, 160, 18, 'TITLE SCREEN', { color: COL.panel2 })) g.setScene(new TitleScene(g));
  }

  // ---------------------------------------------------------------- ROSTER
  sortedRoster(t) {
    fixDepth(t);
    const out = [];
    for (const pos of POSITIONS) for (const id of t.depth[pos]) { const p = byId(t, id); if (p) out.push(p); }
    return out;
  }
  drawRoster(ctx, a) {
    const g = this.g, fr = this.fr, t = userTeam(fr);
    const filters = ['ALL', 'OFFENSE', 'DEFENSE', 'KICKERS'];
    this.filter = this.tabs(ctx, filters, this.filter, a.x, a.y, 200, 13);
    drawText(ctx, `${t.roster.length}/${ROSTER_MAX} PLAYERS   PAYROLL ${fmtMoney(payroll(t))}`, a.x + a.w, a.y + 3, COL.dim, 1, 'right');
    const set = [null, ['QB', 'RB', 'WR', 'TE', 'OL'], ['DL', 'LB', 'CB', 'S'], ['K', 'P']][this.filter];
    const list = this.sortedRoster(t).filter((p) => !set || set.includes(p.pos));
    const y0 = a.y + 16;
    const cols = [[4, 'POS'], [28, 'NAME'], [138, 'AGE'], [162, 'OVR'], [190, 'POT'], [218, 'CONTRACT'], [292, 'STATUS']];
    for (const [cx, l] of cols) drawText(ctx, l, a.x + cx, y0, COL.gold, 1);
    const L = lineup(t);
    const startIds = new Set(Object.values(L).flat().map((p) => p.id));
    const tap = this.list(ctx, 'roster', a.x, y0 + 10, a.w, a.h - 26, list.length, 12, (i, x, y, w) => {
      const p = list[i];
      ctx.fillStyle = i % 2 ? '#1d1838' : '#252047'; ctx.fillRect(x, y, w - 4, 11);
      if (startIds.has(p.id)) { ctx.fillStyle = COL.gold; ctx.fillRect(x, y, 2, 11); }
      drawText(ctx, p.pos, x + 4, y + 2, COL.dim, 1);
      drawText(ctx, pname(p).slice(0, 17), x + 28, y + 2, '#ffffff', 1);
      drawText(ctx, String(p.age), x + 138, y + 2, '#ffffff', 1);
      drawText(ctx, String(p.ovr), x + 162, y + 2, p.ovr >= 80 ? COL.green : p.ovr >= 65 ? '#ffffff' : COL.dim, 1);
      drawText(ctx, potGrade(p), x + 190, y + 2, COL.dim, 1);
      drawText(ctx, `${fmtMoney(p.contract.sal)} ${p.contract.yrs}Y`, x + 218, y + 2, '#ffffff', 1);
      const st = p.inj > 0 ? `INJ ${p.inj}W` : p.morale < 35 ? 'UNHAPPY' : startIds.has(p.id) ? 'STARTER' : '';
      drawText(ctx, st, x + 292, y + 2, p.inj > 0 || p.morale < 35 ? COL.red : COL.gold, 1);
    });
    if (tap >= 0) g.setScene(new PlayerScene(g, this, list[tap], t));
  }

  // ---------------------------------------------------------------- TEAM
  drawTeam(ctx, a) {
    const fr = this.fr, t = userTeam(fr);
    const subs = ['FACILITIES', 'STAFF', 'STRATEGY', 'FINANCES'];
    this.sub.TEAM = this.tabs(ctx, subs, this.sub.TEAM, a.x, a.y, a.w, 13);
    const y = a.y + 18;
    const s = this.sub.TEAM;
    if (s === 0) {
      Object.keys(FAC).forEach((k, i) => {
        const yy = y + i * 33, lvl = fr.facilities[k];
        panel(ctx, a.x, yy, a.w, 30);
        drawText(ctx, FAC[k].name, a.x + 8, yy + 5, COL.gold, 1);
        for (let j = 0; j < 5; j++) { ctx.fillStyle = j < lvl ? COL.gold : '#3a3460'; ctx.fillRect(a.x + 70 + j * 9, yy + 5, 7, 7); }
        drawText(ctx, FAC[k].desc.join(', '), a.x + 8, yy + 17, COL.dim, 1);
        if (this.btn(ctx, a.x + a.w - 96, yy + 6, 88, 18, lvl >= 5 ? 'MAXED' : `UPGRADE ${facCost(lvl)}CR`, { disabled: lvl >= 5 || fr.credits < facCost(lvl) })) { const e = upgradeFacility(fr, k); if (e) this.say(e, COL.red); else { this.say(FAC[k].name + ' UPGRADED', COL.green); this.save(); } }
      });
    } else if (s === 1) {
      let yy = y;
      for (const role of Object.keys(STAFF_ROLES)) {
        const c = fr.staff[role];
        panel(ctx, a.x, yy, a.w, 20);
        drawText(ctx, STAFF_ROLES[role], a.x + 6, yy + 7, COL.dim, 1);
        drawText(ctx, c.name, a.x + 120, yy + 7, '#ffffff', 1);
        for (let j = 0; j < 5; j++) { ctx.fillStyle = j < c.lvl ? COL.gold : '#3a3460'; ctx.fillRect(a.x + 230 + j * 9, yy + 7, 7, 7); }
        yy += 22;
      }
      drawText(ctx, 'COACHES FOR HIRE (BOOST YOUR TEAM IN EVERY GAME)', a.x + 2, yy + 3, COL.gold, 1);
      const pool = fr.staffPool;
      const tap = this.list(ctx, 'staff', a.x, yy + 13, a.w, a.y + a.h - yy - 13, pool.length, 15, (i, x, ry, w) => {
        const c = pool[i];
        ctx.fillStyle = i % 2 ? '#1d1838' : '#252047'; ctx.fillRect(x, ry, w - 4, 14);
        drawText(ctx, STAFF_ROLES[c.role], x + 4, ry + 4, COL.dim, 1);
        drawText(ctx, c.name, x + 120, ry + 4, '#ffffff', 1);
        for (let j = 0; j < 5; j++) { ctx.fillStyle = j < c.lvl ? COL.gold : '#3a3460'; ctx.fillRect(x + 230 + j * 9, ry + 4, 7, 7); }
        drawText(ctx, `HIRE ${c.cost}CR`, x + w - 10, ry + 4, fr.credits >= c.cost ? COL.green : COL.red, 1, 'right');
      });
      if (tap >= 0) { const c = pool[tap]; const e = hireStaff(fr, c); if (e) this.say(e, COL.red); else { this.say('HIRED ' + c.name, COL.green); this.save(); } }
    } else if (s === 2) {
      const st = t.strategy;
      const rows = [['pass', 'PLAY CALLING', 'RUN HEAVY', 'PASS HEAVY'], ['aggr', '4TH DOWN', 'CONSERVATIVE', 'AGGRESSIVE'], ['blitz', 'DEFENSE', 'SIT BACK', 'BLITZ OFTEN']];
      drawText(ctx, 'USED WHEN YOUR GAMES ARE SIMULATED', a.x + 4, y + 2, COL.dim, 1);
      rows.forEach(([k, lbl, lo, hi], i) => {
        const yy = y + 14 + i * 34;
        panel(ctx, a.x, yy, a.w, 30);
        drawText(ctx, lbl, a.x + 8, yy + 4, COL.gold, 1);
        drawText(ctx, lo, a.x + 8, yy + 17, COL.dim, 1);
        drawText(ctx, hi, a.x + a.w - 8, yy + 17, COL.dim, 1, 'right');
        const bx = a.x + 100, bw = a.w - 200;
        ctx.fillStyle = '#3a3460'; ctx.fillRect(bx, yy + 18, bw, 4);
        ctx.fillStyle = COL.gold; ctx.fillRect(bx + Math.round((bw * st[k]) / 100) - 2, yy + 15, 5, 10);
        if (this.btn(ctx, bx - 22, yy + 3, 18, 12, '-', { color: COL.panel2 })) st[k] = clamp(st[k] - 10, 0, 100);
        if (this.btn(ctx, bx + bw + 4, yy + 3, 18, 12, '+', { color: COL.panel2 })) st[k] = clamp(st[k] + 10, 0, 100);
      });
    } else {
      const pay = payroll(t);
      const rows = [['PAYROLL', fmtMoney(pay)], ['SALARY CAP', fmtMoney(fr.cfg.cap)], ['DEAD MONEY', fmtMoney(fr.deadCap || 0)], ['CAP SPACE', fmtMoney(fr.cfg.cap - pay - (fr.deadCap || 0))], ['CREDITS', String(fr.credits)], ['FANS', Math.round(fr.fans) + '/100'], ['OWNER', Math.round(fr.owner) + '/100']];
      panel(ctx, a.x, y, 170, a.h - 18);
      rows.forEach(([l, v], i) => { drawText(ctx, l, a.x + 8, y + 7 + i * 13, COL.dim, 1); drawText(ctx, v, a.x + 162, y + 7 + i * 13, '#ffffff', 1, 'right'); });
      const top = t.roster.slice().sort((p, q) => q.contract.sal - p.contract.sal);
      drawText(ctx, 'BIGGEST CONTRACTS', a.x + 178, y + 2, COL.gold, 1);
      this.list(ctx, 'contracts', a.x + 176, y + 12, a.w - 176, a.h - 30, top.length, 11, (i, x, ry) => {
        const p = top[i];
        drawText(ctx, `${p.pos.padEnd(3)} ${pname(p)}`, x + 2, ry + 2, '#ffffff', 1);
        drawText(ctx, `${fmtMoney(p.contract.sal)} X ${p.contract.yrs}`, x + a.w - 186, ry + 2, COL.gold, 1, 'right');
      });
    }
  }

  // ---------------------------------------------------------------- LEAGUE
  drawLeague(ctx, a) {
    const fr = this.fr;
    const subs = ['STANDINGS', 'SCHEDULE', 'LEADERS', 'PLAYOFFS', 'HISTORY', 'HALL OF FAME', 'RECORDS'];
    this.sub.LEAGUE = this.tabs(ctx, subs, this.sub.LEAGUE, a.x, a.y, a.w, 13);
    const y = a.y + 17, h = a.h - 17, s = this.sub.LEAGUE;
    if (s === 0) {
      const cw = Math.floor((a.w - 4) / 2);
      [0, 1].forEach((c) => {
        const x = a.x + c * (cw + 4);
        panel(ctx, x, y, cw, h);
        drawText(ctx, CONF[c] + ' CONFERENCE', x + 6, y + 5, COL.gold, 1);
        drawText(ctx, 'W-L     PF  PA', x + cw - 6, y + 5, COL.dim, 1, 'right');
        // rows: a header per division, then its teams; * marks a current playoff spot
        const seeds = playoffSeeds(fr, c);
        const rows = [];
        const divs = [...new Set(standings(fr, c).map((t) => divOf(t)))].sort();
        for (const d of divs) { rows.push({ head: DIVS[d] || 'DIVISION ' + (d + 1) }); for (const t of standings(fr, c, d)) rows.push({ t }); }
        this.list(ctx, 'stand' + c, x + 2, y + 14, cw - 4, h - 16, rows.length, 10, (i, rx, ry, rw) => {
          const r = rows[i];
          if (r.head) { drawText(ctx, r.head, rx + 4, ry + 2, COL.dim, 1); return; }
          const t = r.t, sd = seeds.indexOf(t.id);
          if (t.id === fr.userId) { ctx.fillStyle = '#3d3570'; ctx.fillRect(rx, ry, rw, 10); }
          drawText(ctx, (sd >= 0 ? String(sd + 1) : ' ').padStart(2) + ' ' + teamName(t).slice(0, 13), rx + 4, ry + 2, sd >= 0 ? '#ffffff' : '#c9c5dc', 1);
          drawText(ctx, `${rec(t).padEnd(6)} ${String(t.pf).padStart(3)} ${String(t.pa).padStart(3)}`, rx + rw - 4, ry + 2, '#ffffff', 1, 'right');
        });
      });
    } else if (s === 1) {
      const lw = Math.floor(a.w * 0.5);
      panel(ctx, a.x, y, lw, h);
      drawText(ctx, 'YOUR SCHEDULE', a.x + 6, y + 4, COL.gold, 1);
      const rows = fr.schedule.map((wk, i) => {
        const m = wk.find((x) => x.includes(fr.userId));
        const opp = fr.teams[m[0] === fr.userId ? m[1] : m[0]];
        const r = fr.results[i]?.find((x) => x.h === fr.userId || x.a === fr.userId);
        let res = '';
        if (r) { const us = r.h === fr.userId ? r.hs : r.as, them = r.h === fr.userId ? r.as : r.hs; res = `${us > them ? 'W' : us < them ? 'L' : 'T'} ${us}-${them}`; }
        return { txt: `WK${String(i + 1).padStart(2)} ${m[0] === fr.userId ? 'VS' : '@ '} ${opp.abbr}`, res, cur: i === fr.week && fr.phase === 'season' };
      });
      this.list(ctx, 'sched', a.x + 2, y + 14, lw - 4, h - 16, rows.length, 11, (i, x, ry, w) => {
        const r = rows[i];
        if (r.cur) { ctx.fillStyle = '#3d3570'; ctx.fillRect(x, ry, w - 4, 10); }
        drawText(ctx, r.txt, x + 4, ry + 2, '#ffffff', 1);
        drawText(ctx, r.res, x + w - 8, ry + 2, r.res[0] === 'W' ? COL.green : r.res[0] === 'L' ? COL.red : COL.dim, 1, 'right');
      });
      const rx = a.x + lw + 4, rw = a.w - lw - 4;
      panel(ctx, rx, y, rw, h);
      const wk = fr.phase === 'playoffs' ? null : Math.max(0, fr.week - 1);
      const res = fr.phase === 'playoffs' ? fr.playoff.results : fr.results[wk] || [];
      drawText(ctx, fr.phase === 'playoffs' ? 'PLAYOFF RESULTS' : 'WEEK ' + (wk + 1) + ' SCORES', rx + 6, y + 4, COL.gold, 1);
      this.list(ctx, 'scores', rx + 2, y + 14, rw - 4, h - 16, res.length, 11, (i, x, ry) => {
        const r = res[i], H2 = fr.teams[r.h], A = fr.teams[r.a];
        drawText(ctx, `${A.abbr} ${r.as}  @  ${H2.abbr} ${r.hs}${r.ot ? ' OT' : ''}`, x + 4, ry + 2, r.h === fr.userId || r.a === fr.userId ? COL.gold : '#ffffff', 1);
      });
    } else if (s === 2) {
      const cats = [['py', 'PASS YDS'], ['ptd', 'PASS TD'], ['ry', 'RUSH YDS'], ['rtd', 'RUSH TD'], ['rcy', 'REC YDS'], ['rec', 'CATCHES'], ['tkl', 'TACKLES'], ['sck', 'SACKS'], ['int', 'INTS'], ['fgm', 'FG MADE']];
      const cw = Math.floor(a.w / 5) - 2;
      cats.forEach(([k, l], i) => { if (this.btn(ctx, a.x + (i % 5) * (cw + 2), y + Math.floor(i / 5) * 14, cw, 12, l, { color: i === this.lcat ? COL.gold : COL.panel2 })) this.lcat = i; });
      const ld = leaders(fr, cats[this.lcat][0], 12);
      const yy = y + 31;
      panel(ctx, a.x, yy, a.w, a.y + a.h - yy);
      ld.forEach((o, i) => {
        const ry = yy + 5 + i * 11;
        drawText(ctx, `${String(i + 1).padStart(2)}. ${o.p.pos.padEnd(3)} ${fullName(o.p)}`, a.x + 8, ry, o.t.id === fr.userId ? COL.gold : '#ffffff', 1);
        drawText(ctx, o.t.abbr, a.x + a.w - 70, ry, COL.dim, 1);
        drawText(ctx, String(o.v), a.x + a.w - 8, ry, '#ffffff', 1, 'right');
      });
      if (!ld.length) drawText(ctx, 'NO STATS YET THIS SEASON', a.x + a.w / 2, yy + 30, COL.dim, 1, 'center');
    } else if (s === 3) {
      panel(ctx, a.x, y, a.w, h);
      const P = fr.playoff;
      if (!P) { drawText(ctx, `${fr.cfg.playoffTeams} TEAMS MAKE THE PLAYOFFS: ${Math.floor(fr.cfg.playoffTeams / 2)} PER CONFERENCE, DIVISION WINNERS SEEDED FIRST`, a.x + a.w / 2, y + 30, '#ffffff', 1, 'center'); return; }
      drawText(ctx, P.done ? 'CHAMPION: ' + teamName(fr.teams[P.champion]) : 'NOW: ' + P.roundName, a.x + 8, y + 5, COL.gold, 1);
      [0, 1].forEach((c) => {
        drawText(ctx, CONF[c] + ' SEEDS', a.x + 8 + c * (a.w / 2), y + 17, COL.dim, 1);
        P.seeds[c].forEach((id, i) => {
          const alive = P.alive[c].includes(id) && !P.done;
          drawText(ctx, `${i + 1}. ${teamName(fr.teams[id])}`, a.x + 8 + c * (a.w / 2), y + 27 + i * 9, alive ? '#ffffff' : '#6c6788', 1);
        });
      });
      const ry0 = y + 27 + Math.max(P.seeds[0].length, P.seeds[1].length) * 9 + 4;
      drawText(ctx, 'RESULTS', a.x + 8, ry0, COL.dim, 1);
      const cols = 3, cwid = (a.w - 16) / cols;
      P.results.forEach((r, i) => drawText(ctx, `${fr.teams[r.a].abbr} ${r.as} @ ${fr.teams[r.h].abbr} ${r.hs}${r.ot ? ' OT' : ''}`, a.x + 8 + (i % cols) * cwid, ry0 + 11 + Math.floor(i / cols) * 9, '#ffffff', 1));
    } else if (s === 4) {
      panel(ctx, a.x, y, a.w, h);
      const cr = fr.coachRecord;
      drawText(ctx, `COACH: ${cr.w}-${cr.l}${cr.t ? '-' + cr.t : ''}  PLAYOFFS ${cr.playoffs}  TITLES ${cr.titles}`, a.x + 8, y + 5, COL.gold, 1);
      this.list(ctx, 'hist', a.x + 2, y + 16, a.w - 4, h - 18, fr.history.length, 22, (i, x, ry, w) => {
        const hs = fr.history[i];
        ctx.fillStyle = i % 2 ? '#1d1838' : '#252047'; ctx.fillRect(x, ry, w - 4, 21);
        drawText(ctx, `${hs.year}  CHAMPION ${hs.champ} (BEAT ${hs.runnerUp})`, x + 4, ry + 3, '#ffffff', 1);
        drawText(ctx, `YOU: ${hs.user} ${hs.result}   MVP ${hs.mvp}`.slice(0, Math.floor(w / 6) - 2), x + 4, ry + 12, COL.dim, 1);
      });
      if (!fr.history.length) drawText(ctx, 'COMPLETE A SEASON TO WRITE HISTORY', a.x + a.w / 2, y + 40, COL.dim, 1, 'center');
    } else if (s === 5) {
      panel(ctx, a.x, y, a.w, h);
      this.list(ctx, 'hof', a.x + 2, y + 4, a.w - 4, h - 6, fr.hof.length, 22, (i, x, ry, w) => {
        const p = fr.hof[i];
        ctx.fillStyle = i % 2 ? '#1d1838' : '#252047'; ctx.fillRect(x, ry, w - 4, 21);
        drawText(ctx, `${p.year} ${p.name} ${p.pos} (${p.team})`, x + 4, ry + 3, COL.gold, 1);
        const c = p.career;
        const line = p.pos === 'QB' ? `${c.py || 0} PASS YDS ${c.ptd || 0} TD` : ['RB'].includes(p.pos) ? `${c.ry || 0} RUSH YDS ${c.rtd || 0} TD` : ['WR', 'TE'].includes(p.pos) ? `${c.rcy || 0} REC YDS ${c.rctd || 0} TD` : ['K', 'P'].includes(p.pos) ? `${c.fgm || 0} FG MADE` : `${c.tkl || 0} TKL ${c.sck || 0} SCK ${c.int || 0} INT`;
        drawText(ctx, `${p.years} SEASONS  ${line}  ${p.awards.length} AWARDS`, x + 4, ry + 12, COL.dim, 1);
      });
      if (!fr.hof.length) drawText(ctx, 'NO HALL OF FAMERS YET. GREAT CAREERS GET IN WHEN THEY RETIRE.', a.x + a.w / 2, y + 40, COL.dim, 1, 'center');
    } else {
      panel(ctx, a.x, y, a.w, h);
      drawText(ctx, 'SINGLE-SEASON RECORDS', a.x + 8, y + 5, COL.gold, 1);
      Object.values(fr.records).forEach((r, i) => {
        drawText(ctx, r.label, a.x + 8, y + 19 + i * 12, COL.dim, 1);
        drawText(ctx, `${r.v}  ${r.name} (${r.team} ${r.year})`, a.x + 110, y + 19 + i * 12, '#ffffff', 1);
      });
      if (!Object.keys(fr.records).length) drawText(ctx, 'RECORDS ARE SET AT THE END OF EACH REGULAR SEASON', a.x + a.w / 2, y + 40, COL.dim, 1, 'center');
    }
  }

  // ---------------------------------------------------------------- MOVES
  drawMoves(ctx, a) {
    const subs = ['TRADE', 'FREE AGENTS', 'NEWS'];
    this.sub.MOVES = this.tabs(ctx, subs, this.sub.MOVES, a.x, a.y, a.w, 13);
    const area = { x: a.x, y: a.y + 17, w: a.w, h: a.h - 17 };
    if (this.sub.MOVES === 0) this.drawTrade(ctx, area);
    else if (this.sub.MOVES === 1) this.drawFA(ctx, area);
    else { panel(ctx, area.x, area.y, area.w, area.h); this.newsList(ctx, area.x + 2, area.y + 3, area.w - 4, area.h - 6, 'news'); }
  }

  drawTrade(ctx, a) {
    const fr = this.fr, tr = this.trade, ut = userTeam(fr);
    if (tradeDeadlinePassed(fr)) { panel(ctx, a.x, a.y, a.w, a.h); drawText(ctx, 'THE TRADE DEADLINE HAS PASSED. TRADES REOPEN IN THE OFFSEASON.', a.x + a.w / 2, a.y + 30, COL.dim, 1, 'center'); return; }
    const pt = fr.teams[tr.partner];
    const reset = () => { tr.give.clear(); tr.get.clear(); tr.givePk.clear(); tr.getPk.clear(); tr.verdict = null; };
    if (this.btn(ctx, a.x, a.y, 16, 14, '<', { color: COL.panel2 })) { { const n = fr.teams.length; tr.partner = (tr.partner + n - 1) % n; if (tr.partner === fr.userId) tr.partner = (tr.partner + n - 1) % n; } reset(); }
    drawText(ctx, 'TRADE WITH ' + teamName(pt), a.x + 22, a.y + 4, '#ffffff', 1);
    if (this.btn(ctx, a.x + 22 + textWidth('TRADE WITH ' + teamName(pt)) + 6, a.y, 16, 14, '>', { color: COL.panel2 })) { { const n = fr.teams.length; tr.partner = (tr.partner + 1) % n; if (tr.partner === fr.userId) tr.partner = (tr.partner + 1) % n; } reset(); }
    const cw = Math.floor((a.w - 4) / 2), ly = a.y + 18, lh = a.h - 46;
    const col = (team, sel, selPk, x, key) => {
      const roster = this.sortedRoster(team);
      const picks = fr.picks.filter((p) => p.owner === team.id).sort((p, q) => p.year - q.year || p.round - q.round);
      const items = [...roster.map((p) => ({ p })), ...picks.map((k) => ({ k }))];
      panel(ctx, x, ly - 2, cw, lh + 4);
      const tap = this.list(ctx, key, x + 2, ly, cw - 4, lh, items.length, 11, (i, rx, ry, w) => {
        const it = items[i];
        const on = it.p ? sel.has(it.p.id) : selPk.has(it.k);
        if (on) { ctx.fillStyle = '#4a3d1a'; ctx.fillRect(rx, ry, w - 4, 10); }
        if (it.p) {
          drawText(ctx, `${it.p.pos.padEnd(3)} ${pname(it.p)}`.slice(0, 17), rx + 2, ry + 2, on ? COL.gold : '#ffffff', 1);
          drawText(ctx, `${it.p.ovr} ${it.p.age}Y ${fmtMoney(it.p.contract.sal)}`, rx + w - 6, ry + 2, COL.dim, 1, 'right');
        } else drawText(ctx, 'PICK ' + pickLabel(fr, it.k), rx + 2, ry + 2, on ? COL.gold : '#9fd0ff', 1);
      });
      if (tap >= 0) {
        const it = items[tap];
        if (it.p) { sel.has(it.p.id) ? sel.delete(it.p.id) : sel.add(it.p.id); }
        else { selPk.has(it.k) ? selPk.delete(it.k) : selPk.add(it.k); }
        tr.verdict = null;
      }
    };
    col(ut, tr.give, tr.givePk, a.x, 'tgive');
    col(pt, tr.get, tr.getPk, a.x + cw + 4, 'tget');
    const give = [...tr.give].map((id) => byId(ut, id)).filter(Boolean), get = [...tr.get].map((id) => byId(pt, id)).filter(Boolean);
    const by = a.y + a.h - 24;
    drawText(ctx, `YOU GIVE ${give.length + tr.givePk.size}`, a.x + 4, by + 2, COL.dim, 1);
    drawText(ctx, `YOU GET ${get.length + tr.getPk.size}`, a.x + 4, by + 12, COL.dim, 1);
    if (tr.verdict) drawText(ctx, tr.verdict.msg, a.x + a.w / 2, by + 7, tr.verdict.ok ? COL.green : COL.red, 1, 'center');
    if (tr.verdict?.ok) {
      if (this.btn(ctx, a.x + a.w - 90, by, 90, 22, 'ACCEPT DEAL', { color: COL.green })) { executeTrade(fr, pt.id, give, get, [...tr.givePk], [...tr.getPk]); reset(); this.save(); this.say('TRADE COMPLETE', COL.green); }
    } else if (this.btn(ctx, a.x + a.w - 90, by, 90, 22, 'PROPOSE')) tr.verdict = evaluateTrade(fr, pt.id, give, get, [...tr.givePk], [...tr.getPk]);
  }

  drawFA(ctx, a, offseason = false) {
    const fr = this.fr, ut = userTeam(fr);
    const fas = fr.freeAgents.slice().sort((p, q) => q.ovr - p.ovr);
    const space = fr.cfg.cap - payroll(ut) - (fr.deadCap || 0);
    drawText(ctx, `CAP SPACE ${fmtMoney(space)}   ROSTER ${ut.roster.length}/${ROSTER_MAX}`, a.x + 2, a.y + 2, COL.gold, 1);
    const lw = this.offer ? Math.floor(a.w * 0.58) : a.w;
    const tap = this.list(ctx, 'fa', a.x, a.y + 12, lw, a.h - 12, fas.length, 12, (i, x, y, w) => {
      const p = fas[i];
      ctx.fillStyle = this.offer?.p === p ? '#4a3d1a' : i % 2 ? '#1d1838' : '#252047'; ctx.fillRect(x, y, w - 4, 11);
      drawText(ctx, `${p.pos.padEnd(3)} ${pname(p)}`.slice(0, 18), x + 3, y + 2, '#ffffff', 1);
      drawText(ctx, `${p.age}Y OVR ${p.ovr} ${gradeOf(p.pot)}`, x + 120, y + 2, COL.dim, 1);
      drawText(ctx, 'ASKS ' + fmtMoney(p.ask), x + w - 8, y + 2, COL.gold, 1, 'right');
    });
    if (tap >= 0) { const p = fas[tap]; this.offer = { p, sal: p.ask, yrs: p.age >= 30 ? 1 : 2 }; }
    if (!this.offer || !fr.freeAgents.includes(this.offer.p)) { this.offer = null; return; }
    const o = this.offer, p = o.p, x = a.x + lw + 4, w = a.w - lw - 4;
    panel(ctx, x, a.y + 12, w, a.h - 12);
    drawText(ctx, fullName(p), x + 6, a.y + 18, '#ffffff', 1);
    drawText(ctx, `${ROLE_DESC[p.pos]}  AGE ${p.age}`, x + 6, a.y + 28, COL.dim, 1);
    drawText(ctx, `OVR ${p.ovr}  POT ${gradeOf(p.pot)}`, x + 6, a.y + 38, COL.gold, 1);
    const row = (lbl, val, y, dec, inc) => {
      drawText(ctx, lbl, x + 6, y + 3, COL.dim, 1);
      if (this.btn(ctx, x + 52, y, 16, 13, '-', { color: COL.panel2 })) dec();
      drawText(ctx, val, x + 92, y + 3, '#ffffff', 1, 'center');
      if (this.btn(ctx, x + 116, y, 16, 13, '+', { color: COL.panel2 })) inc();
    };
    row('SALARY', fmtMoney(o.sal), a.y + 52, () => (o.sal = Math.max(0.6, Math.round((o.sal - 0.5) * 10) / 10)), () => (o.sal = Math.round((o.sal + 0.5) * 10) / 10));
    row('YEARS', o.yrs + ' YR', a.y + 68, () => (o.yrs = Math.max(1, o.yrs - 1)), () => (o.yrs = Math.min(5, o.yrs + 1)));
    if (this.btn(ctx, x + 6, a.y + 88, w - 12, 18, 'MAKE OFFER')) {
      const r = offerFA(fr, p, o.sal, o.yrs);
      this.say(r.msg, r.ok ? COL.green : COL.red);
      if (r.ok) { this.offer = null; this.save(); }
    }
    if (this.btn(ctx, x + 6, a.y + 110, w - 12, 14, 'CLOSE', { color: COL.panel2 })) this.offer = null;
    void offseason;
  }

  // ---------------------------------------------------------------- OFFSEASON
  drawOffseason(ctx, a) {
    const fr = this.fr, step = fr.offStep, ut = userTeam(fr);
    // step tracker
    const sw = Math.floor(a.w / OFF_STEPS.length);
    OFF_STEPS.forEach((s, i) => {
      const cur = s === step, done = OFF_STEPS.indexOf(step) > i;
      ctx.fillStyle = cur ? COL.gold : done ? '#3d6b3a' : '#2b2550'; ctx.fillRect(a.x + i * sw, a.y, sw - 2, 4);
    });
    drawText(ctx, OFF_NAMES[step], a.x, a.y + 8, COL.gold, 1);
    const area = { x: a.x, y: a.y + 19, w: a.w, h: a.h - 44 };
    const nextLbl = { review: 'NEXT: PROGRESSION', progress: 'NEXT: RE-SIGN PLAYERS', resign: 'NEXT: THE DRAFT', draft: 'NEXT: FREE AGENCY', fa: 'NEXT: TRAINING CAMP', camp: 'START ' + (fr.year + 1) + ' SEASON' }[step];
    if (step === 'review') {
      panel(ctx, area.x, area.y, area.w, area.h);
      const P = fr.playoff;
      drawText(ctx, `${fr.year} CHAMPION: ${teamName(fr.teams[P.champion])}`, area.x + 8, area.y + 6, COL.gold, 1);
      drawText(ctx, `YOUR SEASON: ${rec(ut)}  ${userPlayoffStatus(fr)}`, area.x + 8, area.y + 18, '#ffffff', 1);
      let y = area.y + 34;
      for (const k of ['mvp', 'opoy', 'dpoy', 'roy']) {
        const aw = fr.awards?.[k];
        if (!aw) continue;
        drawText(ctx, aw.label, area.x + 8, y, COL.dim, 1);
        drawText(ctx, `${aw.name} ${aw.pos} (${aw.team})`, area.x + 160, y, aw.team === ut.abbr ? COL.gold : '#ffffff', 1);
        y += 12;
      }
      const verdict = fr.owner > 70 ? 'THE OWNER IS THRILLED.' : fr.owner > 40 ? 'THE OWNER IS SATISFIED.' : fr.owner > 20 ? 'THE OWNER IS LOSING PATIENCE.' : 'YOUR JOB IS IN DANGER.';
      drawText(ctx, verdict, area.x + 8, y + 8, fr.owner > 40 ? COL.green : COL.red, 1);
    } else if (step === 'progress') {
      const rep = (fr.progressReport || []).slice().sort((p, q) => (q.to - q.from) - (p.to - p.from));
      const lw = Math.floor(area.w * 0.6);
      panel(ctx, area.x, area.y, lw, area.h);
      drawText(ctx, 'PLAYER DEVELOPMENT', area.x + 6, area.y + 4, COL.gold, 1);
      this.list(ctx, 'prog', area.x + 2, area.y + 14, lw - 4, area.h - 16, rep.length, 10, (i, x, y) => {
        const r = rep[i], d = r.to - r.from;
        drawText(ctx, `${r.pos.padEnd(3)} ${r.name}`, x + 4, y + 1, '#ffffff', 1);
        drawText(ctx, `${r.from} > ${r.to} (${d > 0 ? '+' : ''}${d})`, x + lw - 14, y + 1, d > 0 ? COL.green : COL.red, 1, 'right');
      });
      const rx = area.x + lw + 4, rw = area.w - lw - 4;
      panel(ctx, rx, area.y, rw, area.h);
      drawText(ctx, 'RETIRED', rx + 6, area.y + 4, COL.gold, 1);
      (fr.retiredThisYear || []).slice(0, 12).forEach((r, i) => drawText(ctx, `${r.pos} ${r.name}`.slice(0, Math.floor(rw / 6) - 1), rx + 6, area.y + 16 + i * 10, '#ffffff', 1));
      if (!(fr.retiredThisYear || []).length) drawText(ctx, 'NOBODY', rx + 6, area.y + 16, COL.dim, 1);
    } else if (step === 'resign') {
      const rs = fr.resign || [];
      drawText(ctx, `CAP AFTER DECISIONS ${fmtMoney(payrollAfterResign(fr))} / ${fmtMoney(fr.cfg.cap)}`, area.x + area.w, area.y - 11, '#ffffff', 1, 'right');
      panel(ctx, area.x, area.y, area.w, area.h);
      if (!rs.length) drawText(ctx, 'NO CONTRACTS EXPIRE THIS YEAR', area.x + area.w / 2, area.y + 30, COL.dim, 1, 'center');
      const tap = this.list(ctx, 'resign', area.x + 2, area.y + 2, area.w - 4, area.h - 4, rs.length, 16, (i, x, y, w) => {
        const r = rs[i], p = byId(ut, r.id);
        if (!p) return;
        ctx.fillStyle = i % 2 ? '#1d1838' : '#252047'; ctx.fillRect(x, y, w - 4, 15);
        drawText(ctx, `${p.pos.padEnd(3)} ${pname(p)}`, x + 4, y + 4, '#ffffff', 1);
        drawText(ctx, `${p.age}Y OVR ${p.ovr}`, x + 130, y + 4, COL.dim, 1);
        drawText(ctx, `ASKS ${fmtMoney(r.ask)} X ${r.yrs}`, x + 210, y + 4, COL.gold, 1);
        const st = r.decision === 'sign' ? `SIGNED ${r.signedYrs}Y` : 'TAP TO RE-SIGN';
        drawText(ctx, st, x + w - 8, y + 4, r.decision === 'sign' ? COL.green : '#9fd0ff', 1, 'right');
      });
      if (tap >= 0) { const r = rs[tap]; if (r.decision !== 'sign') { const e = resignPlayer(fr, r.id, r.yrs); if (e) this.say(e, COL.red); else this.say('RE-SIGNED', COL.green); } }
      drawText(ctx, 'PLAYERS YOU DO NOT RE-SIGN BECOME FREE AGENTS', area.x + 2, area.y + area.h + 3, COL.dim, 1);
    } else if (step === 'draft') {
      this.drawDraft(ctx, area);
    } else if (step === 'fa') {
      drawText(ctx, `DAY ${Math.min(3, fr.faDay)} OF 3`, area.x + area.w, area.y - 11, '#ffffff', 1, 'right');
      this.drawFA(ctx, { x: area.x, y: area.y, w: area.w, h: area.h - 4 }, true);
      if (fr.faDay <= 3 && this.btn(ctx, area.x, a.y + a.h - 20, 110, 18, 'NEXT DAY', { color: COL.blue })) { faAdvanceDay(fr); this.save(); }
    } else if (step === 'camp') {
      panel(ctx, area.x, area.y, area.w, area.h);
      drawText(ctx, 'ROSTER CHECK BEFORE THE SEASON', area.x + 8, area.y + 5, COL.gold, 1);
      const need = { QB: 2, RB: 2, WR: 5, TE: 2, OL: 5, DL: 5, LB: 4, CB: 4, S: 2, K: 1, P: 1 };
      POSITIONS.forEach((pos, i) => {
        const have = ut.roster.filter((p) => p.pos === pos).length;
        const x = area.x + 8 + (i % 4) * Math.floor(area.w / 4), y = area.y + 20 + Math.floor(i / 4) * 12;
        drawText(ctx, `${pos} ${have}/${need[pos]}`, x, y, have >= need[pos] ? '#ffffff' : COL.red, 1);
      });
      drawText(ctx, `PAYROLL ${fmtMoney(payroll(ut))} / ${fmtMoney(fr.cfg.cap)}   ROSTER ${ut.roster.length}/${ROSTER_MAX}`, area.x + 8, area.y + 62, '#ffffff', 1);
      drawText(ctx, 'SHORT POSITIONS ARE FILLED WITH CHEAP FREE AGENTS WHEN THE SEASON STARTS.', area.x + 8, area.y + 76, COL.dim, 1);
      if (this.btn(ctx, area.x + 8, area.y + 90, 140, 18, 'AUTO-FILL ROSTER', { color: COL.blue })) { fillRoster(fr, ut); this.save(); }
    }
    if (step === 'draft' && fr.draftIdx < fr.draftOrder.length) drawText(ctx, 'NEXT STEP AUTO-PICKS FOR YOU', a.x + a.w - 136, a.y + a.h - 28, COL.dim, 1, 'right');
    if (this.btn(ctx, a.x + a.w - 130, a.y + a.h - 20, 130, 18, nextLbl)) {
      offseasonNext(fr);
      this.scroll = {};
      this.save();
      if (fr.fired) return;
    }
  }

  drawDraft(ctx, a) {
    const fr = this.fr, ut = userTeam(fr);
    const pk = currentPick(fr);
    const lw = Math.floor(a.w * 0.66);
    panel(ctx, a.x, a.y, lw, a.h);
    const mine = pk && pk.owner === fr.userId;
    const head = pk ? `ROUND ${pk.round} PICK ${fr.draftIdx + 1}: ${fr.teams[pk.owner].abbr} ${mine ? '(YOU ARE ON THE CLOCK)' : 'ON THE CLOCK'}` : 'THE DRAFT IS COMPLETE';
    drawText(ctx, head, a.x + 6, a.y + 4, mine ? COL.gold : '#ffffff', 1);
    drawText(ctx, `SCOUTING LVL ${fr.facilities.scouting}`, a.x + lw - 6, a.y + 4, COL.dim, 1, 'right');
    const cls = fr.draftClass;
    const tap = this.list(ctx, 'draft', a.x + 2, a.y + 14, lw - 4, a.h - 36, cls.length, 11, (i, x, y, w) => {
      const p = cls[i];
      ctx.fillStyle = i % 2 ? '#1d1838' : '#252047'; ctx.fillRect(x, y, w - 4, 10);
      drawText(ctx, `${p.pos.padEnd(3)} ${pname(p)}`.slice(0, 18), x + 3, y + 2, '#ffffff', 1);
      drawText(ctx, `${p.age}Y`, x + 118, y + 2, COL.dim, 1);
      drawText(ctx, `OVR ${p.scout.lo}-${p.scout.hi}`, x + 140, y + 2, COL.gold, 1);
      drawText(ctx, 'POT ' + p.scout.pot, x + w - 8, y + 2, '#9fd0ff', 1, 'right');
    });
    if (tap >= 0 && mine) { draftPlayer(fr, pk, cls[tap]); this.save(); }
    else if (tap >= 0) this.say('WAIT FOR YOUR PICK', COL.red);
    const by = a.y + a.h - 20;
    if (pk && !mine && this.btn(ctx, a.x + 4, by, 110, 16, 'SIM TO MY PICK', { color: COL.blue })) { runDraftUntilUser(fr); this.save(); }
    if (pk && mine && this.btn(ctx, a.x + 4, by, 110, 16, 'AUTO PICK', { color: COL.blue })) { autoDraftUser(fr); this.save(); }
    const rx = a.x + lw + 4, rw = a.w - lw - 4;
    panel(ctx, rx, a.y, rw, a.h);
    drawText(ctx, 'RECENT PICKS', rx + 6, a.y + 4, COL.gold, 1);
    fr.draftLog.slice(-14).reverse().forEach((l, i) => drawText(ctx, `${l.n}. ${l.team} ${l.pos} ${l.name}`.slice(0, Math.floor(rw / 6) - 1), rx + 4, a.y + 15 + i * 10, l.user ? COL.gold : '#ffffff', 1));
    void ut;
  }
}

// ------------------------------------------------------------------ player card
export class PlayerScene extends Base {
  constructor(g, hub, p, team) { super(g); this.hub = hub; this.p = p; this.team = team; this.mode = null; }
  draw(ctx) {
    const g = this.g, W = g.W, H = g.H, p = this.p, t = this.team, fr = this.hub.fr;
    drawBackdrop(ctx, g, this.t, [t, t], 0.85);
    if (this.header(ctx, `${ROLE_DESC[p.pos]}  #${p.num}`, true, `${fr.credits} CREDITS`)) { this.hub.save(); return g.setScene(this.hub); }
    // portrait
    panel(ctx, 4, 26, 110, H - 30);
    ctx.fillStyle = shade(t.c1, 0.8); ctx.fillRect(5, 27, 108, 62);
    const spr = getSprite(t, p.skin, 'stand', 1, false, false);
    ctx.drawImage(spr, 38, 30, spr.width * 3, spr.height * 3);
    drawText(ctx, p.first, 59, 94, COL.dim, 1, 'center');
    drawText(ctx, p.last, 59, 104, '#ffffff', 1, 'center');
    drawText(ctx, `OVR ${p.ovr}`, 59, 118, COL.gold, 2, 'center');
    drawText(ctx, `POT ${gradeOf(p.pot)}  AGE ${p.age}`, 59, 136, '#ffffff', 1, 'center');
    drawText(ctx, `${fmtMoney(p.contract.sal)} X ${p.contract.yrs} YR`, 59, 148, COL.dim, 1, 'center');
    drawText(ctx, 'MORALE', 12, 162, COL.dim, 1);
    bar(ctx, 52, 163, Math.round(p.morale / 10), 10, p.morale > 60 ? COL.green : p.morale > 35 ? COL.gold : COL.red, 4);
    if (p.inj > 0) drawText(ctx, `INJURED ${p.inj}W (${p.injName})`, 59, 174, COL.red, 1, 'center');
    // ratings
    const keys = Object.keys(WEIGHTS[p.pos]);
    const others = ATTRS.filter((k) => !keys.includes(k) && (p.r[k] || 0) >= 45).slice(0, 4);
    const rx = 120;
    panel(ctx, rx, 26, 150, H - 30);
    drawText(ctx, 'RATINGS', rx + 6, 31, COL.gold, 1);
    [...keys, ...others].forEach((k, i) => {
      const y = 43 + i * 12, v = p.r[k];
      const key = keys.includes(k);
      drawText(ctx, ATTR_NAMES[k], rx + 6, y, key ? '#ffffff' : COL.dim, 1);
      ctx.fillStyle = '#3a3460'; ctx.fillRect(rx + 76, y + 1, 50, 4);
      ctx.fillStyle = v >= 80 ? COL.green : v >= 65 ? COL.gold : COL.red; ctx.fillRect(rx + 76, y + 1, Math.round(v / 2), 4);
      drawText(ctx, String(v), rx + 144, y, '#ffffff', 1, 'right');
      if (this.mode === 'train' && key) {
        const tp = g.input.tap;
        if (tp && tp.x >= rx && tp.x < rx + 150 && tp.y >= y - 2 && tp.y < y + 9) {
          g.input.tap = null;
          const e = trainPlayer(fr, p, k);
          if (e) this.say(e, COL.red); else { this.say(ATTR_NAMES[k] + ' IMPROVED!', COL.green); this.hub.save(); }
        }
        ctx.fillStyle = COL.gold; ctx.fillRect(rx + 2, y + 2, 2, 2);
      }
    });
    if (this.mode === 'train') drawText(ctx, `TAP A RATING (${trainCost(fr, p)} CR, ${3 - (p.trained || 0)} LEFT)`, rx + 6, H - 14, COL.gold, 1);
    // stats & actions
    const sx = 274, sw = W - sx - 4;
    panel(ctx, sx, 26, sw, H - 30);
    drawText(ctx, 'THIS SEASON', sx + 6, 31, COL.gold, 1);
    this.wrap(ctx, statLine(p, p.stats) || 'NO STATS', sx + 6, 42, sw - 12, '#ffffff');
    drawText(ctx, 'CAREER', sx + 6, 72, COL.gold, 1);
    this.wrap(ctx, (statLine(p, p.career) || 'ROOKIE') + `  ${p.seasons.length} SEASONS`, sx + 6, 83, sw - 12, COL.dim);
    if (p.awards.length) this.wrap(ctx, p.awards.slice(-3).join(', '), sx + 6, 108, sw - 12, COL.gold);
    if (t.id !== fr.userId) return this.drawToast(ctx);
    const bw = sw - 12;
    let y = H - 92;
    if (this.btn(ctx, sx + 6, y, bw, 16, this.mode === 'train' ? 'DONE TRAINING' : 'TRAIN', { color: COL.green })) this.mode = this.mode === 'train' ? null : 'train';
    y += 19;
    const dep = t.depth[p.pos], di = dep.indexOf(p.id);
    if (this.btn(ctx, sx + 6, y, bw, 16, di === 0 ? 'TOP OF DEPTH CHART' : `MOVE UP DEPTH (#${di + 1})`, { color: COL.blue, disabled: di <= 0 })) { [dep[di - 1], dep[di]] = [dep[di], dep[di - 1]]; this.hub.save(); }
    y += 19;
    const canExt = p.contract.yrs <= 1 && fr.phase !== 'offseason';
    const ask = askingSalary(fr, p, t);
    if (this.btn(ctx, sx + 6, y, bw, 16, canExt ? `EXTEND 3Y ${fmtMoney(ask)}` : 'EXTEND (LAST YEAR ONLY)', { color: COL.panel2, disabled: !canExt })) {
      if (payroll(t) - p.contract.sal + ask > fr.cfg.cap) this.say('NOT ENOUGH CAP SPACE', COL.red);
      else if (p.morale < 30) this.say(p.last + ' REFUSES TO TALK', COL.red);
      else { p.contract = { yrs: 4, sal: ask }; this.say('EXTENDED 3 MORE YEARS', COL.green); this.hub.save(); }
    }
    y += 19;
    const armed = this.armed;
    if (this.btn(ctx, sx + 6, y, bw, 16, armed ? `CONFIRM (DEAD CAP ${fmtMoney(p.contract.sal / 2)})` : 'RELEASE', { color: COL.red })) {
      if (!armed) this.armed = true;
      else { const e = releasePlayer(fr, p); if (e) this.say(e, COL.red); else { this.hub.save(); g.setScene(this.hub); } }
    }
    this.drawToast(ctx);
  }
  wrap(ctx, text, x, y, w, col) {
    const max = Math.floor(w / 6);
    const words = text.split(' ');
    let cur = '';
    for (const wd of words) {
      if ((cur + ' ' + wd).trim().length > max) { drawText(ctx, cur, x, y, col, 1); y += 9; cur = wd; } else cur = (cur + ' ' + wd).trim();
    }
    if (cur) drawText(ctx, cur, x, y, col, 1);
  }
}
