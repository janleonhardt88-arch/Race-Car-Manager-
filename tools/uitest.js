// Smoke test: node tools/uitest.js [outdir]  (needs a server on :8765)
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
  await p.waitForTimeout(800);
  const shot = (n) => p.screenshot({ path: out + '/' + n + '.png' });
  await shot('01-title');
  await p.click('[data-act=goNew]');
  await p.fill('#teamName', 'Pixel Pistons');
  await p.click('[data-act=startCareer]');
  await p.waitForTimeout(300);
  await shot('02-hq');
  for (const t of ['team', 'car', 'office', 'season']) { await p.click(`#tabs [data-tab=${t}]`); await p.waitForTimeout(200); await shot('03-' + t); }
  await p.click('[data-act=sub][data-s=season][data-k=ladder]'); await shot('03-ladder');
  await p.click('#tabs [data-tab=office]'); await p.click('[data-act=sub][data-s=office][data-k=sponsors]'); await p.click('[data-act=sign]'); await p.waitForTimeout(200);
  await p.click('#tabs [data-tab=hq]');
  await p.click('[data-act=weekend]'); await p.waitForTimeout(200); await shot('04-prerace');
  await p.click('[data-act=quali]'); await p.waitForTimeout(200); await shot('05-quali');
  await (async () => { if (await p.$('[data-act=doQuali]')) await p.click('[data-act=doQuali]'); if (!(await p.$('[data-act=startRace]'))) await p.click('[data-act=toStrategy]'); await p.click('[data-act=startRace]'); })();
  await p.waitForTimeout(6000); await shot('06-race');
  await p.click('.race-view-btn'); await p.waitForTimeout(500); await shot('07-race-map');
  await p.click('.race-view-btn');
  await p.click('.race-speed button:last-child'); await p.click('.race-speed button:last-child');
  await p.waitForTimeout(1500); await shot('08-race-done');
  // in-page confirm dialog check
  await p.click('.race-results-btn'); await p.click('[data-act=afterResults]');
  await p.click('#tabs [data-tab=team]'); await p.click('[data-act=sub][data-s=team][data-k=market]'); await p.click('[data-act=mkToggle]'); await p.click('[data-act=hire][data-seat="0"]'); await p.waitForTimeout(200); await shot('08b-ask');
  await p.click('[data-act=askYes]'); await p.waitForTimeout(200);
  await p.click('#tabs [data-tab=hq]'); await p.click('[data-act=weekend]'); await p.click('[data-act=quali]'); await (async () => { if (await p.$('[data-act=doQuali]')) await p.click('[data-act=doQuali]'); if (!(await p.$('[data-act=startRace]'))) await p.click('[data-act=toStrategy]'); await p.click('[data-act=startRace]'); })();
  await p.waitForTimeout(4000); await p.click('.race-speed button:last-child'); await p.click('.race-speed button:last-child'); await p.waitForTimeout(800);
  await p.click('.race-results-btn'); await p.waitForTimeout(300); await shot('09-results');
  await p.click('[data-act=afterResults]'); await p.waitForTimeout(300); await shot('10-hq2');
  console.log(errors.length ? errors.join('\n') : 'NO ERRORS');
  await b.close();
})();
