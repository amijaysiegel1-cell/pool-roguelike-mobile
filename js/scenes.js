import { drawText, drawOutlined, textWidth } from './font.js';
import { button, panel, bar, hit, fade, COL } from './ui.js';
import { buildField, buildCrowd, getSprite, drawHelmet, PX, FIELD_PH, FIELD_TOP_PAD, FIELD_BOT_PAD, CROWD_H, WX0, FC, PY } from './render.js';
import {
  TEAMS, newFranchise, nextFixture, completeUserGame, simUserGame, standings, userRatings, ovr, shortName, POS_ATTRS, ATTR_NAMES,
  ROSTER_SLOTS, slotPos, trainCost, train, unitCost, upgradeUnit, signFA, faSlot, simRestOfPlayoffs, newSeason,
  saveFranchise, loadFranchise, clearFranchise, saveSettings, makePlayer,
} from './season.js';
import { Match } from './match.js';
import { rnd, pick, clamp } from './util.js';

const teamTitle = (t) => t.city + ' ' + t.name;

// ------------------------------------------------------------------ shared stadium backdrop
class Backdrop {
  constructor(a, b) {
    this.a = a; this.b = b;
    this.field = buildField(a, b);
    this.crowd = [buildCrowd(a, b, 0), buildCrowd(a, b, 1)];
    this.x = 30; this.t = 0;
    this.runners = [];
    this.spawn();
  }
  spawn() {
    const y = rnd(14, 40);
    this.runners = [
      { team: this.a, x: this.x - 4, y, spd: 7.6, ball: true, skin: Math.floor(rnd(0, 5)) },
      { team: this.b, x: this.x - 9, y: y + rnd(-4, 4), spd: 7.4, ball: false, skin: Math.floor(rnd(0, 5)) },
      { team: this.a, x: this.x - 2, y: y + 5, spd: 7.2, ball: false, skin: Math.floor(rnd(0, 5)) },
    ];
  }
  update(dt, W) {
    this.t += dt;
    this.x += dt * 4;
    if (this.x > 100) { this.x = 10; this.spawn(); }
    for (const r of this.runners) r.x += r.spd * dt;
    if (this.runners[0].x > this.x + W / PX + 10) this.spawn();
  }
  draw(ctx, W, H) {
    const ft = H - FIELD_PH - FIELD_BOT_PAD;
    const off = Math.round(-(this.x - WX0) * PX);
    ctx.fillStyle = '#100d20'; ctx.fillRect(0, 0, W, H);
    ctx.drawImage(this.crowd[Math.floor(this.t * 3) % 2], off, ft - FIELD_TOP_PAD - CROWD_H);
    ctx.drawImage(this.field, off, ft - FIELD_TOP_PAD);
    for (const r of this.runners.slice().sort((a, b) => a.y - b.y)) {
      const spr = getSprite(r.team, r.skin, [1, 0, 2, 0][Math.floor(this.t * 10) % 4], 1, r.ball, false);
      ctx.drawImage(spr, Math.round((r.x - this.x) * PX) - 4, Math.round(ft + r.y * PY) - 13);
    }
  }
}

function header(ctx, W, title, sub) {
  ctx.fillStyle = '#0d0a1c'; ctx.fillRect(0, 0, W, 18);
  ctx.fillStyle = COL.gold; ctx.fillRect(0, 18, W, 1);
  drawText(ctx, title, 6, 6, '#ffffff');
  if (sub) drawText(ctx, sub, W - 6, 6, COL.gold, 1, 'right');
}

