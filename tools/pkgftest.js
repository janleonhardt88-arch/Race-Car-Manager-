// Paket F: readable grip loss when driving yourself.
// node tools/pkgftest.js outdir (server on :8765)
// - compact brake cue (yellow KURVE / red BREMSEN) under the speed: appears
//   before the car reaches the grip limit, stays small, never covers the car
// - reason tag above the car when it loses grip / speed, with the right cause
//   (too fast, wet track, worn tyres, contact, off the track)
// - lifting (brake + steer) at the start of a slide saves the car; doing
//   nothing at the same speed runs it off the track
// - natural drives (classes 0, 9 in the rain) with a bot that reacts to the
//   cue 0.3 s late: every slide was announced by the cue first
const { chromium } = require('playwright');
const F = require('./flow');

// Cue size limits (css px at 390 px width): height and share of the track view.
const CUE_MAX_H = 24, CUE_MAX_AREA = 0.015;

(async () => {
  const out = process.argv[2] || '.';
  const b = await chromium.launch();
  const allErrors = [];
  const fail = (m) => { allErrors.push('FAIL ' + m); console.log('FAIL ' + m); };

  // In-page helpers: frame monitor, input bots, teleport to the sharpest corner.
  const helpers = () => {
    const P = window.PF = {};
    P.race = () => RCM.RaceView.race();
    P.car = () => P.race().cars.find((x) => x.e.manual);
    P.log = []; P.mode = 'off'; P.hist = [];
    P.reset = () => { P.wasRed = false; P.log = []; P.hist = []; P.slideAt = null; P.redAt = []; P.tags = []; P.maxLat = 0; P.grass = 0; P.cueBox = null; P.carBox = null; P.lastTag = null; P.lastN = 0; };
    P.reset();
    const rect = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
    P.tick = () => {
      const r = P.race(); if (!r) return requestAnimationFrame(P.tick);
      const c = P.car(); if (!c) return requestAnimationFrame(P.tick);
      const cue = document.querySelector('.dh-cue');
      const red = !!(cue && cue.classList.contains('red')), yellow = !!(cue && cue.classList.contains('yellow'));
      const wrap = cue && cue.closest('.drive') ? document.querySelector('.drive-hud').parentElement : null;
      const now = r.time;
      if (red && !P.wasRed) P.redAt.push(now);
      if (red || yellow) {
        P.cueBox = rect(cue); P.cueText = cue.textContent; P.cueKind = red ? 'red' : 'yellow';
        if (wrap) P.view = rect(wrap);
        const sc = r._scene && r._scene.car; if (sc) P.carBox = Object.assign({}, sc);
        if (sc) P.overlap = P.overlap || !(P.cueBox.x + P.cueBox.w < sc.x || sc.x + sc.w < P.cueBox.x || P.cueBox.y + P.cueBox.h < sc.y || sc.y + sc.h < P.cueBox.y);
      }
      P.wasRed = red; P.wasYellow = yellow;
      if (c.slide > 0 && P.slideAt == null) P.slideAt = now;
      if ((c.whyN || 0) > P.lastN) {
        P.lastN = c.whyN;
        if (P.slideAt == null && ['fast', 'tow', 'turbo', 'wet', 'fastWet', 'worn', 'wetTyres'].indexOf(c.why) >= 0) P.slideAt = c.whyT;
        const anyCue = P.hist.some((h) => h.t > now - 2.5 && (h.red || h.yellow));
        P.tags.push({ why: c.why, t: now, cueBefore: anyCue, lastRed: P.redAt.length ? now - P.redAt[P.redAt.length - 1] : null });
      }
      const tg = r._scene && r._scene.tag; if (tg) P.lastTag = Object.assign({}, tg);
      P.maxLat = Math.max(P.maxLat, Math.abs(c.lat)); if (Math.abs(c.lat) > 1.4) P.grass++;
      P.hist.push({ t: now, red, yellow, slide: c.slide, lat: c.lat }); if (P.hist.length > 400) P.hist.shift();
      // Input bot.
      const inp = r.input, seen = P.hist[Math.max(0, P.hist.length - 1 - 18)]; // ~0.3 s late at 60 fps
      if (P.mode === 'none') { inp.brake = false; inp.steer = 0; }
      else if (P.mode === 'center') { inp.brake = false; inp.steer = Math.max(-1, Math.min(1, -c.lat * 3)); }
      else if (P.mode === 'cue') { inp.brake = !!seen.red; inp.steer = Math.max(-1, Math.min(1, -seen.lat * 3)); }
      else if (P.mode === 'late') {
        const go = P.slideAt != null && now - P.slideAt > 0.25 && (c.slide > 0 || c.limR > 1 || c.slideRec);
        inp.brake = go; inp.steer = P.slideAt != null && now - P.slideAt > 0.25 ? Math.max(-1, Math.min(1, -c.lat * 3)) : 0;
      }
      requestAnimationFrame(P.tick);
    };
    requestAnimationFrame(P.tick);
    // Put the car before the entry of the sharpest corner (same lap), centred,
    // at `over` x that corner's grip limit. Other cars there are moved away.
    P.teleport = (over) => {
      const r = P.race(), c = P.car(), tr = r.track, N = tr.n, S = tr.spacing, L = tr.length;
      let apex = 0; for (let i = 0; i < N; i++) if (Math.abs(tr.curv[i]) > Math.abs(tr.curv[apex])) apex = i;
      let en = apex; while (Math.abs(tr.curv[(en - 1 + N) % N]) > 0.002) en = (en - 1 + N) % N;
      const cur = ((c.d % L) + L) % L, base = c.d - cur;
      const d = base + en * S - 25;
      r.cars.forEach((o) => { if (o !== c && o.status === 'run') { const g = (((o.d - d) % L) + L) % L; if (g < 160 || g > L - 60) o.d += 220; } });
      const vA = r.K * Math.sqrt(c.f.grip * 1.06 * r.gripMul(c)) * Math.sqrt(0.004 / Math.abs(tr.curv[apex]));
      c.d = d; c.lat = 0; c.v = Math.min(r.K * c.f.top * 1.15, vA * over);
      c.slide = 0; c.slideRec = false; c.draft = 0; c.sling = 0; c.slingT = 0; c.offT = 0; c.why = null; c.whyT = -9;
      P.reset(); P.lastN = c.whyN || 0;
      return { v: c.v, vA, apex, en };
    };
  };

  async function phone() {
    const { p, errors } = await F.newPhone(b, { locale: 'de-DE' });
    p._errors = errors;
    await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(800);
    await p.click('[data-act=goNew]'); await p.click('[data-act=startCareer]'); await p.waitForTimeout(300);
    return p;
  }
  async function startRace(p, cls, rain) {
    await p.evaluate((k) => { RCM.Game.debugJump(k); RCM.UI.show('hq'); }, cls);
    await p.click('[data-act=weekend]'); await p.click('[data-act=quali]');
    await p.click('[data-act=drivePick][data-k="0"]');
    if (await p.$('[data-act=doQuali]')) await p.click('[data-act=doQuali]');
    if (!(await p.$('[data-act=startRace]'))) await p.click('[data-act=toStrategy]');
    await p.click('[data-act=startRace]');
    await p.evaluate(helpers);
    if (rain) await p.evaluate(() => { window.PF.race().wetness = 1; }); // wet from the lights on
    await p.waitForTimeout(4600);
  }
  async function startTT(p, cls) {
    await p.evaluate((k) => { RCM.Game.debugJump(k); RCM.UI.show('hq'); }, cls);
    await p.click('[data-act=timeTrial]');
    await p.evaluate(helpers);
    await p.waitForTimeout(2500);
  }
  const st = (p) => p.evaluate(() => { const P = window.PF, c = P.car(); return { slideAt: P.slideAt, redAt: P.redAt.slice(), tags: P.tags.slice(), maxLat: P.maxLat, grass: P.grass, cueBox: P.cueBox, cueText: P.cueText, cueKind: P.cueKind, carBox: P.carBox, view: P.view, overlap: !!P.overlap, lastTag: P.lastTag, time: P.race().time, status: c.status, v: c.v, lat: c.lat }; });
  async function waitFor(p, fn, arg, ms) {
    for (let i = 0; i < ms / 40; i++) { if (await p.evaluate(fn, arg)) return true; await p.waitForTimeout(40); }
    return false;
  }
  const tagShown = (why) => (window.PF.race()._scene.tag || {}).why === why;

  // ---------- 1. Time trial, Formula Junior: cue before the limit, its size, tag "too fast" ----------
  {
    const p = await phone();
    await startTT(p, 4);
    await p.evaluate(() => { window.PF.reset(); window.PF.mode = 'center'; });
    // First cue: yellow (corner soon) and red (brake now): screenshots.
    if (await waitFor(p, () => !!document.querySelector('.dh-cue.yellow'), null, 15000)) await p.screenshot({ path: out + '/f1-cue-yellow.png' });
    else fail('no yellow cue');
    if (await waitFor(p, () => !!document.querySelector('.dh-cue.red'), null, 8000)) await p.screenshot({ path: out + '/f2-cue-red.png' });
    else fail('no red cue');
    if (await waitFor(p, tagShown, 'fast', 8000)) await p.screenshot({ path: out + '/f3-tag-fast.png' });
    else fail('no "too fast" tag after ignoring the cue');
    const s = await st(p);
    const lead = s.slideAt != null && s.redAt.length ? s.slideAt - s.redAt[0] : null;
    const area = s.cueBox && s.view ? (s.cueBox.w * s.cueBox.h) / (s.view.w * s.view.h) : null;
    console.log('cue:', JSON.stringify({ text: s.cueText, box: s.cueBox, view: s.view && { w: s.view.w, h: s.view.h }, areaPct: area && +(area * 100).toFixed(2), car: s.carBox, overlap: s.overlap, redLeadS: lead && +lead.toFixed(2), tag: s.lastTag }));
    if (!(lead >= 0.3)) fail('red cue not at least 0.3 s before the slide (' + lead + ')');
    if (!s.cueBox || s.cueBox.h > CUE_MAX_H || !(area <= CUE_MAX_AREA)) fail('cue too big: ' + JSON.stringify(s.cueBox) + ' area ' + area);
    if (!s.carBox) fail('car box not reported'); else if (s.overlap) fail('cue overlaps the car');
    if (!/BREMSEN|KURVE/.test(s.cueText || '')) fail('cue text not German: ' + s.cueText);
    if (!s.lastTag || s.lastTag.text !== 'Zu schnell') fail('tag text: ' + JSON.stringify(s.lastTag));
    if (await p.$('.drive-warn')) fail('old big brake banner still there');

    // ---------- 2. Same corner, same speed: doing nothing runs off, lifting saves it ----------
    const runs = {};
    for (const mode of ['none', 'late', 'cue']) {
      const tp = await p.evaluate((m) => { const r = window.PF.teleport(1.3); window.PF.mode = m; return r; }, mode);
      let shot = false;
      for (let i = 0; i < 70; i++) {
        await p.waitForTimeout(40);
        if (mode === 'none' && !shot && (await p.evaluate(() => window.PF.maxLat > 1.2))) { await p.screenshot({ path: out + '/f4-runoff.png' }); shot = true; }
        if (mode === 'late' && !shot && (await p.evaluate(() => window.PF.slideAt != null && window.PF.race().time - window.PF.slideAt > 0.35))) { await p.screenshot({ path: out + '/f5-lift-save.png' }); shot = true; }
      }
      const s2 = await st(p);
      runs[mode] = { v0: +tp.v.toFixed(1), slid: s2.slideAt != null, maxLat: +s2.maxLat.toFixed(2), grassFrames: s2.grass, tags: s2.tags.map((x) => x.why).join(',') };
    }
    console.log('same corner, 1.3 x limit:', JSON.stringify(runs));
    if (!(runs.none.slid && runs.none.maxLat > 1.4)) fail('doing nothing at 1.3 x the limit did not run off');
    if (!(runs.late.slid && runs.late.maxLat < 1.4)) fail('lifting at the start of the slide did not save the car');
    if (!(runs.cue.maxLat < 1.4)) fail('braking on the cue did not keep the car on track');
    if (!/fast/.test(runs.none.tags)) fail('run-off without "too fast" tag');
    p._errors.forEach((e) => allErrors.push(e));
    await p.context().close();
  }

  // ---------- 3. Race, Formula Junior: wet track, worn tyres, contact, off the track ----------
  {
    const p = await phone();
    await startRace(p, 4);
    const cases = [
      { why: 'wet', text: 'Nasse Strecke', shot: 'f6-tag-wet', prep: () => { const r = window.PF.race(), c = window.PF.car(); r.wetness = 1; c.tyre = 'M'; c.wear = 0; return window.PF.teleport(1.12); } },
      { why: 'contact', text: 'Berührung', shot: 'f8-tag-contact', prep: () => {
        const r = window.PF.race(), c = window.PF.car(), L = r.track.length; c.wear = 0; c.pitReq = null;
        const o = r.cars.filter((x) => x !== c && x.status === 'run').sort((a, b2) => b2.d - a.d)[0];
        c.d = o.d - 7; c.lat = o.lat; c.v = o.v + 25; c.why = null; window.PF.reset(); window.PF.lastN = c.whyN || 0; window.PF.mode = 'none'; void L; return { other: o.e.name };
      } },
      { why: 'grass', text: 'Neben der Strecke', shot: 'f9-tag-grass', prep: () => { const c = window.PF.car(); c.why = null; c.whyT = -9; window.PF.reset(); window.PF.lastN = c.whyN || 0; window.PF.mode = 'steerOut'; c.lat = 1.2; return {}; } },
      { why: 'worn', text: 'Reifen abgefahren', shot: 'f7-tag-worn', prep: () => { window.PF.car().pitReq = null; const r = window.PF.race(), c = window.PF.car(); r.wetness = 0; c.wear = 1.5; return window.PF.teleport(1.12); } }
    ];
    for (const cs of cases) {
      await p.evaluate(() => { window.PF.mode = 'center'; });
      await p.waitForTimeout(1700); // let any earlier tag expire
      const info = await p.evaluate(cs.prep);
      if (cs.why === 'grass') await p.evaluate(() => { const r = window.PF.race(); r.input.steer = 1; r.input.brake = false; });
      else if (cs.why !== 'contact') await p.evaluate(() => { window.PF.mode = 'none'; });
      if (cs.why === 'grass') {
        // steer away from the centre (whatever side +lat is on screen)
        await p.evaluate(() => { const r = window.PF.race(); const c = window.PF.car(); const iv = setInterval(() => { r.input.steer = 1; if (c.lat > 1.6) { clearInterval(iv); r.input.steer = 0; } }, 16); });
      }
      const ok = await waitFor(p, tagShown, cs.why, 4000);
      const s = await st(p);
      if (ok) { await p.waitForTimeout(150); await p.screenshot({ path: out + '/' + cs.shot + '.png' }); }
      console.log('cause', cs.why, ok ? 'shown' : 'MISSING', JSON.stringify({ tags: s.tags.map((x) => x.why), tag: s.lastTag && s.lastTag.text, info }));
      if (!ok) fail('reason tag "' + cs.why + '" not shown');
      else if (!s.lastTag || s.lastTag.text !== cs.text) fail('tag text for ' + cs.why + ': ' + JSON.stringify(s.lastTag));
      await p.evaluate(() => { const r = window.PF.race(); r.wetness = 0; window.PF.car().wear = 0; r.input.steer = 0; });
    }
    p._errors.forEach((e) => allErrors.push(e));
    await p.context().close();
  }

  // ---------- 4. Natural drives with a bot reacting 0.3 s late to the cue ----------
  for (const cfg of [{ cls: 0, rain: false, name: 'f10-class0' }, { cls: 9, rain: true, name: 'f11-class9-rain' }]) {
    const p = await phone();
    await startRace(p, cfg.cls, cfg.rain);
    await p.evaluate(() => { window.PF.reset(); window.PF.mode = 'cue'; });
    let shot = 0;
    for (let i = 0; i < 100; i++) {
      await p.waitForTimeout(200);
      if (shot === 0 && (await p.evaluate(() => !!document.querySelector('.dh-cue.red')))) { await p.screenshot({ path: out + '/' + cfg.name + '-cue.png' }); shot = 1; }
      if (shot === 1 && (await p.evaluate(() => !!window.PF.race()._scene.tag))) { await p.screenshot({ path: out + '/' + cfg.name + '-tag.png' }); shot = 2; }
    }
    const s = await st(p);
    const slideTags = s.tags.filter((x) => ['fast', 'tow', 'turbo', 'wet', 'fastWet', 'worn', 'wetTyres'].indexOf(x.why) >= 0);
    const unannounced = slideTags.filter((x) => !x.cueBefore);
    console.log('drive class ' + cfg.cls + (cfg.rain ? ' rain' : '') + ':', JSON.stringify({ tags: s.tags.map((x) => x.why + '@' + x.t.toFixed(1)), unannounced: unannounced.length, grassFrames: s.grass, maxLat: +s.maxLat.toFixed(2) }));
    if (unannounced.length) fail('slide without a cue before it in class ' + cfg.cls);
    if (!shot) await p.screenshot({ path: out + '/' + cfg.name + '.png' });
    p._errors.forEach((e) => allErrors.push(e));
    await p.context().close();
  }

  console.log(allErrors.length ? allErrors.join('\n') : 'NO ERRORS');
  await b.close();
})();
