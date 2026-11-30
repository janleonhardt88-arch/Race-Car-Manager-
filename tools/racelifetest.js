// Race life: node tools/racelifetest.js outdir (server on :8765)
// Highlights from the replay buffer, weather radar (strategy + race), jumps,
// tunnels, the shortcut toggle, photo mode and the photo album.
const { chromium } = require('playwright');
const F = require('./flow');
(async () => {
  const out = process.argv[2] || '.';
  const b = await chromium.launch();
  const { p, errors } = await F.newPhone(b, { locale: 'de-DE' });
  const fail = (m) => { errors.push('FAIL ' + m); console.log('FAIL ' + m); };
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(800);
  await p.click('[data-act=goNew]'); await p.click('[data-act=startCareer]'); await p.waitForTimeout(300);

  // Jump to a class/track and go through the weekend to the race start.
  const toRace = async (ci, ti, opts) => {
    await p.evaluate(([ci, ti, o]) => {
      RCM.Game.debugJump(ci);
      const S = RCM.Game.state; S.calendar[S.raceIdx].track = ti; S.calendar[S.raceIdx].special = null;
      if (o.weather) { window._rw = window._rw || RCM.Game.rollWeather; RCM.Game.rollWeather = () => Object.assign({}, o.weather); }
      else if (window._rw) RCM.Game.rollWeather = window._rw;
      if (o.cam) try { localStorage.setItem('rcm_cam', o.cam); } catch (e) { /* ignore */ }
      RCM.UI.show('hq');
    }, [ci, ti, { weather: (opts || {}).weather || null, cam: (opts || {}).cam || null }]);
    await p.click('[data-act=weekend]');
    await p.click('[data-act=quali]');
    if (await p.$('[data-act=doQuali]')) await p.click('[data-act=doQuali]');
    if (opts && opts.beforeStrategy) await opts.beforeStrategy();
    if (!(await p.$('[data-act=startRace]')) && (await p.$('[data-act=toStrategy]'))) await p.click('[data-act=toStrategy]');
    if (opts && opts.onStrategy) await opts.onStrategy();
    await p.click('[data-act=startRace]');
  };
  const setSpeed = (s) => p.evaluate((s) => { const bt = document.querySelector('.race-speed button[data-s="' + s + '"]'); if (bt) bt.click(); }, s);
  // Run the race until cond(race) holds, then pause (same frame) - or time out.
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
  const skipToEnd = async () => {
    const skip = '.race-speed button:last-child';
    await p.click(skip); await p.click(skip);
    await p.waitForSelector('.race-results-btn', { timeout: 20000 });
  };
  const radarBand = () => p.evaluate(() => { const u = document.querySelector('.rb-unc'); return u ? { lo: +u.dataset.lo, hi: +u.dataset.hi, label: document.querySelector('.rb-l').textContent } : { label: (document.querySelector('.rb-l') || {}).textContent }; });

  // ---------- 1. Weather class with rain coming: radar before and during ----------
  const RAIN_AT = 0.45;
  await toRace(5, 1, { weather: { type: 'rain', at: RAIN_AT }, cam: 'top', onStrategy: async () => {
    await p.waitForTimeout(200);
    await p.screenshot({ path: out + '/r1-strategy-radar.png' });
    const pre = await radarBand();
    console.log('pre-race radar:', JSON.stringify(pre));
    if (!(pre.lo <= RAIN_AT * 60 && pre.hi >= RAIN_AT * 60)) fail('pre-race band does not contain the rain start');
  } });
  await p.waitForTimeout(3800);
  await setSpeed(4);
  await waitPause('(r) => r.time > 12', 20000);
  const mid = await radarBand();
  const midT = await p.evaluate(() => RCM.RaceView.race().time);
  await p.screenshot({ path: out + '/r2-race-radar.png' });
  console.log('race radar at', midT.toFixed(1), JSON.stringify(mid));
  if (!(mid.lo <= RAIN_AT * 60 && mid.hi >= RAIN_AT * 60)) fail('race band does not contain the rain start');
  if (!(mid.hi - mid.lo < 40)) fail('band did not narrow');
  await resume();
  await waitPause('(r) => r.time > ' + (RAIN_AT * 60 + 3), 30000);
  const wet = await radarBand();
  await p.screenshot({ path: out + '/r3-race-raining.png' });
  console.log('radar after rain start:', JSON.stringify(wet));
  if (!/regnet/.test(wet.label)) fail('radar does not say it is raining');
  await resume();
  await skipToEnd();

  // ---------- 2. Highlights from the replay buffer ----------
  await p.waitForSelector('.race-hl-btn');
  await p.screenshot({ path: out + '/h0-finish.png' });
  const before = await p.evaluate(() => { const r = RCM.RaceView.race(); return { d: r.cars.map((c) => c.d), st: r.cars.map((c) => c.status), rec: r._life.rec.samples(), bytes: r._life.rec.bytes }; });
  console.log('replay buffer: samples', before.rec, 'bytes', before.bytes);
  await p.click('.race-hl-btn');
  await p.waitForTimeout(300);
  const clips = await p.evaluate(() => RCM.RaceView.race()._life.hl.clips.map((c) => ({ t0: +c.t0.toFixed(1), t1: +c.t1.toFixed(1), head: c.head, text: c.text })));
  console.log('clips:', JSON.stringify(clips));
  if (clips.length !== 3) fail('expected 3 clips, got ' + clips.length);
  for (let i = 0; i < clips.length; i++) {
    await p.waitForTimeout(2500);
    const st = await p.evaluate(() => { const r = RCM.RaceView.race(), h = r._life.hl; return h ? { i: h.i, tm: h.tm, n: document.querySelector('.hl-n').textContent, time: r.time } : null; });
    await p.screenshot({ path: out + '/h' + (i + 1) + '-clip.png' });
    console.log('clip state', JSON.stringify(st));
    if (!st || st.i !== i || st.n !== (i + 1) + '/3') fail('clip ' + (i + 1) + ' not playing');
    else if (Math.abs(st.time - st.tm) > 0.01) fail('race time not driven by the replay');
    await p.waitForFunction((i) => { const h = RCM.RaceView.race()._life.hl; return h.done || h.i > i; }, i, { timeout: 12000 });
  }
  const after = await p.evaluate(() => { const r = RCM.RaceView.race(), h = r._life.hl; return { done: h.done, played: h.played.length, applied: h.applied, d: r.cars.map((c) => c.d), st: r.cars.map((c) => c.status), btn: !!document.querySelector('.race-results-btn') }; });
  console.log('after highlights:', JSON.stringify({ done: after.done, played: after.played, applied: after.applied, btn: after.btn }));
  if (!after.done || after.played !== 3 || after.applied < 50) fail('highlights did not play through');
  if (JSON.stringify(after.d) !== JSON.stringify(before.d) || JSON.stringify(after.st) !== JSON.stringify(before.st)) fail('race state not restored after highlights');
  // Skip button: play again, skip through.
  await p.click('.race-hl-btn'); await p.waitForTimeout(400);
  await p.click('.hl-next'); await p.waitForTimeout(300); await p.click('.hl-next'); await p.waitForTimeout(300); await p.click('.hl-next');
  await p.waitForSelector('.race-results-btn');

  // ---------- 3. Photo mode after the finish, album ----------
  await p.click('.race-photo-btn'); await p.waitForTimeout(300);
  await p.click('.pb-zin'); await p.click('.pb-zin');
  // drag to pan
  const box = await p.$eval('.race-canvas-wrap', (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await p.mouse.move(box.x + box.w / 2, box.y + box.h / 2); await p.mouse.down(); await p.mouse.move(box.x + box.w / 2 + 40, box.y + box.h / 2 + 10, { steps: 5 }); await p.mouse.up();
  await p.click('.pb-filter'); // vivid
  await p.click('.pb-filter'); // b&w
  await p.click('.pb-filter'); // sunset
  await p.waitForTimeout(300);
  await p.screenshot({ path: out + '/p1-photo-mode.png' });
  const pm = await p.evaluate(() => ({ hidden: getComputedStyle(document.querySelector('.race-top')).display, filt: document.querySelector('.pb-filter').textContent }));
  console.log('photo mode:', JSON.stringify(pm));
  if (pm.hidden !== 'none') fail('HUD not hidden in photo mode');
  await p.click('.pb-save'); await p.waitForTimeout(600);
  await p.screenshot({ path: out + '/p2-photo-saved.png' });
  const saved = await p.evaluate(() => ({ img: (document.querySelector('.pr-img') || {}).naturalWidth, album: RCM.RaceLife.album().length, kb: Math.round((localStorage.getItem('rcm_album') || '').length / 1024), w: (() => { const i = new Image(); i.src = RCM.RaceLife.album()[0].img; return i.width; })() }));
  console.log('saved photo:', JSON.stringify(saved));
  if (!(saved.img > 300) || saved.album !== 1) fail('photo not saved');
  await p.click('.pr-close');
  // a tilted photo too
  await p.click('.pb-cam'); await p.waitForTimeout(300);
  await p.click('.pb-filter'); // none
  await p.click('.pb-save'); await p.waitForTimeout(600);
  await p.screenshot({ path: out + '/p3-photo-tilted.png' });
  await p.click('.pr-close');
  await p.click('.pb-close'); await p.waitForTimeout(300);
  await p.click('.race-results-btn'); await p.waitForTimeout(600);
  await p.evaluate(() => RCM.UI.show('season'));
  await p.waitForTimeout(300);
  const cabTab = await p.$('[data-act=sub][data-k=cabinet], [data-k=cabinet]');
  if (cabTab) await cabTab.click();
  await p.waitForTimeout(400);
  const ph = await p.$$('.album .ph');
  await (await p.$('.album')).scrollIntoViewIfNeeded();
  await p.screenshot({ path: out + '/p4-album.png' });
  console.log('album photos in cabinet:', ph.length);
  if (ph.length !== 2) fail('album does not show the photos');
  await p.click('.album .ph-img'); await p.waitForTimeout(300);
  await p.screenshot({ path: out + '/p5-album-view.png' });
  await p.click('#modal [data-act=closeModal]');
  await p.click('.album .ph-del'); await p.waitForTimeout(200);
  await p.click('[data-act=askYes]'); await p.waitForTimeout(300);
  const left = await p.evaluate(() => ({ dom: document.querySelectorAll('.album .ph').length, store: RCM.RaceLife.album().length }));
  console.log('after delete:', JSON.stringify(left));
  if (left.dom !== 1 || left.store !== 1) fail('delete did not work');
  // Quota: a full storage drops old photos instead of throwing.
  const quota = await p.evaluate(() => {
    const orig = Storage.prototype.setItem; let n = 0;
    Storage.prototype.setItem = function (k, v) { if (k === 'rcm_album' && v.length > 40) { n++; throw new DOMException('full', 'QuotaExceededError'); } return orig.call(this, k, v); };
    let r; try { r = RCM.RaceLife.albumAdd({ img: 'data:image/jpeg;base64,xx', title: 'q' }); } catch (e) { r = 'THREW ' + e.message; }
    Storage.prototype.setItem = orig;
    return r;
  });
  console.log('quota full ->', quota);
  if (quota !== 'full') fail('quota error not handled');

  // ---------- 4. Rallycross: a car in the air at a jump (2D and 3D) ----------
  await toRace(6, 0, { cam: 'top' });
  await p.waitForTimeout(3800);
  await setSpeed(2);
  const air2d = await waitPause('(r) => { const f = r.cars.find((c) => c.e.isPlayer); return f.airT > f.airMax * 0.35 && f.airT < f.airMax * 0.65; }', 60000);
  await p.evaluate(() => { const b = document.querySelector('.radio-prompt.show button:last-child'); if (b) b.click(); });
  await p.waitForTimeout(200);
  await (await p.$('.race-canvas-wrap')).screenshot({ path: out + '/j1-jump-2d.png' });
  const js = await p.evaluate(() => { const r = RCM.RaceView.race(); return { jumps: r.features.jumps.length, air: r.cars.filter((c) => c.airT > 0).length, total: r.cars.reduce((a, c) => a + c.jumps, 0) }; });
  console.log('jump 2D:', air2d, JSON.stringify(js));
  if (!air2d || !js.air) fail('no car airborne at a jump');
  await p.click('.race-cam-btn'); await p.waitForTimeout(500);
  await resume();
  const air3d = await waitPause('(r) => { const f = r.cars.find((c) => c.e.isPlayer); return f.airT > f.airMax * 0.35 && f.airT < f.airMax * 0.65; }', 60000);
  await p.evaluate(() => { const b = document.querySelector('.radio-prompt.show button:last-child'); if (b) b.click(); });
  await p.waitForTimeout(200);
  await (await p.$('.race-canvas-wrap')).screenshot({ path: out + '/j2-jump-3d.png' });
  if (!air3d) fail('no jump in 3D');
  await resume(); await skipToEnd(); await p.click('.race-results-btn'); await p.waitForTimeout(400);

  // ---------- 5. Neon/space: tunnel in view (2D and 3D) ----------
  await toRace(14, 0, { cam: 'top' });
  await p.waitForTimeout(3800);
  await setSpeed(2);
  const inTun = '(r) => { const tn = r.features.tunnels[0]; const c = r.cars.find((x) => x.e.isPlayer); const i = Math.floor((((c.d % r.track.length) + r.track.length) % r.track.length) / 2); return i >= tn.a + 4 && i <= tn.a + 14; }';
  const near1 = await waitPause('(r) => { const tn = r.features.tunnels[0]; const c = r.cars.find((x) => x.e.isPlayer); const i = Math.floor((((c.d % r.track.length) + r.track.length) % r.track.length) / 2); return i >= tn.a - 22 && i <= tn.a - 12; }', 60000);
  await p.waitForTimeout(500);
  await p.screenshot({ path: out + '/t1-tunnel-2d-ahead.png' });
  await resume();
  const in1 = await waitPause(inTun, 60000);
  await p.waitForTimeout(500);
  await p.screenshot({ path: out + '/t2-tunnel-2d-inside.png' });
  console.log('tunnel 2D:', near1, in1);
  if (!near1 || !in1) fail('tunnel not reached');
  await p.click('.race-cam-btn'); await p.waitForTimeout(300);
  await resume();
  const near3 = await waitPause('(r) => { const tn = r.features.tunnels[0]; const c = r.cars.find((x) => x.e.isPlayer); const i = Math.floor((((c.d % r.track.length) + r.track.length) % r.track.length) / 2); return i >= tn.a - 30 && i <= tn.a - 18; }', 60000);
  await p.waitForTimeout(500);
  await p.screenshot({ path: out + '/t3-tunnel-3d-ahead.png' });
  await resume();
  const in3 = await waitPause(inTun, 60000);
  await p.waitForTimeout(500);
  await p.screenshot({ path: out + '/t4-tunnel-3d-inside.png' });
  if (!near3 || !in3) fail('tunnel not reached in 3D');
  await p.click('.race-cam-btn');
  await resume(); await skipToEnd(); await p.click('.race-results-btn'); await p.waitForTimeout(400);

  // ---------- 6. Shortcut taken via the live toggle ----------
  await toRace(8, 2, { cam: 'top', weather: { type: 'dry' } });
  await p.waitForTimeout(500);
  const scInfo = await p.evaluate(() => { const r = RCM.RaceView.race(); return { sc: r.features.shortcut, btn: document.querySelectorAll('.btn-sc').length }; });
  console.log('shortcut:', JSON.stringify(scInfo));
  if (!scInfo.sc || scInfo.btn !== 2) fail('no shortcut toggle');
  await p.screenshot({ path: out + '/s0-panel.png' });
  await p.click('.btn-sc');
  const scBtnTxt = await p.$eval('.btn-sc', (e) => e.textContent);
  if (!/AN/.test(scBtnTxt)) fail('toggle label ' + scBtnTxt);
  await p.waitForTimeout(3500);
  await setSpeed(2);
  const onSc = await waitPause('(r) => { const c = r.cars.find((x) => x.e.isPlayer); if (c.scOn && c.scSaved > 6) { const row = [...document.querySelectorAll(".race-board .row")].find((x) => x.querySelector(".nm").textContent === c.e.name); if (row) row.click(); return true; } return false; }', 60000);
  await p.waitForTimeout(600);
  await p.screenshot({ path: out + '/s1-shortcut-2d.png' });
  const scRes = await p.evaluate(() => { const r = RCM.RaceView.race(); return r.cars.filter((c) => c.e.isPlayer).map((c) => ({ want: c.scWant, used: c.scUsed, saved: +c.scSaved.toFixed(1), on: c.scOn })); });
  console.log('shortcut use:', onSc, JSON.stringify(scRes));
  if (!onSc || !(scRes[0].used >= 1 && scRes[0].saved > 0)) fail('player car did not take the shortcut');
  if (scRes[1].used) fail('second car took the shortcut without the toggle');
  await p.click('.race-cam-btn'); await p.waitForTimeout(200);
  await resume();
  await waitPause('(r) => { const c = r.cars.find((x) => x.e.isPlayer); return c.scOn && c.scSaved > 30; }', 60000);
  await p.waitForTimeout(600);
  await p.screenshot({ path: out + '/s2-shortcut-3d.png' });
  await p.click('.race-cam-btn');
  await resume(); await skipToEnd();
  const ticker = await p.evaluate(() => RCM.RaceView.race().events.filter((e) => e.kind === 'shortcut').length);
  console.log('shortcut events:', ticker);
  await p.click('.race-results-btn'); await p.waitForTimeout(400);

  await b.close();
  console.log(errors.length ? errors.join('\n') : 'NO ERRORS');
})();
