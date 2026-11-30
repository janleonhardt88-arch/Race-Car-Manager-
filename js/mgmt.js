// Management depth: car damage and repairs, fans and merchandise, rival bids,
// poaching and buy-outs on the driver market, team orders with consequences,
// and the junior team. State logic only (no DOM), so it also runs in node.
//
// State (all optional in old saves, filled in by ensure()):
//   S.dmg     [car 1 %, car 2 %] damage carried into the next race (0..100)
//   S.aiDip   { driverId: 0..1 } small one-race dip for rivals after a crash
//   S.fans    fan count; S.fanHist last values (trend); S.merch 'low'|'mid'|'high'
//   S.no1     driver id promised number-one status (or null)
//   S.junior  null or { open, ci, drivers: [d|null, d|null], field, pts, races, last, titles, opened }
//   driver.to { y: yields ordered, h: held back, dem: demand made, promise, poach } (this season)
//   driver.noExtend (refuses to extend), driver.leaving (team id it joins at season end),
//   driver.bid (market: rival bid { teamId, name } or null once rolled)
RCM.Mgmt = (function () {
  var U = RCM.U, D = RCM.D;
  var G = function () { return RCM.Game; };
  var S = function () { return RCM.Game.state; };
  var t = function () { return RCM.t.apply(null, arguments); };
  function econ(ci) { return G().econ(ci); }
  function news(x) { G().news(x); }
  function rating(d) { return G().rating(d); }
  function addMorale(d, v) { G().addMorale(d, v); }
  function seatOf(id) { var s = S(); for (var i = 0; i < s.drivers.length; i++) if (s.drivers[i] && s.drivers[i].id === id) return i; return -1; }
  function mateOf(d) { var s = S(); return s.drivers.filter(function (x) { return x && x !== d; })[0] || null; }
  function aiTeam(id) { return (S().ai || []).filter(function (x) { return x.id === id; })[0] || null; }

  // ---------- 1. damage & repairs ----------
  // Damage added by a race result (min..max %), heavy contact on top.
  var DMG_ADD = { Crash: [35, 55], Destroyed: [45, 65], Mechanical: [20, 30] };
  var CONTACT_DMG = 5, CONTACT_MAX = 15, LIGHT = 25, REPAIR_K = 1.6, PATCH_K = 0.8;
  function dmg() { var s = S(); if (!Array.isArray(s.dmg)) s.dmg = [0, 0]; return s.dmg; }
  function damageOf(k) { return Math.round(dmg()[k] || 0); }
  function carDamage(k) { var v = dmg()[k] || 0; return v > 0 ? v / 100 : 0; }
  function anyDamage() { return dmg().some(function (v) { return v > 0; }); }
  function isLight(k) { var v = damageOf(k); return v > 0 && v < LIGHT; }
  // Pit Garage (up to -35%) and pit crew chief (-2.5% per rating point) make repairs cheaper.
  function repairDisc() {
    var s = S(), pit = (s.fac.pitlane - 1) / (D.FACILITY_MAX - 1), crew = s.staff.crew ? s.staff.crew.rating : 1;
    return (1 - 0.35 * pit) * (1 - crew * 0.025);
  }
  // partial: the cheap patch-up fixes half the damage at a lower rate.
  function repairCost(k, partial) {
    var v = damageOf(k);
    if (v <= 0) return 0;
    var fix = partial ? Math.ceil(v / 2) : v;
    return Math.max(1, Math.round(econ() * REPAIR_K * fix * repairDisc() * (partial ? PATCH_K : 1) * G().diffK('repair')));
  }
  function repair(k, partial) {
    var s = S(), v = damageOf(k);
    if (v <= 0) return t('Nothing to repair.');
    var c = repairCost(k, partial);
    if (s.money < c) return t('Not enough money.');
    s.money -= c;
    dmg()[k] = partial ? v - Math.ceil(v / 2) : 0;
    G().save();
    return null;
  }
  // Rough effect for the player: lap time and breakdown risk.
  function damageEffect(k) {
    var v = carDamage(k);
    return { pace: Math.round(v * (RCM.Sim.DMG.top + RCM.Sim.DMG.grip) / 2 * 1000) / 10, fail: Math.round(v * RCM.Sim.DMG.fail * 100) };
  }
  function aiDip(id) { var s = S(); return (s && s.aiDip && s.aiDip[id]) || 0; }
  function raceDamage(res, report) {
    var s = S(), d = dmg();
    report.damage = [];
    res.forEach(function (rr) {
      if (!rr.isPlayer) return;
      var k = seatOf(rr.id);
      if (k < 0) return;
      var add = 0, cause = null, rg = DMG_ADD[rr.dnf];
      if (rg) { add = U.R.int(rg[0], rg[1]); cause = rr.dnf; }
      var c = rr.contacts || 0;
      if (c >= 2) { add += Math.min(CONTACT_MAX, (c - 1) * CONTACT_DMG); cause = cause || 'Contact'; }
      if (!add) return;
      d[k] = U.clamp(Math.round((d[k] || 0) + add), 0, 100);
      report.damage.push({ k: k, name: rr.name, add: add, total: d[k], cause: cause });
    });
    // Rivals: no bookkeeping, just a small dip in their next race after a crash.
    s.aiDip = {};
    res.forEach(function (rr) {
      if (rr.isPlayer || (rr.dnf !== 'Crash' && rr.dnf !== 'Destroyed')) return;
      if (U.R.chance(0.6)) s.aiDip[rr.id] = Math.round(U.R.range(0.1, 0.25) * 100) / 100;
    });
  }

  // ---------- 2. fans & merchandise ----------
  // A "normal" fan base for a class; merch income and growth are relative to it.
  function fanRef(ci) { return Math.round(150 * Math.pow(econ(ci == null ? S().classIdx : ci), 0.8)); }
  var MERCH_K = 56, CHURN = 0.012;
  var PRICE = { low: { inc: 0.65, gain: 1.4, churn: 0 }, mid: { inc: 1, gain: 1, churn: 0 }, high: { inc: 1.4, gain: 0.6, churn: 0.006 } };
  function price() { return PRICE[S().merch] || PRICE.mid; }
  function fanRatio() { var s = S(); return s && s.fans != null ? s.fans / fanRef() : 1; }
  function merchIncome() { return Math.round(econ() * MERCH_K * Math.pow(Math.max(0, fanRatio()), 0.6) * price().inc); }
  // Sponsors pay more for a big fan base: -12% with no fans, about level with
  // a normal fan base, -2% at four times normal (balanced against merch income).
  var SP_FAN = [0.87, 0.1];
  function sponsorMult() { var s = S(); if (!s || s.fans == null) return 1; return SP_FAN[0] + SP_FAN[1] * Math.min(1, fanRatio() / 4); }
  function addFans(pctOfRef) { var s = S(); s.fans = Math.max(10, Math.round(s.fans + fanRef() * pctOfRef)); }
  function setMerch(p) { if (!PRICE[p]) return t('Not found.'); S().merch = p; G().save(); return null; }
  // Fans gained (or lost) since n races ago.
  function fanTrend(n) { var h = S().fanHist || []; if (!h.length) return 0; var a = h[Math.max(0, h.length - 1 - (n || 1))]; return S().fans - a; }
  function raceFans(res, report, spc) {
    var s = S(), p = price();
    var best = Math.min.apply(null, report.positions.length ? report.positions : [99]);
    var pct = best === 1 ? 0.07 : best <= 3 ? 0.045 : best <= 6 ? 0.025 : best <= 10 ? 0.01 : best === 99 ? -0.015 : -0.005;
    if (spc && report.trophy) pct += 0.05;
    if (report.nemesis && report.nemesis.won) pct += 0.015;
    res.forEach(function (rr) {
      if (!rr.isPlayer || !(rr.points > 0 || (spc && rr.pos <= 3 && !rr.dnf))) return;
      var d = s.drivers[seatOf(rr.id)];
      if (d && G().hasTrait(d, 'fan')) pct += 0.015;
    });
    var mkt = 1 + 0.02 * (s.fac.marketing - 1);
    var gain = pct > 0 ? fanRef() * pct * mkt * p.gain : fanRef() * pct;
    var before = s.fans;
    // Merchandise is sold to the fans we had going into the race.
    report.merch = merchIncome();
    s.money += report.merch;
    s.fans = Math.max(10, Math.round(s.fans + gain - s.fans * (CHURN + p.churn)));
    report.fans = s.fans - before;
    s.fanHist = (s.fanHist || []).concat([before]).slice(-8);
  }

  // ---------- 3. driver market: bids, poaching, buy-outs ----------
  // A rival may bid for a wanted driver (above the class average, with a fee).
  // No scouts at the soapbox derby: bidding wars start in the second class.
  var BID_P = 0.4, RAISE = [0.15, 0.4];
  function wanted(d) { return !d.free && S().classIdx >= 1 && rating(d) >= G().cls().tier + 1; }
  function bidTeam() {
    var s = S(), nt = G().nemesisTeam();
    if (nt && U.R.chance(0.5)) return nt;
    var pool = s.ai.filter(function (x) { return x.strength >= 0.45; });
    return U.R.pick(pool.length ? pool : s.ai);
  }
  // Rolled once per driver (walking away and coming back shows the same rival).
  function bidFor(d, force) {
    if (!d || d.free) return null;
    if (force || d.bid === undefined) {
      var tm = (force || (wanted(d) && U.R.chance(BID_P))) && S().ai.length ? bidTeam() : null;
      d.bid = tm ? { teamId: tm.id, name: tm.name } : null;
    }
    if (d.bid && !aiTeam(d.bid.teamId)) d.bid = null;
    return d.bid;
  }
  function carAvg(car) { var n = 0, k = 0; for (var p in car) { n += car[p]; k++; } return k ? n / k : 0; }
  // Chance that our one sealed offer wins: the size of the raise, our
  // reputation, the class and a better car help; a strong rival hurts.
  function bidChance(d, ri) {
    var s = S(), tm = aiTeam(d.bid.teamId);
    var p = (ri ? 0.7 : 0.42) + (s.rep - 40) / 250 + s.classIdx * 0.008;
    if (tm) p += (carAvg(s.car) - carAvg(tm.car)) * 0.05 - (tm.strength - 0.5) * 0.2;
    return U.clamp(Math.round(p * 100) / 100, 0.1, 0.92);
  }
  function bidFee(d, ri) { return Math.round(G().signingFee(d) * (1 + RAISE[ri ? 1 : 0])); }
  // Returns { won, err, team }. On a win the driver is signed for the raised fee.
  function resolveBid(id, seat, ri) {
    var s = S(), d = s.market.filter(function (m) { return m.id === id; })[0];
    if (!d || !d.bid) return { err: t('Driver not found.') };
    var fee = bidFee(d, ri), cur = s.drivers[seat], total = fee + (cur ? G().releaseFee(cur) : 0);
    if (s.money < total) return { err: t('Not enough money ({0} needed).', U.money(total)) };
    var tm = aiTeam(d.bid.teamId);
    if (U.R.chance(bidChance(d, ri))) {
      var err = G().hireDriver(id, seat, fee);
      return { won: !err, err: err, team: d.bid ? d.bid.name : '' };
    }
    s.market = s.market.filter(function (m) { return m !== d; });
    var name = d.bid.name;
    if (tm) joinAI(d, tm);
    news(t('{0} signs for {1}. Our offer was not enough.', d.first + ' ' + d.last, name));
    G().save();
    return { won: false, team: name };
  }
  // A driver moves to a rival team, replacing its weakest driver.
  function joinAI(d, tm) {
    var wi = 0;
    tm.drivers.forEach(function (x, i) { if (rating(x) < rating(tm.drivers[wi])) wi = i; });
    ['to', 'noExtend', 'leaving', 'bid', 'free', 'formerTeam'].forEach(function (k) { delete d[k]; });
    d.contract = Math.max(2, d.contract || 0);
    tm.drivers[wi] = d;
    if (S().no1 === d.id) S().no1 = null;
  }
  function freshAIDriver(tm) {
    var nd = G().genDriver(U.R, G().cls().tier, { bias: (tm.strength - 0.5) * G().AI_DRIVER_SPREAD, spread: 4 });
    G().uniqueName(nd, U.R);
    return nd;
  }
  // Poaching: our driver with one season left or low morale draws offers.
  function poachCandidate() {
    var s = S();
    if (!s.ai || !s.ai.length || s.pending) return null;
    return s.drivers.filter(function (d) { return d && !d.leaving && !(d.to && d.to.poach) && (d.contract <= 1 || d.morale < 35); })[0] || null;
  }
  function sellFee(d) { return Math.round(G().driverValue(d) * 0.9); }
  // Sell a driver to a rival now: transfer fee in, seat empty.
  function sellToRival(d, teamId) {
    var s = S(), k = seatOf(d.id), tm = aiTeam(teamId);
    if (k < 0) return t('Driver not found.');
    var fee = sellFee(d);
    s.money += fee;
    s.drivers[k] = null;
    if (tm) joinAI(d, tm);
    news(t('{0} joins {1}. Transfer fee: {2}.', d.first + ' ' + d.last, tm ? tm.name : '?', U.money(fee)));
    G().save();
    return null;
  }
  // Buy-out of a rival team's driver, at a premium over the market value.
  function buyoutFee(d, tm) { return Math.round(G().driverValue(d) * (tm && tm.nemesis ? 2 : 1.6)); }
  function rivalDrivers() {
    var out = [];
    (S().ai || []).forEach(function (tm) { tm.drivers.forEach(function (d) { out.push({ d: d, tm: tm, fee: buyoutFee(d, tm) }); }); });
    return out.sort(function (a, b) { return rating(b.d) - rating(a.d); });
  }
  function buyOut(id, seat) {
    var s = S(), tm = null, i = -1;
    s.ai.forEach(function (x) { x.drivers.forEach(function (d, j) { if (d.id === id) { tm = x; i = j; } }); });
    if (!tm) return t('Driver not found.');
    var d = tm.drivers[i], fee = buyoutFee(d, tm), cur = s.drivers[seat];
    var total = fee + (cur ? G().releaseFee(cur) : 0);
    if (s.money < total) return t('Not enough money ({0} needed).', U.money(total));
    s.money -= total;
    tm.drivers[i] = freshAIDriver(tm);
    if (cur) { cur.contract = 1; s.market.push(cur); news(t('{0} has been released.', cur.name)); }
    d.contract = Math.max(2, d.contract || 0); d.morale = 70;
    onHire(d);
    s.drivers[seat] = d;
    news(t('Transfer coup! {0} leaves {1} and signs for {2} ({3}).', d.first + ' ' + d.last, tm.name, s.team.name, U.money(fee)));
    G().save();
    return null;
  }
  function onHire(d) { ['to', 'noExtend', 'leaving', 'bid'].forEach(function (k) { delete d[k]; }); }
  function extendBlock(d) {
    if (d.leaving) return t('{0} has already agreed to leave at the end of the season.', d.name);
    if (d.noExtend) return t('{0} refuses to extend: too many team orders against them.', d.name);
    return null;
  }

  // ---------- 4. team orders ----------
  function ord(d) { if (!d.to || typeof d.to !== 'object') d.to = { y: 0, h: 0 }; return d.to; }
  // Times this driver lost out to team orders this season (yielded or held back).
  function slighted(d) { var o = d && d.to; return o ? (o.y || 0) + (o.h || 0) : 0; }
  // 'equal' | 'no1' | 'no2' | 'unhappy2'
  function teamStatus(d) {
    var s = S(), m = mateOf(d);
    if (!d || !m) return 'equal';
    if (s.no1 === d.id) return 'no1';
    var g = slighted(d) - slighted(m);
    if (s.no1 === m.id || g >= 2) return d.morale < 50 || d.noExtend ? 'unhappy2' : 'no2';
    if (g <= -2) return 'no1';
    return 'equal';
  }
  var STATUS_TXT = { equal: 'Equal status', no1: 'Number one', no2: 'Number two', unhappy2: 'Unhappy number two' };
  function statusText(d) { return t(STATUS_TXT[teamStatus(d)]); }
  function raceOrders(res) {
    var s = S();
    res.forEach(function (rr) {
      if (!rr.isPlayer || !(rr.yielded || rr.heldBack)) return;
      var d = s.drivers[seatOf(rr.id)];
      if (!d) return;
      var o = ord(d), m = mateOf(d);
      if (rr.yielded) o.y++;
      if (rr.heldBack) o.h++;
      if (s.no1 === d.id) {
        addMorale(d, -8);
        news(t('{0} was promised number-one status and still had to give way. Not happy.', d.name));
      } else if (m && slighted(d) - slighted(m) >= 2 && d.morale > 28) addMorale(d, -3); // Diva x2, Team Player x0.5; orders alone never wreck the mood completely
      if (o.promise) {
        o.promise = false; d.noExtend = true; addMorale(d, -6);
        news(t('{0} feels betrayed: equal treatment was promised. No contract extension with us.', d.name));
      }
    });
  }
  // A clearly faster driver (more points) who keeps losing out demands equal treatment.
  function demandCandidate() {
    var s = S();
    if (s.pending) return null;
    var st = s.standings.drivers;
    return s.drivers.filter(function (d) {
      var m = d && mateOf(d);
      if (!m || (d.to && d.to.dem) || d.noExtend || d.leaving) return false;
      if (slighted(d) < 3 || slighted(d) - slighted(m) < 2) return false;
      var a = (st[d.id] || { pts: 0 }).pts, b = (st[m.id] || { pts: 0 }).pts;
      return a >= b * 1.15 + 4;
    })[0] || null;
  }

  // ---------- 5. junior team ----------
  var JR_FROM = 2, JR_AGE = 20, JR_GROW = 1.4;
  function juniorUnlocked() { return S().classIdx >= JR_FROM; }
  function juniorClass() { return Math.max(0, S().classIdx - JR_FROM); }
  function junior() { var j = S().junior; return j && j.open ? j : null; }
  function juniorOpenFee() { return Math.round(econ() * 250); }
  function juniorCost() { var s = S(); return s && s.junior && s.junior.open ? Math.round(econ() * 30) : 0; }
  // A little prize money: a dominant junior team about pays for itself.
  function juniorPrize(pos) { return Math.round(econ(juniorClass()) * 60 * (G().PRIZE[pos - 1] || 0.1)); }
  function genField() {
    // The other academies also field young talent: between the junior class
    // level and our own class level, so juniors signed from our market get a fight.
    var s = S(), tier = (D.CLASSES[juniorClass()].tier + G().cls().tier) / 2, r = U.R;
    var names = (s.ai || []).map(function (x) { return { n: x.name, c1: x.c1 }; });
    while (names.length < 5) names.push({ n: 'Team ' + (names.length + 1), c1: '#888' });
    return names.slice(0, 5).map(function (nm, i) {
      var b = [5, 2.5, 0, -2.5, -5][i];
      return { name: nm.n, c1: nm.c1, pts: 0, drv: [0, 1].map(function () { return { name: r.pick(D.FIRST).charAt(0) + '. ' + r.pick(D.LAST), r: Math.round(tier + b + r.gauss() * 4) }; }) };
    });
  }
  function openJunior() {
    var s = S();
    if (!juniorUnlocked()) return t('The junior team unlocks in class {0}.', JR_FROM + 1);
    if (junior()) return null;
    var fee = juniorOpenFee();
    if (s.money < fee) return t('Not enough money.');
    s.money -= fee;
    var old = s.junior || {};
    s.junior = { open: true, ci: juniorClass(), drivers: [null, null], field: genField(), pts: 0, races: 0, last: null, titles: old.titles || 0, opened: s.year };
    news(t('{0} now runs a junior team in the {1}.', s.team.name, D.CLASSES[s.junior.ci].name));
    G().save();
    return null;
  }
  function closeJunior() {
    var s = S(), j = junior();
    if (!j) return null;
    j.drivers.forEach(function (d) { if (d) toMarket(d); });
    j.drivers = [null, null]; j.open = false;
    news(t('The junior team has been closed.'));
    G().save();
    return null;
  }
  function toMarket(d) { d.free = true; d.contract = Math.max(1, Math.min(2, d.contract || 1)); S().market.push(d); }
  function canJunior(d) { return !!(d && d.age <= JR_AGE); }
  function signJunior(id) {
    var s = S(), j = junior();
    if (!j) return t('Open the junior team first.');
    var slot = j.drivers[0] ? (j.drivers[1] ? -1 : 1) : 0;
    if (slot < 0) return t('Both junior seats are taken.');
    var d = s.market.filter(function (m) { return m.id === id; })[0];
    if (!d) return t('Driver not found.');
    if (!canJunior(d)) return t('Junior drivers must be {0} or younger.', JR_AGE);
    var fee = G().signingFee(d);
    if (s.money < fee) return t('Not enough money ({0} needed).', U.money(fee));
    s.money -= fee;
    s.market = s.market.filter(function (m) { return m !== d; });
    addJunior(d, slot);
    news(t('{0} joins the junior team.', d.first + ' ' + d.last));
    G().save();
    return null;
  }
  function addJunior(d, slot) {
    var j = junior();
    delete d.free; delete d.formerTeam; onHire(d);
    d.morale = 70; d.contract = Math.max(2, d.contract || 0);
    j.drivers[slot] = d;
  }
  function juniorFree() { var j = junior(); return !!(j && (!j.drivers[0] || !j.drivers[1])); }
  // Promote a junior to a main seat (free): swap with the driver in that seat, or fill it.
  function promoteJunior(slot, seat) {
    var s = S(), j = junior();
    if (!j || !j.drivers[slot]) return t('Driver not found.');
    var jd = j.drivers[slot], cur = s.drivers[seat];
    jd.contract = Math.max(2, jd.contract || 0);
    s.drivers[seat] = jd;
    j.drivers[slot] = cur || null;
    if (cur) { onHire(cur); if (s.no1 === cur.id) s.no1 = null; }
    news(cur ? t('{0} moves up to the race team, {1} goes to the junior team.', jd.name, cur.name) : t('{0} moves up to the race team.', jd.name));
    G().save();
    return null;
  }
  function releaseJunior(slot) {
    var j = junior();
    if (!j || !j.drivers[slot]) return null;
    var d = j.drivers[slot];
    j.drivers[slot] = null;
    toMarket(d);
    news(t('{0} has been released.', d.name));
    G().save();
    return null;
  }
  // Abstract junior race after each of our races: rating + luck, a few DNFs.
  function raceJunior(report) {
    var s = S(), j = junior();
    if (!j) return;
    var r = U.R, rows = [];
    j.drivers.forEach(function (d) {
      if (!d) return;
      var e = G().effDriver(d);
      rows.push({ name: d.name, me: true, d: d, sc: rating(e) + r.gauss() * 7 * (1.35 - d.consistency / 100), dnf: r.chance(0.05) });
    });
    if (!rows.length) { j.last = { line: t('Junior team: no drivers, no race.'), rows: [] }; report.junior = j.last; return; }
    j.field.forEach(function (tm, ti) {
      tm.drv.forEach(function (x) { rows.push({ name: x.name, ti: ti, sc: x.r + r.gauss() * 6, dnf: r.chance(0.05) }); });
    });
    rows.sort(function (a, b) { return (a.dnf - b.dnf) || (b.sc - a.sc); });
    var prize = 0, parts = [];
    rows.forEach(function (x, i) {
      var pts = x.dnf ? 0 : (D.POINTS[i] || 0);
      x.pos = i + 1;
      if (x.me) {
        j.pts += pts; prize += x.dnf ? 0 : juniorPrize(i + 1);
        parts.push(x.dnf ? t('{0} DNF', x.name) : t('{0} P{1}', x.name, i + 1));
        G().develop(x.d, JR_GROW);
      } else j.field[x.ti].pts += pts;
    });
    j.races++;
    s.money += prize;
    var trk = RCM.Track.get(Math.min(j.ci, D.CLASSES.length - 1), j.races % RCM.Track.count(j.ci));
    j.last = { line: t('Junior team at {0}: {1}.', trk.name, parts.join(', ')), prize: prize, rows: rows.slice(0, 12).map(function (x) { return { n: x.name, me: !!x.me, p: x.pos, dnf: x.dnf }; }) };
    report.junior = j.last;
    news(j.last.line);
  }
  function juniorTable() {
    var s = S(), j = junior();
    if (!j) return [];
    return [{ name: t('{0} Juniors', s.team.name), c1: s.team.c1, pts: j.pts, me: true }].concat(j.field.map(function (x) { return { name: t('{0} Academy', x.name), c1: x.c1, pts: x.pts }; }))
      .sort(function (a, b) { return b.pts - a.pts || (a.me ? -1 : 1); });
  }

  // ---------- game hooks ----------
  function ensure() {
    var s = S();
    if (!s) return;
    if (!Array.isArray(s.dmg)) s.dmg = [0, 0];
    s.dmg = [0, 1].map(function (k) { var v = +s.dmg[k]; return isFinite(v) ? U.clamp(v, 0, 100) : 0; });
    if (!s.aiDip || typeof s.aiDip !== 'object') s.aiDip = {};
    if (typeof s.fans !== 'number' || !isFinite(s.fans)) {
      // A new team starts with a handful of fans (family and neighbours); old
      // saves get a fan base from reputation and results so far.
      var st = s.stats || {};
      if (!st.races) s.fans = Math.round(fanRef() * 0.3);
      else s.fans = Math.round(fanRef() * (0.5 + (s.rep || 0) / 35) + fanRef() * Math.min(1, ((st.wins || 0) * 0.04 + (st.podiums || 0) * 0.015)));
    }
    if (!Array.isArray(s.fanHist)) s.fanHist = [];
    if (!PRICE[s.merch]) s.merch = 'mid';
    if (s.no1 === undefined) s.no1 = null;
    if (s.junior === undefined || (s.junior && typeof s.junior !== 'object')) s.junior = null;
    if (s.junior && s.junior.open) {
      var j = s.junior;
      if (!Array.isArray(j.drivers)) j.drivers = [null, null];
      if (!Array.isArray(j.field) || !j.field.length) j.field = genField();
      if (typeof j.pts !== 'number') j.pts = 0;
      if (typeof j.races !== 'number') j.races = 0;
      if (j.ci == null) j.ci = juniorClass();
    }
  }
  function onRace(res, report, spc) {
    ensure();
    raceDamage(res, report);
    raceFans(res, report, spc);
    raceOrders(res);
    if (!spc) raceJunior(report);
  }
  // Before contracts run out: drivers who agreed to leave go, a title makes
  // the number-two driver accept the plan, the junior season is settled.
  function onSeasonEnd(sum) {
    var s = S();
    ensure();
    s.drivers.forEach(function (d, i) {
      if (!d) return;
      if (d.leaving) {
        var tm = aiTeam(d.leaving);
        s.drivers[i] = null;
        if (tm) joinAI(d, tm); else onHire(d);
        news(t('{0} leaves us for {1}, as agreed.', d.first + ' ' + d.last, tm ? tm.name : '?'));
        return;
      }
      if (d.noExtend && sum.teamPos === 1) {
        delete d.noExtend; addMorale(d, 10);
        news(t('{0} accepts the team orders: the title proves the plan worked.', d.name));
      }
      d.to = { y: 0, h: 0 };
    });
    if (s.no1 && seatOf(s.no1) < 0) s.no1 = null;
    var j = junior();
    if (j && j.races) {
      var tbl = juniorTable(), pos = tbl.findIndex(function (x) { return x.me; }) + 1;
      if (pos === 1) {
        j.titles = (j.titles || 0) + 1;
        var bonus = Math.round(econ() * 150);
        s.money += bonus; s.rep = U.clamp(s.rep + 3, 0, 100);
        news(t('Junior champions! The board pays {0} and our reputation grows.', U.money(bonus)));
      } else news(t('Junior team: {0} in the championship.', RCM.I18N.ordinal(pos)));
      j.lastPos = pos;
    }
    if (j) j.drivers.forEach(function (d) { if (d) d.age++; });
  }
  function onNewSeason() {
    var j = junior();
    if (!j) return;
    j.ci = juniorClass(); j.field = genField(); j.pts = 0; j.races = 0; j.last = null;
  }

  return {
    ensure: ensure, onRace: onRace, onSeasonEnd: onSeasonEnd, onNewSeason: onNewSeason, onHire: onHire, extendBlock: extendBlock,
    // damage
    carDamage: carDamage, damageOf: damageOf, anyDamage: anyDamage, isLight: isLight, repairCost: repairCost, repair: repair, damageEffect: damageEffect, aiDip: aiDip, LIGHT: LIGHT,
    // fans
    fanRef: fanRef, merchIncome: merchIncome, sponsorMult: sponsorMult, addFans: addFans, setMerch: setMerch, fanTrend: fanTrend, fanRatio: fanRatio,
    // market
    wanted: wanted, bidFor: bidFor, bidChance: bidChance, bidFee: bidFee, resolveBid: resolveBid, poachCandidate: poachCandidate, sellFee: sellFee, sellToRival: sellToRival,
    buyoutFee: buyoutFee, rivalDrivers: rivalDrivers, buyOut: buyOut, aiTeam: aiTeam, bidTeam: bidTeam,
    // team orders
    teamStatus: teamStatus, statusText: statusText, slighted: slighted, demandCandidate: demandCandidate, ord: ord, mateOf: mateOf,
    // junior
    juniorUnlocked: juniorUnlocked, juniorClass: juniorClass, junior: junior, juniorOpenFee: juniorOpenFee, juniorCost: juniorCost, openJunior: openJunior, closeJunior: closeJunior,
    canJunior: canJunior, signJunior: signJunior, addJunior: addJunior, juniorFree: juniorFree, promoteJunior: promoteJunior, releaseJunior: releaseJunior, juniorTable: juniorTable, JR_AGE: JR_AGE, JR_FROM: JR_FROM
  };
})();
