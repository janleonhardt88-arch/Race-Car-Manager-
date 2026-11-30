// Specials, events, save backup: node tools/featuretest.js outdir (server on :8765)
const { chromium } = require('playwright');
const F = require('./flow');
(async () => {
  const out = process.argv[2] || '.';
  const b = await chromium.launch();
  const { p, errors } = await F.newPhone(b, { locale: 'de-DE' });
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(600);
  await p.click('[data-act=goNew]'); await p.click('[data-act=startCareer]'); await p.waitForTimeout(300);
  // 1) Elimination special in a later class.
  await p.evaluate(() => { RCM.Game.debugJump(4); const s = RCM.Game.state; s.calendar[0].special = 'elimination'; RCM.UI.show('hq'); });
  await p.screenshot({ path: out + '/f1-hq-special.png' });
  await F.startRace(p);
  await p.waitForTimeout(9000);
  await p.screenshot({ path: out + '/f2-race-wide.png' });
  await F.finishRace(p);
  await p.waitForTimeout(300);
  await p.screenshot({ path: out + '/f3-results-special.png', fullPage: true });
  const elim = await p.evaluate(() => RCM.Game.state.calendar[0].result.filter((r) => r.dnf === 'Eliminated').length);
  const pts = await p.evaluate(() => Object.keys(RCM.Game.state.standings.teams).length);
  console.log('eliminated cars:', elim, ' standings entries after special (should be 0):', pts);
  await p.click('[data-act=afterResults]').catch(() => {});
  await p.evaluate(() => RCM.UI.show('hq'));
  // 2) Event modal.
  await p.evaluate(() => { const s = RCM.Game.state; s.stats.races = 10; for (let i = 0; i < 200 && !RCM.Events.roll(); i++); RCM.UI.showEvent(); });
  await p.waitForTimeout(200);
  await p.screenshot({ path: out + '/f4-event.png' });
  await p.click('[data-act=evChoice][data-i="1"]');
  await p.waitForTimeout(200);
  await p.screenshot({ path: out + '/f5-event-result.png' });
  await p.click('[data-act=evDone]');
  // 3) Backup and restore.
  const money0 = await p.evaluate(() => RCM.Game.state.money);
  await p.click('[data-act=menu]'); await p.click('[data-act=settings]'); await p.click('[data-act=exportSave]');
  await p.screenshot({ path: out + '/f6-export.png' });
  const code = await p.$eval('#saveCode', (t) => t.value);
  await p.evaluate(() => { RCM.Game.state.money = 1; RCM.Game.save(); });
  await p.click('[data-act=settings]'); await p.click('[data-act=importSave]');
  await p.fill('#importCode', code);
  await p.click('[data-act=doImport]'); await p.click('[data-act=askYes]');
  await p.waitForTimeout(300);
  const money1 = await p.evaluate(() => RCM.Game.state.money);
  console.log('restore ok:', money0 === money1, money0, money1, 'code length', code.length);
  // 4) Each special type races once headless-in-page.
  for (const sp of ['night', 'rain', 'reverse', 'endurance', 'allstar']) {
    await p.evaluate((sp) => { const s = RCM.Game.state; s.pending = null; s.calendar[s.raceIdx].special = sp; if (sp === 'rain') s.calendar[s.raceIdx].weather = { chance: 100, forced: 'wet' }; RCM.UI.show('hq'); }, sp);
    await F.startRace(p);
    await F.finishRace(p);
    const info = await p.evaluate(() => ({ sp: RCM.Game.state.lastResult.special, prize: RCM.Game.state.lastResult.prize, n: RCM.Game.state.calendar.length }));
    console.log('special', sp, JSON.stringify(info));
    await p.click('[data-act=afterResults]');
    await p.evaluate(() => { document.getElementById('modal').classList.remove('open'); });
  }
  console.log(errors.length ? errors.join('\n') : 'NO ERRORS');
  await b.close();
})();