// ------------------------------------------------------------------ title
export class TitleScene {
  constructor(g) {
    this.g = g;
    const a = pick(TEAMS);
    let b = pick(TEAMS); while (b === a) b = pick(TEAMS);
    this.bd = new Backdrop(a, b);
    this.save = loadFranchise();
    this.t = 0;
  }
  update(dt) { this.t += dt; this.bd.update(dt, this.g.W); }
  draw(ctx) {
    const g = this.g, { W, H } = g;
    this.bd.draw(ctx, W, H);
    fade(ctx, W, H, 0.45, '12,9,28');
    const bob = Math.round(Math.sin(this.t * 2) * 2);
    drawOutlined(ctx, 'PIXEL', W / 2, 22 + bob, '#ffffff', '#15121f', 4);
    drawOutlined(ctx, 'GRIDIRON', W / 2, 54 + bob, COL.gold, '#15121f', 4);
    // stripes under logo
    ctx.fillStyle = COL.red; ctx.fillRect(W / 2 - 96, 88 + bob, 192, 2);
    ctx.fillStyle = COL.gold; ctx.fillRect(W / 2 - 80, 92 + bob, 160, 1);
    const bw = 150, x = W / 2 - bw / 2;
    let y = 104;
    if (this.save) {
      const t = TEAMS[this.save.teamId];
      if (button(g, ctx, x, y, bw, 22, 'CONTINUE\n' + t.name + ' - YEAR ' + this.save.year)) { g.franchise = this.save; g.setScene(new HubScene(g)); return; }
      y += 27;
    }
    if (button(g, ctx, x, y, bw, 20, 'NEW SEASON', { color: this.save ? COL.blue : COL.gold })) { g.setScene(new TeamSelectScene(g)); return; }
    y += 25;
    if (button(g, ctx, x, y, bw / 2 - 2, 20, 'EXHIBITION', { color: COL.blue })) { startExhibition(g); return; }
    if (button(g, ctx, x + bw / 2 + 2, y, bw / 2 - 2, 20, 'SETTINGS', { color: COL.blue })) { g.setScene(new SettingsScene(g, this)); return; }
    drawText(ctx, 'V0.1', W - 4, H - 10, '#ffffff66', 1, 'right');
  }
}

function startExhibition(g) {
  const fr = g.franchise || loadFranchise();
  let team, roster, ol = 5, def = 5;
  if (fr) { team = TEAMS[fr.teamId]; roster = fr.roster; ol = fr.ol; def = fr.def; }
  else {
    team = pick(TEAMS);
    roster = { QB: makePlayer('QB', 6), RB: makePlayer('RB', 6), WR1: makePlayer('WR', 6), WR2: makePlayer('WR', 5.5), WR3: makePlayer('WR', 5), TE: makePlayer('TE', 5), K: makePlayer('K', 6) };
  }
  let opp = pick(TEAMS); while (opp === team) opp = pick(TEAMS);
  const userOff = fr ? userRatings(fr).off : 5.5;
  g.setScene(new Match(g, {
    team, opp, roster, ol, def, userOff, oppOff: rnd(4.5, 6.5), oppDef: rnd(4.5, 6.5), label: 'EXHIBITION',
    onEnd: () => g.setScene(new TitleScene(g)),
  }));
}

// ------------------------------------------------------------------ team select
export class TeamSelectScene {
  constructor(g) { this.g = g; this.sel = 0; this.t = 0; }
  update(dt) { this.t += dt; }
  draw(ctx) {
    const g = this.g, { W, H } = g;
    ctx.fillStyle = COL.bg; ctx.fillRect(0, 0, W, H);
    header(ctx, W, 'CHOOSE YOUR TEAM', 'NEW SEASON');
    const cols = 4, gw = Math.floor((W - 16) / cols), gh = 38;
    TEAMS.forEach((t, i) => {
      const x = 8 + (i % cols) * gw, y = 24 + Math.floor(i / cols) * (gh + 3);
      const sel = i === this.sel;
      panel(ctx, x, y, gw - 4, gh, sel ? '#3a3170' : COL.panel, sel ? COL.gold : COL.edge);
      drawHelmet(ctx, t, x + 4, y + 5, 1);
      drawText(ctx, t.city, x + 26, y + 6, COL.dim);
      drawText(ctx, t.name, x + 26, y + 16, '#ffffff');
      ctx.fillStyle = t.c1; ctx.fillRect(x + 4, y + gh - 8, gw - 12, 3);
      ctx.fillStyle = t.c2; ctx.fillRect(x + 4, y + gh - 5, gw - 12, 1);
      if (hit(g, x, y, gw - 4, gh)) this.sel = i;
    });
    const t = TEAMS[this.sel];
    if (button(g, ctx, W - 136, H - 26, 128, 20, 'START AS ' + t.abbr)) {
      clearFranchise();
      g.franchise = newFranchise(this.sel);
      saveFranchise(g.franchise);
      g.setScene(new HubScene(g));
      return;
    }
    if (button(g, ctx, 8, H - 26, 60, 20, 'BACK', { color: COL.blue })) g.setScene(new TitleScene(g));
  }
}

