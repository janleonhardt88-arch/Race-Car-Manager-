// Drive-mode extras: node tools/driveextratest.js outdir (server on :8765)
// Time trial with ghost + best lap, driven qualifying lap, pit stop timing
// game (hit, miss, timeout), tilt steering fallback, old-save migration.
const { chromium } = require('playwright');
const F = require('./flow');
(async () => {
  const out = process.argv[2] || '.';
  const b = await chromium.launch();
  const { p, errors } = await F.newPhone(b, { locale: 'de-DE' });
  const fail = (m) => { errors.push('FAIL ' + m); console.log('FAIL ' + m); };
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(800);
  await p.click('[data-act=goNew]'); await p.click('[data-act=startCareer]'); await p.waitForTimeout(300);
  await p.evaluate(() => { RCM.Game.debugJump(5); RCM.UI.show('hq'); });

  // In-page bot for solo runs: brake on the advice, hold the centre line.
  // slowLap: brake earlier on that lap (so the ghost pulls away).
  const startSoloBot = (slowLap) => p.evaluate((slowLap) => {
    clearInterval(window._bot);
    window._bot = setInterval(() => {
      const r = RCM.RaceView.race(); if (!r) return;
      const c = r.cars.find((x) => x.e.manual); if (!c) return;
      const k = c.lap === slowLap ? 0.9 : 1.03;
      r.input.brake = c.adv != null && c.v > c.adv * k;
      r.input.steer = Math.max(-1, Math.min(1, -c.lat * 3));
    }, 16);
  }, slowLap == null ? -9 : slowLap);
  const stopBot = () => p.evaluate(() => clearInterval(window._bot));
  const speed4 = () => p.evaluate(() => { const bt = document.querySelector('.race-speed button[data-s="4"]'); if (bt) bt.click(); });
  const waitDone = async (ms) => {
    for (let i = 0; i < ms / 200; i++) {
      if (await p.$('.race-results-btn')) return true;
      await p.waitForTimeout(200);
    }
    return false;
  };

  // ---------- 1. Time trial, first run (+ tilt steering fallback during the countdown) ----------
  await p.screenshot({ path: out + '/x1-hq.png', fullPage: true });
  await p.click('[data-act=timeTrial]');
  await p.waitForTimeout(300);
  // Tilt toggle: headless Chromium has no motion sensor (and denies the permission)
  // -> the toggle must switch itself off with a toast; the buttons keep working.
  await p.click('.dp-tilt');
  await p.waitForTimeout(400);
  const tiltOn1 = await p.evaluate(() => document.querySelector('.dp-tilt').classList.contains('on'));
  await p.waitForTimeout(1500);
  const tilt1 = await p.evaluate(() => ({ on: document.querySelector('.dp-tilt').classList.contains('on'), toast: document.getElementById('toast').textContent, pref: localStorage.getItem('rcm_tilt') }));
  await p.screenshot({ path: out + '/x2-tilt-fallback.png' });
  console.log('tilt without sensor:', JSON.stringify(tilt1), 'on while waiting:', tiltOn1);
  if (tilt1.on || !/nicht verfügbar|Kein Zugriff/.test(tilt1.toast) || tilt1.pref !== '0') fail('tilt fallback');
  // With a granted permission (as on iOS after the tap) and (synthetic) sensor
  // data the toggle stays on and steers analog with a dead zone.
  await p.evaluate(() => { if (window.DeviceOrientationEvent) DeviceOrientationEvent.requestPermission = () => Promise.resolve('granted'); });
  await p.click('.dp-tilt');
  const tilt2 = await p.evaluate(async () => {
    const fire = (g) => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 30, gamma: g }));
    fire(13); await new Promise((r) => setTimeout(r, 1700));
    const r = RCM.RaceView.race(); const o = { on: document.querySelector('.dp-tilt').classList.contains('on'), steerHalf: r.input.steer };
    fire(2); o.steerDead = r.input.steer; fire(-40); o.steerFull = r.input.steer;
    o.pref = localStorage.getItem('rcm_tilt');
    return o;
  });
  console.log('tilt with sensor:', JSON.stringify(tilt2));
  if (!tilt2.on || Math.abs(tilt2.steerHalf - 0.5) > 0.01 || tilt2.steerDead !== 0 || tilt2.steerFull !== -1 || tilt2.pref !== '1') fail('tilt with sensor');
  await p.click('.dp-tilt'); // off again for the bot
  await startSoloBot(); await speed4();
  if (!(await waitDone(40000))) fail('time trial 1 did not finish');
  await p.screenshot({ path: out + '/x3-tt-done.png' });
  await p.click('.race-results-btn'); await p.waitForTimeout(400);
  await stopBot();
  await p.screenshot({ path: out + '/x4-tt-modal.png' });
  const tt1 = await p.evaluate(() => { const S = RCM.Game.state, k = RCM.Game.ttKey(); const r = S.tt[k]; return { key: k, best: r && r.best, n: r && r.g && r.g.d.length, bytes: JSON.stringify(S.tt).length }; });
  console.log('time trial 1 stored:', JSON.stringify(tt1));
  if (!tt1.best || !(tt1.n > 50)) fail('best lap / ghost not stored');
  await p.click('[data-act=closeModal]'); await p.waitForTimeout(300);
  await p.screenshot({ path: out + '/x5-hq-best.png' });
  if (!(await p.$('.tt-line'))) fail('best lap not on the track card');

  // ---------- 2. Time trial, second run: the ghost must be shown ----------
  await p.click('[data-act=timeTrial]');
  await p.waitForTimeout(3600);
  await startSoloBot(0);
  let ghostSeen = false, shot = false;
  for (let i = 0; i < 120; i++) {
    const st = await p.evaluate(() => { const r = RCM.RaceView.race(), c = r.cars[0]; return { g: !!r._ghostOn, lap: c.lap, t: r.time - c.lapStart, delta: document.querySelector('.tt-delta').textContent }; });
    if (st.g) ghostSeen = true;
    if (st.g && !shot && st.lap === 0 && st.t > 4) { await p.screenshot({ path: out + '/x6-tt-ghost.png' }); shot = true; console.log('ghost on, live delta', st.delta); }
    if (shot) break;
    await p.waitForTimeout(150);
  }
  if (!ghostSeen) fail('ghost not shown on the second run');
  await speed4();
  if (!(await waitDone(40000))) fail('time trial 2 did not finish');
  await p.click('.race-results-btn'); await p.waitForTimeout(400); await stopBot();
  await p.screenshot({ path: out + '/x7-tt2-modal.png' });
  const tt2 = await p.evaluate(() => { const S = RCM.Game.state, r = S.tt[RCM.Game.ttKey()]; return { best: r.best, rp: S.rd.rp, laps: RCM.RaceView.race().cars[0].lapTimes }; });
  console.log('time trial 2:', JSON.stringify(tt2), 'best before', tt1.best);
  if (tt2.best > tt1.best) fail('best lap got worse');
  await p.click('[data-act=closeModal]');

  // ---------- 3. Driven qualifying lap ----------
  await p.click('[data-act=weekend]'); await p.click('[data-act=quali]');
  await p.click('[data-act=drivePick][data-k="0"]');
  await p.click('.q-drive');
  await p.screenshot({ path: out + '/x8-quali-pick.png', fullPage: true });
  await p.click('[data-act=doQuali]');
  await p.waitForTimeout(300);
  const qTitle = await p.evaluate(() => document.querySelector('.race-ticker').textContent);
  await startSoloBot(); // real time (1x), like a player
  await p.waitForTimeout(3000);
  await p.screenshot({ path: out + '/x9-quali-drive.png' });
  if (!(await waitDone(30000))) fail('quali lap did not finish');
  await p.click('.race-results-btn'); await p.waitForTimeout(400); await stopBot();
  await p.screenshot({ path: out + '/x10-quali-result.png', fullPage: true });
  const q = await p.evaluate(() => {
    const cards = [...document.querySelectorAll('.card.prep')].map((c) => c.textContent.replace(/\s+/g, ' ').trim());
    const rows = [...document.querySelectorAll('.grid-list .tr')].map((r) => r.textContent.trim());
    return { cards, n: rows.length, me: [...document.querySelectorAll('.grid-list .tr.me .p')].map((x) => +x.textContent) };
  });
  console.log('quali ticker:', qTitle);
  console.log('quali result:', JSON.stringify(q));
  if (q.n < 4 || q.me.length !== 2 || !q.cards.some((c) => /Deine Runde/.test(c))) fail('driven quali result');

  // ---------- 4. Pit stop timing game in the race (drive mode) ----------
  if (await p.$('[data-act=toStrategy]')) await p.click('[data-act=toStrategy]');
  await p.click('[data-act=startRace]');
  await p.waitForTimeout(4200);
  // Race bot as in drivetest + pit game player: mode 'hit' taps in the green, 'miss' taps at once.
  await p.evaluate(() => {
    const r = RCM.RaceView.race(), c = r.cars.find((x) => x.e.manual), L = r.track.length, PG = r.pitGame;
    window._pg = { mode: 'hit', log: [] };
    let side = 1;
    window._bot = setInterval(() => {
      r.input.brake = c.adv != null && c.v > c.adv * 1.03;
      let ah = null, g0 = 1e9;
      r.cars.forEach((o) => { if (o === c || o.status !== 'run') return; const g = ((o.d - c.d) % L + L) % L; if (g > 0 && g < 70 && g < g0) { g0 = g; ah = o; } });
      let tgt = 0;
      if (ah) { if (g0 < 16) { if (Math.abs(c.lat - ah.lat) < 0.75) side = ah.lat > 0 ? -1 : 1; tgt = Math.max(-1, Math.min(1, ah.lat + side * 0.95)); } else tgt = ah.lat; }
      r.input.steer = Math.max(-1, Math.min(1, (tgt - c.lat) * 3));
      if (c.status === 'pit' && c.pitPhase === 2 && c.pitGame === 'wait') {
        const pos = (r.time - c.pitGameT0) / PG.sweep;
        const go = window._pg.mode === 'hit' ? pos > (PG.g0 + PG.g1) / 2 - 0.03 : window._pg.mode === 'miss';
        if (go) document.querySelector('.pg-stop').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
      }
    }, 16);
  });
  const pitRun = async (mode, label) => {
    // Wait until the car is back on track (a request made in the box would be dropped).
    for (let i = 0; i < 100; i++) {
      if (await p.evaluate(() => RCM.RaceView.race().cars.find((x) => x.e.manual).status === 'run')) break;
      await p.waitForTimeout(100);
    }
    const pits0 = await p.evaluate((mode) => { window._pg.mode = mode; const r = RCM.RaceView.race(), c = r.cars.find((x) => x.e.manual); r.command(c.id, 'pit', 'M'); return c.pits; }, mode);
    let shotLive = false, res = null;
    for (let i = 0; i < 300; i++) {
      const st = await p.evaluate(() => { const c = RCM.RaceView.race().cars.find((x) => x.e.manual); return { s: c.status, ph: c.pitPhase, g: c.pitGame, pt: c.pitTime, d: c.pitGameD || 0, lap: c.lap, pits: c.pits }; });
      if (mode === 'none' && st.s === 'pit' && st.ph === 2 && st.g === 'wait' && !shotLive) { await p.screenshot({ path: out + '/x11-pit-live.png' }); shotLive = true; }
      if (st.pits > pits0 && st.g && st.g !== 'wait') { res = st; break; }
      await p.waitForTimeout(100);
    }
    await p.waitForTimeout(150);
    await p.screenshot({ path: out + '/x12-pit-' + label + '.png' });
    console.log('pit stop', label + ':', JSON.stringify(res));
    return res;
  };
  // 'none' first so the live bar can be photographed; it is a normal stop on timeout.
  const rNone = await pitRun('none', 'timeout');
  if (!rNone || rNone.g !== 'ok') fail('pit game timeout should give a normal stop');
  const rHit = await pitRun('hit', 'hit');
  if (!rHit || rHit.g !== 'perfect' || !(rHit.d < 0)) fail('pit game hit');
  const rMiss = await pitRun('miss', 'miss');
  if (!rMiss || rMiss.g !== 'miss' || !(rMiss.d > 0)) fail('pit game miss (may need an earlier stop if the race ran out of laps)');
  await stopBot();

  // ---------- 5. Pit game never runs for AI cars; WATCH races stay deterministic ----------
  const det = await p.evaluate(() => {
    const G = RCM.Game, S = G.state, b = G.buildEntries({}, 42);
    const run = (manualPit) => {
      const ents = RCM.Sim.gridOrder(b.entries.map((e) => Object.assign({}, e)), b.track, S.classIdx, 42);
      const r = RCM.Sim.create({ classIdx: S.classIdx, track: b.track, laps: 5, entries: ents, seed: 42, weather: { type: 'dry' } });
      let games = 0;
      for (let i = 0; i < 60 * 200 && !r.done; i++) { r.step(1 / 60); r.cars.forEach((c) => { if (c.pitGame) games++; }); }
      return { order: r.results().map((x) => x.id + ':' + x.pits).join(','), games };
    };
    const a = run(), c = run();
    return { same: a.order === c.order, games: a.games + c.games };
  });
  console.log('watch-mode determinism:', JSON.stringify(det));
  if (!det.same || det.games) fail('watch mode determinism / pit game leak');

  // ---------- 6. Old save without time trial data still loads ----------
  const mig = await p.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => { try { const v = JSON.parse(localStorage.getItem(k)); return v && v.team && v.calendar; } catch (e) { return false; } });
    const sv = JSON.parse(localStorage.getItem(key)); delete sv.tt; delete sv.ttRw;
    localStorage.setItem(key, JSON.stringify(sv));
    const S = RCM.Game.load();
    return { ok: !!S, tt: S && typeof S.tt === 'object' && !Array.isArray(S.tt) };
  });
  console.log('old save migration:', JSON.stringify(mig));
  if (!mig.ok || !mig.tt) fail('old save migration');

  console.log(errors.length ? errors.join('\n') : 'NO ERRORS');
  await b.close();
})();
