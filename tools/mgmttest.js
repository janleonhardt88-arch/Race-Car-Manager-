// Management depth: node tools/mgmttest.js outdir (server on :8765, German UI)
// 1 damage from a forced crash, slower car, repair flow (results, prerace, CAR tab)
// 2 fans grow after a win, merchandise in PAYDAY, merch price setting
// 3 bidding war on a market signing (lost and won), poaching event, buy-out of a rival driver
// 4 team-order unhappiness after repeated yields, status line, equal-treatment demand
// 5 junior team: locked/unlocked, opening, junior signing, junior race line, promotion
// 6 an old save without any of the new fields loads with defaults
const { chromium } = require('playwright');
const F = require('./flow');
(async () => {
  const out = process.argv[2] || '.';
  const b = await chromium.launch();
  const { p, errors } = await F.newPhone(b, { locale: 'de-DE' });
  const fail = (m) => { errors.push('FAIL ' + m); console.log('FAIL ' + m); };
  // sel: scroll this element to the top of the (internally scrolling) screen first.
  const shot = async (n, sel) => {
    if (sel) await p.evaluate((q) => { const el = document.querySelector(q); if (el) el.scrollIntoView({ block: 'center' }); }, sel);
    await p.evaluate(() => { document.querySelectorAll('.toast').forEach((x) => { x.className = 'toast'; }); });
    await p.waitForTimeout(100);
    await p.screenshot({ path: out + '/' + n + '.png' });
  };
  const ovf = async (where) => { if (await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) fail('horizontal overflow: ' + where); };
  const txt = (sel) => p.evaluate((s) => [...document.querySelectorAll(s)].map((x) => x.textContent).join(' | '), sel);
  const tab = async (t, k) => { await p.click(`#tabs [data-tab=${t}]`); if (k) await p.click(`[data-act=sub][data-s=${t}][data-k=${k}]`); await p.waitForTimeout(150); };
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(800);
  await p.click('[data-act=goNew]'); await p.click('[data-act=startCareer]'); await p.waitForTimeout(300);

  // ---------- 0. fresh career: fans card, no junior tab yet ----------
  const st0 = await p.evaluate(() => { const s = RCM.Game.state; return { fans: s.fans, merch: s.merch, dmg: s.dmg, junior: s.junior }; });
  console.log('new career:', JSON.stringify(st0));
  if (!(st0.fans > 0) || st0.merch !== 'mid' || JSON.stringify(st0.dmg) !== '[0,0]' || st0.junior !== null) fail('new career defaults');
  await tab('office');
  if (!/FANS/.test(await txt('.fans-card'))) fail('fans card on office');
  await tab('team');
  if (await p.$('[data-act=sub][data-k=junior]')) fail('junior tab visible in class 1');

  // ---------- 1. damage ----------
  await p.evaluate(() => { const G = RCM.Game, s = G.state; G.debugJump(4); s.calendar.forEach((e) => { e.special = null; }); s.money = 9e5; RCM.UI.show('hq'); });
  await F.startRace(p);
  await p.waitForTimeout(2500);
  const crashed = await p.evaluate(() => {
    const r = RCM.RaceView.race(), c = r.cars.find((x) => x.e.isPlayer && x.status === 'run');
    c.status = 'dnf'; c.dnf = 'Crash'; c.v = 0;
    return c.id;
  });
  await F.finishRace(p);
  await p.waitForTimeout(400);
  const d1 = await p.evaluate((id) => {
    const s = RCM.Game.state, k = s.drivers.findIndex((d) => d && d.id === id);
    return { k, dmg: s.dmg.slice(), card: (document.querySelector('.dmg-card') || {}).textContent || '', pay: (document.querySelector('.screen-results') || document.body).textContent };
  }, crashed);
  console.log('damage after crash:', JSON.stringify(d1.dmg), 'car', d1.k + 1);
  if (!(d1.dmg[d1.k] >= 35)) fail('crash did not damage the car');
  if (!/SCHÄDEN AM AUTO/.test(d1.card) || !/REPARIEREN/.test(d1.card) || !/FLICKEN/.test(d1.card)) fail('damage card on results: ' + d1.card.slice(0, 120));
  if (!/Fanartikel/.test(d1.pay)) fail('merchandise line missing in PAYDAY');
  if (!/Fans/.test(d1.pay)) fail('fans line missing in PAYDAY');
  await shot('m01-results-damage', '.dmg-card');
  await shot('m01b-payday', '.dmg-card + .card');
  await ovf('results');
  // Damage really slows the car: factors and a solo lap with and without damage.
  const slow = await p.evaluate((k) => {
    const G = RCM.Game, s = G.state;
    const b = G.buildEntries({ 0: G.practiceState().prep[0], 1: G.practiceState().prep[1] }, 5);
    const e = b.entries.find((x) => x.id === s.drivers[k].id);
    const clean = Object.assign({}, e, { dmg: 0 });
    const f1 = RCM.Sim.factors(clean, b.track, RCM.D.CLASSES[s.classIdx]), f2 = RCM.Sim.factors(e, b.track, RCM.D.CLASSES[s.classIdx]);
    return { dmgEntry: e.dmg, top: f2.top / f1.top, grip: f2.grip / f1.grip, lap0: RCM.Sim.refSoloLap(clean, b.track, s.classIdx), lap1: RCM.Sim.refSoloLap(e, b.track, s.classIdx) };
  }, d1.k);
  console.log('damage effect: entry dmg', slow.dmgEntry, 'top x' + slow.top.toFixed(4), 'grip x' + slow.grip.toFixed(4), 'lap', slow.lap0.toFixed(3), '->', slow.lap1.toFixed(3));
  if (!(slow.dmgEntry > 0.3) || !(slow.top < 0.995) || !(slow.lap1 > slow.lap0)) fail('damage does not slow the car');
  // Patch up on the results screen: half the damage goes.
  await p.click(`.dmg-card [data-act=repair][data-k="${d1.k}"][data-p="1"]`); await p.waitForTimeout(200);
  const d2 = await p.evaluate((k) => RCM.Game.state.dmg[k], d1.k);
  console.log('after patch-up:', d2);
  if (!(d2 > 0 && d2 <= Math.ceil(d1.dmg[d1.k] / 2))) fail('patch-up');
  await p.click('[data-act=afterResults]'); await p.waitForTimeout(300);
  await p.evaluate(() => { const m = document.getElementById('modal'); m.classList.remove('open'); m.innerHTML = ''; });
  if (!/Schaden am Auto/.test(await txt('.dmg-alert'))) fail('HQ race card damage warning');
  await shot('m02-hq-damage');
  await p.click('[data-act=weekend]'); await p.waitForTimeout(200);
  if (!/Schaden/.test(await txt('.dmg-warn'))) fail('prerace damage warning');
  await shot('m03-prerace-damage', '.card.prep');
  await ovf('prerace');
  await p.click('#screen [data-act=tab][data-tab=hq], .screen [data-act=tab][data-tab=hq]'); await p.waitForTimeout(150);
  await tab('car', 'upgrades');
  if (!/SCHÄDEN AM AUTO/.test(await txt('.dmg-card'))) fail('damage card in CAR tab');
  await shot('m04-car-damage');
  const money0 = await p.evaluate(() => RCM.Game.state.money);
  const cost = await p.evaluate((k) => RCM.Mgmt.repairCost(k), d1.k);
  await p.click(`.dmg-card [data-act=repair][data-k="${d1.k}"]:not([data-p])`); await p.waitForTimeout(200);
  const d3 = await p.evaluate((k) => ({ v: RCM.Game.state.dmg[k], m: RCM.Game.state.money, card: !!document.querySelector('.dmg-card') }), d1.k);
  console.log('full repair: cost', cost, 'damage', d3.v, 'paid', money0 - d3.m);
  if (d3.v !== 0 || money0 - d3.m !== cost || d3.card) fail('full repair');

  // ---------- 2. fans after a win ----------
  const win = await p.evaluate(() => {
    const G = RCM.Game, s = G.state;
    s.calendar[s.raceIdx].special = null;
    const b = G.buildEntries({}, 11);
    const race = RCM.Sim.create({ classIdx: s.classIdx, track: b.track, laps: G.cls().laps, entries: b.entries, seed: 11, weather: { type: 'dry' } });
    let n = 0; while (!race.done && n < 60 * 400) { race.step(1 / 60); n++; }
    let res = race.results();
    const me = res.find((x) => x.isPlayer);
    res = [me].concat(res.filter((x) => x !== me)).map((x, i) => Object.assign(x, { pos: i + 1, dnf: null, contacts: 0, yielded: false, heldBack: false }));
    const f0 = s.fans, m0 = RCM.Mgmt.merchIncome();
    const rep = G.applyResult(res, race);
    return { f0, f1: s.fans, fans: rep.fans, merch: rep.merch, m0, income: rep.prize + rep.sponsor + rep.bonus };
  });
  console.log('win: fans', win.f0, '->', win.f1, '(' + win.fans + '), merch', win.merch, 'of race income', win.income);
  if (!(win.f1 > win.f0) || !(win.merch > 0) || win.merch !== win.m0) fail('fans after a win / merch');
  await tab('office', 'finances');
  await p.click('[data-act=merch][data-k=high]'); await p.waitForTimeout(150);
  const hi = await p.evaluate(() => ({ merch: RCM.Game.state.merch, inc: RCM.Mgmt.merchIncome() }));
  await p.click('[data-act=merch][data-k=low]'); await p.waitForTimeout(150);
  const lo = await p.evaluate(() => ({ merch: RCM.Game.state.merch, inc: RCM.Mgmt.merchIncome() }));
  console.log('merch price high', hi.inc, 'low', lo.inc);
  if (hi.merch !== 'high' || lo.merch !== 'low' || !(hi.inc > lo.inc)) fail('merch price setting');
  await p.click('[data-act=merch][data-k=mid]');
  await shot('m05-office-fans', '.fans-card');
  await ovf('office');

  // ---------- 3a. bidding war ----------
  const mkIds = await p.evaluate(() => {
    const s = RCM.Game.state, M = RCM.Mgmt;
    const c = s.market.filter((d) => !d.free);
    c.slice(0, 2).forEach((d) => M.bidFor(d, true));
    return c.slice(0, 2).map((d) => d.id);
  });
  await tab('team', 'market');
  const hireVia = async (id, seat) => {
    await p.click(`[data-act=mkToggle][data-id="${id}"]`); await p.waitForTimeout(100);
    await p.click(`[data-act=hire][data-id="${id}"][data-seat="${seat}"]`); await p.waitForTimeout(100);
    if (await p.$('[data-act=askYes]')) await p.click('[data-act=askYes]');
    await p.waitForTimeout(150);
  };
  await hireVia(mkIds[0], 1);
  const bm = await txt('.modal-box');
  if (!/BIETERGEFECHT/.test(bm) || !/Chance etwa/.test(bm)) fail('bidding modal: ' + bm.slice(0, 100));
  await shot('m06-bidding-war');
  await p.evaluate(() => { RCM.U.R._chance = RCM.U.R.chance; RCM.U.R.chance = () => false; });
  await p.click('[data-act=bidOffer][data-r="0"]'); await p.waitForTimeout(150);
  await p.evaluate(() => { RCM.U.R.chance = RCM.U.R._chance; });
  const lost = await p.evaluate((id) => { const s = RCM.Game.state; return { inMarket: s.market.some((d) => d.id === id), team: (s.ai.find((t) => t.drivers.some((d) => d.id === id)) || {}).name || null, mine: s.drivers.some((d) => d && d.id === id), modal: document.getElementById('modal').textContent }; }, mkIds[0]);
  console.log('bid lost: driver now with', lost.team);
  if (lost.inMarket || lost.mine || !lost.team || !/mehr geboten/.test(lost.modal)) fail('lost bid handling');
  await p.click('[data-act=evDone]');
  await tab('team', 'market');
  await hireVia(mkIds[1], 1);
  await p.evaluate(() => { RCM.U.R._chance = RCM.U.R.chance; RCM.U.R.chance = () => true; });
  const mb = await p.evaluate(() => RCM.Game.state.money);
  await p.click('[data-act=bidOffer][data-r="1"]'); await p.waitForTimeout(150);
  await p.evaluate(() => { RCM.U.R.chance = RCM.U.R._chance; });
  const won = await p.evaluate((id) => { const s = RCM.Game.state; return { seat: s.drivers[1] && s.drivers[1].id === id, fee: RCM.Mgmt.bidFee ? 0 : 0, money: s.money }; }, mkIds[1]);
  console.log('bid won: in seat 2', won.seat, 'paid', mb - won.money);
  if (!won.seat) fail('won bid did not sign the driver');

  // ---------- 3b. poaching approach ----------
  const poach = await p.evaluate(() => {
    const s = RCM.Game.state;
    s.drivers[0].contract = 1; s.drivers[0].morale = 60; delete s.drivers[0].to;
    const ok = RCM.Events.force('drvPoach');
    if (ok) RCM.UI.showEvent();
    return { ok, id: s.drivers[0].id, money: s.money };
  });
  const pm = await txt('.modal-box');
  if (!poach.ok || !/Wechselgerüchte/.test(pm) || !/Nummer eins versprechen/.test(pm) || !/Jetzt verkaufen/.test(pm)) fail('poaching event: ' + pm.slice(0, 120));
  await shot('m07-poach-event');
  await p.click('[data-act=evChoice][data-i="2"]'); await p.waitForTimeout(150); // sell now
  const sold = await p.evaluate((id) => { const s = RCM.Game.state; return { seat0: s.drivers[0], team: (s.ai.find((t) => t.drivers.some((d) => d.id === id)) || {}).name || null, money: s.money, free: s.market.filter((d) => d.free).length }; }, poach.id);
  console.log('sold to', sold.team, 'fee', sold.money - poach.money, 'free agents', sold.free);
  if (sold.seat0 || !sold.team || !(sold.money > poach.money) || sold.free < 2) fail('sell to rival');
  await p.click('[data-act=evDone]');

  // ---------- 3c. buy-out of a rival driver into the empty seat ----------
  await tab('team', 'market');
  await p.click('[data-act=rvShow]'); await p.waitForTimeout(100);
  const rv = await p.evaluate(() => RCM.Mgmt.rivalDrivers()[2]);
  await p.click(`[data-act=rvToggle][data-id="${rv.d.id}"]`); await p.waitForTimeout(100);
  await shot('m08-rival-drivers', '.rival-mk .mk.open');
  await ovf('rival market');
  await p.click(`[data-act=buyout][data-id="${rv.d.id}"][data-seat="0"]`); await p.waitForTimeout(100);
  await p.click('[data-act=askYes]'); await p.waitForTimeout(150);
  const bo = await p.evaluate((o) => { const s = RCM.Game.state, tm = s.ai.find((t) => t.id === o.tm.id); return { mine: s.drivers[0] && s.drivers[0].id === o.d.id, left: !tm.drivers.some((d) => d.id === o.d.id), n: tm.drivers.length }; }, rv);
  console.log('buy-out:', JSON.stringify(bo));
  if (!bo.mine || !bo.left || bo.n !== 2) fail('buy-out');

  // ---------- 4. team orders ----------
  const ord = await p.evaluate(() => {
    const G = RCM.Game, s = G.state, M = RCM.Mgmt;
    const A = s.drivers[0], B = s.drivers[1];
    A.traits = ['diva']; B.traits = ['team']; A.morale = B.morale = 70; delete A.to; delete B.to; s.no1 = null;
    const m0 = A.morale, before = M.statusText(A);
    for (let i = 0; i < 3; i++) {
      s.calendar[s.raceIdx].special = null;
      const b = G.buildEntries({}, 20 + i);
      const race = RCM.Sim.create({ classIdx: s.classIdx, track: b.track, laps: G.cls().laps, entries: b.entries, seed: 20 + i, weather: { type: 'dry' } });
      let n = 0; while (!race.done && n < 60 * 400) { race.step(1 / 60); n++; }
      const res = race.results().map((x) => Object.assign(x, { dnf: null, contacts: 0, yielded: x.id === A.id, heldBack: false }));
      G.applyResult(res, race);
      if (s.pending) break;
    }
    // A clearly ahead in the standings.
    s.standings.drivers[A.id] = Object.assign(s.standings.drivers[A.id] || { name: A.name, teamId: 'player', wins: 0, podiums: 0 }, { pts: 60 });
    s.standings.drivers[B.id] = Object.assign(s.standings.drivers[B.id] || { name: B.name, teamId: 'player', wins: 0, podiums: 0 }, { pts: 20 });
    return { before, after: M.statusText(A), y: A.to.y, m0, m1: A.morale, cand: M.demandCandidate() && M.demandCandidate().id === A.id, statusB: M.statusText(B) };
  });
  console.log('orders: yields', ord.y, 'status', ord.before, '->', ord.after, '/', ord.statusB, 'morale', ord.m0, '->', ord.m1, 'demand', ord.cand);
  if (ord.y < 3 || ord.before !== 'Gleichberechtigt' || !/Nummer zwei/.test(ord.after) || !ord.cand) fail('team-order tracking');
  await tab('team', 'drivers');
  const sl = await txt('.ord-line');
  if (!/Rolle im Team/.test(sl) || !/Nummer zwei/.test(sl) || !/Nummer eins/.test(sl)) fail('status line on driver cards: ' + sl);
  const evOk = await p.evaluate(() => { const ok = RCM.Events.force('equalDemand'); if (ok) RCM.UI.showEvent(); return ok; });
  const em = await txt('.modal-box');
  if (!evOk || !/Gleichbehandlung/.test(em)) fail('equal-treatment event: ' + em.slice(0, 100));
  await shot('m09-equal-demand');
  await p.click('[data-act=evChoice][data-i="2"]'); await p.waitForTimeout(150); // the orders stand
  await p.click('[data-act=evDone]'); await p.waitForTimeout(150);
  const ne = await p.evaluate(() => { const A = RCM.Game.state.drivers[0]; return { no: !!A.noExtend, err: RCM.Game.extendDriver(0), btn: document.querySelector('[data-act=extend][data-seat="0"]').className }; });
  console.log('after ignoring the demand:', JSON.stringify(ne));
  if (!ne.no || !/verlängern/.test(ne.err || '') || !/disabled/.test(ne.btn)) fail('refuses to extend');
  if (!/Unzufriedene Nummer zwei|Will nicht verlängern/.test(await txt('.ord-line'))) fail('unhappy status line');
  await shot('m10-team-status');
  await ovf('team');
  const title = await p.evaluate(() => { RCM.Mgmt.onSeasonEnd({ teamPos: 1 }); return !RCM.Game.state.drivers[0].noExtend; });
  if (!title) fail('title should make the driver accept the orders');

  // ---------- 5. junior team ----------
  await tab('team', 'junior');
  if (!/JUNIORTEAM GRÜNDEN/.test(await txt('.jr-card'))) fail('junior team offer');
  await shot('m11-junior-offer');
  await p.click('[data-act=jrOpen]'); await p.waitForTimeout(150);
  const jo = await p.evaluate(() => ({ j: RCM.Mgmt.junior(), ci: RCM.Game.state.classIdx, cost: RCM.Game.costsPerRace().junior }));
  console.log('junior team open: class', jo.j && jo.j.ci, 'main class', jo.ci, 'cost/race', jo.cost);
  if (!jo.j || jo.j.ci !== jo.ci - 2 || !(jo.cost > 0)) fail('open junior team');
  const young = await p.evaluate(() => { const s = RCM.Game.state; const d = s.market.find((x) => !x.free) || s.market[0]; d.age = 18; return d.id; });
  await tab('team', 'market');
  await p.click(`[data-act=mkToggle][data-id="${young}"]`); await p.waitForTimeout(100);
  await p.click(`[data-act=jrSign][data-id="${young}"]`); await p.waitForTimeout(150);
  // Second junior from the tryout story event.
  const tr = await p.evaluate(() => { const ok = RCM.Events.force('tryout'); if (ok) RCM.UI.showEvent(); return ok; });
  if (!tr || !/Juniorteam testen/.test(await txt('.modal-box'))) fail('tryout event junior option');
  await p.click('[data-act=evChoice][data-i="1"]'); await p.waitForTimeout(150); await p.click('[data-act=evDone]');
  const js = await p.evaluate(() => RCM.Mgmt.junior().drivers.map((d) => d && d.name));
  console.log('juniors:', JSON.stringify(js));
  if (!js[0] || !js[1]) fail('junior signings');
  const jr = await p.evaluate(() => {
    const G = RCM.Game, s = G.state;
    s.calendar[s.raceIdx].special = null;
    const pot = RCM.Mgmt.junior().drivers.map((d) => G.rating(d));
    const b = G.buildEntries({}, 33);
    const race = RCM.Sim.create({ classIdx: s.classIdx, track: b.track, laps: G.cls().laps, entries: b.entries, seed: 33, weather: { type: 'dry' } });
    let n = 0; while (!race.done && n < 60 * 400) { race.step(1 / 60); n++; }
    const rep = G.applyResult(race.results(), race);
    return { line: rep.junior && rep.junior.line, news: s.news[0].text + ' / ' + s.news[1].text, pts: RCM.Mgmt.juniorTable().map((x) => x.pts) };
  });
  console.log('junior race:', jr.line, 'table', JSON.stringify(jr.pts));
  if (!jr.line || !/Juniorteam in/.test(jr.line)) fail('junior race line');
  await tab('team', 'junior');
  await shot('m12-junior-team');
  await shot('m12b-junior-standings', '.jr-driver + .jr-driver + .card');
  await ovf('junior');
  const jid = await p.evaluate(() => RCM.Mgmt.junior().drivers[0].id);
  const main1 = await p.evaluate(() => RCM.Game.state.drivers[1].id);
  await p.click('[data-act=jrPromote][data-k="0"][data-seat="1"]'); await p.waitForTimeout(150);
  const pr = await p.evaluate((o) => { const s = RCM.Game.state; return { up: s.drivers[1].id === o.jid, down: RCM.Mgmt.junior().drivers[0] && RCM.Mgmt.junior().drivers[0].id === o.main1 }; }, { jid, main1 });
  console.log('promotion:', JSON.stringify(pr));
  if (!pr.up || !pr.down) fail('junior promotion swap');
  await shot('m13-after-promotion');

  // ---------- 6. old save without the new fields ----------
  const old = await p.evaluate(() => {
    const G = RCM.Game, s = JSON.parse(JSON.stringify(G.state));
    ['dmg', 'aiDip', 'fans', 'fanHist', 'merch', 'no1', 'junior'].forEach((k) => { delete s[k]; });
    s.drivers.concat(s.market).forEach((d) => { if (d) ['to', 'noExtend', 'leaving', 'bid'].forEach((k) => delete d[k]); });
    s.stats.wins = 4; s.stats.podiums = 9; s.rep = 40;
    localStorage.setItem('rcm_save_v1', JSON.stringify(s));
    const st = G.load();
    return st ? { dmg: st.dmg, fans: st.fans, ref: RCM.Mgmt.fanRef(), merch: st.merch, junior: st.junior, no1: st.no1, status: RCM.Mgmt.statusText(st.drivers[0]) } : null;
  });
  console.log('old save:', JSON.stringify(old));
  if (!old || JSON.stringify(old.dmg) !== '[0,0]' || !(old.fans > old.ref) || old.merch !== 'mid' || old.junior !== null || old.no1 !== null) fail('old save defaults');
  await p.evaluate(() => RCM.UI.show('hq'));
  for (const t of ['team', 'car', 'office']) await tab(t);
  await tab('team', 'junior');
  await shot('m14-old-save-junior');

  console.log(errors.length ? errors.join('\n') : 'NO ERRORS');
  await b.close();
})();