// ------------------------------------------------------------------ franchise hub
const TABS = ['PLAY', 'ROSTER', 'TEAM', 'STANDINGS', 'SCHEDULE'];
export class HubScene {
  constructor(g, tab = 'PLAY') { this.g = g; this.tab = tab; this.detail = null; this.t = 0; this.msg = null; }
  get fr() { return this.g.franchise; }
  update(dt) { this.t += dt; if (this.msg) { this.msg.t -= dt; if (this.msg.t <= 0) this.msg = null; } }
  flash(text, color = COL.gold) { this.msg = { text, color, t: 1.6 }; }
  draw(ctx) {
    const g = this.g, { W, H } = g, fr = this.fr;
    const me = TEAMS[fr.teamId];
    const rec = fr.league[fr.teamId];
    ctx.fillStyle = COL.bg; ctx.fillRect(0, 0, W, H);
    // header
    ctx.fillStyle = me.c1; ctx.fillRect(0, 0, W, 20);
    ctx.fillStyle = me.c2; ctx.fillRect(0, 20, W, 1);
    ctx.fillStyle = '#000000'; ctx.fillRect(0, 21, W, 1);
    drawHelmet(ctx, me, 4, 4, 1);
    drawText(ctx, teamTitle(me), 26, 7, '#ffffff', 1, 'left', '#00000088');
    drawText(ctx, 'YEAR ' + fr.year + '  ' + rec.w + '-' + rec.l + '   CREDITS ' + fr.credits, W - 6, 7, '#ffffff', 1, 'right', '#00000088');
    // tabs
    const tw = 70;
    TABS.forEach((t, i) => {
      if (button(g, ctx, 4, 27 + i * 23, tw, 19, t, { color: t === this.tab ? COL.gold : '#3a3466', active: t === this.tab })) { this.tab = t; this.detail = null; }
    });
    if (button(g, ctx, 4, H - 22, tw, 18, 'MENU', { color: COL.red })) { saveFranchise(fr); g.setScene(new TitleScene(g)); return; }
    const cx = tw + 10, cw = W - cx - 5, cy = 27, ch = H - cy - 4;
    panel(ctx, cx, cy, cw, ch, COL.panel);
    this['tab' + this.tab](ctx, cx + 6, cy + 5, cw - 12, ch - 10);
    if (this.msg) {
      const w = textWidth(this.msg.text) + 14;
      panel(ctx, W / 2 - w / 2 + 35, H / 2 - 9, w, 17, '#0d0a1c', this.msg.color);
      drawText(ctx, this.msg.text, W / 2 + 35, H / 2 - 4, this.msg.color, 1, 'center');
    }
  }

