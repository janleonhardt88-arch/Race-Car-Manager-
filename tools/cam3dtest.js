// 3D chase view screenshots for several classes: node tools/cam3dtest.js outdir
const { chromium } = require('playwright');
const F = require('./flow');
(async () => {
  const out = process.argv[2] || '.';
  const b = await chromium.launch();
  const { p, errors } = await F.newPhone(b);
  await p.addInitScript(() => { try { localStorage.setItem('rcm_cam', 'tilt'); } catch (e) {} });
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(800);
  await p.click('[data-act=goNew]'); await p.click('[data-act=startCareer]');
  for (const ci of [1, 4, 5, 8, 13, 15]) {
    await p.evaluate((ci) => { RCM.Game.debugJump(ci); const s = RCM.Game.state; s.calendar[s.raceIdx].special = null; RCM.UI.show('hq'); }, ci);
    await F.startRace(p);
    await p.waitForTimeout(7000);
    await p.screenshot({ path: `${out}/cam-${ci}.png`, clip: { x: 0, y: 0, width: 390, height: 360 } });
    await F.finishRace(p);
    await p.click('[data-act=afterResults]');
    await p.evaluate(() => { const m = document.getElementById('modal'); m.classList.remove('open'); m.innerHTML = ''; });
  }
  console.log(errors.length ? errors.join('\n') : 'NO ERRORS');
  await b.close();
})();
