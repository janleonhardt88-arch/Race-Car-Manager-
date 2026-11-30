// Drive mode: node tools/drivetest.js outdir (server on :8765)
const { chromium } = require('playwright');
const F = require('./flow');
(async () => {
  const out = process.argv[2] || '.';
  const b = await chromium.launch();
  const { p, errors } = await F.newPhone(b, { locale: 'de-DE' });
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(800);
  await p.click('[data-act=goNew]'); await p.click('[data-act=startCareer]'); await p.waitForTimeout(300);
  await p.evaluate(() => { RCM.Game.debugJump(4); RCM.UI.show('hq'); });
  await p.click('[data-act=weekend]'); await p.click('[data-act=quali]');
  await p.click('[data-act=drivePick][data-k="0"]');   // asked once per weekend, before qualifying
  if (await p.$('[data-act=doQuali]')) await p.click('[data-act=doQuali]');
  if (!(await p.$('[data-act=startRace]'))) await p.click('[data-act=toStrategy]');
  await p.screenshot({ path: out + '/d1-pick.png', fullPage: true });
  await p.click('[data-act=startRace]');
  await p.waitForTimeout(4500);
  // Simple driver: brake on warning, steer back to centre.
  // Simple driver in the page: brake when too fast, tuck in behind the car ahead,
  // pull out once the slipstream is charged.
  await p.evaluate(() => {
    const r = RCM.RaceView.race(), c = r.cars.find((x) => x.e.manual), L = r.track.length;
    let side = 1;
    window._bot = setInterval(() => {
      r.input.brake = c.adv != null && c.v > c.adv * 1.03;
      let ah = null, g0 = 1e9;
      r.cars.forEach((o) => { if (o === c || o.status !== 'run') return; const g = ((o.d - c.d) % L + L) % L; if (g > 0 && g < 70 && g < g0) { g0 = g; ah = o; } });
      let tgt = 0;
      if (ah) { if ((c.sling || 0) > 0.6 || g0 < 16) { if (Math.abs(c.lat - ah.lat) < 0.75) side = ah.lat > 0 ? -1 : 1; tgt = Math.max(-1, Math.min(1, ah.lat + side * 0.95)); } else tgt = ah.lat; }
      r.input.steer = Math.max(-1, Math.min(1, (tgt - c.lat) * 3));
    }, 16);
  });
  let n = 0;
  for (let i = 0; i < 250; i++) {
    const st = await p.evaluate(() => { const r = RCM.RaceView.race(); const c = r.cars.find((x) => x.e.manual); return { draft: c.draft, sling: c.sling || 0, slingT: c.slingT || 0, done: r.done || c.status !== 'run' }; });
    if (st.done) break;
    if (n === 0 && st.draft > 0.6 && st.sling > 0.3) { await p.screenshot({ path: out + '/d2-draft.png' }); n = 1; }
    if (n === 1 && st.slingT > 0.5) { await p.screenshot({ path: out + '/d2-sling.png' }); n = 2; }
    await p.waitForTimeout(100);
  }
  await p.evaluate(() => clearInterval(window._bot));
  // Hold the right button for a moment via real touch/pointer.
  const btn = await p.$('.dp-steer:last-child');
  if (btn) { const bb = await btn.boundingBox(); await p.mouse.move(bb.x + 10, bb.y + 10); await p.mouse.down(); await p.waitForTimeout(400); await p.mouse.up(); }
  const res = await p.evaluate(() => { const r = RCM.RaceView.race(); const c = r.cars.find((x) => x.e.manual); return { pos: c.pos, lap: c.lap, status: c.status, spins: c.mistakes }; });
  console.log('driven car after ~25s:', JSON.stringify(res));
  await p.screenshot({ path: out + '/d3-drive-later.png' });
  console.log(errors.length ? errors.join('\n') : 'NO ERRORS');
  await b.close();
})();