  tabPLAY(ctx, x, y, w, h) {
    const g = this.g, fr = this.fr;
    const me = TEAMS[fr.teamId];
    if (fr.phase === 'done') {
      const champ = TEAMS[fr.playoff.champion];
      drawText(ctx, 'SEASON ' + fr.year + ' COMPLETE', x + w / 2, y + 4, COL.gold, 1, 'center');
      drawText(ctx, 'CHAMPIONS', x + w / 2, y + 22, COL.dim, 1, 'center');
      drawHelmet(ctx, champ, x + w / 2 - 18, y + 34, 2);
      drawText(ctx, teamTitle(champ), x + w / 2, y + 64, '#ffffff', 1, 'center');
      if (champ === me) drawText(ctx, 'THAT IS YOU! GRIDIRON CUP WINNERS!', x + w / 2, y + 78, COL.gold, 1, 'center');
      if (button(g, ctx, x + w / 2 - 60, y + h - 26, 120, 22, 'START YEAR ' + (fr.year + 1))) {
        const report = newSeason(fr); saveFranchise(fr);
        g.setScene(new ReportScene(g, 'OFFSEASON REPORT', report));
      }
      return;
    }
    const fx = nextFixture(fr);
    if (!fx) {
      drawText(ctx, fr.phase === 'playoffs' ? 'YOU MISSED THE PLAYOFFS' : 'NO GAME SCHEDULED', x + w / 2, y + 30, '#ffffff', 1, 'center');
      if (button(g, ctx, x + w / 2 - 60, y + h - 26, 120, 22, 'SIM PLAYOFFS')) { simRestOfPlayoffs(fr); saveFranchise(fr); }
      return;
    }
    const op = TEAMS[fx.opp];
    const orec = fr.league[fx.opp], mrec = fr.league[fr.teamId];
    drawText(ctx, fx.label + (fx.home ? '  -  HOME' : '  -  AWAY'), x + w / 2, y + 2, COL.gold, 1, 'center');
    const mid = x + w / 2;
    drawHelmet(ctx, me, mid - 78, y + 16, 2);
    drawHelmet(ctx, op, mid + 40, y + 16, 2, -1);
    drawText(ctx, 'VS', mid, y + 26, '#ffffff', 2, 'center');
    drawText(ctx, me.name, mid - 60, y + 44, '#ffffff', 1, 'center');
    drawText(ctx, op.name, mid + 58, y + 44, '#ffffff', 1, 'center');
    drawText(ctx, mrec.w + '-' + mrec.l, mid - 60, y + 54, COL.dim, 1, 'center');
    drawText(ctx, orec.w + '-' + orec.l, mid + 58, y + 54, COL.dim, 1, 'center');
    const ur = userRatings(fr);
    const rows = [['OFFENSE', ur.off, orec.off], ['DEFENSE', ur.def, orec.def]];
    rows.forEach(([lab, a, b], i) => {
      const ry = y + 68 + i * 10;
      drawText(ctx, lab, mid, ry, COL.dim, 1, 'center');
      bar(ctx, mid - 26 - 50, ry + 1, Math.round(a), 10, COL.gold, 4);
      bar(ctx, mid + 27, ry + 1, Math.round(b), 10, COL.red, 4);
    });
    const by = y + h - 24;
    if (button(g, ctx, mid - 104, by, 120, 22, 'PLAY GAME', { scale: 1 })) { this.play(fx); return; }
    if (button(g, ctx, mid + 22, by, 82, 22, 'QUICK SIM', { color: COL.blue })) {
      const r = simUserGame(fr); saveFranchise(fr);
      g.setScene(new ResultScene(g, r, null));
    }
  }

  play(fx) {
    const g = this.g, fr = this.fr;
    const ur = userRatings(fr), op = fr.league[fx.opp];
    g.setScene(new Match(g, {
      team: TEAMS[fr.teamId], opp: TEAMS[fx.opp], roster: fr.roster, ol: fr.ol, def: fr.def,
      userOff: ur.off, oppOff: op.off, oppDef: op.def, label: fx.label,
      onEnd: (sum) => {
        const r = completeUserGame(fr, sum.us, sum.them, sum.stats);
        saveFranchise(fr);
        g.setScene(new ResultScene(g, r, sum.stats));
      },
    }));
  }

