// Package A (gameplay fixes): node tools/pkgatest.js outdir (server on :8765, German UI, 390x844)
// 1 team-order prompt: rare, slim banner, setting ask/auto/never; prompts per race over N races (env RACES, default 6)
// 2 race board: both own cars visible in a pit class, an energy class and a shield class
// 3 engineer setup: confidence, suggestion quality by practice runs and engineer rating
// 4 daily challenge: calibration screen, reward scaled to the class economy
// 5 small fixes: strategy start button, WHO DRIVES? once per weekend, achievement banner, event hints,
//   sponsor tip, HQ / trophy screens compact, lap times not quantised
const { chromium } = require('playwright');
const F = require('./flow');
(async () => {
  const out = process.argv[2] || '.';
  const RACES = +(process.env.RACES || 6);
  const b = await chromium.launch();
  const { p, errors } = await F.newPhone(b, { locale: 'de-DE', viewport: { width: 390, height: 844 } });
  const fail = (m) => { errors.push('FAIL ' + m); console.log('FAIL ' + m); };
  const shot = (n) => p.screenshot({ path: out + '/' + n + '.png' });
  const ovf = async (where) => { if (await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) fail('horizontal overflow: ' + where); };
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(800);
  await p.click('[data-act=goNew]'); await p.click('[data-act=startCareer]'); await p.waitForTimeout(300);
  const jump = (ci) => p.evaluate((ci) => { const G = RCM.Game, s = G.state; G.debugJump(ci); s.calendar.forEach((e) => { e.special = null; }); s.money = 9e6; s.tutorial = 99; RCM.UI.show('hq'); }, ci);
  const setTO = (v) => p.evaluate((v) => { const st = JSON.parse(localStorage.getItem('rcm_settings') || '{"sound":true,"music":true}'); st.teamOrders = v; localStorage.setItem('rcm_settings', JSON.stringify(st)); }, v);
  const toRace = async () => { await F.startRace(p); await p.waitForSelector('.race-board'); await p.waitForTimeout(800); };
  const closeAll = () => p.evaluate(() => { document.querySelectorAll('#modal.open').forEach((m) => { m.classList.remove('open'); m.innerHTML = ''; }); });
  const leaveRace = async () => {
    await p.click('.race-speed button:last-child'); await p.click('.race-speed button:last-child');
    await p.waitForSelector('.race-results-btn', { timeout: 30000 }); await p.click('.race-results-btn');
    await p.waitForTimeout(300);
    if (await p.$('[data-act=afterResults]')) await p.click('[data-act=afterResults]');
    await p.waitForTimeout(300); await closeAll();
  };

  // ---------- 2. race board shows both own cars ----------
  for (const ci of [4, 12, 13]) {
    await jump(ci); await toRace(); await p.waitForTimeout(3000);
    const vis = () => p.evaluate(() => {
      const bd = document.querySelector('.race-board').getBoundingClientRect();
      const mine = [...document.querySelectorAll('.race-board .row.mine')].map((x) => x.getBoundingClientRect());
      return { n: mine.length, vis: mine.every((m) => m.top >= bd.top - 1 && m.bottom <= bd.bottom + 1), rows: document.querySelectorAll('.race-board .row').length, scrolls: document.querySelector('.race-board').scrollHeight > document.querySelector('.race-board').clientHeight + 1 };
    });
    const r = await vis();
    console.log('board class', ci, JSON.stringify(r));
    if (!r.vis || r.n !== 2) fail('own cars not visible on the board, class ' + ci);
    // Put the player cars at the back so the pinned view has to scroll.
    await p.evaluate(() => { const rc = RCM.RaceView.race(); const back = Math.min.apply(null, rc.cars.map((c) => c.d)); rc.cars.filter((c) => c.e.isPlayer).forEach((c, i) => { c.d = back - 30 - i * 14; }); });
    await p.waitForTimeout(1500);
    const r2 = await vis();
    if (!r2.vis) fail('own cars scrolled out of the board at the back, class ' + ci);
    await shot('a2-board-class' + ci);
    await leaveRace();
  }

  // ---------- 1. team orders ----------
  await jump(5); await setTO('ask'); await toRace();
  await p.click('.race-speed button[data-s="4"]');
  await p.waitForFunction(() => RCM.RaceView.race().time > 21, null, { timeout: 60000 });
  // forced scene: the car behind is stuck behind its mate with much fresher tyres
  await p.evaluate(() => {
    const rc = RCM.RaceView.race(), mine = rc.cars.filter((c) => c.e.isPlayer);
    window._force = setInterval(() => {
      const a = mine[0].d >= mine[1].d ? mine[0] : mine[1], bb = a === mine[0] ? mine[1] : mine[0];
      a.wear = Math.max(a.wear, 0.55); bb.wear = 0.02; bb.d = a.d - 4; bb.v = Math.min(bb.v, a.v);
    }, 100);
  });
  let got = '';
  for (let i = 0; i < 200 && !got; i++) { got = await p.evaluate(() => { const e = document.querySelector('.radio-prompt'); return e && e.classList.contains('show') && e.classList.contains('slim') ? e.textContent : ''; }); await p.waitForTimeout(150); }
  console.log('forced team-order prompt:', got || '(none)');
  if (!got) fail('team-order prompt did not appear when the car behind is clearly faster and stuck');
  else {
    const box = await p.evaluate(() => { const e = document.querySelector('.radio-prompt').getBoundingClientRect(), c = document.querySelector('.race canvas').getBoundingClientRect(); return { h: e.height, ch: c.height }; });
    console.log('banner height', Math.round(box.h), 'of track view', Math.round(box.ch));
    if (box.h > box.ch * 0.3) fail('team-order banner too tall');
    await shot('a1-team-order-banner');
  }
  await p.evaluate(() => clearInterval(window._force));
  await leaveRace();

  // prompts per race under normal play (ask), then never and auto
  const countRaces = async (mode, n) => {
    await setTO(mode); const counts = [];
    for (let i = 0; i < n; i++) {
      await jump([4, 5, 6, 8, 9, 10, 11, 5, 9, 4][i % 10]); await toRace();
      await p.evaluate(() => { window._tp = 0; window._ts = 0; window._tiv = setInterval(() => { const e = document.querySelector('.radio-prompt'); const on = !!(e && e.classList.contains('show') && e.classList.contains('slim')); if (on && !window._ts) window._tp++; window._ts = on ? 1 : 0; }, 100); });
      await p.click('.race-speed button[data-s="4"]');
      await p.waitForSelector('.race-results-btn', { timeout: 120000 });
      counts.push(await p.evaluate(() => { clearInterval(window._tiv); return window._tp; }));
      await p.click('.race-results-btn'); await p.waitForTimeout(300);
      if (await p.$('[data-act=afterResults]')) await p.click('[data-act=afterResults]');
      await closeAll();
    }
    return counts;
  };
  const cAsk = await countRaces('ask', RACES);
  console.log('team-order prompts per race (ask), ' + RACES + ' races:', cAsk.join(','), 'max', Math.max.apply(null, cAsk));
  if (Math.max.apply(null, cAsk) > 2) fail('more than 2 team-order prompts in a race');
  const cNever = await countRaces('never', 2);
  console.log('team-order prompts per race (never):', cNever.join(','));
  if (cNever.some((x) => x)) fail('prompt shown although team orders are set to never');
  const cAuto = await countRaces('auto', 2);
  console.log('team-order prompts per race (auto):', cAuto.join(','));
  if (cAuto.some((x) => x)) fail('prompt shown in auto mode');
  await setTO('ask');
  // the setting in the menu
  await jump(1);
  await p.click('[data-act=menu]'); await p.click('[data-act=settings]');
  const toTxt = () => p.evaluate(() => [...document.querySelectorAll('[data-act=cycleTO]')].map((x) => x.textContent).join(''));
  console.log('setting:', await toTxt());
  if (!/STALLORDER: FRAGEN/.test(await toTxt())) fail('setting label default');
  await p.click('[data-act=cycleTO]'); if (!/AUTOMATISCH/.test(await toTxt())) fail('setting cycle to auto');
  await p.click('[data-act=cycleTO]'); if (!/NIE/.test(await toTxt())) fail('setting cycle to never');
  await shot('a1b-settings');
  await p.click('[data-act=cycleTO]');
  await p.click('[data-act=closeModal]');

  // ---------- 3. engineer ----------
  const sc = await p.evaluate(() => {
    const G = RCM.Game, res = {};
    const score = (d) => Math.max(0, 100 - Math.abs(d) * 2);
    [1, 5, 10].forEach((er) => {
      const acc = [0, 0, 0, 0]; let n = 0;
      for (let t = 0; t < 40; t++) {
        G.newGame({ name: 'x' + t }); const S = G.state; S.staff.engineer = { rating: er, name: 'E' }; S.raceIdx = t % S.calendar.length; S.seasonNo = t;
        const tr = RCM.Track.get(S.classIdx, S.calendar[S.raceIdx].track), ideal = G.setupIdeal(tr, S.calendar[S.raceIdx]);
        for (let runs = 0; runs < 4; runs++) {
          if (runs > 0) { G.practiceState(); G.practiceRun(runs % 2); }
          const h = G.engineerHint(tr);
          acc[runs] += ['w', 'g', 'u'].reduce((a, k) => a + score(h[k].center - ideal[k]), 0) / 3;
        } n++;
      }
      res['eng' + er] = acc.map((x) => Math.round(x / n * 10) / 10);
    });
    return res;
  });
  console.log('engineer suggestion score after 0..3 practice runs:', JSON.stringify(sc));
  if (!(sc.eng5[0] >= 68 && sc.eng5[0] <= 87)) fail('engineer suggestion with 0 runs outside 68..87 %: ' + sc.eng5[0]);
  if (!(sc.eng10[3] >= 92 && sc.eng10[3] <= 98)) fail('top engineer after 3 runs outside 92..98 %: ' + sc.eng10[3]);
  if (!(sc.eng10[3] > sc.eng10[0] + 6)) fail('practice runs do not improve the suggestion');
  // UI: confidence rises with runs
  await p.evaluate(() => { const G = RCM.Game; G.newGame({ name: 'Eng Test' }); G.state.tutorial = 99; G.state.staff.engineer = { rating: 8, name: 'Ace Engineer' }; G.state.drivers.forEach((d) => { if (d) d.contract = 5; }); RCM.UI.show('hq'); });
  await p.click('[data-act=weekend]');
  const conf = () => p.evaluate(() => (document.querySelector('.engineer .runs') || {}).textContent || '');
  const c0 = await conf(); console.log('confidence:', c0.trim());
  const pc = (t) => +((t.match(/Ingenieurs:\s*(\d+)/) || [])[1]);
  if (!(pc(c0) > 0)) fail('engineer confidence not shown');
  await p.click('[data-act=engSetup][data-k="0"]');
  const dev0 = await p.evaluate(() => { const G = RCM.Game, S = G.state, ps = G.practiceState(), ev = S.calendar[S.raceIdx], id = G.setupIdeal(RCM.Track.get(S.classIdx, ev.track), ev); return ['w', 'g', 'u'].map((k) => ps.prep[0].setup[k] - id[k]); });
  console.log('setup deviation after tapping ENGINEER SETUP with no runs:', dev0.join(','));
  await p.click('[data-act=pracRun][data-k="0"]'); await p.click('[data-act=pracRun][data-k="1"]'); await p.click('[data-act=pracRun][data-k="0"]');
  const c3 = await conf(); console.log('confidence after 3 runs:', c3.trim());
  if (!(pc(c3) > pc(c0))) fail('confidence did not rise with practice runs');
  await shot('a3-engineer');
  await p.click('[data-act=engSetup][data-k="0"]');
  const manual = await p.evaluate(() => { const G = RCM.Game, S = G.state, ps = G.practiceState(), ev = S.calendar[S.raceIdx], tr = RCM.Track.get(S.classIdx, ev.track), id = G.setupIdeal(tr, ev); ps.prep[0].setup = { w: id.w, g: id.g, u: id.u }; return RCM.Sim.setupDev({ setup: ps.prep[0].setup, ideal: id }, tr); });
  if (manual.w || manual.g || manual.u) fail('manual setup to the ideal is not 100 %');

  // ---------- 4. daily challenge ----------
  await p.evaluate(() => { RCM.UI.show('hq'); });
  await p.click('[data-act=dailyOpen]');
  const prep = await p.evaluate(() => !!document.querySelector('.dc-prep'));
  await p.waitForSelector('[data-act=dailyStart]', { timeout: 60000 });
  console.log('daily: preparing screen shown first:', prep);
  const dly = await p.evaluate(() => { const sc = RCM.Daily.scenario(RCM.Daily.dateKey()); return { cal: sc.cal, pw0: sc.pw0, pw: sc.pw, gold: RCM.Daily.rewardPreview(3).money, win: RCM.Game.prize(1) }; });
  console.log('daily calibration:', JSON.stringify(dly));
  if (!dly.cal) fail('daily not calibrated');
  if (dly.gold > dly.win * 1.5) fail('daily gold reward above 1.5 race wins');
  await shot('a4-daily');
  await p.click('[data-act=dailyBack]');

  // ---------- 5. small fixes ----------
  // (a) strategy screen: START RACE visible without scrolling; (b) WHO DRIVES? once per weekend, default watch
  for (const ci of [4, 12, 13]) {
    await jump(ci);
    await p.click('[data-act=weekend]'); await p.click('[data-act=quali]');
    const dpQ = await p.evaluate(() => document.querySelectorAll('.drive-pick').length);
    if (dpQ !== 1) fail('WHO DRIVES? should be on the qualifying screen once, got ' + dpQ);
    await p.click('[data-act=drivePick][data-k="0"]');
    await p.click('[data-act=doQuali]');
    if (await p.$('[data-act=toStrategy]')) await p.click('[data-act=toStrategy]');
    const dpS = await p.evaluate(() => document.querySelectorAll('.drive-pick').length);
    if (dpS) fail('WHO DRIVES? asked again after qualifying, class ' + ci);
    const vis = await p.evaluate(() => { const bt = document.querySelector('[data-act=startRace]').getBoundingClientRect(); return { top: Math.round(bt.top), bottom: Math.round(bt.bottom), vh: innerHeight, note: (document.querySelector('.drive-note') || {}).textContent || '' }; });
    console.log('strategy class', ci, JSON.stringify(vis));
    if (!(vis.bottom <= vis.vh && vis.top >= 0)) fail('START RACE not visible without scrolling, class ' + ci);
    if (!/Du fährst selbst/.test(vis.note)) fail('drive note missing: ' + vis.note);
    await shot('a5-strategy-class' + ci);
    await p.evaluate(() => RCM.UI.show('hq'));
    await p.click('[data-act=weekend]'); await p.click('[data-act=quali]');
    const on = await p.evaluate(() => (document.querySelector('.drive-pick .tyre-btn.on') || {}).textContent);
    if (!/ZUSCHAUEN/.test(on || '')) fail('drive choice persisted to the next weekend: ' + on);
    await p.evaluate(() => RCM.UI.show('hq'));
  }
  // (c) achievement banner sits low, not over the headline
  await jump(1);
  const ach = await p.evaluate(() => { const s = RCM.Game.state; s.ach = {}; s.money = 2e6; RCM.Goals.check({ type: 'state' }); RCM.UI.show('hq'); return Object.keys(s.ach); });
  await p.waitForTimeout(700);
  const ab = await p.evaluate(() => { const e = document.querySelector('.ach-banner'); if (!e) return null; const r = e.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight, shown: e.classList.contains('show') }; });
  console.log('achievements unlocked', ach.length, 'banner', JSON.stringify(ab));
  if (ach.length && (!ab || !ab.shown)) fail('achievement banner not shown');
  if (ab && ab.shown && ab.top < 400) fail('achievement banner still at the top');
  if (ab && ab.shown) await shot('a5c-ach-banner');
  await p.waitForTimeout(3300 * Math.min(ach.length, 3));
  // (d) event hints
  await jump(1);
  const evs = await p.evaluate(() => {
    const seen = {};
    RCM.Events.EVENTS.forEach((e) => { if (RCM.Events.force(e.id)) { const v = RCM.Events.view(); seen[e.id] = v.choices.map((c) => c.hint); } });
    return seen;
  });
  const flat = [].concat.apply([], Object.values(evs));
  const withHint = flat.filter((h) => h).length;
  console.log('event choices with a hint:', withHint + '/' + flat.length);
  if (withHint < flat.length * 0.5) fail('too few event hints');
  await p.evaluate(() => { RCM.Events.force('feud') || RCM.Events.force('interview'); RCM.UI.showEvent(); });
  await p.waitForSelector('.ev-hint');
  await shot('a5d-event-hints');
  await closeAll();
  // (e) sponsor tip disappears once a sponsor is signed
  await p.evaluate(() => { const S = RCM.Game.state; S.tutorial = 1; S.sponsors = []; RCM.UI.show('hq'); });
  const tip1 = await p.evaluate(() => (document.querySelector('.tip-text') || {}).textContent || '');
  if (!/Sponsor/i.test(tip1)) fail('sponsor tip not shown before signing: ' + tip1);
  await p.click('#tabs [data-tab=office]'); await p.click('[data-act=sub][data-s=office][data-k=sponsors]'); await p.click('[data-act=sign]'); await p.waitForTimeout(200);
  await p.click('#tabs [data-tab=hq]'); await p.waitForTimeout(200);
  const tip2 = await p.evaluate(() => (document.querySelector('.tip-text') || {}).textContent || '');
  if (/Sponsor/i.test(tip2)) fail('sponsor tip still shown after signing: ' + tip2);
  // (f) compact HQ and trophy screens
  await p.evaluate(() => { RCM.Game.state.tutorial = 99; RCM.UI.show('hq'); });
  const hq = await p.evaluate(() => { const s = document.querySelector('#screen'); return { avail: s.clientHeight, total: s.scrollHeight }; });
  console.log('HQ height', hq.total, 'of', hq.avail, '=', (hq.total / hq.avail).toFixed(2), 'screens');
  if (hq.total / hq.avail > 1.25) fail('HQ too long');
  await shot('a5f-hq');
  await p.click('#tabs [data-tab=season]'); await p.click('[data-act=sub][data-s=season][data-k=cabinet]');
  const cab = await p.evaluate(() => { const s = document.querySelector('#screen'); return { avail: s.clientHeight, total: s.scrollHeight }; });
  console.log('Trophies height', cab.total, 'of', cab.avail, '=', (cab.total / cab.avail).toFixed(2), 'screens');
  if (cab.total / cab.avail > 1.3) fail('trophy screen too long');
  await shot('a5f-cabinet');
  await p.click('[data-act=cabToggle][data-k=ach]'); await p.click('[data-act=cabToggle][data-k=hof]');
  if (!(await p.$('.ach-grid')) || !(await p.$('.hof'))) fail('collapsible sections do not open');
  await shot('a5f-cabinet-open');
  await ovf('cabinet');
  // (g) lap times are not whole sim steps: a driven time trial gives distinct laps
  await jump(4);
  await p.click('[data-act=timeTrial]');
  await p.waitForTimeout(1500);
  await p.evaluate(() => {
    const r = RCM.RaceView.race(), c = r.cars[0]; let k = 0;
    window._tt = setInterval(() => { k++; r.input.steer = Math.sin(k / 40) * 0.12; r.input.brake = c.adv != null && c.v > c.adv * 1.03; }, 16);
  });
  await p.click('.race-speed button[data-s="4"]').catch(() => { });
  let laps = [];
  for (let i = 0; i < 400; i++) {
    const st = await p.evaluate(() => { const r = RCM.RaceView.race(); return { n: r.cars[0].lapTimes.length, done: r.done, l: r.cars[0].lapTimes.slice() }; });
    laps = st.l; if (st.n >= 3 || st.done) break;
    await p.waitForTimeout(300);
  }
  await p.evaluate(() => clearInterval(window._tt));
  console.log('time trial laps:', laps.map((x) => x.toFixed(4)).join(' '));
  const stp = 1 / 60;
  if (laps.length < 2) fail('time trial produced fewer than 2 laps');
  else if (laps.every((x) => Math.abs(x / stp - Math.round(x / stp)) < 1e-6)) fail('lap times are still whole sim steps');
  if (new Set(laps.map((x) => x.toFixed(4))).size !== laps.length) fail('identical lap times');

  console.log(errors.length ? errors.join('\n') : 'NO ERRORS');
  await b.close();
})();
