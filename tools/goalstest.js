// Goals, achievements, trophy cabinet, hall of fame: node tools/goalstest.js outdir (server on :8765)
// Board objectives on HQ and in the season review (pass/fail + payout), achievement
// unlocks with the banner queue, the trophy cabinet, the hall of fame after "become a
// legend" and after abandoning a career, backup of the hall, and an old save.
const { chromium } = require('playwright');
const F = require('./flow');
(async () => {
  const out = process.argv[2] || '.';
  const b = await chromium.launch();
  const { p, errors } = await F.newPhone(b, { locale: 'de-DE' });
  const fail = (m) => { errors.push('FAIL ' + m); console.log('FAIL ' + m); };
  const shot = (n) => p.screenshot({ path: out + '/' + n + '.png', fullPage: true });
  const overflow = async (what) => { if (await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1 || document.getElementById('screen').scrollWidth > document.getElementById('screen').clientWidth + 1)) fail('horizontal overflow: ' + what); };
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(800);

  // Title without any hall of fame yet: no button.
  if (await p.$('[data-act=goHall]')) fail('hall button on a fresh install');
  await p.click('[data-act=goNew]'); await p.click('[data-act=startCareer]'); await p.waitForTimeout(300);

  // ---------- 1. Objectives card on HQ ----------
  if (await p.$('[data-act=goalsToggle]')) await p.click('[data-act=goalsToggle]');   // compact HQ: objectives are collapsed
  const hq = await p.evaluate(() => {
    const s = RCM.Game.state;
    return { goals: s.goals, ach: s.ach, cr: s.cr, rows: document.querySelectorAll('.goals-card .goals li').length, head: (document.querySelector('.goals-card h3') || {}).textContent };
  });
  console.log('objectives:', JSON.stringify(hq.goals.list), 'rows', hq.rows, hq.head);
  if (!hq.goals || hq.goals.no !== 1 || hq.goals.list.length < 2 || hq.goals.list[0].k !== 'pos') fail('no objectives in a new career');
  if (hq.rows !== hq.goals.list.length) fail('objective rows on HQ');
  if (!/VORSTANDSZIELE/.test(hq.head)) fail('objectives card title not German: ' + hq.head);
  await shot('g1-hq-goals'); await overflow('hq');

  // ---------- 2. Headless races ----------
  const runRaces = (n) => p.evaluate((n) => {
    const G = RCM.Game; let done = 0;
    for (let i = 0; i < n; i++) {
      const S = G.state;
      if (S.raceIdx >= S.calendar.length) break;
      const ev = S.calendar[S.raceIdx], seed = (Math.random() * 1e9) | 0, w = G.rollWeather(ev, seed);
      const bld = G.buildEntries({ wetStart: w.type === 'wet' }, seed);
      const grid = RCM.Sim.gridOrder(bld.entries, bld.track, S.classIdx, seed);
      const race = RCM.Sim.create({ classIdx: S.classIdx, track: bld.track, laps: G.raceLaps(ev), raceSeconds: G.raceSeconds(ev), elimination: ev.special === 'elimination', entries: grid, seed: seed, weather: w, night: !!ev.night });
      let steps = 0; while (!race.done && steps < 60 * 400) { race.step(1 / 60); steps++; }
      G.applyResult(race.results(), race); done++;
    }
    return done;
  }, n);
  const ran = await runRaces(3);
  const afterRaces = await p.evaluate(() => ({ ach: Object.keys(RCM.Game.state.ach), races: RCM.Game.state.stats.races, wins: RCM.Game.state.stats.wins, q: 0 }));
  console.log('after', ran, 'races: achievements', JSON.stringify(afterRaces.ach), 'wins', afterRaces.wins);

  // ---------- 3. Purchases / time trial unlock achievements; banners queue ----------
  const before = await p.evaluate(() => Object.keys(RCM.Game.state.ach));
  const buys = await p.evaluate(() => {
    const G = RCM.Game, S = G.state, D = RCM.D;
    G.ttSubmit(50, null);                                   // lap record
    S.fac.rnd = D.FACILITY_MAX - 1; S.money = 5e6;
    const e1 = G.buyFacility('rnd');                        // max facility + millionaire
    S.sponsors = []; S.cr.sp = 9;
    const o = S.sponsorOffers[0], e2 = G.signSponsor(o.id); // 10th sponsor deal
    return { e1, e2, ach: Object.keys(S.ach) };
  });
  console.log('after buys:', JSON.stringify(buys));
  for (const id of ['ttRecord', 'facMax', 'millionaire', 'sponsor10']) if (!buys.ach.includes(id)) fail('achievement not unlocked: ' + id);
  await p.evaluate(() => { RCM.Game.state.money = 900; RCM.UI.show('hq'); });
  await p.waitForSelector('.ach-banner.show', { timeout: 3000 }).catch(() => fail('no achievement banner on HQ'));
  const ban1 = await p.evaluate(() => (document.querySelector('.ach-banner') || {}).textContent || '');
  console.log('banner:', ban1.replace(/\s+/g, ' ').slice(0, 120));
  if (!/ERFOLG FREIGESCHALTET/.test(ban1)) fail('banner text not German: ' + ban1);
  await shot('g2-banner');
  // The queue shows them one after another, never two at once.
  const seen = new Set();
  const t0 = Date.now();
  while (Date.now() - t0 < 14000) {
    const n = await p.evaluate(() => { const e = document.querySelectorAll('.ach-banner'); const v = document.querySelector('.ach-banner.show'); return { count: e.length, txt: v ? v.querySelector('b').textContent : '' }; });
    if (n.count > 1) fail('more than one banner element');
    if (n.txt) seen.add(n.txt);
    await p.waitForTimeout(200);
  }
  console.log('banners seen one after another:', [...seen].join(' | '));
  if (seen.size < 3) fail('expected the queued banners one by one, saw ' + seen.size);

  // ---------- 4. Achievement on the results screen after a real race ----------
  await p.evaluate(() => { RCM.Game.state.stats.races += 6; RCM.Game.state.money = Math.max(RCM.Game.state.money, 900); RCM.UI.show('hq'); });
  await p.waitForTimeout(300);
  await F.startRace(p);
  await F.finishRace(p);
  await p.waitForSelector('.ach-banner.show', { timeout: 4000 }).catch(() => fail('no achievement banner on the results screen'));
  const ban2 = await p.evaluate(() => ({ t: (document.querySelector('.ach-banner') || {}).textContent || '', scr: document.getElementById('screen').className, hasAch: !!RCM.Game.state.ach.races10 }));
  console.log('results banner:', ban2.t.replace(/\s+/g, ' ').slice(0, 100), '|', ban2.scr);
  if (!ban2.hasAch || !/Stammgast/.test(ban2.t) || !/results/.test(ban2.scr)) fail('Regular achievement on the results screen');
  await shot('g3-results-banner');
  await p.waitForTimeout(600); await shot('g3-results-banner');
  await p.addStyleTag({ content: '.ach-banner { visibility: hidden !important; }' }); // keep the later screenshots clear
  await p.click('[data-act=afterResults]'); await p.waitForTimeout(300);
  await p.evaluate(() => { const m = document.getElementById('modal'); m.classList.remove('open'); m.innerHTML = ''; });

  // ---------- 5. Race achievements through the central check ----------
  const syn = await p.evaluate(() => {
    const S = RCM.Game.state, G = RCM.Goals;
    const row = (pos, o) => ({ rr: Object.assign({ pos: pos, grid: 10, dnf: null, overtakes: 0, fastest: false }, o || {}), manual: false, sling: 0, pp: 0 });
    const res = new Array(12).fill(0);
    const a = G.check({ type: 'race', res: res, rows: [row(1, { grid: 11, fastest: true, overtakes: 9 }), row(2)], weather: 'wet', sc: 2, special: null });
    const b = G.check({ type: 'race', res: res, rows: [Object.assign(row(1), { manual: true, sling: 6, pp: 1 }), row(5)], weather: 'dry', sc: 0, special: null });
    S.cr.pp = 10; const c = G.check({ type: 'state' });
    return { a: a, b: b, c: c };
  });
  console.log('synthetic race checks:', JSON.stringify(syn));
  const need = ['back', 'wetWin', 'oneTwo', 'doublePodium', 'fastest', 'overtakes', 'safety', 'sling', 'driveWin', 'pitPerfect', 'pitTen'];
  const got = syn.a.concat(syn.b, syn.c);
  need.forEach((id) => { if (!got.includes(id)) fail('race achievement missing: ' + id); });
  const total = await p.evaluate(() => Object.keys(RCM.Game.state.ach).length);
  console.log('achievements unlocked so far:', total);
  if (total < 5) fail('fewer than 5 achievements');
  await p.evaluate(() => { RCM.UI.show('hq'); });
  await p.waitForTimeout(500);
  await p.evaluate(() => { RCM.Goals.takeNew(); });

  // ---------- 6. Season end: objectives pass/fail and payout ----------
  await runRaces(20);
  await p.evaluate(() => {
    const S = RCM.Game.state;
    S.standings.teams.player = { name: S.team.name, pts: 9999, wins: 99 };           // force the title
    S.trophies = S.trophies || [];
    S.trophies.push({ id: 'night', pos: 1, year: S.year, classIdx: 0, driver: 'A. Test' }, { id: 'rain', pos: 2, year: S.year, classIdx: 0, driver: 'A. Test' }, { id: 'endurance', pos: 3, year: S.year, classIdx: 0, driver: 'A. Test' });
    RCM.UI.show('hq');
  });
  await p.waitForTimeout(300);
  const pend = await p.evaluate(() => RCM.Game.state.pending);
  if (!pend || pend.type !== 'seasonEnd') fail('season not complete: ' + JSON.stringify(pend));
  await p.click('[data-act=seasonEnd]'); await p.waitForTimeout(300);
  const se = await p.evaluate(() => {
    const sum = RCM.Game.seasonSummary();
    return { rows: [...document.querySelectorAll('.se-goals .gl-row')].map((r) => ({ ok: r.classList.contains('ok'), t: r.textContent.trim() })), goals: sum.goals.map((e) => ({ k: e.k, ok: e.ok, m: e.reward.money })), bonus: sum.bonus, nem: sum.nemesis && sum.nemesis.won ? sum.nemesis.bonus : 0, foot: (document.querySelector('.se-goals > div:last-child') || {}).textContent, money: RCM.Game.state.money, rep: RCM.Game.state.rep, rp: RCM.Game.state.rd.rp, achBefore: Object.keys(RCM.Game.state.ach) };
  });
  console.log('season review objectives:', JSON.stringify(se.rows), '|', se.foot);
  if (se.rows.length !== se.goals.length || !se.rows.length) fail('season review objective rows');
  se.rows.forEach((r, i) => { if (r.ok !== se.goals[i].ok) fail('pass/fail mark mismatch on row ' + i); });
  await p.evaluate(() => { document.querySelector('.modal-box').scrollTop = 0; });
  await shot('g4-season-review'); await overflow('season review');
  const metMoney = se.goals.reduce((a, g) => a + (g.ok ? g.m : 0), 0);
  await p.click('[data-act=nextSeason][data-choice=stay]'); await p.waitForTimeout(400);
  const aft = await p.evaluate((achBefore) => {
    const S = RCM.Game.state, G = RCM.Goals;
    const nw = Object.keys(S.ach).filter((k) => achBefore.indexOf(k) < 0);
    return { money: S.money, hist: S.history[S.history.length - 1], newAch: nw, achMoney: nw.reduce((a, id) => a + G.rewardOfAch(G.achDef(id)).money, 0), goals: S.goals, seasonNo: S.seasonNo, rp: S.rd.rp };
  }, se.achBefore);
  const expect = se.money + se.bonus + se.nem + metMoney + aft.achMoney;
  console.log('payout: money', se.money, '->', aft.money, 'expected', expect, '(goals', metMoney, ', prize', se.bonus, ', ach', aft.achMoney + ')', 'history goals', JSON.stringify(aft.hist.goals), 'new ach', aft.newAch.join(','));
  if (Math.abs(aft.money - expect) > 1) fail('season payout mismatch');
  if (!aft.hist.goals || aft.hist.goals.total !== se.goals.length || aft.hist.goals.met !== se.goals.filter((g) => g.ok).length) fail('history goals record');
  if (aft.goals.no !== aft.seasonNo || !aft.goals.list.length) fail('no objectives for the new season');
  if (aft.hist.teamPos !== 1) fail('title not recorded');
  const rewardsOk = await p.evaluate(() => { const S = RCM.Game.state; return S.stats.titles; });
  if (rewardsOk < 1) fail('title count');

  // ---------- 7. Trophy cabinet ----------
  await p.evaluate(() => { RCM.UI.show('season'); });
  await p.click('[data-act=sub][data-s=season][data-k=cabinet]'); await p.waitForTimeout(300);
  await p.click('[data-act=cabToggle][data-k=ach]'); await p.click('[data-act=cabToggle][data-k=hof]');   // collapsible sections
  const cab = await p.evaluate(() => {
    const s = RCM.Game.state;
    const q = (x) => document.querySelectorAll(x).length;
    return { shelves: q('.vitrine .cab-row'), champs: q('.vitrine .tro img.trophy'), special: q('.vitrine .sp-cup'), medals: q('.vitrine .sp-cup .medal'), cells: q('.ach-grid .ach'), got: q('.ach-grid .ach.got'), locked: q('.ach-grid .ach.lock'), hidden: [...document.querySelectorAll('.ach-grid .ach.lock .an')].filter((e) => e.textContent === '???').length, ttRows: q('.cab-tt .tt-rec'), hof: !!document.querySelector('.hof'), total: RCM.Goals.ACH.length, ach: Object.keys(s.ach).length, tabs: [...document.querySelectorAll('.subtabs button')].map((x) => x.textContent) };
  });
  console.log('cabinet:', JSON.stringify(cab));
  if (!cab.champs) fail('cabinet: no championship trophy');
  if (cab.special < 3 || cab.medals < 3) fail('cabinet: special event trophies');
  if (cab.cells !== cab.total || cab.got !== cab.ach) fail('cabinet: achievement grid');
  if (!cab.hidden) fail('cabinet: hidden achievements should show ???');
  if (!cab.ttRows) fail('cabinet: time trial record row');
  if (!cab.hof) fail('cabinet: hall of fame card');
  await p.screenshot({ path: out + '/g5-cabinet-top.png' });
  await overflow('cabinet');
  await p.evaluate(() => document.querySelector('.ach-grid').scrollIntoView());
  await p.screenshot({ path: out + '/g5-cabinet-achievements.png' });
  await p.evaluate(() => document.querySelector('.hof').scrollIntoView());
  await p.screenshot({ path: out + '/g5-cabinet-hall.png' });
  await p.click('.ach.got'); await p.waitForTimeout(200);
  await shot('g6-ach-detail');
  await p.evaluate(() => { const m = document.getElementById('modal'); m.classList.remove('open'); m.innerHTML = ''; });
  await p.click('[data-act=tab][data-tab=hq]'); await p.waitForTimeout(200);
  await p.evaluate(() => document.querySelector('.goals-card').scrollIntoView());
  await p.screenshot({ path: out + '/g7-hq-season2.png' });

  // ---------- 8. Become a legend -> hall of fame ----------
  const teamName = await p.evaluate(() => RCM.Game.state.team.name);
  await p.evaluate(() => {
    const G = RCM.Game; G.debugJump(RCM.D.CLASSES.length - 1);
    const S = G.state; S.calendar.forEach((e) => { e.done = true; e.result = []; });
    S.raceIdx = S.calendar.length; S.pending = { type: 'seasonEnd' };
    S.standings.teams.player = { name: S.team.name, pts: 9999, wins: 99 };
    S.stats.wins = 14; S.stats.races = 80; S.cr.dw['x'] = { n: 'T. Star', w: 9 };
    RCM.UI.show('hq');
  });
  await p.click('[data-act=seasonEnd]'); await p.waitForTimeout(300);
  await p.click('[data-act=legend]'); await p.waitForTimeout(200);
  await p.click('[data-act=askYes]'); await p.waitForTimeout(500);
  const leg = await p.evaluate(() => ({ screen: document.getElementById('screen').className, legacy: RCM.Game.loadLegacy(), banner: !!document.querySelector('.ach-banner.show') }));
  console.log('after legend:', leg.screen, 'careers', leg.legacy.hall && leg.legacy.hall.careers.length, JSON.stringify(leg.legacy.hall && leg.legacy.hall.careers[0]));
  const hc = leg.legacy.hall && leg.legacy.hall.careers[0];
  if (!hc || hc.team !== teamName || !hc.legend || hc.cls !== 16 || hc.titles < 2 || hc.seasons < 2 || !hc.best || hc.best.wins !== 9) fail('hall of fame entry after become a legend');
  if (!leg.legacy.hall.ach.legend) fail('legend achievement not counted all-time');
  await p.waitForTimeout(500);
  await p.click('[data-act=goTitle]'); await p.waitForTimeout(400);
  if (!(await p.$('[data-act=goHall]'))) fail('hall of fame button missing on the title screen');
  await shot('g8-title');
  await p.click('[data-act=goHall]'); await p.waitForTimeout(300);
  const hall = await p.evaluate(() => ({ txt: document.getElementById('screen').innerText, rows: document.querySelectorAll('.hof-row').length }));
  console.log('hall screen rows', hall.rows, hall.txt.replace(/\s+/g, ' ').slice(0, 260));
  if (hall.rows !== 1 || hall.txt.indexOf(teamName) < 0 || !/LEGENDE/.test(hall.txt) || !/RUHMESHALLE/.test(hall.txt) || !/T\. Star/.test(hall.txt)) fail('hall of fame screen content');
  await shot('g9-hall'); await overflow('hall');
  await p.click('[data-act=goTitle]');

  // ---------- 9. Old save without the new fields; abandoned career goes to the hall ----------
  await p.click('[data-act=goNew]'); await p.click('[data-act=startCareer]'); await p.waitForTimeout(300);
  const backup = await p.evaluate(() => {
    const G = RCM.Game, S = G.state;
    S.seasonNo = 3; S.year += 2; S.stats.races = 61; S.stats.wins = 11; S.stats.promotions = 1;
    S.history = [{ year: 2027, classIdx: 0, teamPos: 1, driverChamp: false, champName: 'X', pts: 10 }, { year: 2028, classIdx: 0, teamPos: 2, driverChamp: false, champName: 'X', pts: 9 }];
    const old = JSON.parse(JSON.stringify(S));
    delete old.goals; delete old.ach; delete old.cr; delete old.legacy;
    localStorage.setItem('rcm_save_v1', JSON.stringify(old)); RCM.Game.state = null;
    return { team: S.team.name, hasNew: ['goals', 'ach', 'cr'].some((k) => k in old) };
  });
  if (backup.hasNew) fail('old save still has new fields');
  await p.reload(); await p.waitForTimeout(800);
  await p.click('[data-act=continue]'); await p.waitForTimeout(400);
  if (await p.$('[data-act=goalsToggle]')) await p.click('[data-act=goalsToggle]');
  const old = await p.evaluate(() => {
    const S = RCM.Game.state;
    return { goals: S.goals, ach: Object.keys(S.ach), cr: S.cr, rows: document.querySelectorAll('.goals-card .goals li').length, banner: !!document.querySelector('.ach-banner.show'), seasonNo: S.seasonNo };
  });
  console.log('old save:', JSON.stringify(old.goals), 'ach', old.ach.join(','), 'banner', old.banner);
  if (!old.goals || old.goals.no !== old.seasonNo || old.rows !== old.goals.list.length || !old.goals.list.length) fail('old save without objectives');
  ['races50', 'wins10', 'promo1'].forEach((id) => { if (!old.ach.includes(id)) fail('old save: ' + id + ' not carried over'); });
  if (old.banner) fail('old save: carried-over achievements must not pop up');
  await shot('g10-old-save-hq'); await overflow('old save hq');
  // Starting a new career abandons this one.
  await p.click('[data-act=menu]'); await p.click('[data-act=saveQuit]'); await p.waitForTimeout(300);
  await p.click('[data-act=goNew]'); await p.click('[data-act=askYes]'); await p.waitForTimeout(200);
  await p.click('[data-act=startCareer]'); await p.waitForTimeout(300);
  const hl = await p.evaluate(() => RCM.Goals.hallView());
  console.log('hall after abandoning:', JSON.stringify(hl.careers.map((c) => ({ t: c.team, l: c.legend, s: c.seasons, w: c.wins }))), 'races', hl.races, 'ach all-time', hl.achAll);
  if (hl.careers.length !== 2 || hl.careers[0].legend || hl.careers[0].team !== backup.team || hl.careers[0].seasons !== 2) fail('abandoned career not in the hall of fame');
  if (hl.races !== 80 + 61) fail('hall total races ' + hl.races);

  // ---------- 10. Backup code carries the hall of fame ----------
  const bk = await p.evaluate(() => {
    const G = RCM.Game, code = G.exportSave();
    const data = JSON.parse(decodeURIComponent(escape(atob(code.slice(5)))));
    const had = data.legacy.hall && data.legacy.hall.careers.length;
    localStorage.removeItem('rcm_legacy_v1');
    const none = RCM.Goals.hallView().careers.length;
    const err = G.importSave(code);
    return { had: had, none: none, err: err, back: RCM.Goals.hallView().careers.length };
  });
  console.log('backup:', JSON.stringify(bk));
  if (bk.had !== 2 || bk.none !== 0 || bk.err || bk.back !== 2) fail('hall of fame not restored from the backup code');

  // ---------- 11. German strings exist for every achievement ----------
  const miss = await p.evaluate(() => {
    const DE = RCM.I18N.DE, out = [];
    RCM.Goals.ACH.forEach((a) => { if (!DE[a.name]) out.push(a.name); if (!DE[a.desc]) out.push(a.desc); });
    return out;
  });
  if (miss.length) fail('missing German: ' + miss.join(' | '));
  console.log('achievements defined:', await p.evaluate(() => RCM.Goals.ACH.length));

  console.log(errors.length ? errors.join('\n') : 'NO ERRORS');
  await b.close();
})();