  tabROSTER(ctx, x, y, w, h) {
    const g = this.g, fr = this.fr;
    if (this.detail) return this.playerDetail(ctx, x, y, w, h);
    drawText(ctx, 'POS', x, y, COL.dim); drawText(ctx, 'PLAYER', x + 26, y, COL.dim); drawText(ctx, 'AGE', x + w - 70, y, COL.dim); drawText(ctx, 'OVR', x + w - 34, y, COL.dim);
    ROSTER_SLOTS.forEach((slot, i) => {
      const p = fr.roster[slot];
      const ry = y + 11 + i * 17;
      ctx.fillStyle = i % 2 ? '#262047' : '#2c2552'; ctx.fillRect(x - 2, ry - 3, w + 4, 15);
      drawText(ctx, slot, x, ry + 1, COL.gold);
      drawText(ctx, shortName(p), x + 26, ry + 1, '#ffffff');
      drawText(ctx, String(p.age), x + w - 64, ry + 1, '#ffffff');
      drawText(ctx, String(ovr(p)), x + w - 30, ry + 1, ovr(p) >= 70 ? COL.gold : '#ffffff');
      drawText(ctx, '>', x + w - 6, ry + 1, COL.dim);
      if (hit(g, x - 2, ry - 3, w + 4, 15)) this.detail = slot;
    });
    drawText(ctx, 'TAP A PLAYER TO TRAIN', x + w / 2, y + h - 8, COL.dim, 1, 'center');
  }

  playerDetail(ctx, x, y, w, h) {
    const g = this.g, fr = this.fr, slot = this.detail, p = fr.roster[slot];
    drawText(ctx, slot + '  ' + p.first + ' ' + p.last, x, y, '#ffffff');
    drawText(ctx, 'AGE ' + p.age + '  OVR ' + ovr(p), x + w, y, COL.gold, 1, 'right');
    POS_ATTRS[p.pos].forEach((a, i) => {
      const ry = y + 16 + i * 20;
      drawText(ctx, ATTR_NAMES[a], x, ry + 4, COL.dim);
      bar(ctx, x + 62, ry + 5, p.attrs[a], 10, COL.gold, 5);
      const c = trainCost(p, a);
      const maxed = p.attrs[a] >= 10;
      if (button(g, ctx, x + w - 66, ry, 66, 16, maxed ? 'MAX' : '+1 (' + c + ' CR)', { disabled: maxed || fr.credits < c, color: COL.green })) {
        if (train(fr, slot, a)) { saveFranchise(fr); this.flash(ATTR_NAMES[a] + ' UP!'); }
      }
    });
    const s = p.season;
    let line = '';
    if (p.pos === 'QB') line = s.comp + '/' + s.att + '  ' + s.passYds + ' YDS  ' + s.passTD + ' TD  ' + s.int + ' INT';
    else if (p.pos === 'K') line = 'FIELD GOALS ' + s.fgm + '/' + s.fga;
    else line = s.rec + ' REC  ' + s.recYds + ' YDS  ' + s.rushYds + ' RUSH  ' + (s.recTD + s.rushTD) + ' TD';
    drawText(ctx, 'SEASON: ' + line, x, y + h - 28, '#ffffff');
    if (button(g, ctx, x, y + h - 18, 50, 16, 'BACK', { color: COL.blue })) this.detail = null;
  }

