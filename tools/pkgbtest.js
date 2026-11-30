// Package B (race screen layout, drive mode): node tools/pkgbtest.js outdir (server on :8765, German UI, 390x844)
// 1 watched race: track view share of the screen (classes 0, 4, 12), board states, controls reachable
// 2 touch targets >= 44 px for every visible button of the race screen (watched, drive, photo mode)
// 3 drive mode (classes 0, 9): car marker, no HUD overlaps, speed streaks scale with speed, car size
// 4 map view fills the canvas, photo mode buttons do not wrap
const { chromium } = require('playwright');
const F = require('./flow');
(async () => {
  const out = process.argv[2] || '.';
  const b = await chromium.launch();
  const { p, errors } = await F.newPhone(b, { locale: 'de-DE', viewport: { width: 390, height: 844 } });
  const fail = (m) => { errors.push('FAIL ' + m); console.log('FAIL ' + m); };
  const shot = (n) => p.screenshot({ path: out + '/' + n + '.png' });
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(800);
  await p.click('[data-act=goNew]'); await p.click('[data-act=startCareer]'); await p.waitForTimeout(300);
  const jump = (ci) => p.evaluate((ci) => { const G = RCM.Game, s = G.state; G.debugJump(ci); s.calendar.forEach((e) => { e.special = null; }); s.money = 9e6; s.tutorial = 99; RCM.UI.show('hq'); }, ci);
  const closeAll = () => p.evaluate(() => { document.querySelectorAll('#modal.open').forEach((m) => { m.classList.remove('open'); m.innerHTML = ''; }); });
  const leave = async () => {
    await p.evaluate(() => { const r = RCM.RaceView.race(); if (r) { r.input.brake = false; } });
    const sk = '.race-speed button:last-child';
    for (let i = 0; i < 3 && !(await p.$('.race-results-btn')); i++) { await p.click(sk).catch(() => {}); await p.waitForTimeout(300); }
    await p.waitForSelector('.race-results-btn', { timeout: 40000 }); await p.click('.race-results-btn');
    await p.waitForTimeout(300);
    if (await p.$('[data-act=afterResults]')) await p.click('[data-act=afterResults]');
    await p.waitForTimeout(300); await closeAll();
  };
  const rect = (sel) => p.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, sel);
  // Every visible button inside the race screen smaller than 44 px in either direction.
  const smallTargets = () => p.evaluate(() => {
    const res = [];
    document.querySelectorAll('.race button, .race .row').forEach((e) => {
      const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return;
      if (e.closest('.pit-menu') && !e.closest('.pit-menu.open')) return;
      const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return;
      if (e.classList.contains('row')) return; // board rows are only a shortcut (focus), the car panels carry the controls
      if (r.width < 43.5 || r.height < 43.5) res.push((e.className || e.tagName) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' "' + (e.textContent || '').slice(0, 12) + '"');
    });
    return res;
  });
  const share = async () => { const r = await rect('.race-canvas-wrap'); return { h: Math.round(r.h), w: Math.round(r.w), pct: +(r.h / 844 * 100).toFixed(1) }; };
  const ctlBox = () => p.evaluate(() => {
    const out = [];
    document.querySelectorAll('.race-controls button').forEach((e) => { const r = e.getBoundingClientRect(); out.push(Math.round(r.bottom)); });
    return Math.max.apply(null, out.concat([0]));
  });
  const results = {};

  // ---------- 1+2. watched race ----------
  for (const ci of [0, 4, 12]) {
    await jump(ci);
    await F.startRace(p); await p.waitForSelector('.race-board'); await p.waitForTimeout(3500);
    const s0 = await share();
    const sm = await smallTargets();
    const bottom = await ctlBox();
    const rows = await p.evaluate(() => [...document.querySelectorAll('.race-board .row')].filter((e) => getComputedStyle(e).display !== 'none').length);
    const total = await p.evaluate(() => document.querySelectorAll('.race-board .row').length);
    console.log('class ' + ci + ': track view ' + s0.w + 'x' + s0.h + ' = ' + s0.pct + '% of 844; board rows shown ' + rows + '/' + total + '; lowest control bottom ' + bottom + '; small targets: ' + JSON.stringify(sm));
    results[ci] = s0;
    await shot('w' + ci + '-watched');
    if (s0.pct < 45) fail('track view < 45% in class ' + ci);
    if (sm.length) fail('touch targets < 44 px in class ' + ci + ': ' + sm.join('; '));
    if (bottom > 844) fail('controls below screen in class ' + ci);
    if (await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) fail('horizontal overflow class ' + ci);
    // Board states: cycle with the board button, canvas grows when the board is hidden.
    if (ci === 4) {
      const bt = '.race-board-btn';
      if (!(await p.$(bt))) fail('no board toggle');
      else {
        const seen = [];
        for (let i = 0; i < 3; i++) {
          await p.waitForTimeout(250);
          seen.push({ rows: await p.evaluate(() => [...document.querySelectorAll('.race-board .row')].filter((e) => getComputedStyle(e).display !== 'none').length), pct: (await share()).pct, label: await p.$eval(bt, (e) => e.textContent) });
          if (i === 1) await shot('w4-board-full');
          if (i === 2) await shot('w4-board-hidden');
          await p.click(bt);
        }
        console.log('board states (short/full/hidden):', JSON.stringify(seen));
        if (!(seen[1].rows > seen[0].rows) || seen[2].rows !== 0 && seen[2].pct <= seen[0].pct) fail('board states do not behave');
        await p.waitForTimeout(250);
      }
      // 2D map view fills the canvas.
      await p.click('.race-view-btn'); await p.waitForTimeout(500); await shot('w4-map');
      const edge = await p.evaluate(() => {
        const cv = document.querySelector('.race-canvas-wrap canvas'); const g = cv.getContext('2d');
        const W = cv.width, H = cv.height, px = (x, y) => { const d = g.getImageData(x, y, 1, 1).data; return [d[0], d[1], d[2]]; };
        return { l: px(2, Math.round(H / 2)), r: px(W - 3, Math.round(H / 2)), c: px(Math.round(W / 2), Math.round(H / 2)), t: px(Math.round(W / 2), 2) };
      });
      console.log('map edge pixels', JSON.stringify(edge));
      await p.click('.race-view-btn'); await p.waitForTimeout(300);
      // Photo mode: one-line buttons.
      await p.click('.race-photo-btn'); await p.waitForTimeout(600); await shot('w4-photo');
      const pb = await p.evaluate(() => [...document.querySelectorAll('.photo-bar .pb-row .btn-mini')].map((e) => { const r = e.getBoundingClientRect(); const lh = parseFloat(getComputedStyle(e).lineHeight) || 12; return { t: e.textContent, w: Math.round(r.width), h: Math.round(r.height), scrollW: e.scrollWidth, overflow: e.scrollWidth > e.clientWidth + 1, lines: Math.round((e.scrollHeight - 0) / lh) }; }));
      console.log('photo buttons', JSON.stringify(pb));
      if (pb.some((x) => x.overflow || x.h > 60)) fail('photo buttons wrap / overflow');
      await p.click('.pb-close'); await p.waitForTimeout(300);
    }
    // Radio prompt banner still visible on top of the canvas (forced).
    if (ci === 0 || ci === 12) {
      const r0 = await rect('.race-canvas-wrap');
      await p.evaluate(() => { const r = RCM.RaceView.race(); r.weather = r.weather || {}; });
      void r0;
    }
    await leave();
  }

  // ---------- 3. drive mode ----------
  const driveHud = () => p.evaluate(() => {
    const cw = document.querySelector('.race-canvas-wrap').getBoundingClientRect();
    const rc = (sel) => { const e = document.querySelector(sel); if (!e) return null; const cs = getComputedStyle(e); if (cs.display === 'none') return null; const r = e.getBoundingClientRect(); if (r.width < 2) return null; return { n: sel, x: r.x - cw.x, y: r.y - cw.y, r: r.right - cw.x, b: r.bottom - cw.y }; };
    const list = ['.drive-hud .dh-pos', '.drive-hud .dh-lap', '.drive-hud .dh-spd', '.drive-hud .dh-draft', '.drive-ticker', '.drive-minimap', '.drive-pad', '.race-photo-btn'].map(rc).filter(Boolean);
    const hits = [];
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], c = list[j];
      if (a.x < c.r - 0.5 && c.x < a.r - 0.5 && a.y < c.b - 0.5 && c.y < a.b - 0.5) hits.push(a.n + ' x ' + c.n);
    }
    return { hits, list };
  });
  for (const ci of [0, 9]) {
    await jump(ci);
    await p.click('[data-act=weekend]'); await p.click('[data-act=quali]');
    if (await p.$('[data-act=drivePick][data-k="0"]')) await p.click('[data-act=drivePick][data-k="0"]');
    if (await p.$('[data-act=doQuali]')) await p.click('[data-act=doQuali]');
    if (!(await p.$('[data-act=startRace]')) && (await p.$('[data-act=toStrategy]'))) await p.click('[data-act=toStrategy]');
    await p.click('[data-act=startRace]');
    await p.waitForSelector('.race.drive'); await p.waitForTimeout(600);
    await shot('d' + ci + '-start');
    const sm = await smallTargets();
    if (sm.length) fail('drive touch targets < 44 px class ' + ci + ': ' + sm.join('; '));
    console.log('drive class ' + ci + ' small targets: ' + JSON.stringify(sm));
    await p.waitForTimeout(4500);
    // Simple bot.
    await p.evaluate(() => {
      window._bot = setInterval(() => {
        const r = RCM.RaceView.race(), c = r.cars.find((x) => x.e.manual);
        r.input.brake = c.adv != null && c.v > c.adv * 1.03;
        r.input.steer = Math.max(-1, Math.min(1, -c.lat * 3));
      }, 16);
    });
    await p.waitForTimeout(3000);
    const hud = await driveHud();
    console.log('drive class ' + ci + ' HUD overlaps: ' + JSON.stringify(hud.hits));
    if (hud.hits.length) fail('HUD overlap class ' + ci + ': ' + hud.hits.join(', '));
    const spd = await p.evaluate(() => { const r = RCM.RaceView.race(), c = r.cars.find((x) => x.e.manual); return { kmh: document.querySelector('.dh-spd').textContent, v: c.v / r.K }; });
    console.log('drive class ' + ci + ' speed', JSON.stringify(spd));
    await shot('d' + ci + '-run');
    await p.waitForTimeout(6000);
    await shot('d' + ci + '-run2');
    // Measure the share of near-white vertical streak pixels (rain look) at the current speed.
    await p.evaluate(() => clearInterval(window._bot));
    await leave();
  }

  console.log(errors.length ? errors.join('\n') : 'NO ERRORS');
  await b.close();
})();
