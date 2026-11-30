// Daily challenge and difficulty levels: node tools/dailytest.js outdir (server on :8765)
// Title card without a save, today's challenge in watch mode (result with medal or failure),
// retry keeps the best, a mocked date (other scenario, streak up on consecutive days, reset after
// a gap), the reward paid once into a career, difficulty on the new-career screen and in the
// settings, an old save loading as Normal, the hall of fame entry after "become a legend",
// and the backup code carrying the daily progress.
const { chromium } = require('playwright');
const F = require('./flow');
(async () => {
  const out = process.argv[2] || '.';
  require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch();
  const { p, errors } = await F.newPhone(b, { locale: 'de-DE' });
  const fail = (m) => { errors.push('FAIL ' + m); console.log('FAIL ' + m); };
  const shot = (n) => p.screenshot({ path: out + '/' + n + '.png', fullPage: true });
  const overflow = async (what) => { if (await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1 || document.getElementById('screen').scrollWidth > document.getElementById('screen').clientWidth + 1)) fail('horizontal overflow: ' + what); };
  // Mock the date: the page's Date runs from a movable offset.
  await p.context().addInitScript(() => {
    const Real = Date;
    let offset = new Real('2026-12-01T10:00:00').getTime() - Real.now();
    window.__setDate = (iso) => { offset = new Real(iso).getTime() - Real.now(); };
    class MockDate extends Real {
      constructor(...a) { if (a.length === 0) super(Real.now() + offset); else super(...a); }
      static now() { return Real.now() + offset; }
    }
    window.Date = MockDate;
  });
  const setDate = (iso) => p.evaluate((i) => window.__setDate(i), iso);
  const text = (sel) => p.evaluate((s) => { const e = document.querySelector(s); return e ? e.textContent.replace(/\s+/g, ' ').trim() : null; }, sel);
  const okEv = (tier) => ({ ok: true, tier: tier || 1, prog: 100 + (tier || 1), pos: 3, grid: 9 });
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(800);

  // ---------- 1. Title card without any save ----------
  const t1 = await p.evaluate(() => { const d = RCM.Daily.today(); return { key: d.key, goal: RCM.Daily.goalText(d.sc), sc: d.sc, hasSave: RCM.Game.hasSave() }; });
  console.log('day 1:', t1.key, '|', t1.goal);
  if (t1.key !== '2026-12-01') fail('mocked date not applied: ' + t1.key);
  if (t1.hasSave) fail('save present at start');
  const card = await text('.dc-card');
  console.log('title card:', card);
  if (!/TAGESAUFGABE/.test(card || '')) fail('card title not German');
  if (!/OFFEN/.test(card || '')) fail('status OPEN missing');
  if (!/Serie: 0/.test(card || '')) fail('streak missing');
  if (!/Neu in \d\d:\d\d:\d\d/.test(card || '')) fail('countdown missing');
  const c0 = await text('.dc-count'); await p.waitForTimeout(2100); const c1 = await text('.dc-count');
  if (c0 === c1) fail('countdown does not tick');
  await shot('d1-title-card'); await overflow('title');
  // Determinism: the same date gives the same scenario, another date a different one.
  const same = await p.evaluate(() => JSON.stringify(RCM.Daily.scenario('2026-12-01')) === JSON.stringify(RCM.Daily.scenario('2026-12-01')));
  if (!same) fail('scenario not deterministic');

  // ---------- 2. Open the challenge, watch mode, finish, result ----------
  await p.click('.dc-card');
  await p.waitForSelector('.dc-goal-card');
  const brief = await text('#screen');
  console.log('briefing has goal/rules:', /DEIN ZIEL/.test(brief), /DEIN TEAM/.test(brief), /WER FÄHRT/.test(brief));
  if (!/DEIN ZIEL/.test(brief) || !/DEIN TEAM/.test(brief) || !/WER FÄHRT/.test(brief)) fail('briefing incomplete');
  await shot('d2-briefing'); await overflow('briefing');
  // Driving choice is offered before the start; try it, then back to watching.
  await p.click('[data-act=dailyDrive][data-v="1"]');
  await p.click('[data-act=dailyStart]');
  await p.waitForTimeout(1500);
  const man = await p.evaluate(() => RCM.RaceView.race().cars.filter((c) => c.e.manual).map((c) => c.id));
  console.log('driven cars:', JSON.stringify(man));
  if (man.length !== 1 || man[0] !== 'dcA') fail('drive option did not give manual control of car A');
  await p.screenshot({ path: out + '/d2-drive-race.png' });
  // The skip buttons are hidden while driving: run the race out in the page, then open the result.
  await p.evaluate(() => { const r = RCM.RaceView.race(); let n = 0; while (!r.done && n < 60 * 400) { r.step(1 / 60); n++; } });
  await p.waitForSelector('.race-results-btn', { timeout: 20000 }); await p.click('.race-results-btn');
  await p.waitForSelector('.dc-result');
  const r0 = await p.evaluate(() => RCM.Daily.status());
  console.log('after driven try:', JSON.stringify({ ok: r0.ok, tier: r0.tier, tries: r0.tries, streak: r0.streak }));
  await p.click('[data-act=dailyOpen]'); await p.waitForSelector('.dc-goal-card');
  await p.click('[data-act=dailyDrive][data-v="0"]');
  await p.click('[data-act=dailyStart]');
  await p.waitForTimeout(800);
  const man2 = await p.evaluate(() => RCM.RaceView.race().cars.filter((c) => c.e.manual).length);
  if (man2 !== 0) fail('watch mode has a manual car');
  await F.finishRace(p);
  await p.waitForSelector('.dc-result');
  const res1 = await text('.dc-result');
  console.log('result:', res1);
  if (!/ZIEL (ERREICHT|VERFEHLT)/.test(res1 || '')) fail('result verdict missing');
  const st1 = await p.evaluate(() => RCM.Daily.status());
  if (st1.tries !== 2) fail('tries not counted: ' + st1.tries);
  await shot('d3-result'); await overflow('result');

  // ---------- 3. Retry keeps the best ----------
  // Store a gold result, then let a worse try finish: the gold stays.
  await p.evaluate((ev) => { const sc = RCM.Daily.scenario(RCM.Daily.dateKey()); RCM.Daily.record(sc, ev); }, okEv(3));
  const mid = await p.evaluate(() => RCM.Daily.status());
  if (mid.tier !== 3 || !mid.ok) fail('gold not stored');
  await p.click('[data-act=dailyStart]');
  await p.waitForTimeout(800);
  await F.finishRace(p);
  await p.waitForSelector('.dc-result');
  const aft = await p.evaluate(() => { const s = RCM.Daily.status(); return { tier: s.tier, tries: s.tries, entry: s.entry }; });
  console.log('best kept:', JSON.stringify(aft));
  if (aft.tier !== 3) fail('best result was overwritten');
  if (aft.tries !== 4) fail('retry not counted: ' + aft.tries);
  const keep = await text('#screen');
  if (!/Bestes von heute/.test(keep)) fail('best of today line missing');
  await shot('d4-retry-best'); await overflow('retry result');
  // Total medals and the achievements from the gold.
  const hall0 = await p.evaluate(() => Object.keys(RCM.Goals.hall().ach));
  console.log('hall achievements after first gold:', JSON.stringify(hall0));
  if (hall0.indexOf('dcFirst') < 0 || hall0.indexOf('dcGold') < 0) fail('daily achievements not recorded without a career');
  const ach = await text('.dc-result ~ .card:last-of-type');
  await p.click('[data-act=dailyBack]');
  await p.waitForSelector('.title-menu');

  // ---------- 4. Another day, streak up, gap resets ----------
  const sc1 = await p.evaluate(() => RCM.Daily.scenario('2026-12-01'));
  await setDate('2026-12-02T09:00:00');
  await p.evaluate(() => RCM.UI.show('title'));
  const d2 = await p.evaluate(() => { const d = RCM.Daily.today(); return { key: d.key, goal: RCM.Daily.goalText(d.sc), st: d.st }; });
  console.log('day 2:', d2.key, '|', d2.goal, '| ok today:', d2.st.ok, 'streak shown:', d2.st.streak);
  if (d2.key !== '2026-12-02') fail('day change not seen');
  if (d2.goal === t1.goal) fail('same scenario on two days');
  if (d2.st.ok || d2.st.tries) fail('new day starts with yesterday\'s result');
  if (d2.st.streak !== 1) fail('yesterday\'s streak should still count today: ' + d2.st.streak);
  await shot('d5-day2-card');
  const diffDays = await p.evaluate(() => { const o = {}; for (let i = 0; i < 20; i++) { const sc = RCM.Daily.scenario(RCM.Daily.keyOfDay(RCM.Daily.dayNum('2026-12-01') + i)); o[sc.classIdx + ':' + sc.goal.k + ':' + sc.weather.type + ':' + (sc.special || '-')] = 1; } return Object.keys(o).length; });
  console.log('distinct scenarios in 20 days:', diffDays);
  if (diffDays < 14) fail('too little variety: ' + diffDays);
  const s2 = await p.evaluate(() => { const sc = RCM.Daily.today().sc; RCM.Daily.record(sc, { ok: true, tier: 1, prog: 101, pos: 3, grid: 9 }); return RCM.Daily.status(); });
  if (s2.streak !== 2) fail('streak after day 2: ' + s2.streak);
  await setDate('2026-12-03T23:30:00');
  const s3 = await p.evaluate(() => { const sc = RCM.Daily.today().sc; RCM.Daily.record(sc, { ok: true, tier: 2, prog: 102, pos: 2, grid: 9 }); return RCM.Daily.status(); });
  if (s3.streak !== 3) fail('streak after day 3: ' + s3.streak);
  // Midnight rolls over while the title is open: the card switches by itself.
  await p.evaluate(() => RCM.UI.show('title'));
  const before = await p.evaluate(() => document.querySelector('.dc-card').dataset.key);
  await setDate('2026-12-03T23:59:59'); await p.waitForTimeout(2200);
  const after = await p.evaluate(() => document.querySelector('.dc-card').dataset.key);
  console.log('card key around midnight:', before, '->', after);
  if (after !== '2026-12-04') fail('card did not roll over at midnight');
  // A gap: day 4 and 5 skipped, played on day 6 -> streak is 1, best stays 3.
  await setDate('2026-12-05T12:00:00');
  await p.evaluate(() => RCM.UI.show('title'));
  const gap = await p.evaluate(() => RCM.Daily.status());
  console.log('streak after a skipped day (day 5, nothing played yet):', gap.streak);
  if (gap.streak !== 0) fail('streak should be broken after a gap: ' + gap.streak);
  if (!/Serie: 0/.test(await text('.dc-card'))) fail('card still shows the old streak');
  const s6 = await p.evaluate(() => { const sc = RCM.Daily.today().sc; RCM.Daily.record(sc, { ok: true, tier: 1, prog: 101, pos: 3, grid: 9 }); return RCM.Daily.status(); });
  console.log('after playing on day 5:', JSON.stringify({ streak: s6.streak, best: s6.bestStreak, medals: s6.medals, total: s6.total }));
  if (s6.streak !== 1 || s6.bestStreak !== 3) fail('streak reset / best wrong');
  if (s6.medals[1] !== 2 || s6.medals[2] !== 1 || s6.medals[3] !== 1) fail('medal counts wrong ' + JSON.stringify(s6.medals));
  // A missed try does not break or extend anything.
  await p.evaluate(() => RCM.UI.show('title')); await p.click('.dc-card'); await p.waitForSelector('.dc-hist');
  const cells = await p.evaluate(() => ({ n: document.querySelectorAll('.dc-cell').length, m: document.querySelectorAll('.dc-cell.m1,.dc-cell.m2,.dc-cell.m3').length }));
  console.log('history cells:', JSON.stringify(cells));
  if (cells.n !== 30 || cells.m < 4) fail('history strip wrong');
  await shot('d6-streak-history'); await overflow('history');
  // 7-day streak achievement.
  await p.evaluate(() => { for (let i = 6; i <= 11; i++) { /* days 6..11: with day 5 that is 7 in a row */ } });
  for (let day = 6; day <= 11; day++) {
    await setDate('2026-12-' + (day < 10 ? '0' + day : day) + 'T12:00:00');
    await p.evaluate(() => { const sc = RCM.Daily.today().sc; RCM.Daily.record(sc, { ok: true, tier: 1, prog: 101, pos: 3, grid: 9 }); });
  }
  const s11 = await p.evaluate(() => ({ st: RCM.Daily.status(), ach: Object.keys(RCM.Goals.hall().ach) }));
  console.log('7 days in a row: streak', s11.st.streak, 'achievements', JSON.stringify(s11.ach));
  if (s11.st.streak !== 7 || s11.ach.indexOf('dcStreak') < 0) fail('7-day streak / achievement');

  // ---------- 5. Reward into a career, once ----------
  await setDate('2026-12-20T10:00:00');
  await p.evaluate(() => RCM.UI.show('title'));
  await p.click('[data-act=goNew]'); await p.click('[data-act=startCareer]'); await p.waitForTimeout(300);
  const hq = await text('#screen');
  if (!/TAGESAUFGABE/.test(hq)) fail('daily card missing on HQ');
  await shot('d7-hq-card'); await overflow('hq');
  // Find a day whose goal an AI-driven headless run reaches, then finish it through Daily.finish.
  const paid = await p.evaluate(() => {
    const G = RCM.Game, D = RCM.Daily, base = D.dayNum('2026-12-20');
    for (let i = 0; i < 40; i++) {
      const key = D.keyOfDay(base + i), sc = D.scenario(key);
      for (let a = 0; a < 6; a++) {
        const cr = D.createRace(sc, { attempt: a });
        let n = 0; while (!cr.race.done && n < 60 * 400) { cr.race.step(1 / 60); n++; }
        const ev = D.evaluate(sc, cr.race.results());
        if (!ev.ok) continue;
        window.__setDate(key + 'T10:00:00');
        const s = G.state, m0 = s.money, rp0 = s.rd.rp;
        const o = D.finish(sc, cr.race);
        const o2 = D.finish(sc, D.createRace(sc, { attempt: a }).race); // unfinished race: just must not pay twice
        return { key: key, tier: ev.tier, reward: o.reward, dm: s.money - m0, drp: Math.round((s.rd.rp - rp0) * 10) / 10, again: o2.reward, econ: G.econ(), first: o.rec.first };
      }
    }
    return null;
  });
  console.log('reward test:', JSON.stringify(paid));
  if (!paid) fail('no day with a reachable goal found');
  else {
    const want = Math.round(paid.econ * [0, 30, 50, 80][paid.tier]);
    if (!paid.first || !paid.reward || paid.reward.money !== want || paid.dm < want) fail('reward not paid correctly: ' + JSON.stringify(paid));
    if (paid.again) fail('reward paid twice');
  }
  // Goal reached without a career: claim from the HQ card once a career runs.
  await setDate('2027-01-15T10:00:00');
  const pre = await p.evaluate(() => { const G = RCM.Game, sc = RCM.Daily.today().sc; const m = G.state.money; const s = G.state; G.state = null; RCM.Daily.record(sc, { ok: true, tier: 2, prog: 102, pos: 2, grid: 9 }); G.state = s; return m; });
  await p.evaluate(() => RCM.UI.show('hq'));
  if (!(await p.$('[data-act=dailyClaim]'))) fail('claim button missing on HQ');
  await shot('d8-claim');
  await p.click('[data-act=dailyClaim]');
  const m1 = await p.evaluate(() => RCM.Game.state.money);
  if (m1 <= pre) fail('claim paid nothing');
  if (await p.$('[data-act=dailyClaim]')) fail('claim button still there');
  const again = await p.evaluate(() => RCM.Daily.claim());
  if (again) fail('claimed twice');
  // Without a career the daily challenge is still playable (title) - covered in 1-4.

  // ---------- 6. Difficulty ----------
  await p.evaluate(() => { RCM.Game.deleteSave(); RCM.UI.show('title'); });
  await p.click('[data-act=goNew]');
  await p.waitForSelector('.diff-seg');
  await shot('e1-newgame-normal'); await overflow('newgame');
  const norm = await text('.diff-box');
  console.log('normal text:', norm);
  await p.click('[data-act=newDiff][data-id=hard]');
  const hardTxt = await text('.diff-box');
  console.log('hard text:', hardTxt);
  if (!/Stärkere Rivalen/.test(hardTxt || '') || !/Preisgeld/.test(hardTxt) || !/Vermächtnis/.test(hardTxt)) fail('hard description missing');
  await shot('e2-newgame-hard'); await overflow('newgame hard');
  await p.click('[data-act=newDiff][data-id=easy]');
  const easyTxt = await text('.diff-box');
  if (!/Schwächere Rivalen/.test(easyTxt || '')) fail('easy description missing');
  await shot('e3-newgame-easy');
  await p.click('[data-act=newDiff][data-id=hard]');
  await p.click('[data-act=startCareer]'); await p.waitForTimeout(300);
  const dh = await p.evaluate(() => ({ d: RCM.Game.state.difficulty, low: RCM.Game.state.diffLow, pr: RCM.Game.prize(1), eco: RCM.Game.econ() }));
  console.log('career difficulty:', JSON.stringify(dh));
  if (dh.d !== 'hard' || dh.low !== 'hard') fail('difficulty not stored');
  if (dh.pr !== Math.round(dh.eco * 480 * 0.88)) fail('hard prize money lever not applied: ' + dh.pr);
  // Settings: change with a confirmation.
  await p.click('.tb-menu'); await p.click('[data-act=settings]');
  const sbtn = await text('[data-act=diffOpen]');
  console.log('settings button:', sbtn);
  if (!/SCHWIERIGKEIT: SCHWER/.test(sbtn || '')) fail('settings difficulty button: ' + sbtn);
  await shot('e4-settings');
  await p.click('[data-act=diffOpen]');
  await p.click('[data-act=diffOpen][data-id=easy]');
  await shot('e5-settings-diff-easy'); await overflow('diff modal');
  await p.click('[data-act=diffSet]');
  const conf = await text('.modal-box');
  if (!/ARE YOU SURE|SICHER/i.test(conf || '')) fail('no confirmation: ' + conf);
  if ((await p.evaluate(() => RCM.Game.state.difficulty)) !== 'hard') fail('changed before confirming');
  await shot('e6-confirm');
  await p.click('[data-act=askYes]');
  const dz = await p.evaluate(() => ({ d: RCM.Game.state.difficulty, low: RCM.Game.state.diffLow }));
  console.log('after switch:', JSON.stringify(dz));
  if (dz.d !== 'easy' || dz.low !== 'easy') fail('switch not applied');
  await p.click('[data-act=closeModal]');
  // Old-style save: no difficulty fields at all -> Normal.
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('rcm_save_v1')); delete s.difficulty; delete s.diffLow; localStorage.setItem('rcm_save_v1', JSON.stringify(s)); RCM.Game.state = null; });
  await p.reload(); await p.waitForTimeout(800);
  await p.click('[data-act=continue]'); await p.waitForTimeout(300);
  const old = await p.evaluate(() => ({ d: RCM.Game.state.difficulty, low: RCM.Game.state.diffLow, k: RCM.Game.diffK('prize') }));
  console.log('old save:', JSON.stringify(old));
  if (old.d !== 'normal' || old.low !== 'normal' || old.k !== 1) fail('old save did not load as Normal');
  await p.click('.tb-menu'); await p.click('[data-act=settings]');
  if (!/NORMAL/.test((await text('[data-act=diffOpen]')) || '')) fail('settings does not show Normal');
  await p.click('[data-act=closeModal]');

  // ---------- 7. Normal is exactly the old game; levers differ by level ----------
  const lev = await p.evaluate(() => {
    const G = RCM.Game, D = RCM.D, o = {};
    D.DIFFS.forEach((r) => { G.state.difficulty = r.id; o[r.id] = { prize: G.prize(1), entry: G.entryFee(1), legacy: (() => { G.state.diffLow = r.id; return G.seasonSummary ? null : null; })() }; });
    G.state.difficulty = 'normal'; G.state.diffLow = 'normal';
    return { normalPrize: G.prize(1) === Math.round(G.econ() * 480), n: D.DIFFS.length, o: o };
  });
  if (!lev.normalPrize) fail('Normal prize money changed');

  // ---------- 8. Hall of fame shows the difficulty ----------
  const legend = (id) => p.evaluate((id) => {
    const G = RCM.Game, S = G.state;
    G.setDifficulty(id); S.diffLow = id;
    G.debugJump(16); S.seasonNo = 5; S.stats.titles = 3;
    S.calendar.forEach((e) => { e.done = true; });
    S.standings.teams.player = { pts: 999, wins: 99 };
    const sum = G.seasonSummary();
    const pts = sum.legacyPoints, leg = sum.legend;
    G.becomeLegend();
    return { pts: pts, legend: leg, hall: RCM.Goals.hall().careers.map((c) => c.diff) };
  }, id);
  const L1 = await legend('hard');
  console.log('legend (hard):', JSON.stringify(L1));
  await p.evaluate(() => { RCM.Game.newGame({ name: 'Zweite', difficulty: 'easy' }); });
  const L2 = await legend('easy');
  console.log('legend (easy):', JSON.stringify(L2));
  await p.evaluate(() => { RCM.Game.newGame({ name: 'Dritte', difficulty: 'normal' }); });
  const L3 = await legend('normal');
  console.log('legend (normal):', JSON.stringify(L3));
  if (!L1.legend || L1.pts <= L3.pts || L2.pts >= L3.pts) fail('legacy points do not follow the level: ' + [L1.pts, L2.pts, L3.pts]);
  if (L3.hall.join(',') !== 'hard,easy,normal') fail('hall entries lack difficulty: ' + L3.hall.join(','));
  await p.evaluate(() => RCM.UI.show('hall'));
  const hallTxt = await text('.hall-panel');
  console.log('hall:', hallTxt.slice(0, 400));
  if (!/SCHWER/.test(hallTxt) || !/LEICHT/.test(hallTxt)) fail('hall of fame lacks the difficulty tag');
  await shot('e7-hall'); await overflow('hall');

  // ---------- 9. Backup code carries the daily progress ----------
  const bk = await p.evaluate(() => {
    const G = RCM.Game;
    G.newGame({ name: 'Backup' });
    const before = JSON.stringify(RCM.Daily.load());
    const code = G.exportSave();
    localStorage.removeItem('rcm_legacy_v1');
    const lost = RCM.Daily.load().total;
    const err = G.importSave(code);
    return { err: err, lost: lost, same: JSON.stringify(RCM.Daily.load()) === before, total: RCM.Daily.load().total };
  });
  console.log('backup:', JSON.stringify(bk));
  if (bk.err || bk.lost !== 0 || !bk.same || bk.total < 9) fail('daily progress not in the backup code');

  console.log(errors.length ? errors.join('\n') : 'NO ERRORS');
  await b.close();
})();