  tabTEAM(ctx, x, y, w, h) {
    const g = this.g, fr = this.fr;
    drawText(ctx, 'UNITS', x, y, COL.gold);
    [['ol', 'OFFENSIVE LINE'], ['def', 'DEFENSE']].forEach(([k, lab], i) => {
      const ry = y + 12 + i * 19;
      drawText(ctx, lab, x, ry + 4, '#ffffff');
      bar(ctx, x + 92, ry + 5, fr[k], 10, COL.gold, 4);
      const c = unitCost(fr[k]);
      if (button(g, ctx, x + w - 66, ry, 66, 16, fr[k] >= 10 ? 'MAX' : '+1 (' + c + ' CR)', { disabled: fr[k] >= 10 || fr.credits < c, color: COL.green })) {
        if (upgradeUnit(fr, k)) { saveFranchise(fr); this.flash(lab + ' UPGRADED'); }
      }
    });
    drawText(ctx, 'FREE AGENTS', x, y + 56, COL.gold);
    drawText(ctx, 'NEW LIST AFTER EVERY GAME', x + w, y + 56, COL.dim, 1, 'right');
    fr.fa.forEach((p, i) => {
      const ry = y + 67 + i * 19;
      const slot = faSlot(fr, p);
      const cur = fr.roster[slot];
      ctx.fillStyle = i % 2 ? '#262047' : '#2c2552'; ctx.fillRect(x - 2, ry - 2, w + 4, 18);
      drawText(ctx, p.pos, x, ry + 4, COL.gold);
      drawText(ctx, shortName(p) + ' (' + p.age + ')', x + 20, ry + 4, '#ffffff');
      const delta = ovr(p) - ovr(cur);
      drawText(ctx, 'OVR ' + ovr(p), x + w - 118, ry + 4, '#ffffff');
      drawText(ctx, (delta >= 0 ? '+' : '') + delta, x + w - 76, ry + 4, delta > 0 ? '#7cf28a' : '#ff6b5e');
      if (button(g, ctx, x + w - 52, ry, 52, 15, 'SIGN ' + p.cost, { disabled: fr.credits < p.cost, color: COL.green })) {
        if (signFA(fr, i)) { saveFranchise(fr); this.flash('SIGNED! REPLACES ' + shortName(cur)); }
      }
    });
    if (!fr.fa.length) drawText(ctx, 'NO FREE AGENTS RIGHT NOW', x, y + 72, COL.dim);
  }

  tabSTANDINGS(ctx, x, y, w, h) {
    const fr = this.fr;
    const list = standings(fr);
    drawText(ctx, '#', x, y, COL.dim); drawText(ctx, 'TEAM', x + 14, y, COL.dim);
    drawText(ctx, 'W-L', x + w - 74, y, COL.dim, 1, 'right'); drawText(ctx, 'PF', x + w - 38, y, COL.dim, 1, 'right'); drawText(ctx, 'PA', x + w, y, COL.dim, 1, 'right');
    const rh = Math.min(13, Math.floor((h - 12) / 12));
    list.forEach((t, i) => {
      const ry = y + 10 + i * rh;
      const me = t.id === fr.teamId;
      if (me) { ctx.fillStyle = '#3a3170'; ctx.fillRect(x - 2, ry - 2, w + 4, rh); }
      if (i === 4) { ctx.fillStyle = COL.gold; ctx.fillRect(x - 2, ry - 2, w + 4, 1); }
      const tm = TEAMS[t.id];
      ctx.fillStyle = tm.c1; ctx.fillRect(x + 12, ry - 1, 3, 9);
      drawText(ctx, String(i + 1), x, ry, '#ffffff');
      drawText(ctx, teamTitle(tm), x + 19, ry, me ? COL.gold : '#ffffff');
      drawText(ctx, t.w + '-' + t.l, x + w - 74, ry, '#ffffff', 1, 'right');
      drawText(ctx, String(t.pf), x + w - 38, ry, COL.dim, 1, 'right');
      drawText(ctx, String(t.pa), x + w, ry, COL.dim, 1, 'right');
    });
  }

