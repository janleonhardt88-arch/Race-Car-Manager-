// Driver traits + nemesis: node tools/rivaltest.js outdir (server on :8765)
// Trait chips on team/market/pre-race cards, measurable trait effects in
// headless in-page races, the nemesis card before/after a race, a nemesis
// event with a bet, the nemesis following a promotion, and an old save
// without traits/nemesis getting both on load (stable across reloads).
const { chromium } = require('playwright');
const F = require('./flow');
(async () => {
  const out = process.argv[2] || '.';
  const b = await chromium.launch();
  const { p, errors } = await F.newPhone(b, { locale: 'de-DE' });
  const fail = (m) => { errors.push('FAIL ' + m); console.log('FAIL ' + m); };
  const closeModal = () => p.evaluate(() => { const m = document.getElementById('modal'); m.classList.remove('open'); m.innerHTML = ''; });
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(800);
  await p.click('[data-act=goNew]'); await p.click('[data-act=startCareer]'); await p.waitForTimeout(300);

  // ---------- 1. Nemesis introduced, HQ card ----------
  const intro = await p.evaluate(() => {
    const s = RCM.Game.state, nt = RCM.Game.nemesisTeam();
    return { nem: s.nemesis, team: nt && { id: nt.id, strength: nt.strength, flag: nt.nemesis }, news: s.news.map((n) => n.text), card: (document.querySelector('.rival-card') || {}).textContent || '' };
  });
  console.log('nemesis:', intro.nem && intro.nem.name, 'strength', intro.team && intro.team.strength.toFixed(2));
  if (!intro.nem || !intro.team || !intro.team.flag) fail('no nemesis in a new career');
  if (!intro.news.some((n) => n.indexOf(intro.nem.name) >= 0 && /Erzrivalen/.test(n))) fail('no nemesis news item');
  if (intro.card.indexOf(intro.nem.name) < 0 || !/ERZRIVALE/.test(intro.card) || !/0 : 0/.test(intro.card)) fail('rival card on HQ: ' + intro.card);
  await p.screenshot({ path: out + '/r1-hq-rival.png', fullPage: true });

  // ---------- 2. Trait chips on driver cards and in the market ----------
  await p.click('[data-act=tab][data-tab=team]');
  await p.waitForTimeout(200);
  const team = await p.evaluate(() => {
    const s = RCM.Game.state;
    return {
      want: s.drivers.map((d) => d.traits.length),
      got: [...document.querySelectorAll('.card.driver')].map((c) => c.querySelectorAll('.trait-row').length),
      txt: [...document.querySelectorAll('.card.driver .trait-list')].map((x) => x.textContent).join(' | ')
    };
  });
  console.log('team traits:', JSON.stringify(team.want), 'rows', JSON.stringify(team.got), team.txt.slice(0, 120));
  if (JSON.stringify(team.want) !== JSON.stringify(team.got)) fail('driver card trait rows');
  await p.screenshot({ path: out + '/r2-team-traits.png', fullPage: true });
  await p.click('[data-act=sub][data-k=market]');
  await p.waitForTimeout(200);
  const mk = await p.evaluate(() => {
    const rows = [...document.querySelectorAll('.mk-row')];
    return { rows: rows.length, withChips: rows.filter((r) => r.querySelector('.traits .trait')).length, n: RCM.Game.state.market.length };
  });
  console.log('market rows', mk.rows, 'with chips', mk.withChips);
  if (!mk.rows || mk.withChips !== mk.rows) fail('market trait chips');
  await p.click('.mk-row');
  await p.waitForTimeout(200);
  const mkd = await p.evaluate(() => (document.querySelector('.mk-detail .trait-list') || {}).textContent || '');
  if (!mkd) fail('market detail without trait explanations');
  // Overflow check (phone width).
  const ovf = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  if (ovf) fail('horizontal overflow on market');
  await p.screenshot({ path: out + '/r3-market-traits.png', fullPage: true });

  // ---------- 3. Trait effects (headless races in the page) ----------
  const fx = await p.evaluate(() => {
    const G = RCM.Game, s = G.state;
    G.debugJump(5); // tyres, pits, weather
    const ev = s.calendar[s.raceIdx];
    const run = (seed, weather, mod, steps) => {
      const b = G.buildEntries({ wetStart: weather.type === 'wet' }, seed);
      b.entries.forEach((e) => { e.traits = []; });
      mod(b.entries);
      const race = RCM.Sim.create({ classIdx: s.classIdx, track: b.track, laps: G.cls().laps, entries: b.entries, seed: seed, weather: weather });
      let n = 0; while (!race.done && n < (steps || 60 * 300)) { race.step(1 / 60); n++; }
      return race;
    };
    // a) grip factor directly: same car, same tyre and wear, wet track.
    const r0 = run(7, { type: 'wet' }, (es) => { es[0].traits = ['rain']; }, 1);
    const ca = r0.cars.find((c) => c.e.traits.indexOf('rain') >= 0), cb = r0.cars.find((c) => c !== ca && c.tyre === ca.tyre);
    cb.wear = ca.wear = 0;
    const gripRatio = r0.gripMul(ca) / r0.gripMul(cb);
    // b) mistakes in the wet: all cars Rain Masters vs nobody, same seeds.
    let mWith = 0, mWithout = 0, wWith = 0, wWithout = 0;
    for (let k = 0; k < 16; k++) {
      const seed = 1000 + k;
      mWithout += run(seed, { type: 'wet' }, () => {}).cars.reduce((a, c) => a + c.mistakes, 0);
      mWith += run(seed, { type: 'wet' }, (es) => es.forEach((e) => { e.traits = ['rain']; })).cars.reduce((a, c) => a + c.mistakes, 0);
      // c) Tyre Whisperer: wear after 20 s on a dry track, everyone vs nobody.
      const wa = run(seed, { type: 'dry' }, () => {}, 60 * 20), wb = run(seed, { type: 'dry' }, (es) => es.forEach((e) => { e.traits = ['tyres']; }), 60 * 20);
      wWithout += wa.cars.reduce((a, c) => a + c.wear, 0); wWith += wb.cars.reduce((a, c) => a + c.wear, 0);
    }
    // d) Qualifying Ace: the grid score bonus.
    const b = G.buildEntries({}, 5);
    b.entries.forEach((e) => { e.traits = []; });
    const g0 = RCM.Sim.gridOrder(b.entries, b.track, s.classIdx, 5).map((e) => e.id);
    const last = b.entries.find((e) => e.id === g0[g0.length - 1]);
    last.traits = ['quali'];
    const g1 = RCM.Sim.gridOrder(b.entries, b.track, s.classIdx, 5).map((e) => e.id);
    return { gripRatio, mWith, mWithout, wearRatio: wWith / wWithout, qBefore: g0.length, qAfter: g1.indexOf(last.id) + 1, night: ev.night };
  });
  console.log('rain grip ratio', fx.gripRatio.toFixed(4), '| wet mistakes all-rain/none', fx.mWith, '/', fx.mWithout, '| wear ratio tyres', fx.wearRatio.toFixed(3), '| quali ace last ->', fx.qBefore, '->', fx.qAfter);
  if (Math.abs(fx.gripRatio - 1.03) > 0.001) fail('rain master grip ' + fx.gripRatio);
  if (!(fx.mWith < fx.mWithout * 0.9)) fail('rain master mistakes');
  if (!(fx.wearRatio < 0.97 && fx.wearRatio > 0.85)) fail('tyre whisperer wear ' + fx.wearRatio);
  if (!(fx.qAfter <= fx.qBefore)) fail('quali ace');

  // ---------- 4. Pre-race heads highlight the relevant trait ----------
  await p.evaluate(() => {
    const s = RCM.Game.state;
    s.calendar[s.raceIdx].weather = { chance: 100, forced: 'wet' };
    s.drivers[0].traits = ['rain'];
    s.drivers[1].traits = ['tyres', 'quali'];
    s.pending = null; RCM.UI.show('hq');
  });
  await p.click('[data-act=weekend]');
  await p.waitForTimeout(250);
  const pre = await p.evaluate(() => ({ hot: [...document.querySelectorAll('.prep .trait.hot')].map((x) => x.textContent), hint: (document.querySelector('.trait-hint') || {}).textContent || '' }));
  console.log('pre-race hot chips:', JSON.stringify(pre.hot), 'hint:', pre.hint);
  if (!pre.hot.some((x) => /Regenkünstler/.test(x)) || !/Regen erwartet/.test(pre.hint)) fail('rain master not highlighted before a wet race');
  await p.screenshot({ path: out + '/r4-prerace-traits.png', fullPage: true });
  await p.click('[data-act=quali]');
  if (await p.$('[data-act=doQuali]')) {
    await p.screenshot({ path: out + '/r5-quali-traits.png', fullPage: true });
    await p.click('[data-act=doQuali]');
  }
  if (await p.$('[data-act=toStrategy]')) { await p.click('[data-act=toStrategy]'); await p.waitForTimeout(150); await p.screenshot({ path: out + '/r6-strategy-traits.png', fullPage: true }); }
  await p.evaluate(() => RCM.UI.show('hq'));

  // ---------- 5. Nemesis event (bet), race, card update ----------
  const evOk = await p.evaluate(() => {
    const s = RCM.Game.state;
    s.stats.races = Math.max(s.stats.races, 10);
    s.money = Math.max(s.money, 5e6);
    for (let i = 0; i < 2000; i++) { s.evLast = {}; s.pending = null; if (RCM.Events.roll() && RCM.Events.view().title === 'Eine öffentliche Wette') { RCM.UI.showEvent(); return true; } }
    return false;
  });
  if (!evOk) fail('nemesis bet event never rolled');
  await p.waitForTimeout(200);
  await p.screenshot({ path: out + '/r7-event-bet.png' });
  const money0 = await p.evaluate(() => RCM.Game.state.money);
  await p.click('[data-act=evChoice][data-i="0"]');
  await p.waitForTimeout(150);
  await p.screenshot({ path: out + '/r8-event-bet-result.png' });
  await p.click('[data-act=evDone]');
  const bet = await p.evaluate(() => RCM.Game.state.nemesis.bet);
  console.log('bet placed:', bet, 'money', money0, '->', await p.evaluate(() => RCM.Game.state.money));
  if (!bet) fail('bet not stored');
  const before = await p.evaluate(() => ({ rec: Object.assign({}, RCM.Game.state.nemesis), h: RCM.Game.nemesisH2H() }));
  await p.evaluate(() => { const s = RCM.Game.state; s.calendar[s.raceIdx].weather = { chance: 0 }; RCM.UI.show('hq'); });
  await F.startRace(p);
  await F.finishRace(p);
  await p.waitForTimeout(300);
  const resCard = await p.evaluate(() => (document.querySelector('.rival-res') || {}).textContent || '');
  console.log('results rival line:', resCard.trim());
  await p.screenshot({ path: out + '/r9-results-rival.png', fullPage: true });
  await p.click('[data-act=afterResults]');
  await closeModal();
  await p.evaluate(() => RCM.UI.show('hq'));
  const after = await p.evaluate(() => ({ rec: RCM.Game.state.nemesis, h: RCM.Game.nemesisH2H(), card: document.querySelector('.rival-card').textContent, pts: RCM.Game.state.standings.teams }));
  console.log('h2h before', JSON.stringify(before.h), 'after', JSON.stringify(after.h), 'races ahead/behind', after.rec.racesWon, after.rec.racesLost, 'bet now', after.rec.bet);
  const decided = after.rec.racesWon + after.rec.racesLost - before.rec.racesWon - before.rec.racesLost;
  if (decided !== 1 && resCard) fail('race duel not counted');
  if (resCard && after.rec.bet) fail('bet not resolved');
  if (after.card.indexOf(after.h.me + ' : ' + after.h.them) < 0) fail('rival card not updated: ' + after.card);
  await p.screenshot({ path: out + '/r10-hq-rival-after.png', fullPage: true });

  // ---------- 6. Promotion: the nemesis follows ----------
  const nemBefore = await p.evaluate(() => { const n = RCM.Game.state.nemesis; return { id: n.id, name: n.name, c1: n.c1, won: n.seasonsWon, ci: RCM.Game.state.classIdx }; });
  await p.evaluate(() => {
    const s = RCM.Game.state;
    s.calendar.forEach((e) => { e.done = true; });
    s.raceIdx = s.calendar.length;
    s.standings.teams.player = { name: s.team.name, pts: 9999, wins: 99 };
    s.money = 1e9;
    s.pending = { type: 'seasonEnd' };
    RCM.UI.show('hq');
  });
  await p.click('[data-act=seasonEnd]');
  await p.waitForTimeout(200);
  const seModal = await p.evaluate(() => document.getElementById('modal').textContent);
  if (seModal.indexOf(nemBefore.name) < 0 || !/Prämie/.test(seModal)) fail('season review without nemesis line');
  await p.screenshot({ path: out + '/r11-season-end.png' });
  await p.click('[data-act=nextSeason][data-choice=promote]');
  await p.waitForTimeout(200);
  await closeModal();
  await p.evaluate(() => RCM.UI.show('hq'));
  const promo = await p.evaluate(() => {
    const s = RCM.Game.state, nt = RCM.Game.nemesisTeam();
    return { ci: s.classIdx, nem: s.nemesis, team: nt && { id: nt.id, name: nt.name, c1: nt.c1, strength: nt.strength, flag: nt.nemesis }, ais: s.ai.map((t) => t.strength.toFixed(2) + (t.nemesis ? '*' : '')), news: s.news.slice(0, 6).map((n) => n.text) };
  });
  console.log('after promotion: class', nemBefore.ci, '->', promo.ci, 'nemesis', promo.team && promo.team.name, 'strengths', promo.ais.join(' '), 'seasons won', promo.nem.seasonsWon);
  if (promo.ci !== nemBefore.ci + 1) fail('promotion did not happen');
  if (!promo.team || promo.team.id !== nemBefore.id || promo.team.name !== nemBefore.name || promo.team.c1 !== nemBefore.c1 || !promo.team.flag) fail('nemesis lost on promotion');
  if (promo.team && (promo.team.strength < 0.62 || promo.team.strength > 0.8)) fail('nemesis strength ' + promo.team.strength);
  if (promo.nem.seasonsWon !== nemBefore.won + 1) fail('season duel not recorded');
  if (!promo.news.some((n) => /aufgestiegen/.test(n) && n.indexOf(nemBefore.name) >= 0)) fail('no promotion news for the nemesis');
  await p.screenshot({ path: out + '/r12-hq-after-promotion.png', fullPage: true });
  await p.click('[data-act=tab][data-tab=season]');
  await p.click('[data-act=sub][data-k=standings]').catch(() => {});
  await p.waitForTimeout(150);
  if (!(await p.$('.tr.nem'))) fail('nemesis not marked in standings');
  await p.screenshot({ path: out + '/r13-standings.png', fullPage: true });

  // ---------- 7. Old save without traits and nemesis ----------
  await p.evaluate(() => {
    const s = JSON.parse(JSON.stringify(RCM.Game.state));
    delete s.nemesis; delete s.legacy;
    const strip = (d) => { if (d) delete d.traits; };
    s.drivers.forEach(strip); s.market.forEach(strip);
    s.ai.forEach((t) => { delete t.nemesis; t.drivers.forEach(strip); });
    RCM.Game.state = null; // no auto-save of the live career over the crafted one
    localStorage.setItem('rcm_save_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(700);
  await p.click('[data-act=continue]'); await p.waitForTimeout(300);
  const old1 = await p.evaluate(() => {
    const G = RCM.Game, s = G.state, all = s.drivers.concat(s.market, ...s.ai.map((t) => t.drivers)).filter(Boolean);
    return { ok: all.every((d) => Array.isArray(d.traits) && d.traits.length >= 1 && JSON.stringify(d.traits) === JSON.stringify(G.traitsFor(d.id))), n: all.length,
      bad: all.filter((d) => !Array.isArray(d.traits) || JSON.stringify(d.traits) !== JSON.stringify(G.traitsFor(d.id))).map((d) => d.id + ':' + JSON.stringify(d.traits) + ' vs ' + JSON.stringify(G.traitsFor(d.id))),
      tr: all.map((d) => d.id + ':' + d.traits.join('+')).join(','), nem: s.nemesis && s.nemesis.id, flag: !!(G.nemesisTeam() && G.nemesisTeam().nemesis), card: !!document.querySelector('.rival-card') };
  });
  await p.screenshot({ path: out + '/r14-old-save-hq.png', fullPage: true });
  await p.reload(); await p.waitForTimeout(700);
  await p.click('[data-act=continue]'); await p.waitForTimeout(300);
  const old2 = await p.evaluate(() => {
    const s = RCM.Game.state, all = s.drivers.concat(s.market, ...s.ai.map((t) => t.drivers)).filter(Boolean);
    return { tr: all.map((d) => d.id + ':' + d.traits.join('+')).join(','), nem: s.nemesis && s.nemesis.id };
  });
  console.log('old save: traits ok', old1.ok, 'drivers', old1.n, 'nemesis', old1.nem, 'flag', old1.flag, 'card', old1.card, '| stable after reload:', old1.tr === old2.tr && old1.nem === old2.nem);
  if (old1.bad.length) console.log('trait mismatches:', old1.bad.join(' ; '));
  if (!old1.ok || !old1.nem || !old1.flag || !old1.card) fail('old save migration');
  if (old1.tr !== old2.tr || old1.nem !== old2.nem) fail('traits/nemesis changed between loads');

  console.log(errors.length ? errors.join('\n') : 'NO ERRORS');
  await b.close();
})();
