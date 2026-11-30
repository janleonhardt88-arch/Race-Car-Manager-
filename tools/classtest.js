// Screenshots of races in several classes: node tools/classtest.js outdir
const { chromium, devices } = require('playwright');
(async () => {
  const out = process.argv[2] || '.';
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  await ctx.addInitScript(() => { try { sessionStorage.setItem('rcm_intro', '1'); } catch (e) {} });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
  p.on('dialog', (d) => d.accept());
  await p.goto('http://localhost:8765/index.html');
  await p.click('[data-act=goNew]');
  await p.click('[data-act=startCareer]');
  for (const [ci, rain, night] of [[3, 100, false], [6, 0, false], [10, 0, true], [12, 0, false], [14, 0, false], [16, 0, false]]) {
    await p.evaluate(([ci, rain, night]) => {
      RCM.Game.debugJump(ci);
      const s = RCM.Game.state; s.calendar[0].weather.chance = rain; s.calendar[0].night = night;
      RCM.UI.show('hq');
    }, [ci, rain, night]);
    await p.click('[data-act=weekend]');
    await p.click('[data-act=quali]');
    await (async () => { if (await p.$('[data-act=doQuali]')) await p.click('[data-act=doQuali]'); if (!(await p.$('[data-act=startRace]'))) await p.click('[data-act=toStrategy]'); await p.click('[data-act=startRace]'); })();
    await p.waitForTimeout(4000);
    await p.click('.race-speed [data-s="4"]');
    await p.waitForTimeout(5000);
    await p.screenshot({ path: `${out}/class-${ci}.png` });
    await p.click('.race-speed button:last-child'); await p.click('.race-speed button:last-child');
    await p.waitForTimeout(400);
    await p.click('.race-results-btn');
    await p.click('[data-act=afterResults]');
    await p.evaluate(() => { const m = document.getElementById('modal'); m.classList.remove('open'); m.innerHTML = ''; });
  }
  console.log(errors.length ? errors.join('\n') : 'NO ERRORS');
  await b.close();
})();
