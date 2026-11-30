// Shared Playwright helpers for the test scripts.
exports.newPhone = async (b, opts) => {
  const { devices } = require('playwright');
  const ctx = await b.newContext({ ...devices['iPhone 13'], ...(opts || {}) });
  await ctx.addInitScript(() => { try { sessionStorage.setItem('rcm_intro', '1'); } catch (e) {} });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('CONSOLE ' + m.text()); });
  return { p, errors };
};
// HQ -> weekend -> qualifying -> (strategy) -> race start.
exports.startRace = async (p) => {
  await p.click('[data-act=weekend]');
  await p.click('[data-act=quali]');
  if (await p.$('[data-act=doQuali]')) await p.click('[data-act=doQuali]');
  if (!(await p.$('[data-act=startRace]')) && (await p.$('[data-act=toStrategy]'))) await p.click('[data-act=toStrategy]');
  await p.click('[data-act=startRace]');
};
// Skip to the end of a running race and open the results.
exports.finishRace = async (p) => {
  await p.waitForTimeout(4500);
  const skip = '.race-speed button:last-child';
  await p.click(skip); await p.click(skip);
  await p.waitForSelector('.race-results-btn', { timeout: 20000 });
  await p.click('.race-results-btn');
};