  tabSCHEDULE(ctx, x, y, w, h) {
    const fr = this.fr;
    const rows = [];
    fr.schedule.forEach((games, wk) => {
      const gm = games.find((q) => q.h === fr.teamId || q.a === fr.teamId);
      const home = gm.h === fr.teamId, opp = home ? gm.a : gm.h;
      let res = '';
      if (gm.hs !== null) { const us = home ? gm.hs : gm.as, th = home ? gm.as : gm.hs; res = (us > th ? 'W ' : 'L ') + us + '-' + th; }
      rows.push(['WK' + (wk + 1), (home ? 'VS ' : 'AT ') + TEAMS[opp].name, res, wk === fr.week && fr.phase === 'season']);
    });
    if (fr.playoff) {
      fr.playoff.rounds.forEach((r, ri) => r.forEach((gm) => {
        if (gm.h !== fr.teamId && gm.a !== fr.teamId) return;
        const home = gm.h === fr.teamId, opp = home ? gm.a : gm.h;
        let res = '';
        if (gm.hs !== null) { const us = home ? gm.hs : gm.as, th = home ? gm.as : gm.hs; res = (us > th ? 'W ' : 'L ') + us + '-' + th; }
        rows.push([ri ? 'FINAL' : 'SEMI', 'VS ' + TEAMS[opp].name, res, gm.hs === null]);
      }));
    }
    const rh = Math.min(13, Math.floor(h / Math.max(11, rows.length)));
    rows.forEach(([a, b, c, cur], i) => {
      const ry = y + i * rh;
      if (cur) { ctx.fillStyle = '#3a3170'; ctx.fillRect(x - 2, ry - 2, w + 4, rh); }
      drawText(ctx, a, x, ry, COL.dim);
      drawText(ctx, b, x + 36, ry, '#ffffff');
      drawText(ctx, c, x + w, ry, c[0] === 'W' ? '#7cf28a' : '#ff6b5e', 1, 'right');
    });
  }
}

// ------------------------------------------------------------------ post game result
export class ResultScene {
  constructor(g, r, stats) { this.g = g; this.r = r; this.stats = stats; this.t = 0; }
  update(dt) { this.t += dt; }
  draw(ctx) {
    const g = this.g, { W, H } = g, r = this.r, fr = g.franchise;
    const me = TEAMS[fr.teamId], op = TEAMS[r.opp];
    ctx.fillStyle = COL.bg; ctx.fillRect(0, 0, W, H);
    header(ctx, W, r.label + ' RESULT', 'YEAR ' + fr.year);
    drawText(ctx, r.win ? 'VICTORY' : 'DEFEAT', W / 2, 28, r.win ? COL.gold : COL.red, 3, 'center');
    drawHelmet(ctx, me, W / 2 - 110, 56, 2);
    drawHelmet(ctx, op, W / 2 + 74, 56, 2, -1);
    drawText(ctx, r.us + ' - ' + r.them, W / 2, 62, '#ffffff', 3, 'center');
    let y = 96;
    if (this.stats) {
      const ps = Object.values(this.stats.players).filter((p) => p.pos !== 'K');
      const qb = ps.find((p) => p.pos === 'QB');
      if (qb) { drawText(ctx, 'QB ' + qb.name + '  ' + qb.comp + '/' + qb.att + '  ' + qb.passYds + ' YDS  ' + qb.passTD + ' TD  ' + qb.int + ' INT', W / 2, y, '#ffffff', 1, 'center'); y += 10; }
      const top = ps.filter((p) => p.pos !== 'QB' || p.rushYds).sort((a, b) => (b.recYds + b.rushYds) - (a.recYds + a.rushYds)).slice(0, 3);
      for (const p of top) {
        const yd = p.recYds + p.rushYds, td = (p.recTD || 0) + (p.rushTD || 0);
        if (!yd && !td) continue;
        drawText(ctx, p.pos + ' ' + p.name + '  ' + (p.rec ? p.rec + ' REC ' : '') + yd + ' YDS' + (td ? '  ' + td + ' TD' : ''), W / 2, y, COL.dim, 1, 'center'); y += 10;
      }
    } else { drawText(ctx, 'QUICK SIMULATED', W / 2, y, COL.dim, 1, 'center'); y += 10; }
    drawText(ctx, '+' + r.credits + ' COACHING CREDITS', W / 2, Math.max(y + 6, 132), COL.gold, 1, 'center');
    if (fr.phase === 'playoffs' && fr.playoff.round === 1 && r.win) drawText(ctx, 'ON TO THE GRIDIRON CUP!', W / 2, Math.max(y + 18, 144), '#7cf28a', 1, 'center');
    if (fr.phase === 'done' && fr.playoff.champion === fr.teamId) drawText(ctx, 'GRIDIRON CUP CHAMPIONS!', W / 2, Math.max(y + 18, 144), '#7cf28a', 1, 'center');
    if (fr.playoff && r.label.startsWith('WEEK') && !fr.playoff.seeds.includes(fr.teamId)) drawText(ctx, 'MISSED THE PLAYOFFS', W / 2, Math.max(y + 18, 144), COL.red, 1, 'center');
    if (button(g, ctx, W / 2 - 55, H - 30, 110, 22, 'CONTINUE')) g.setScene(new HubScene(g));
  }
}

