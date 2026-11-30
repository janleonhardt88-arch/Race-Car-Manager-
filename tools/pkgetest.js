// Package E (portraits matched to first names): node tools/pkgetest.js outdir (server on :8765, German UI, 390x844)
// 1 every first name in D.FIRST has a gender mapping, every sheet loads (640 px sheets of 160 px cells)
// 2 ~240 generated people get a face from the matching gender pool and age band (neutral names: either)
// 3 rendered market rows show exactly the face faceFor() says; own drivers differ; staff are from the older band
// 4 determinism: same ids give the same faces after a reload
// 5 fallback: blocking any one sheet gives the old pixel strip
const { chromium } = require('playwright');
const F = require('./flow');
(async () => {
  const out = process.argv[2] || '.';
  const b = await chromium.launch();
  const { p, errors } = await F.newPhone(b, { locale: 'de-DE', viewport: { width: 390, height: 844 } });
  const fail = (m) => { errors.push('FAIL ' + m); console.log('FAIL ' + m); };
  const shot = (n) => p.screenshot({ path: out + '/' + n + '.png' });
  const overflow = (tag) => p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1 || document.body.scrollWidth > window.innerWidth + 1).then((o) => { if (o) fail('horizontal overflow ' + tag); });
  const SH = { hd: 'h', f: 'f', m: 'm' };

  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(800);
  await p.evaluate(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } });
  await p.reload(); await p.waitForTimeout(800);
  await p.click('[data-act=goNew]'); await p.click('[data-act=startCareer]'); await p.waitForTimeout(400);

  // ---------- 1. names and sheets ----------
  const sheets = await p.evaluate(() => Promise.all(['h', 'f', 'm'].map((k) => new Promise((res) => {
    const im = new Image(); im.onload = () => res([k, im.naturalWidth, im.naturalHeight]); im.onerror = () => res([k, 0, 0]);
    im.src = { h: 'art/ui/portraits-hd.webp', f: 'art/ui/portraits-f.webp', m: 'art/ui/portraits-m.webp' }[k];
  }))));
  console.log('sheets:', JSON.stringify(sheets));
  sheets.forEach((s) => { if (s[1] !== 640 || s[2] !== 640) fail('sheet ' + s[0] + ' is not 640x640'); });
  const names = await p.evaluate(() => {
    const D = RCM.D, miss = D.FIRST.filter((n) => !/^[fmn]$/.test(D.FIRST_GENDER[n] || ''));
    const cnt = { f: 0, m: 0, n: 0 }; D.FIRST.forEach((n) => { cnt[D.FIRST_GENDER[n]]++; });
    const extra = Object.keys(D.FIRST_GENDER).filter((n) => D.FIRST.indexOf(n) < 0);
    return { total: D.FIRST.length, miss, cnt, extra };
  });
  console.log('names:', JSON.stringify(names));
  if (names.miss.length) fail('names without mapping: ' + names.miss.join(','));
  if (names.extra.length) fail('mapping for unknown names: ' + names.extra.join(','));

  // ---------- 2. 240 people ----------
  const pools = await p.evaluate(() => {
    const T = RCM.UI.faceTables, D = RCM.D, G = RCM.Game; G.debugJump(14);
    const ages = [9, 12, 15, 17, 20, 25, 31, 38, 44, 46, 52, 60, null];
    let n = 0; const bad = []; let neutralF = 0, neutralM = 0, scifi = 0, scifiBad = 0; const seen = {};
    const inPool = (face, g, band) => T.FACES[g][band].some((x) => x[0] === face[0] && x[1] === face[1]);
    for (let i = 0; i < 240; i++) {
      const first = D.FIRST[i % D.FIRST.length], age = ages[i % ages.length], id = 'test' + i;
      const f = RCM.UI.faceFor(id, age, first), g = D.FIRST_GENDER[first], band = T.ageBand(age);
      n++; seen[f.face.join(':')] = 1;
      const isSci = f.face[0] === T.SCIFI[0] && f.face[1] === T.SCIFI[1];
      if (isSci) { scifi++; if (age == null || band !== 2) scifiBad++; continue; }
      if (g === 'n') { if (inPool(f.face, 'f', band)) neutralF++; else if (inPool(f.face, 'm', band)) neutralM++; else bad.push([first, age, f.face]); }
      else if (!inPool(f.face, g, band)) bad.push([first, age, f.face]);
    }
    return { n, bad, neutralF, neutralM, scifi, scifiBad, distinct: Object.keys(seen).length };
  });
  console.log('pools:', JSON.stringify(pools));
  if (pools.bad.length) fail('faces outside the matching pool: ' + JSON.stringify(pools.bad.slice(0, 5)));
  if (pools.scifiBad) fail('sci-fi face on a non-adult');
  if (!pools.neutralF || !pools.neutralM) fail('neutral names do not use both pools');
  const sciLow = await p.evaluate(() => { RCM.Game.debugJump(12); let c = 0; for (let i = 0; i < 300; i++) { const f = RCM.UI.faceFor('x' + i, 25, 'Max').face; if (f[0] === 'h' && f[1] === 14) c++; } return c; });
  if (sciLow) fail('sci-fi face below class 13');

  // ---------- 3. rendered screens ----------
  await p.evaluate(() => {
    const G = RCM.Game; G.debugJump(4); const s = G.state; s.money = 9e6; s.tutorial = 99;
    s.market.forEach((d, i) => { d.age = [13, 16, 19, 24, 33, 38, 47, 52][i % 8]; });
    RCM.Mgmt.openJunior();
    s.market.filter((d) => d.age <= 20).slice(0, 2).forEach((d) => RCM.Mgmt.signJunior(d.id));
    RCM.UI.show('team');
  });
  const subTab = async (k) => { await p.evaluate((k) => { const e = document.querySelector('[data-act=sub][data-s=team][data-k=' + k + ']'); if (e) e.click(); }, k); await p.waitForTimeout(300); };
  await subTab('drivers'); await shot('e1-own-drivers'); await overflow('own');
  const own = await p.evaluate(() => [...document.querySelectorAll('.portrait')].map((e) => e.style.backgroundImage + e.style.backgroundPosition));
  if (own.length >= 2 && own[0] === own[1]) fail('own drivers share a face');
  console.log('own drivers:', own.length, 'portraits');
  await subTab('market');
  const rows = await p.evaluate(() => [...document.querySelectorAll('.mk-row[data-id]')].map((r) => {
    const d = RCM.Game.state.market.find((x) => x.id === r.dataset.id); const e = r.querySelector('.portrait');
    return d && e ? { id: d.id, first: d.first, age: d.age, bg: e.style.backgroundImage, pos: e.style.backgroundPosition, ps: parseInt(e.style.getPropertyValue('--ps')) } : null;
  }).filter(Boolean));
  console.log('market rows:', rows.length);
  if (rows.length < 3) fail('too few market rows');
  const exp = await p.evaluate((rows) => rows.map((r) => RCM.UI.faceFor(r.id, r.age, r.first).face), rows);
  rows.forEach((r, i) => {
    const m = /portraits-(hd|f|m)\.webp/.exec(r.bg), pos = /(-?\d+)px\s+(-?\d+)px/.exec(r.pos);
    const sh = m && SH[m[1]], idx = pos ? (-parseInt(pos[2]) / r.ps) * 4 + (-parseInt(pos[1]) / r.ps) : -1;
    if (sh !== exp[i][0] || idx !== exp[i][1]) fail('market row ' + r.first + ' shows ' + sh + idx + ', expected ' + exp[i].join(''));
  });
  await shot('e2-market'); await overflow('market');
  await p.evaluate(() => { const e = document.querySelector('[data-act=rvShow]'); if (e) e.click(); }); await p.waitForTimeout(300);
  await p.evaluate(() => { const e = document.querySelector('.rival-mk'); if (e) e.scrollIntoView(); });
  await shot('e3-rival-market'); await overflow('rivals');
  await subTab('staff');
  await p.evaluate(() => { const b2 = document.querySelector('[data-act=staffToggle]'); if (b2) b2.click(); }); await p.waitForTimeout(300);
  const staff = await p.evaluate(() => {
    const T = RCM.UI.faceTables, S = RCM.Game.state; const list = [];
    Object.keys(S.staff).forEach((k) => { if (S.staff[k]) list.push(S.staff[k]); });
    return list.map((st) => { const f = RCM.UI.faceFor(st.id, null, st.name).face, g = T.genderOf(st.name); return { name: st.name, g, ok: g === 'n' || T.FACES[g][3].some((x) => x[0] === f[0] && x[1] === f[1]) }; });
  });
  console.log('staff:', JSON.stringify(staff));
  staff.forEach((s) => { if (!s.ok) fail('staff face not from older band: ' + s.name); });
  await shot('e4-staff'); await overflow('staff');
  await subTab('junior'); await shot('e5-juniors'); await overflow('juniors');

  // ---------- 4. determinism ----------
  const sample = await p.evaluate(() => RCM.D.FIRST.slice(0, 30).map((n, i) => ['det' + i, [10, 16, 25, 50][i % 4], n, RCM.UI.faceFor('det' + i, [10, 16, 25, 50][i % 4], n).face.join('')]));
  await p.evaluate(() => { RCM.Game.save(); }); await p.reload(); await p.waitForTimeout(800);
  const after = await p.evaluate((sample) => sample.map((s) => RCM.UI.faceFor(s[0], s[1], s[2]).face.join('')), sample);
  sample.forEach((s, i) => { if (s[3] !== after[i]) fail('face changed after reload for ' + s[2]); });
  console.log('determinism: ' + sample.length + ' people checked');

  // contact sheet of every face by gender and age band, at 56 px
  await p.evaluate(() => {
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;inset:0;background:#12141f;z-index:9999;padding:6px;overflow:auto;color:#fff;font:11px sans-serif';
    let h = '';
    [['f', 'female'], ['m', 'male']].forEach(([g, lab]) => {
      h += '<div>' + lab + '</div>';
      for (let band = 0; band < 4; band++) {
        h += '<div style="display:flex;gap:2px;margin:2px 0;flex-wrap:wrap">';
        RCM.UI.faceTables.FACES[g][band].forEach((f) => { const sh = { h: 'portraits-hd', f: 'portraits-f', m: 'portraits-m' }[f[0]], sz = 56; h += '<span style="width:' + sz + 'px;height:' + sz + 'px;background:url(art/ui/' + sh + '.webp) ' + (-(f[1] % 4) * sz) + 'px ' + (-Math.floor(f[1] / 4) * sz) + 'px / ' + (sz * 4) + 'px ' + (sz * 4) + 'px"></span>'; });
        h += '</div>';
      }
    });
    el.innerHTML = h; document.body.appendChild(el);
  });
  await p.waitForTimeout(500); await shot('e6-contact-game-size');

  // ---------- 5. fallback ----------
  for (const blocked of ['portraits-f', 'portraits-m', 'portraits-hd']) {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'de-DE', hasTouch: true });
    await c.addInitScript(() => { try { sessionStorage.setItem('rcm_intro', '1'); } catch (e) { /* ignore */ } });
    await c.route('**/' + blocked + '.webp', (r) => r.abort());
    const q = await c.newPage();
    q.on('pageerror', (e) => errors.push('PAGEERROR(blocked) ' + e.message));
    await q.goto('http://localhost:8765/index.html'); await q.waitForTimeout(800);
    await q.click('[data-act=goNew]'); await q.click('[data-act=startCareer]'); await q.waitForTimeout(500);
    await q.evaluate(() => { RCM.UI.show('team'); const e = document.querySelector('[data-act=sub][data-s=team][data-k=market]'); if (e) e.click(); });
    await q.waitForTimeout(600);
    const fb = await q.evaluate(() => [...document.querySelectorAll('.portrait')].map((e) => ({ hd: e.classList.contains('hd'), bg: e.style.backgroundImage })));
    console.log('fallback (' + blocked + ' blocked):', fb.length, 'portraits, painted', fb.filter((x) => x.hd).length);
    if (!fb.length || fb.some((x) => x.hd) || !/art\/portraits\.jpg/.test(fb[0].bg)) fail('fallback failed with ' + blocked + ' blocked');
    if (blocked === 'portraits-f') await q.screenshot({ path: out + '/e7-fallback.png' });
    await c.close();
  }

  await b.close();
  console.log(errors.length ? errors.join('\n') : 'NO ERRORS');
})();
