// Package C (3D scene): node tools/pkgctest.js outdir (server on :8765, German UI, 390x844)
// 1 frame time 2D vs 3D (watched race, class 4)
// 2 watched races in the 3D camera: classes 0, 4, 10 (night), 12 (neon), 15 (space)
// 3 drive mode in the same classes
// 4 tunnel (class 14) and jump (class 6) in 2D and 3D
// 5 rain spray in 3D (class 5), photo mode in 3D (saved photo written to the outdir)
const { chromium } = require('playwright');
const fs = require('fs');
const F = require('./flow');
(async () => {
  const out = process.argv[2] || '.';
  const only = process.argv[3] || '';
  const b = await chromium.launch();
  const { p, errors } = await F.newPhone(b, { locale: 'de-DE', viewport: { width: 390, height: 844 } });
  const fail = (m) => { errors.push('FAIL ' + m); console.log('FAIL ' + m); };
  const shot = (n) => p.screenshot({ path: out + '/' + n + '.png' });
  const want = (k) => !only || only.split(',').includes(k);
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1200);
  await p.click('[data-act=goNew]'); await p.click('[data-act=startCareer]'); await p.waitForTimeout(300);
  const closeAll = () => p.evaluate(() => { document.querySelectorAll('#modal.open').forEach((m) => { m.classList.remove('open'); m.innerHTML = ''; }); });
  // Jump to a class/track, set the camera, optionally drive, and start the race.
  const toRace = async (ci, ti, o) => {
    o = o || {};
    await p.evaluate(([ci, ti, o]) => {
      const G = RCM.Game, s = G.state;
      G.debugJump(ci); s.calendar.forEach((e) => { e.special = null; }); s.calendar[s.raceIdx].track = ti; s.money = 9e6; s.tutorial = 99;
      if (o.weather) { window._rw = window._rw || G.rollWeather; G.rollWeather = () => Object.assign({}, o.weather); }
      else if (window._rw) G.rollWeather = window._rw;
      try { localStorage.setItem('rcm_cam', o.cam || 'tilt'); } catch (e) { /* ignore */ }
      RCM.UI.show('hq');
    }, [ci, ti, o]);
    await p.click('[data-act=weekend]'); await p.click('[data-act=quali]');
    if (o.drive && (await p.$('[data-act=drivePick][data-k="0"]'))) await p.click('[data-act=drivePick][data-k="0"]');
    else if (await p.$('[data-act=drivePick][data-k="-1"]')) await p.click('[data-act=drivePick][data-k="-1"]');
    if (await p.$('[data-act=doQuali]')) await p.click('[data-act=doQuali]');
    if (!(await p.$('[data-act=startRace]')) && (await p.$('[data-act=toStrategy]'))) await p.click('[data-act=toStrategy]');
    await p.click('[data-act=startRace]');
    await p.waitForSelector('.race-canvas-wrap canvas');
  };
  const leave = async () => {
    await p.evaluate(() => { clearInterval(window._bot); const r = RCM.RaceView.race(); if (r) { r.input.brake = false; } });
    if (await p.$('.pb-close')) await p.click('.pb-close').catch(() => {});
    await p.evaluate(() => { const bt = document.querySelector('.race-speed button[data-s="1"]'); if (bt) bt.click(); });
    const sk = '.race-speed button:last-child';
    for (let i = 0; i < 4 && !(await p.$('.race-results-btn')); i++) { await p.click(sk).catch(() => {}); await p.waitForTimeout(300); }
    await p.waitForSelector('.race-results-btn', { timeout: 60000 }); await p.click('.race-results-btn');
    await p.waitForTimeout(300);
    if (await p.$('[data-act=afterResults]')) await p.click('[data-act=afterResults]');
    await p.waitForTimeout(300); await closeAll();
  };
  const bot = () => p.evaluate(() => {
    clearInterval(window._bot);
    window._bot = setInterval(() => {
      const r = RCM.RaceView.race(); if (!r) return; const c = r.cars.find((x) => x.e.manual); if (!c) return;
      r.input.brake = c.adv != null && c.v > c.adv * 1.03;
      r.input.steer = Math.max(-1, Math.min(1, -c.lat * 3));
    }, 16);
  });
  const setSpeed = (s) => p.evaluate((s) => { const bt = document.querySelector('.race-speed button[data-s="' + s + '"]'); if (bt) bt.click(); }, s);
  const waitPause = (cond, ms) => p.evaluate(([cond, ms]) => new Promise((res) => {
    const f = new Function('r', 'return (' + cond + ')(r)'), t0 = performance.now();
    const tick = () => {
      const r = RCM.RaceView.race();
      if (r && f(r)) { document.querySelector('.race-speed button:nth-child(4)').click(); res(true); return; }
      if (performance.now() - t0 > ms || (r && r.done)) { res(false); return; }
      requestAnimationFrame(tick);
    };
    tick();
  }), [cond.toString(), ms]);
  const resume = () => p.evaluate(() => document.querySelector('.race-speed button:nth-child(4)').click());
  const dismiss = () => p.evaluate(() => { const bt = document.querySelector('.radio-prompt.show button:last-child'); if (bt) bt.click(); });
  const scene = () => p.evaluate(() => { const r = RCM.RaceView.race(); return r && r._scene ? Object.assign({}, r._scene) : null; });
  const checkScene = (tag, sc, needBill) => {
    console.log(tag, 'scene', JSON.stringify(sc));
    if (!sc) { fail(tag + ': no 3D scene info'); return; }
    if (!sc.sky) fail(tag + ': no sky drawn');
    if (needBill && !(sc.bill > 0)) fail(tag + ': no upright scenery');
  };

  // ---------- 1. frame time 2D vs 3D ----------
  if (want('perf')) {
    await toRace(4, 0, { cam: 'top' });
    await p.waitForTimeout(4200);
    const meas = async () => { await p.evaluate(() => RCM.RaceView.perf()); await p.waitForTimeout(5000); return p.evaluate(() => RCM.RaceView.perf()); };
    const m2 = await meas();
    await p.click('.race-cam-btn'); await p.waitForTimeout(1200);
    const m3 = await meas();
    const b3 = await p.evaluate(() => RCM.RaceView._bench ? RCM.RaceView._bench(60) : null);
    await p.click('.race-cam-btn'); await p.waitForTimeout(800);
    const b2 = await p.evaluate(() => RCM.RaceView._bench ? RCM.RaceView._bench(60) : null);
    console.log('PERF 2D frame ' + m2.frameMs + ' ms render ' + m2.renderMs + ' ms (bench ' + b2 + ') | 3D frame ' + m3.frameMs + ' ms render ' + m3.renderMs + ' ms (bench ' + b3 + ')');
    await leave();
  }

  // ---------- 2+3. watched 3D and drive mode ----------
  const CASES = [[0, 0, 'suburb'], [4, 0, 'forest'], [10, 1, 'night'], [12, 1, 'neon'], [15, 0, 'space']];
  if (want('watch')) for (const [ci, ti, nm] of CASES) {
    await toRace(ci, ti, { cam: 'tilt' });
    await p.waitForTimeout(7500);
    await shot('c' + ci + '-' + nm + '-3d');
    checkScene('watch ' + ci, await scene(), true);
    await leave();
  }
  if (want('drive')) for (const [ci, ti, nm] of CASES) {
    await toRace(ci, ti, { drive: true });
    await p.waitForSelector('.race.drive'); await p.waitForTimeout(4200);
    await bot();
    await p.waitForTimeout(3500);
    await shot('c' + ci + '-' + nm + '-drive');
    checkScene('drive ' + ci, await scene(), true);
    const mk = await p.evaluate(() => { const r = RCM.RaceView.race(); return r._scene ? r._scene.marker : null; });
    if (!mk) fail('drive ' + ci + ': no player marker');
    await leave();
  }

  // ---------- 4. tunnel and jump ----------
  if (want('tunnel')) {
    await toRace(14, 0, { cam: 'top' });
    await p.waitForTimeout(3800);
    await setSpeed(2);
    const idxOf = '((c, r) => Math.floor((((c.d % r.track.length) + r.track.length) % r.track.length) / 2))';
    const near = (a, b2) => '(r) => { const tn = r.features.tunnels[0]; const c = r.cars.find((x) => x.e.isPlayer); const i = ' + idxOf + '(c, r); return i >= tn.a - ' + a + ' && i <= tn.a - ' + b2 + '; }';
    const inside = '(r) => { const tn = r.features.tunnels[0]; const c = r.cars.find((x) => x.e.isPlayer); const i = ' + idxOf + '(c, r); return i >= tn.a + 4 && i <= tn.a + 14; }';
    if (!(await waitPause(near(22, 12), 60000))) fail('tunnel not reached (2D)');
    await dismiss(); await p.waitForTimeout(300); await shot('t1-tunnel-2d-ahead');
    await resume();
    if (!(await waitPause(inside, 60000))) fail('tunnel inside not reached (2D)');
    await dismiss(); await p.waitForTimeout(300); await shot('t2-tunnel-2d-inside');
    await p.click('.race-cam-btn'); await p.waitForTimeout(300);
    await resume();
    if (!(await waitPause(near(34, 22), 60000))) fail('tunnel not reached (3D)');
    await dismiss(); await p.waitForTimeout(300); await shot('t3-tunnel-3d-ahead');
    await resume();
    if (!(await waitPause(inside, 60000))) fail('tunnel inside not reached (3D)');
    await dismiss(); await p.waitForTimeout(300); await shot('t4-tunnel-3d-inside');
    await leave();
  }
  if (want('jump')) {
    await toRace(6, 0, { cam: 'top' });
    await p.waitForTimeout(3800);
    await setSpeed(2);
    const air = '(r) => { const f = r.cars.find((c) => c.e.isPlayer); return f.airT > f.airMax * 0.35 && f.airT < f.airMax * 0.65; }';
    const ahead = '(r) => { const j = r.features.jumps[0]; const c = r.cars.find((x) => x.e.isPlayer); const i = Math.floor((((c.d % r.track.length) + r.track.length) % r.track.length) / 2); return i >= j.i - 26 && i <= j.i - 16; }';
    if (!(await waitPause(ahead, 60000))) fail('jump approach not reached (2D)');
    await dismiss(); await p.waitForTimeout(300); await shot('j0-jump-2d-ahead');
    await resume();
    if (!(await waitPause(air, 60000))) fail('no jump (2D)');
    await dismiss(); await p.waitForTimeout(300); await shot('j1-jump-2d-air');
    await p.click('.race-cam-btn'); await p.waitForTimeout(300);
    await resume();
    if (!(await waitPause(ahead, 60000))) fail('jump approach not reached (3D)');
    await dismiss(); await p.waitForTimeout(300); await shot('j2-jump-3d-ahead');
    await resume();
    if (!(await waitPause(air, 60000))) fail('no jump (3D)');
    await dismiss(); await p.waitForTimeout(300); await shot('j3-jump-3d-air');
    await leave();
  }

  // ---------- 5. rain and photo mode ----------
  if (want('rain')) {
    await toRace(5, 0, { cam: 'tilt', weather: { type: 'rain', at: 0.02 } });
    await p.waitForTimeout(4000);
    await setSpeed(2);
    await waitPause('(r) => r.wetness > 0.6', 60000);
    await setSpeed(1); await p.waitForTimeout(1500);
    await shot('r1-rain-3d');
    await leave();
  }
  if (want('photo')) {
    await toRace(4, 1, { cam: 'tilt' });
    await p.waitForTimeout(8000);
    await p.click('.race-photo-btn'); await p.waitForTimeout(600);
    await shot('p1-photo-3d');
    await p.click('.pb-zout'); await p.click('.pb-zout'); await p.waitForTimeout(400);
    await shot('p2-photo-3d-zoomout');
    await p.click('.pb-save'); await p.waitForTimeout(800);
    const src = await p.evaluate(() => (document.querySelector('.pr-img') || {}).src || '');
    if (!src.startsWith('data:image/jpeg')) fail('photo not saved');
    else fs.writeFileSync(out + '/p3-saved-photo.jpg', Buffer.from(src.split(',')[1], 'base64'));
    await p.click('.pr-close'); await p.click('.pb-close'); await p.waitForTimeout(300);
    await leave();
  }

  // ---------- 6. graceful fallback: the new art fails to load ----------
  if (want('fallback')) {
    const ph = await F.newPhone(b, { locale: 'de-DE', viewport: { width: 390, height: 844 } });
    const q = ph.p;
    await q.route(/(cars-side-hd|cars-rear-hd|scenery-hd|sky-hd)/, (r) => r.abort());
    await q.addInitScript(() => { try { localStorage.setItem('rcm_cam', 'tilt'); } catch (e) { /* ignore */ } });
    await q.goto('http://localhost:8765/index.html'); await q.waitForTimeout(1200);
    await q.click('[data-act=goNew]'); await q.click('[data-act=startCareer]'); await q.waitForTimeout(300);
    await q.evaluate(() => { const G = RCM.Game, s = G.state; G.debugJump(4); s.calendar.forEach((e) => { e.special = null; }); s.tutorial = 99; RCM.UI.show('hq'); });
    await F.startRace(q); await q.waitForTimeout(7000);
    await q.screenshot({ path: out + '/f1-fallback-3d.png' });
    const sc = await q.evaluate(() => Object.assign({}, RCM.RaceView.race()._scene));
    console.log('fallback scene', JSON.stringify(sc));
    if (sc.sky !== 1 || sc.bill !== 0 || !(sc.cars > 0)) fail('fallback scene not as expected');
    ph.errors.forEach((e) => errors.push('fallback: ' + e));
  }

  console.log(errors.length ? errors.join('\n') : 'NO ERRORS');
  await b.close();
})();