// ------------------------------------------------------------------ offseason report
export class ReportScene {
  constructor(g, title, lines) { this.g = g; this.title = title; this.lines = lines; }
  update() {}
  draw(ctx) {
    const g = this.g, { W, H } = g;
    ctx.fillStyle = COL.bg; ctx.fillRect(0, 0, W, H);
    header(ctx, W, this.title, 'YEAR ' + g.franchise.year);
    const lines = this.lines.length ? this.lines : ['A QUIET OFFSEASON. NO CHANGES.'];
    lines.slice(0, 14).forEach((l, i) => drawText(ctx, l, 12, 28 + i * 11, i % 2 ? COL.dim : '#ffffff'));
    if (button(g, ctx, W / 2 - 55, H - 28, 110, 22, 'CONTINUE')) g.setScene(new HubScene(g));
  }
}

// ------------------------------------------------------------------ settings
export class SettingsScene {
  constructor(g, back) { this.g = g; this.back = back; this.confirm = false; }
  update() {}
  draw(ctx) {
    const g = this.g, { W, H } = g, s = g.settings;
    ctx.fillStyle = COL.bg; ctx.fillRect(0, 0, W, H);
    header(ctx, W, 'SETTINGS');
    const x = W / 2 - 110, bw = 220;
    let y = 30;
    if (button(g, ctx, x, y, bw, 20, 'SOUND: ' + (s.sound ? 'ON' : 'OFF'), { color: COL.blue })) g.toggleSound();
    y += 25;
    const diffs = ['rookie', 'pro', 'legend'];
    if (button(g, ctx, x, y, bw, 20, 'DIFFICULTY: ' + s.difficulty.toUpperCase(), { color: COL.blue })) { s.difficulty = diffs[(diffs.indexOf(s.difficulty) + 1) % 3]; saveSettings(s); }
    y += 25;
    const ql = [180, 240, 360];
    if (button(g, ctx, x, y, bw, 20, 'QUARTER LENGTH: ' + s.qlen / 60 + ' MIN', { color: COL.blue })) { s.qlen = ql[(ql.indexOf(s.qlen) + 1) % 3] || 240; saveSettings(s); }
    y += 25;
    if (button(g, ctx, x, y, bw, 20, 'CONTROL HINTS: ' + (s.hints ? 'ON' : 'OFF'), { color: COL.blue })) { s.hints = !s.hints; saveSettings(s); }
    y += 25;
    if (button(g, ctx, x, y, bw, 20, this.confirm ? 'TAP AGAIN TO DELETE SAVE' : 'DELETE SAVED SEASON', { color: COL.red })) {
      if (this.confirm) { clearFranchise(); g.franchise = null; this.confirm = false; this.back = new TitleScene(g); }
      else this.confirm = true;
    }
    if (button(g, ctx, W / 2 - 40, H - 28, 80, 20, 'BACK')) g.setScene(this.back instanceof TitleScene ? new TitleScene(g) : this.back);
  }
}
