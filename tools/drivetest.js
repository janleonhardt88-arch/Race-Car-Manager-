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
  if (await p.$('[data-act=doQuali]')) await p.click('[data-act=doQuali]');
  if (!(await p.$('[data-act=startRace]'))) await p.click('[data-act=toStrategy]');
  await p.click('[data-act=drivePick][data-k="0"]');
  await p.screenshot({ path: out + '/d1-pick.png', fullPage: true });
  await p.click('[data-act=startRace]');
  await p.waitForTimeout(4500);
  // Simple driver: brake on warning, steer back to centre.
  const t0 = Date.now();
  let shot = false;
  while (Date.now() - t0 < 25000) {
    const st = await p.evaluate(() => { const r = RCM.RaceView.race(); const c = r.cars.find((x) => x.e.manual); return { lat: c.lat, warn: c.adv != null && c.v > c.adv, done: r.done }; });
    if (st.done) break;
    await p.evaluate((st) => { const r = RCM.RaceView.race(); r.input.brake = st.warn; r.input.steer = Math.max(-1, Math.min(1, -st.lat * 2)); }, st);
    if (!shot && Date.now() - t0 > 6000) { await p.screenshot({ path: out + '/d2-drive.png' }); shot = true; }
    await p.waitForTimeout(100);
  }
  // Hold the right button for a moment via real touch/pointer.
  const btn = await p.$('.dp-steer:last-child');
  if (btn) { const bb = await btn.boundingBox(); await p.mouse.move(bb.x + 10, bb.y + 10); await p.mouse.down(); await p.waitForTimeout(400); await p.mouse.up(); }
  const res = await p.evaluate(() => { const r = RCM.RaceView.race(); const c = r.cars.find((x) => x.e.manual); return { pos: c.pos, lap: c.lap, status: c.status, spins: c.mistakes }; });
  console.log('driven car after ~25s:', JSON.stringify(res));
  await p.screenshot({ path: out + '/d3-drive-later.png' });
  console.log(errors.length ? errors.join('\n') : 'NO ERRORS');
  await b.close();
})();
