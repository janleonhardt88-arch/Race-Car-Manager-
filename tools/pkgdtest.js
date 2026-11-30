// Package D (painted portraits, title art, race screen nits): node tools/pkgdtest.js outdir (server on :8765, German UI, 390x844)
// 1 title screen fresh and with a save: HD art loaded, logo inside the hero, no overflow
// 2 portraits: driver market, own drivers (distinct faces), staff, juniors, rival market use the painted sheet and it loaded
// 3 fallback: with the image request blocked the old pixel portraits are drawn
// 4 race on a shortcut track: six-button row fits, nothing clipped, touch targets >= 44 px, top bar not cut
const { chromium } = require('playwright');
const F = require('./flow');
(async () => {
  const out = process.argv[2] || '.';
  const b = await chromium.launch();
  const { p, errors } = await F.newPhone(b, { locale: 'de-DE', viewport: { width: 390, height: 844 } });
  const fail = (m) => { errors.push('FAIL ' + m); console.log('FAIL ' + m); };
  const shot = (n) => p.screenshot({ path: out + '/' + n + '.png' });
  const overflow = (tag) => p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1 || document.body.scrollWidth > window.innerWidth + 1).then((o) => { if (o) fail('horizontal overflow ' + tag); });
  const sheetLoaded = () => p.evaluate(() => new Promise((res) => { const im = new Image(); im.onload = () => res(im.naturalWidth); im.onerror = () => res(0); im.src = 'art/ui/portraits-hd.webp'; }));
  const faces = () => p.evaluate(() => [...document.querySelectorAll('.portrait')].map((e) => ({ hd: e.classList.contains('hd'), bg: e.style.backgroundImage, pos: e.style.backgroundPosition, w: Math.round(e.getBoundingClientRect().width) })));

  // ---------- 1. title, fresh ----------
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(800);
  await p.evaluate(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } });
  await p.reload(); await p.waitForTimeout(1000);
  const tl = await p.evaluate(() => { const i = document.querySelector('.title-art'); const l = document.querySelector('.title-hero .logo'); return { ok: !!i && i.complete && i.naturalWidth >= 800, src: i && i.getAttribute('src'), logo: l && Math.round(l.getBoundingClientRect().height), cont: !!document.querySelector('[data-act=continue]') }; });
  console.log('title fresh:', JSON.stringify(tl));
  if (!tl.ok) fail('title art not loaded');
  if (tl.cont) fail('continue button without a save');
  await shot('d1-title-fresh'); await overflow('title fresh');
  const lh = await p.evaluate(() => { const h = document.querySelector('.title-hero').getBoundingClientRect(), l = document.querySelector('.title-hero .logo').getBoundingClientRect(); return l.top >= h.top && l.bottom <= h.bottom; });
  if (!lh) fail('logo outside hero');

  // ---------- 2. career ----------
  await p.click('[data-act=goNew]'); await p.click('[data-act=startCareer]'); await p.waitForTimeout(400);
  if (await sheetLoaded() !== 640) fail('portrait sheet not 640 px');
  await p.evaluate(() => {
    const G = RCM.Game; G.debugJump(4); const s = G.state; s.money = 9e6; s.tutorial = 99;
    s.market.forEach((d, i) => { d.age = [13, 16, 19, 24, 33, 38, 47, 52][i % 8]; });
    RCM.Mgmt.openJunior();
    const kids = s.market.filter((d) => d.age <= 20).slice(0, 2); kids.forEach((d) => RCM.Mgmt.signJunior(d.id));
    RCM.UI.show('team');
  });
  const subTab = async (k) => { await p.evaluate((k) => { const e = document.querySelector('[data-act=sub][data-s=team][data-k=' + k + ']'); if (e) e.click(); }, k); await p.waitForTimeout(300); };
  const check = async (name, min) => {
    const f = await faces();
    const bad = f.filter((x) => !x.hd);
    console.log(name + ':', f.length, 'portraits,', bad.length, 'not painted, widths', [...new Set(f.map((x) => x.w))].join('/'));
    if (f.length < min) fail(name + ': expected >= ' + min + ' portraits, got ' + f.length);
    if (bad.length) fail(name + ': pixel portraits shown while sheet loaded');
    await overflow(name);
    return f;
  };
  await subTab('drivers');
  const own = await check('own drivers', 2); await shot('d2-own-drivers');
  if (own.length >= 2 && own[0].pos === own[1].pos) fail('own drivers share a face');
  await subTab('market');
  await check('market', 3); await shot('d3-market');
  await p.evaluate(() => { const e = document.querySelector('[data-act=rvShow]'); if (e) e.click(); });
  await p.waitForTimeout(300);
  await p.evaluate(() => { const e = document.querySelector('.rival-mk'); if (e) e.scrollIntoView(); });
  await check('market + rival drivers', 6); await shot('d4-rival-market');
  await subTab('staff');
  await p.evaluate(() => { const b2 = document.querySelector('[data-act=staffToggle]'); if (b2) b2.click(); });
  await p.waitForTimeout(300);
  await check('staff', 2); await shot('d5-staff');
  await subTab('junior');
  await check('juniors', 2); await shot('d6-juniors');

  // ---------- title with a save ----------
  await p.evaluate(() => { RCM.Game.save(); RCM.UI.show('title'); }); await p.waitForTimeout(500);
  if (!(await p.$('[data-act=continue]'))) fail('no continue button with a save');
  await shot('d7-title-save'); await overflow('title save');

  // ---------- 3. fallback when the image is blocked ----------
  const p2c = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'de-DE', hasTouch: true });
  await p2c.addInitScript(() => { try { sessionStorage.setItem('rcm_intro', '1'); } catch (e) { /* ignore */ } });
  await p2c.route('**/portraits-hd.webp', (r) => r.abort());
  const q = await p2c.newPage();
  q.on('pageerror', (e) => errors.push('PAGEERROR(blocked) ' + e.message));
  await q.goto('http://localhost:8765/index.html'); await q.waitForTimeout(800);
  await q.click('[data-act=goNew]'); await q.click('[data-act=startCareer]'); await q.waitForTimeout(500);
  await q.evaluate(() => { RCM.UI.show('team'); const e = document.querySelector('[data-act=sub][data-s=team][data-k=market]'); if (e) e.click(); });
  await q.waitForTimeout(500);
  const fb = await q.evaluate(() => [...document.querySelectorAll('.portrait')].map((e) => ({ hd: e.classList.contains('hd'), bg: e.style.backgroundImage })));
  console.log('fallback:', fb.length, 'portraits, painted', fb.filter((x) => x.hd).length, fb[0] && fb[0].bg);
  if (!fb.length || fb.some((x) => x.hd) || !/art\/portraits\.jpg/.test(fb[0].bg)) fail('fallback to pixel portraits did not work');
  await q.screenshot({ path: out + '/d8-fallback.png' });
  await p2c.close();

  // ---------- 4. race on a shortcut track ----------
  await p.evaluate(() => { RCM.Game.debugJump(8); const S = RCM.Game.state; S.calendar[S.raceIdx].track = 2; S.calendar[S.raceIdx].special = null; S.money = 9e6; S.tutorial = 99; try { localStorage.setItem('rcm_cam', 'top'); } catch (e) { /* ignore */ } RCM.UI.show('hq'); });
  await F.startRace(p); await p.waitForSelector('.race-board'); await p.waitForTimeout(3500);
  const info = await p.evaluate(() => {
    const r = RCM.RaceView.race();
    const btns = [...document.querySelectorAll('.ctrl')].map((c) => [...c.querySelectorAll('.ctrl-btns button')].map((e) => { const bb = e.getBoundingClientRect(); return { t: e.textContent, w: Math.round(bb.width), h: Math.round(bb.height), clip: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1, right: Math.round(bb.right) }; }));
    const inf = document.querySelector('.race-info'), lap = document.querySelector('.race-lap');
    return { sc: !!r.features.shortcut, btns, top: { infoClip: inf.scrollWidth > inf.clientWidth + 1, infoText: inf.textContent, infoW: Math.round(inf.getBoundingClientRect().width), lap: lap.textContent, speedBtns: [...document.querySelectorAll('.race-speed .btn-mini')].map((e) => Math.round(e.getBoundingClientRect().height)) } };
  });
  console.log('race:', JSON.stringify(info));
  if (!info.sc) fail('no shortcut on test track');
  info.btns.forEach((row, i) => {
    if (row.length < 6) fail('panel ' + i + ' has ' + row.length + ' buttons');
    row.forEach((x) => { if (x.h < 44) fail('button ' + x.t + ' height ' + x.h); if (x.clip) fail('button clipped ' + JSON.stringify(x)); if (x.right > 390) fail('button off screen'); });
  });
  if (info.top.infoClip) fail('weather/info clipped: ' + info.top.infoText);
  info.top.speedBtns.forEach((h) => { if (h < 44) fail('speed button < 44'); });
  await shot('d9-race-shortcut');
  await p.click('.btn-sc'); await p.waitForTimeout(300); await shot('d10-race-shortcut-on');
  const lbl = await p.evaluate(() => [...document.querySelectorAll('.btn-sc')].map((e) => ({ t: e.textContent, clip: e.scrollWidth > e.clientWidth + 1 })));
  console.log('sc labels:', JSON.stringify(lbl));
  if (lbl.some((x) => x.clip)) fail('sc label clipped');
  await overflow('race');
  const infoState = () => p.evaluate(() => { const inf = document.querySelector('.race-info'); return { clip: inf.scrollWidth > inf.clientWidth + 1, t: inf.textContent }; });
  await p.evaluate(() => { RCM.RaceView.race().wetness = 0; }); await p.waitForTimeout(600);
  const dry = await infoState(); console.log('dry info:', JSON.stringify(dry)); if (dry.clip) fail('dry info clipped');
  await shot('d9b-race-dry');
  await p.evaluate(() => { RCM.RaceView.race().wetness = 0.9; }); await p.waitForTimeout(600);
  const wet = await infoState(); console.log('wet info:', JSON.stringify(wet)); if (wet.clip) fail('wet info clipped');
  await p.evaluate(() => { RCM.RaceView.race().sc = 20; }); await p.waitForTimeout(600);
  const wet2 = await infoState(); console.log('wet+SC info:', JSON.stringify(wet2)); if (wet2.clip) fail('wet+SC info clipped');
  await shot('d11-race-wet-sc');

  await b.close();
  console.log(errors.length ? errors.join('\n') : 'NO ERRORS');
})();
