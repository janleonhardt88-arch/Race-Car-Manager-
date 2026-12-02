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
//
// Deterministic: Math.random is seeded in the page (same career, tracks and
// race seeds every run), and once the race runs, the view's own stepping is held
// (race._hold) and the test advances the sim itself in fixed 1/60 s ticks,
// setting the input every tick. Slow or uneven frame rates cannot change a
// result; the view only renders the held state for the DOM checks/screenshots.
const { chromium } = require('playwright');
const F = require('./flow');

// Cue size limits (css px at 390 px width): height and share of the track view.
const CUE_MAX_H = 24, CUE_MAX_AREA = 0.015;
// Seed for the page's Math.random (career, tracks, race seeds). PKGF_SEED overrides it.
const SEED = +(process.env.PKGF_SEED || 1); // seed 1: the time-trial track has a corner where an overspeed runs off
const SLIDE_WHY = ['fast', 'tow', 'turbo', 'wet', 'fastWet', 'worn', 'wetTyres'];

(async () => {
  const out = process.argv[2] || '.';
  const b = await chromium.launch();
  const allErrors = [];
  const fail = (m) => { allErrors.push('FAIL ' + m); console.log('FAIL ' + m); };

  // In-page helpers: fixed-tick stepping with an input bot, teleport to the sharpest corner.
  const helpers = (slideWhy) => {
    const P = window.PF = {};
    P.race = () => RCM.RaceView.race();
    P.car = () => P.race().cars.find((x) => x.e.manual);
    // Cue state from the sim, same rule as the HUD (raceview updateCue).
    P.cue = () => {
      const r = P.race(), c = P.car();
      if (c.status !== 'run' || c.advL == null || c.scOn || r.sc > 0 || c.airT > 0 || r.time <= c.launchT + 0.5) return 0;
      if (r.input.brake ? c.v > c.adv * 1.01 : c.v > c.advL * 1.01) return 2;
      return !r.input.brake && c.v > c.advY * 1.01 ? 1 : 0;
    };
    P.reset = () => { const c = P.car(); P.hist = []; P.slideAt = null; P.redAt = []; P.tags = []; P.maxLat = 0; P.grass = 0; P.lastN = c.whyN || 0; P.wasRed = false; };
    P.mode = 'off';
    // Advance n ticks (stop early when stop() is true). Bot modes:
    //  none: no input; center: steer to the centre, never brake;
    //  cue: brake on the red cue and steer to the centre, both 18 ticks (0.3 s) late;
    //  late: nothing until 0.25 s after the slide starts, then brake + steer back;
    //  out: steer hard to +lat.
    P.run = (n, mode, stop) => {
      const r = P.race(), c = P.car();
      for (let i = 0; i < n; i++) {
        if (r.done || c.status !== 'run') break;
        const k = P.cue(), now = r.time;
        if (k === 2 && !P.wasRed) P.redAt.push(now);
        P.wasRed = k === 2;
        P.hist.push({ t: now, k, lat: c.lat });
        const seen = P.hist[Math.max(0, P.hist.length - 1 - 18)], inp = r.input;
        if (mode === 'none') { inp.brake = false; inp.steer = 0; }
        else if (mode === 'center') { inp.brake = false; inp.steer = Math.max(-1, Math.min(1, -c.lat * 3)); }
        else if (mode === 'cue') { inp.brake = seen.k === 2; inp.steer = Math.max(-1, Math.min(1, -seen.lat * 3)); }
        else if (mode === 'late') {
          const go = P.slideAt != null && now - P.slideAt > 0.25;
          inp.brake = go && (c.slide > 0 || c.limR > 1 || !!c.slideRec); inp.steer = go ? Math.max(-1, Math.min(1, -c.lat * 3)) : 0;
        } else if (mode === 'out') { inp.brake = false; inp.steer = 1; }
        r.step(1 / 60);
        if (c.slide > 0 && P.slideAt == null) P.slideAt = r.time;
        if ((c.whyN || 0) > P.lastN) {
          P.lastN = c.whyN;
          P.tags.push({ why: c.why, t: r.time, cueBefore: P.hist.some((h) => h.t > r.time - 2.5 && h.k > 0) });
        }
        P.maxLat = Math.max(P.maxLat, Math.abs(c.lat)); if (Math.abs(c.lat) > 1.4) P.grass++;
        if (stop && stop()) break;
      }
      return { time: r.time, slideAt: P.slideAt, redAt: P.redAt.slice(), tags: P.tags.slice(), maxLat: P.maxLat, grass: P.grass, why: c.why, whyAge: r.time - c.whyT, status: c.status };
    };
    // Corners of the track: { en: first index with |curv| > 0.002, apex: index of max |curv| },
    // sharpest first.
    P.corners = () => {
      const tr = P.race().track, N = tr.n, A = (i) => Math.abs(tr.curv[(i + N) % N]), list = [];
      for (let i = 0; i < N; i++) {
        if (A(i) <= 0.002 || A(i - 1) > 0.002) continue;
        let ap = i, j = i, n = 0;
        while (A(j) > 0.002 && n < N) { if (A(j) > A(ap)) ap = j; j++; n++; }
        list.push({ en: i, apex: (ap + N) % N, c: A(ap) });
      }
      return list.sort((a, b2) => b2.c - a.c);
    };
    // Put the car 25 units before the entry of corner k (sharpest = 0; same lap),
    // centred, at `over` x that corner's grip limit. Other cars there are moved away.
    P.teleport = (over, k) => {
      const r = P.race(), c = P.car(), tr = r.track, S = tr.spacing, L = tr.length;
      const cn = P.corners()[k || 0], en = cn.en, apex = cn.apex;
      const cur = ((c.d % L) + L) % L, base = c.d - cur;
      const d = base + en * S - 25;
      r.cars.forEach((o) => { if (o !== c && o.status === 'run') { const g = (((o.d - d) % L) + L) % L; if (g < 160 || g > L - 60) o.d += 220; } });
      const vA = r.K * Math.sqrt(c.f.grip * 1.06 * r.gripMul(c)) * Math.sqrt(0.004 / Math.abs(tr.curv[apex]));
      c.d = d; c.lat = 0; c.v = vA * over; c.pitReq = null;
      c.slide = 0; c.slideRec = false; c.draft = 0; c.sling = 0; c.slingT = 0; c.offT = 0; c.why = null; c.whyT = -9;
      P.reset();
      return { v: c.v, vA, apex, en };
    };
    P.hold = (on) => { P.race()._hold = on; };
    void slideWhy;
  };

  async function phone() {
    const { p, errors } = await F.newPhone(b, { locale: 'de-DE' });
    p._errors = errors;
    // Fixed Math.random: the same career, tracks, grids and race seeds every run.
    await p.context().addInitScript((SEED) => {
      let a = SEED;
      Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    }, SEED);
    await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(800);
    await p.click('[data-act=goNew]'); await p.click('[data-act=startCareer]'); await p.waitForTimeout(300);
    return p;
  }
  // Hold the view's stepping right away (race time stays 0), let the start
  // lights finish, then the test drives every tick from the very start.
  async function takeOver(p) {
    const t0 = await p.evaluate(() => { const r = RCM.RaceView.race(); r._hold = true; return r.time; });
    if (t0 > 0) fail('race already running before the test took over (t=' + t0 + ')');
    await p.evaluate(helpers, SLIDE_WHY);
    await p.waitForTimeout(4500);
    await p.evaluate(() => { window.PF.reset(); return window.PF.race().time; });
  }
  async function startRace(p, cls, rain) {
    await p.evaluate((k) => { RCM.Game.debugJump(k); RCM.UI.show('hq'); }, cls);
    await p.click('[data-act=weekend]'); await p.click('[data-act=quali]');
    await p.click('[data-act=drivePick][data-k="0"]');
    if (await p.$('[data-act=doQuali]')) await p.click('[data-act=doQuali]');
    if (!(await p.$('[data-act=startRace]'))) await p.click('[data-act=toStrategy]');
    await p.click('[data-act=startRace]');
    if (rain) await p.evaluate(() => { RCM.RaceView.race().wetness = 1; }); // wet from the lights on
    await takeOver(p);
  }
  async function startTT(p, cls) {
    await p.evaluate((k) => { RCM.Game.debugJump(k); RCM.UI.show('hq'); }, cls);
    await p.click('[data-act=timeTrial]');
    await takeOver(p);
  }
  // Let the view render the held state (HUD, tag) for DOM checks and screenshots.
  const settle = (p) => p.waitForTimeout(250);
  const shot = async (p, name) => { await settle(p); await p.screenshot({ path: out + '/' + name + '.png' }); };
  const domCue = (p) => p.evaluate(() => {
    const cue = document.querySelector('.dh-cue'), r = window.PF.race(), sc = r._scene.car, view = document.querySelector('.drive-hud').parentElement.getBoundingClientRect();
    const bb = cue.getBoundingClientRect(), box = { x: bb.x, y: bb.y, w: bb.width, h: bb.height };
    const overlap = !!sc && !(box.x + box.w < sc.x || sc.x + sc.w < box.x || box.y + box.h < sc.y || sc.y + sc.h < box.y);
    return { cls: cue.className, text: cue.textContent, box, view: { w: view.width, h: view.height }, car: sc, overlap };
  });
  const domTag = (p) => p.evaluate(() => window.PF.race()._scene.tag);

  // ---------- 1. Time trial, Formula Junior: cue before the limit, its size, tag "too fast" ----------
  {
    const p = await phone();
    await startTT(p, 4);
    // Drive on (never braking) until the yellow, then the red cue, then the slide.
    await p.evaluate(() => window.PF.run(1800, 'center', () => window.PF.cue() === 1));
    const y = await (async () => { await settle(p); return domCue(p); })();
    await shot(p, 'f1-cue-yellow');
    if (!/yellow/.test(y.cls) || y.text !== 'KURVE') fail('no yellow cue: ' + JSON.stringify(y));
    await p.evaluate(() => window.PF.run(600, 'center', () => window.PF.cue() === 2));
    await settle(p);
    const s = await domCue(p);
    await shot(p, 'f2-cue-red');
    const area = (s.box.w * s.box.h) / (s.view.w * s.view.h);
    const r1 = await p.evaluate(() => window.PF.run(900, 'center', () => window.PF.slideAt != null && window.PF.tags.length > 0));
    await settle(p);
    const tag = await domTag(p);
    await shot(p, 'f3-tag-fast');
    const lead = r1.slideAt != null && r1.redAt.length ? r1.slideAt - r1.redAt[0] : null;
    console.log('cue:', JSON.stringify({ text: s.text, box: s.box, view: s.view, areaPct: +(area * 100).toFixed(2), car: s.car, overlap: s.overlap, redLeadS: lead && +lead.toFixed(2), tag }));
    if (!/red/.test(s.cls) || s.text !== 'BREMSEN') fail('no red cue: ' + JSON.stringify(s));
    if (!(lead >= 0.3)) fail('red cue not at least 0.3 s before the slide (' + lead + ')');
    if (s.box.h > CUE_MAX_H || !(area <= CUE_MAX_AREA)) fail('cue too big: ' + JSON.stringify(s.box) + ' area ' + area);
    if (!s.car) fail('car box not reported'); else if (s.overlap) fail('cue overlaps the car');
    if (!tag || tag.why !== 'fast' || tag.text !== 'Zu schnell') fail('tag after ignoring the cue: ' + JSON.stringify(tag) + ' tags ' + JSON.stringify(r1.tags));
    if (await p.$('.drive-warn')) fail('old big brake banner still there');

    // ---------- 2. Same corner, same speed: doing nothing runs off, lifting saves it ----------
    // Tracks are generated per career, so the sharpest corner differs from run to
    // run: find the lowest overspeed (1.3, 1.4, ... x the limit) at which doing
    // nothing runs the car off there, then repeat that exact entry while lifting.
    // Gentle, gradually tightening bends only scrub speed; a run-off needs a
    // sharp entry. Take the first corner (sharpest first) and the lowest
    // overspeed at which doing nothing leaves the track there.
    const pick = await p.evaluate(() => {
      const n = Math.min(8, window.PF.corners().length);
      for (let ci = 0; ci < n; ci++) {
        for (let k = 1.2; k < 1.85; k += 0.1) { window.PF.teleport(k, ci); if (window.PF.run(240, 'none').maxLat > 1.4) return { over: +k.toFixed(2), corner: ci }; }
      }
      return null;
    });
    if (process.env.PKGF_PROBE) { console.log('PROBE seed', SEED, JSON.stringify(pick)); process.exit(0); }
    if (!pick) fail('no corner / overspeed ran the car off');
    const over = pick ? pick.over : 1.3, corner = pick ? pick.corner : 0;
    const runs = { over, corner };
    for (const mode of ['none', 'late', 'cue']) {
      const tp = await p.evaluate((a) => window.PF.teleport(a.over, a.corner), { over, corner });
      if (mode === 'none') {
        await p.evaluate(() => window.PF.run(240, 'none', () => window.PF.maxLat > 1.45));
        await shot(p, 'f4-runoff');
      } else if (mode === 'late') {
        await p.evaluate(() => window.PF.run(240, 'late', () => window.PF.slideAt != null && window.PF.race().time - window.PF.slideAt > 0.4));
        await shot(p, 'f5-lift-save');
      }
      const s2 = await p.evaluate((m) => window.PF.run(240, m), mode);
      runs[mode] = { v0: +tp.v.toFixed(1), slid: s2.slideAt != null, maxLat: +s2.maxLat.toFixed(2), grassTicks: s2.grass, tags: s2.tags.map((x) => x.why).join(',') };
    }
    console.log('same corner, same entry speed:', JSON.stringify(runs));
    if (!(runs.none.slid && runs.none.maxLat > 1.4)) fail('doing nothing at ' + over + ' x the limit did not run off');
    if (!(runs.late.slid && runs.late.maxLat < 1.4)) fail('lifting at the start of the slide did not save the car');
    if (!(runs.cue.maxLat < 1.4)) fail('braking on the cue did not keep the car on track');
    if (!/fast/.test(runs.none.tags)) fail('run-off without "too fast" tag');
    p._errors.forEach((e) => allErrors.push(e));
    await p.context().close();
  }

  // ---------- 3. Race, Formula Junior: wet track, contact, off the track, worn tyres ----------
  {
    const p = await phone();
    await startRace(p, 4);
    const cases = [
      { why: 'wet', text: 'Nasse Strecke', shot: 'f6-tag-wet', mode: 'none', prep: () => { const r = window.PF.race(), c = window.PF.car(); r.wetness = 1; c.tyre = 'M'; c.wear = 0; return window.PF.teleport(1.12); } },
      { why: 'contact', text: 'Berührung', shot: 'f8-tag-contact', mode: 'none', prep: () => {
        const r = window.PF.race(), c = window.PF.car(); c.wear = 0; c.pitReq = null;
        const o = r.cars.filter((x) => x !== c && x.status === 'run').sort((a, b2) => b2.d - a.d)[0];
        c.d = o.d - 7; c.lat = o.lat; c.v = o.v + 25; c.why = null; c.whyT = -9; window.PF.reset(); return { other: o.e.name };
      } },
      { why: 'grass', text: 'Neben der Strecke', shot: 'f9-tag-grass', mode: 'out', prep: () => { const c = window.PF.car(); c.why = null; c.whyT = -9; c.lat = 1.2; window.PF.reset(); return {}; } },
      { why: 'worn', text: 'Reifen abgefahren', shot: 'f7-tag-worn', mode: 'none', prep: () => { const r = window.PF.race(), c = window.PF.car(); r.wetness = 0; c.wear = 1.5; return window.PF.teleport(1.12); } }
    ];
    for (const cs of cases) {
      await p.evaluate(() => window.PF.run(100, 'center')); // drive on; any earlier tag expires
      const info = await p.evaluate(cs.prep);
      const r = await p.evaluate((a) => window.PF.run(240, a.mode, () => window.PF.car().why === a.why), { mode: cs.mode, why: cs.why });
      const tag = await (async () => { await settle(p); return domTag(p); })();
      await shot(p, cs.shot);
      console.log('cause', cs.why, JSON.stringify({ tags: r.tags.map((x) => x.why), tag: tag && tag.text, info }));
      if (!tag || tag.why !== cs.why || tag.text !== cs.text) fail('reason tag "' + cs.why + '" not shown: ' + JSON.stringify(tag) + ' tags ' + JSON.stringify(r.tags));
      await p.evaluate(() => { const r2 = window.PF.race(), c = window.PF.car(); r2.wetness = 0; c.wear = 0; c.lat = 0; c.pitReq = null; r2.input.steer = 0; });
    }
    p._errors.forEach((e) => allErrors.push(e));
    await p.context().close();
  }

  // ---------- 4. Natural drives (20 s) with a bot reacting 0.3 s late to the cue ----------
  for (const cfg of [{ cls: 0, rain: false, name: 'f10-class0' }, { cls: 9, rain: true, name: 'f11-class9-rain' }]) {
    const p = await phone();
    await startRace(p, cfg.cls, cfg.rain);
    await p.evaluate(() => window.PF.run(1200, 'cue', () => window.PF.cue() === 2));
    await shot(p, cfg.name + '-cue');
    await p.evaluate(() => window.PF.run(1200, 'cue', () => window.PF.tags.length > 0));
    await shot(p, cfg.name + '-tag');
    const s = await p.evaluate(() => window.PF.run(1200, 'cue', () => window.PF.race().time > 20));
    const slideTags = s.tags.filter((x) => SLIDE_WHY.indexOf(x.why) >= 0);
    const unannounced = slideTags.filter((x) => !x.cueBefore);
    console.log('drive class ' + cfg.cls + (cfg.rain ? ' rain' : '') + ':', JSON.stringify({ tags: s.tags.map((x) => x.why + '@' + x.t.toFixed(1)), unannounced: unannounced.length, grassTicks: s.grass, maxLat: +s.maxLat.toFixed(2) }));
    if (unannounced.length) fail('slide without a cue before it in class ' + cfg.cls + ': ' + JSON.stringify(unannounced));
    p._errors.forEach((e) => allErrors.push(e));
    await p.context().close();
  }

  console.log(allErrors.length ? allErrors.join('\n') : 'NO ERRORS');
  await b.close();
})();
