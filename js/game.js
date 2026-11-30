// Game state, generation, economy, season flow, save/load and legacy.
RCM.Game = (function () {
  var U = RCM.U, D = RCM.D;
  var SAVE_KEY = 'rcm_save_v1';
  var LEGACY_KEY = 'rcm_legacy_v1';
  var S = null; // current state
  var t = function () { return RCM.t.apply(null, arguments); };

  // Goals, achievements and hall of fame live in RCM.Goals (loaded after this file).
  function goals(fn, a, b, c) { return RCM.Goals ? RCM.Goals[fn](a, b, c) : null; }
  // Management depth (damage, fans, transfers, team orders, junior team) lives in RCM.Mgmt.
  function mg(fn, a, b, c) { return RCM.Mgmt ? RCM.Mgmt[fn](a, b, c) : null; }

  // ---------- difficulty ----------
  // S.difficulty = 'easy' | 'normal' | 'hard' (old saves: normal). S.diffLow is the
  // easiest level used during the career; the legacy bonus follows it, so
  // switching up at the very end earns nothing. Levers: RCM.D.DIFFS.
  var DIFF_ORDER = ['easy', 'normal', 'hard'];
  function diffRow(id) { return D.DIFFS.filter(function (x) { return x.id === id; })[0] || D.DIFFS[1]; }
  function validDiff(id) { return DIFF_ORDER.indexOf(id) >= 0 ? id : 'normal'; }
  function diffId() { return S ? validDiff(S.difficulty) : 'normal'; }
  // One lever of the running career's level (levers are 1, or 0 for the additive ones, on Normal).
  function diffK(key) { return diffRow(diffId())[key]; }
  function diffLowId() { return S ? validDiff(S.diffLow || S.difficulty) : 'normal'; }
  function setDifficulty(id) {
    if (!S || DIFF_ORDER.indexOf(id) < 0) return;
    S.difficulty = id;
    if (DIFF_ORDER.indexOf(id) < DIFF_ORDER.indexOf(validDiff(S.diffLow))) S.diffLow = id;
    save();
  }

  function cls() { return D.CLASSES[S.classIdx]; }
  function econ(ci) { return D.CLASSES[ci == null ? S.classIdx : ci].econ; }
  function era(ci) { return ci <= 3 ? 'early' : ci <= 11 ? 'mid' : 'future'; }

  // ---------- generators ----------
  function genName(r) { return { first: r.pick(D.FIRST), last: r.pick(D.LAST) }; }

  function genDriver(r, tier, opts) {
    opts = opts || {};
    var nm = genName(r);
    var age = opts.age || r.int(17, 34);
    var spread = opts.spread == null ? 9 : opts.spread;
    var base = tier + (opts.bias || 0) + r.gauss() * spread;
    function stat(b) { return Math.round(U.clamp(b + r.gauss() * 7, 8, 99)); }
    var d = {
      id: 'd' + U.uid(), first: nm.first, last: nm.last, name: nm.first.charAt(0) + '. ' + nm.last,
      age: age, pace: stat(base), consistency: stat(base), racecraft: stat(base), tyres: stat(base),
      potential: 0, morale: 60, contract: r.int(1, 3), helmet: U.hsl(r.int(0, 359), 70, 55), wins: 0, titles: 0, starts: 0
    };
    var youth = U.clamp((27 - age) / 10, 0, 1);
    d.potential = Math.round(U.clamp(rating(d) + youth * r.range(4, 22) + r.range(0, 4), 10, 99));
    d.traits = traitsFor(d.id);
    return d;
  }

  // ---------- driver traits ----------
  // One or two personality traits, derived from a hash of the driver id: the
  // same driver always has the same traits (also for old saves, on load), and
  // no draws from the game rng are used.
  function traitDef(id) { return D.TRAITS.filter(function (x) { return x.id === id; })[0] || null; }
  function traitsFor(id) {
    var r = U.rng(U.hashStr('trait:' + id));
    var all = D.TRAITS;
    var first = all[Math.floor(r.next() * all.length)];
    var out = [first.id];
    if (r.next() < 0.35) {
      var ok = all.filter(function (x) { return x.id !== first.id && (first.no || []).indexOf(x.id) < 0 && (x.no || []).indexOf(first.id) < 0; });
      out.push(ok[Math.floor(r.next() * ok.length)].id);
    }
    return out;
  }
  function hasTrait(d, id) { return !!(d && d.traits && d.traits.indexOf(id) >= 0); }
  function ensureTraits(d) { if (d && !Array.isArray(d.traits)) d.traits = traitsFor(d.id || (d.first + d.last)); }
  // Salary/value factor from the traits (a few % up, Crash Kid and Diva cheaper).
  function traitPay(d) {
    var m = 1;
    (d.traits || []).forEach(function (id) { var x = traitDef(id); if (x) m += x.sal || 0; });
    return m;
  }
  // Mood reactions: a Team Player takes bad news half as hard, a Diva doubles every swing.
  function moraleDelta(d, v) {
    if (hasTrait(d, 'team') && v < 0) v *= 0.5;
    if (hasTrait(d, 'diva')) v *= 2;
    return v;
  }
  function addMorale(d, v) { if (d) d.morale = U.clamp(d.morale + moraleDelta(d, v), 5, 100); }

  function rating(d) { return Math.round(d.pace * 0.45 + d.consistency * 0.2 + d.racecraft * 0.2 + d.tyres * 0.15); }

  function driverSalary(d, ci) {
    var c = D.CLASSES[ci == null ? S.classIdx : ci];
    return Math.round(c.econ * 14 * Math.pow(1.08, rating(d) - c.tier) * (d.titles ? 1.15 : 1) * traitPay(d));
  }
  // Transfer value: rises much faster with quality than the wage does, so a
  // clearly-better driver is a real investment compared to car parts.
  function driverValue(d, ci) {
    var c = D.CLASSES[ci == null ? S.classIdx : ci];
    return Math.round(c.econ * 150 * Math.pow(1.15, rating(d) - c.tier) * (d.titles ? 1.15 : 1) * traitPay(d));
  }

  function genStaff(r, role, rt) {
    var nm = genName(r);
    return { id: 's' + U.uid(), role: role, name: nm.first + ' ' + nm.last, rating: U.clamp(Math.round(rt), 1, 10) };
  }
  function staffSalary(st, ci) { return Math.round(econ(ci) * 7 * Math.pow(1.28, st.rating - 3)); }

  function teamName(r, ci, used) {
    var parts = D.TEAM_PARTS[era(ci)];
    for (var k = 0; k < 30; k++) {
      var n = r.pick(parts.a) + ' ' + r.pick(parts.b);
      if (!used[n]) { used[n] = 1; return n; }
    }
    return 'Team ' + U.uid().slice(0, 3);
  }

  function genAITeams(ci, r) {
    var c = D.CLASSES[ci];
    var used = {}; used[S.team.name] = 1;
    var nem = S.nemesis || null;
    if (nem) used[nem.name] = 1;
    var colors = D.TEAM_COLORS.filter(function (x) { return x !== S.team.c1 && (!nem || x !== nem.c1); });
    r.shuffle(colors);
    var teams = [];
    S.ai = teams;
    var strengths = [0.95, 0.8, 0.65, 0.5, 0.35].map(function (s) { return U.clamp(s + r.range(-0.08, 0.08), 0.1, 1); });
    // Rival cars start relative to the player's car at class entry (after a
    // promotion the player's parts drop, so absolute levels left them 4-5
    // levels behind). Top team ~+2, midfield level, back-markers ~-1.
    var base = 0, np = 0;
    for (var pk in S.car) { base += S.car[pk]; np++; }
    base = np ? base / np : 1;
    S.classBase = base;
    for (var i = 0; i < 5; i++) {
      var s = strengths[i];
      var t = {
        id: 'ai' + i + '_' + U.uid().slice(0, 4), name: teamName(r, ci, used), c1: colors[i], c2: U.shade(colors[i], -60),
        strength: s, car: {}, drivers: []
      };
      // The nemesis follows the player into every class: same name, colours
      // and id, with an upper-midfield car so it stays a real opponent.
      if (nem && i === NEM_SLOT) {
        t.id = nem.id; t.name = nem.name; t.c1 = nem.c1; t.c2 = nem.c2; t.nemesis = true;
        t.strength = s = U.clamp(s, NEM_STR[0], NEM_STR[1]);
      }
      D.PARTS.forEach(function (p) { t.car[p.id] = U.clamp(Math.round(base + AI_CAR_SPREAD * (s - 0.5) + aiEdge(ci) + diffK('rivalCar') + r.range(-0.6, 0.6)), 0, 10); });
      t.spec = genAISpec(r, s);
      for (var k = 0; k < 2; k++) {
        var dr = genDriver(r, c.tier, { bias: (s - 0.5) * AI_DRIVER_SPREAD + diffK('rivalDrv'), spread: 4 });
        uniqueName(dr, r);
        t.drivers.push(dr);
      }
      teams.push(t);
    }
    return teams;
  }

  // Rival research spec: a random branch per area (some areas left open),
  // stronger teams research a bit deeper. Re-rolled every season, so each
  // year different tracks suit different rivals.
  // ---------- nemesis ----------
  // S.nemesis = { id, name, c1, c2, since, seasonsWon, seasonsLost, racesWon,
  //   racesLost, bet: stake in money or null }. The matching AI team carries
  //   the same id and nemesis: true.
  var NEM_SLOT = 1, NEM_STR = [0.62, 0.8];
  function nemesisTeam() {
    if (!S || !S.nemesis) return null;
    for (var i = 0; i < (S.ai || []).length; i++) if (S.ai[i].id === S.nemesis.id) return S.ai[i];
    return null;
  }
  // Pick a rival from the current grid (upper midfield) and introduce it.
  function assignNemesis(quiet) {
    if (!S.ai || !S.ai.length) return null;
    var pick = S.ai.slice().sort(function (a, b) { return Math.abs(a.strength - 0.72) - Math.abs(b.strength - 0.72); })[0];
    pick.nemesis = true;
    pick.strength = U.clamp(pick.strength, NEM_STR[0], NEM_STR[1]);
    S.nemesis = { id: pick.id, name: pick.name, c1: pick.c1, c2: pick.c2, since: S.year, seasonsWon: 0, seasonsLost: 0, racesWon: 0, racesLost: 0, bet: null };
    if (!quiet) news(t('Meet {0}, our new arch-rivals. Their boss laughed at our car in the paddock. This means war!', pick.name));
    return S.nemesis;
  }
  // Points this season: { me, them }.
  function nemesisH2H() {
    if (!S.nemesis) return null;
    var st = S.standings.teams;
    return { me: (st.player || { pts: 0 }).pts, them: (st[S.nemesis.id] || { pts: 0 }).pts };
  }
  // Best classified finish per team in a result list (99 = nobody classified).
  function bestOf(res, teamId) {
    var b = 99;
    res.forEach(function (x) { if (x.teamId === teamId && (!x.dnf || x.dnf === 'Eliminated') && x.pos < b) b = x.pos; });
    return b;
  }
  var NEM_WIN = [
    'We finished ahead of {0} today. Their boss is suddenly very busy on the phone.',
    '{0} only saw our rear wing today. Their mechanics pretend not to look.',
    'Beaten fair and square: {0} congratulate us through gritted teeth.'
  ];
  var NEM_LOSE = [
    '{0} beat us today, and their boss sends a winking smiley. Grrr.',
    '{0} were ahead today. Their fans brought a banner: "Better luck next time!"',
    '{0} finished in front of us and are already selling T-shirts about it.'
  ];
  function nemesisRace(res, report) {
    var nt = nemesisTeam();
    if (!nt) return;
    var N = S.nemesis, mine = bestOf(res, 'player'), theirs = bestOf(res, nt.id);
    if (mine === 99 && theirs === 99) return;
    var won = mine < theirs;
    report.nemesis = { name: N.name, me: mine, them: theirs, won: won };
    if (won) {
      N.racesWon++; S.rep = U.clamp(S.rep + 0.5, 0, 100); report.repDelta = Math.round((report.repDelta + 0.5) * 10) / 10;
      S.drivers.forEach(function (d) { addMorale(d, 2); });
      news(t(U.R.pick(NEM_WIN), N.name));
    } else {
      N.racesLost++; S.rep = U.clamp(S.rep - 0.3, 0, 100); report.repDelta = Math.round((report.repDelta - 0.3) * 10) / 10;
      S.drivers.forEach(function (d) { addMorale(d, -2); });
      news(t(U.R.pick(NEM_LOSE), N.name));
    }
    if (N.bet) {
      report.nemesis.bet = N.bet;
      if (won) { S.money += N.bet * 2; news(t('Bet won! {0} pay up: {1}.', N.name, U.money(N.bet * 2))); }
      else news(t('Bet lost. {0} pocket our {1} and frame the receipt.', N.name, U.money(N.bet)));
      N.bet = null;
    }
  }
  function nemesisBonus() { return Math.round(econ() * 300); }

  function genAISpec(r, strength) {
    var spec = {};
    D.RESEARCH.forEach(function (a) {
      if (!r.chance(0.45 + 0.4 * strength)) return;
      var b = r.pick(a.branches);
      spec[b.id] = U.clamp(1 + Math.floor(r.range(0, 1.6) + strength * 1.4), 1, D.RES_MAX);
    });
    return spec;
  }

  function usedLastNames() {
    var used = {};
    (S.drivers || []).forEach(function (d) { if (d) used[d.last] = 1; });
    (S.ai || []).forEach(function (t) { t.drivers.forEach(function (d) { used[d.last] = 1; }); });
    return used;
  }
  function uniqueName(d, r) {
    var used = usedLastNames();
    for (var k = 0; k < 20 && used[d.last]; k++) d.last = r.pick(D.LAST);
    d.name = d.first.charAt(0) + '. ' + d.last;
  }

  function genMarket(r) {
    var c = cls();
    var scout = (S.legacy.perks.scout || 0);
    var list = [];
    var n = 7;
    // The free-agent pool sits around the class level (a bit below it in the
    // first classes, where the grid is kids and hobbyists). Clearly better
    // drivers are the exception: at most one "star" per pool, and not always.
    var off = S.classIdx === 0 ? -4 : S.classIdx === 1 ? -2 : 0;
    var starChance = Math.min(1, 0.3 + S.classIdx * 0.25 + scout * 0.1);
    for (var i = 0; i < n; i++) {
      var bias = i < 2 ? r.range(-9, -5) : i < 5 ? r.range(-4, 3) : i < 6 ? r.range(1, 6) : (r.chance(starChance) ? r.range(7, 12) : r.range(1, 6));
      var age = i === 0 ? r.int(16, 19) : undefined;
      var d = genDriver(r, c.tier, { bias: off + bias + scout * 2.5, age: age, spread: 2.5 });
      d.contract = r.int(2, 4);
      // The two weakest are rookies without a transfer fee, so a team that
      // is short of money can always fill both seats and keep racing.
      if (i < 2) { d.free = true; d.contract = r.int(1, 2); }
      list.push(d);
    }
    // A wildcard: young talent with huge potential.
    var w = genDriver(r, c.tier, { bias: off - 6, age: r.int(16, 18), spread: 2.5 });
    w.potential = U.clamp(w.potential + 15 + scout * 3, 10, 99);
    list.push(w);
    return list.sort(function (a, b) { return rating(b) - rating(a); });
  }

  function genStaffMarket(r) {
    var m = {};
    D.STAFF_ROLES.forEach(function (role) {
      var arr = [];
      for (var i = 0; i < 3; i++) arr.push(genStaff(r, role.id, r.int(1, 4) + i * 2 + Math.min(3, Math.floor(S.classIdx / 4))));
      m[role.id] = arr;
    });
    return m;
  }

  // ---------- facility effects (levels 1..FACILITY_MAX, smooth curves) ----------
  // Level 1 equals the old level 1; level 20 is ~15% better than the old level 5.
  function facCurve(l, smax, k) {
    return 1 + (smax - 1) * (1 - Math.exp(-(l - 1) / k)) / (1 - Math.exp(-(D.FACILITY_MAX - 1) / k));
  }
  function wsCap(l) { return Math.min(10, 5 + Math.ceil((l - 1) * 5 / (D.FACILITY_MAX - 1))); }
  function rndDisc(l) { return 0.33 * (1 - Math.exp(-0.1643 * l)); }          // upgrade discount, 5% at 1, ~32% at 20
  var KEEP_AT = [4, 10, 17];
  function rndKeep(l) { return KEEP_AT.filter(function (x) { return l >= x; }).length; }
  function simGrowth(l) { return facCurve(l, 6.1, 8); }                      // old: level 1..5
  function mktDeal(l) { return facCurve(l, 5.75, 8); }
  function pitEff(l) { return facCurve(l, 5.85, 8); }
  var SLOTS_AT = [5, 10, 16];
  function slotsAt(l) { return 1 + SLOTS_AT.filter(function (x) { return l >= x; }).length; }
  function sponsorSlots() { return slotsAt(S.fac.marketing); }
  // Next level (> l) where f(level) changes, or 0 if never.
  function nextChange(f, l) { var v = f(l); for (var i = l + 1; i <= D.FACILITY_MAX; i++) if (f(i) !== v) return i; return 0; }
  // Migration helper: old (pre-v2, levels 1..5) -> new level.
  function migrateFac(id, L) {
    var n = Math.round(1 + (L - 1) * (D.FACILITY_MAX - 1) / 4);
    if (id === 'workshop') { var oldCap = Math.min(10, 3 + L * 2); while (wsCap(n) < oldCap && n < D.FACILITY_MAX) n++; }
    return Math.max(1, Math.min(D.FACILITY_MAX, n));
  }

  // Each additional sponsor pays less than the previous one (title sponsor,
  // then secondary, then minor partners), so slots do not multiply income.
  var SLOT_F = [1, 0.85, 0.4, 0.3], BONUS_F = 1.4;
  function slotFactor() { return SLOT_F[Math.min(S.sponsors.length, SLOT_F.length - 1)]; }
  function rescaleOffers() {
    var f = slotFactor();
    (S.sponsorOffers || []).forEach(function (o) {
      var k = o.k || 1;
      if (k === f) return;
      o.perRace = Math.round(o.perRace * f / k); o.bonus = Math.round(o.bonus * f / k); o.signing = Math.round(o.signing * f / k);
      o.k = f;
    });
  }

  function genSponsorOffers(r) {
    var names = D.SPONSOR_NAMES[era(S.classIdx)];
    var e = econ();
    var com = S.staff.commercial ? S.staff.commercial.rating : 1;
    var offers = [];
    var sf = slotFactor();
    for (var i = 0; i < 3; i++) {
      var goalPos = r.pick([1, 3, 5, 8]);
      var risk = goalPos <= 3 ? 1.6 : goalPos <= 5 ? 1.0 : 0.6;
      var base = e * 60 * (0.6 + S.rep / 90) * (1 + mktDeal(S.fac.marketing) * 0.09) * (1 + com * 0.045) * r.range(0.8, 1.2) * sf * (mg('sponsorMult') || 1) * diffK('sponsor');
      offers.push({
        id: 'sp' + U.uid(), name: r.pick(names), perRace: Math.round(base * (1.25 - risk * 0.25)),
        goal: goalPos, bonus: Math.round(base * BONUS_F * risk), seasons: r.int(1, 2), signing: Math.round(base * r.range(1, 3)), k: sf
      });
    }
    return offers;
  }

  function weatherFor(r, c) {
    if (!c.rules.weather) return { chance: 0, type: 'dry' };
    var chance = r.pick([0, 0, 0, 10, 20, 30, 40, 60, 80, 100]);
    return { chance: chance };
  }

  function genCalendar(r) {
    var c = cls();
    var nTracks = RCM.Track.count(S.classIdx);
    var order = [];
    for (var i = 0; i < c.races; i++) order.push(i % nTracks);
    r.shuffle(order);
    var cal = order.map(function (ti, k) {
      return { track: ti, weather: weatherFor(r, c), night: c.rules.night && k % 2 === 1, done: false, result: null };
    });
    // Special events: one or two per season, never the opener.
    var pool = D.SPECIALS.filter(function (sp) { return sp.needs !== 'weather' || c.rules.weather; });
    r.shuffle(pool);
    var nSp = c.races >= 7 ? 2 : 1;
    for (var k2 = 0; k2 < nSp; k2++) {
      var sp = pool[k2];
      var ev = { track: r.int(0, nTracks - 1), weather: weatherFor(r, c), night: c.rules.night && r.chance(0.5), done: false, result: null, special: sp.id };
      if (sp.id === 'night') ev.night = true;
      if (sp.id === 'rain') ev.weather = { chance: 100, forced: 'wet' };
      var at = r.int(1, cal.length - 1);
      cal.splice(at, 0, ev);
    }
    return cal;
  }

  function specialOf(ev) {
    if (!ev || !ev.special) return null;
    return D.SPECIALS.filter(function (x) { return x.id === ev.special; })[0] || null;
  }
  // Laps and length of an event (the Endurance Classic is longer).
  function raceLaps(ev) { return cls().laps * (ev && ev.special === 'endurance' ? 2 : 1); }
  // Class data with the lap count of the current event.
  function evCls() { var c = cls(); var l = raceLaps(S.calendar[S.raceIdx]); return l === c.laps ? c : Object.assign({}, c, { laps: l }); }
  function raceSeconds(ev) { return ev && ev.special === 'endurance' ? 105 : 60; }

  // ---------- new game ----------
  function newGame(opts) {
    // Starting over abandons the running career: it goes into the hall of fame.
    try { var old = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); if (old) goals('recordCareer', old, 'quit'); } catch (e) { /* ignore */ }
    var legacy = loadLegacy();
    var r = U.rng();
    var perks = legacy.perks || {};
    S = {
      v: 1, created: Date.now(), seed: (Math.random() * 1e9) | 0,
      team: { name: opts.name || 'Garage Heroes', c1: opts.c1 || '#e8443a', c2: opts.c2 || '#f0f0f0', style: 'stripes', helmet: null },
      money: Math.round(1800 * (1 + (perks.funds || 0) * 0.75)),
      rep: 10 + (perks.fame || 0) * 10,
      classIdx: 0, seasonNo: 1, year: 2027, raceIdx: 0, classSeasons: 1,
      car: { engine: 0, chassis: 0, aero: 0, reliability: 0 },
      fac: { workshop: 1, rnd: 1, simulator: 1, marketing: 1, pitlane: 1 }, facVersion: 2,
      rd: newRD(),
      drivers: [], market: [], staff: {}, staffMarket: {}, sponsors: [], sponsorOffers: [],
      calendar: [], ai: [], standings: { drivers: {}, teams: {} }, news: [], history: [],
      stats: { races: 0, wins: 0, podiums: 0, titles: 0, promotions: 0 },
      legacy: legacy, settings: { sound: true, music: true }, pending: null, lastResult: null, tutorial: 0,
      tt: {}, nemesis: null, ach: {}, cr: { pp: 0, sp: 0, dw: {}, reach: { 0: 1 } },
      difficulty: validDiff(opts.difficulty), diffLow: validDiff(opts.difficulty)
    };
    var hf = perks.facility || 0;
    for (var k in S.fac) S.fac[k] = Math.min(D.FACILITY_MAX, 1 + hf * 4);
    var kh = perks.knowhow || 0;
    for (k in S.car) S.car[k] = 1 + kh;
    var sb = perks.staff || 0;
    D.STAFF_ROLES.forEach(function (role) { S.staff[role.id] = genStaff(r, role.id, 2 + sb); });
    var c = cls();
    // Two starter drivers: enthusiastic kids from the neighbourhood.
    S.drivers = [genDriver(r, c.tier, { bias: -2, age: r.int(12, 15), spread: 3 }), genDriver(r, c.tier, { bias: -3, age: r.int(12, 15), spread: 3 })];
    S.drivers.forEach(function (d) { d.contract = 2; d.potential = Math.max(d.potential, rating(d) + 25); });
    setupClass(r, true);
    news(t('Welcome to {0}! First stop: the {1}. Mum says we have to be home for dinner.', S.team.name, c.name));
    assignNemesis();
    goals('ensure');
    mg('ensure');
    save();
    return S;
  }

  function setupClass(r, fresh) {
    S.ai = genAITeams(S.classIdx, r);
    S.market = genMarket(r);
    S.staffMarket = genStaffMarket(r);
    S.sponsorOffers = genSponsorOffers(r);
    S.calendar = genCalendar(r);
    S.raceIdx = 0;
    S.standings = { drivers: {}, teams: {} };
  }

  // ---------- development & research ----------
  // S.rd = { rp: research points (float), tree: { area: { b: branchId, l: 1..3 } },
  //          projects: [{ part, left, total }] }
  function newRD() { return { rp: 0, tree: {}, projects: [] }; }
  function rd() { if (!S.rd) S.rd = newRD(); return S.rd; }
  function rdState() { return rd(); } // alias for code where 'rd' is a local name
  function resArea(area) { return D.RESEARCH.filter(function (a) { return a.area === area; })[0]; }
  function branchArea(id) { for (var i = 0; i < D.RESEARCH.length; i++) for (var j = 0; j < 2; j++) if (D.RESEARCH[i].branches[j].id === id) return D.RESEARCH[i].area; return null; }
  // Branch levels as the sim wants them: { df: 2, ef: 1, ... }.
  function specLevels() {
    var out = {}, tr = rd().tree;
    for (var a in tr) if (tr[a] && tr[a].l > 0) out[tr[a].b] = tr[a].l;
    return out;
  }
  function researchCost(area) {
    var n = rd().tree[area];
    var l = n ? n.l : 0;
    return l >= D.RES_MAX ? 0 : D.RES_COST[l];
  }
  function buyResearch(area, branch) {
    var R = rd(), n = R.tree[area];
    if (!resArea(area) || branchArea(branch) !== area) return t('Not found.');
    if (n && n.b !== branch) return t('Respec this area to switch branch.');
    if (n && n.l >= D.RES_MAX) return t('Max level.');
    var c = researchCost(area);
    if (R.rp + 1e-9 < c) return t('Not enough research points.');
    R.rp = Math.round((R.rp - c) * 10) / 10;
    R.tree[area] = { b: branch, l: (n ? n.l : 0) + 1 };
    save(); return null;
  }
  function respecCost(area) { var n = rd().tree[area]; return n ? Math.round(econ() * 150 * n.l) : 0; }
  // Clear one area: all its points come back, the fee is money.
  function respec(area) {
    var R = rd(), n = R.tree[area];
    if (!n) return null;
    var c = respecCost(area);
    if (S.money < c) return t('Not enough money.');
    S.money -= c;
    var back = 0; for (var i = 0; i < n.l; i++) back += D.RES_COST[i];
    R.rp = Math.round((R.rp + back) * 10) / 10;
    delete R.tree[area];
    save(); return null;
  }
  // Research points per race: R&D centre, chief engineer, and a bit for results.
  function rpBase() {
    var eng = S.staff.engineer ? S.staff.engineer.rating : 1;
    return 0.8 + S.fac.rnd * 0.1 + eng * 0.1;
  }
  function rpGain(best) { return Math.round((rpBase() + (best <= 3 ? 0.4 : 0) + (best === 1 ? 0.4 : 0)) * 10) / 10; }

  // Development projects: cheaper than an instant upgrade and they bring
  // research points, but the part arrives only after a few races.
  var PROJ_AT = [8, 15], PROJ_DISC = 0.7, PROJ_RP = 2, RUSH_RP = 3;
  function projectSlots() { return 1 + PROJ_AT.filter(function (x) { return S.fac.rnd >= x; }).length; }
  function projectRaces() { return S.fac.rnd >= 14 ? 1 : S.fac.rnd >= 7 ? 2 : 3; }
  function projectCost(part) { return Math.round(upgradeCost(part) * PROJ_DISC); }
  function projectOf(part) { return rd().projects.filter(function (p) { return p.part === part; })[0] || null; }
  function startProject(part) {
    var R = rd();
    if (projectOf(part)) return t('Already in development.');
    if (R.projects.length >= projectSlots()) return t('All project slots busy. More slots at R&D level {0}.', nextChange(projectSlots, S.fac.rnd) || '-');
    if (S.car[part] >= maxPartLevel()) return t('Workshop too small. Upgrade the Workshop first.');
    var c = projectCost(part);
    if (S.money < c) return t('Not enough money.');
    S.money -= c;
    var n = projectRaces();
    R.projects.push({ part: part, left: n, total: n, paid: c });
    save(); return null;
  }
  function finishProject(p) {
    var R = rd();
    R.projects = R.projects.filter(function (x) { return x !== p; });
    S.car[p.part] = Math.min(10, maxPartLevel(), S.car[p.part] + 1);
    R.rp = Math.round((R.rp + PROJ_RP) * 10) / 10;
    var nm = t(D.PARTS.filter(function (x) { return x.id === p.part; })[0].name);
    news(t('Development project finished: {0} is now level {1} (+{2} research points).', nm, S.car[p.part], PROJ_RP));
  }
  // Spend research points to bring a project one race forward.
  function rushProject(part) {
    var R = rd(), p = projectOf(part);
    if (!p) return t('Not found.');
    if (R.rp + 1e-9 < RUSH_RP) return t('Not enough research points.');
    R.rp = Math.round((R.rp - RUSH_RP) * 10) / 10;
    p.left--;
    if (p.left <= 0) finishProject(p);
    save(); return null;
  }
  function tickProjects() {
    rd().projects.slice().forEach(function (p) { p.left--; if (p.left <= 0) finishProject(p); });
  }

  // How well the research spec suits a track: lap-time gain vs. no spec and
  // 1..5 stars (3 = neutral). Uses the rain forecast as expected wetness.
  function trackSuit(ev) {
    ev = ev || curEvent();
    var tr = RCM.Track.get(S.classIdx, ev.track);
    var ideal = setupIdeal(tr, ev);
    var e = { car: S.car, driver: { pace: cls().tier, consistency: 60, racecraft: 60, tyres: 60 }, setup: ideal, ideal: ideal, spec: specLevels() };
    var wet = ev.weather && ev.weather.chance ? ev.weather.chance / 100 * 0.7 : 0;
    var g = RCM.Sim.specGain(e, tr, S.classIdx, wet);
    return { gain: g, stars: U.clamp(Math.round(3 + g / SUIT_STEP), 1, 5) };
  }
  var SUIT_STEP = 0.004;

  // ---------- teams & entries ----------
  // Livery: accent style maps the saved colours to what the sprites get.
  function liveryColors(team) {
    var st = team.style || 'stripes';
    if (st === 'solid') return { c1: team.c1, c2: team.c1 };
    if (st === 'inverted') return { c1: team.c2, c2: team.c1 };
    return { c1: team.c1, c2: team.c2 };
  }

  function allTeams() {
    var lv = liveryColors(S.team);
    var arr = [{ id: 'player', name: S.team.name, c1: S.team.c1, c2: S.team.c2, lc1: lv.c1, lc2: lv.c2, helmetOv: S.team.helmet || null, isPlayer: true, drivers: S.drivers, car: S.car }];
    return arr.concat(S.ai);
  }

  function teamById(id) {
    if (id === 'player') return { id: 'player', name: S.team.name, c1: S.team.c1, c2: S.team.c2, isPlayer: true };
    for (var i = 0; i < S.ai.length; i++) if (S.ai[i].id === id) return S.ai[i];
    return { id: id, name: '?', c1: '#888', c2: '#444' };
  }

  function effDriver(d) {
    var m = (d.morale - 50) / 25;
    return { pace: d.pace + m, consistency: d.consistency + m * 0.5, racecraft: d.racecraft, tyres: d.tyres };
  }

  function buildEntries(prep, seed) {
    var r = U.rng(seed);
    var ev = S.calendar[S.raceIdx];
    var track = RCM.Track.get(S.classIdx, ev.track);
    var c = cls();
    var ideal = setupIdeal(track, ev);
    var entries = [];
    var slot = 0;
    var teams = allTeams();
    teams.forEach(function (t) {
      t.drivers.forEach(function (d, k) {
        if (!d) return;
        var e = {
          id: d.id, name: d.name, teamId: t.id, teamName: t.name, color: t.lc1 || t.c1, color2: t.lc2 || t.c2, helmet: t.helmetOv || d.helmet,
          isPlayer: !!t.isPlayer, driver: effDriver(d), car: t.car, spec: t.isPlayer ? specLevels() : (t.spec || null), teamSlot: slot, carNo: k,
          traits: (d.traits || []).slice(), nemesis: !!t.nemesis
        };
        // Damage carried into this race (player cars), a small dip for rivals after a crash.
        var dm = t.isPlayer ? mg('carDamage', k) : mg('aiDip', d.id);
        if (dm) e.dmg = dm;
        e.ideal = ideal;
        if (t.isPlayer) {
          var p = prep[k] || {};
          e.setup = RCM.Sim.normSetup(p.setup);
          e.tyre = p.tyre || 'M';
          // Career difficulty: mistake / breakdown rates and the driving edge (unset on Normal).
          var dk = diffRow(diffId());
          if (dk.mist !== 1) e.mistK = dk.mist;
          if (dk.fail !== 1) e.failK = dk.fail;
          if (dk.drive !== 1) e.edgeK = dk.drive;
          if (dk.draft !== 1) e.draftK = dk.draft;
          e.crew = S.staff.crew ? S.staff.crew.rating : 3;
          e.pitFac = pitEff(S.fac.pitlane);
          e.crewRel = 1 - (S.staff.crew ? S.staff.crew.rating : 3) * 0.035;
          e.autoPit = p.autoPit !== false;
          e.qmode = p.qmode === 'push' ? 'push' : 'safe';
          e.plan = makePlan(p.plan, evCls());
        } else {
          var err = (1 - t.strength) * 22 + 4;
          e.setup = {
            w: U.clamp(Math.round(ideal.w + r.range(-err, err)), 0, 100),
            g: U.clamp(Math.round(ideal.g + r.range(-err, err)), 0, 100),
            u: U.clamp(Math.round(ideal.u + r.range(-err, err)), 0, 100)
          };
          e.crew = Math.round(3 + t.strength * 6);
          e.pitFac = 1 + Math.round(t.strength * 3);
          e.ai = r.range(0, 1);
          e.tyre = prep.wetStart ? 'W' : r.pick(['M', 'M', 'H', 'S', 'M', 'S']);
        }
        entries.push(e);
      });
      slot++;
    });
    // All-Star Shootout: rival teams field their star drivers.
    if (ev.special === 'allstar') entries.forEach(function (e) {
      if (e.isPlayer) return;
      e.driver = { pace: e.driver.pace + 7, consistency: e.driver.consistency + 6, racecraft: e.driver.racecraft + 7, tyres: e.driver.tyres + 5 };
    });
    return { entries: entries, track: track };
  }

  // ---------- setup, practice & strategy ----------
  var DIMS = ['w', 'g', 'u'];
  // Ideal setup for this event: the track's dry baseline, shifted by the rain
  // forecast (more wing, softer suspension when rain is likely).
  function setupIdeal(track, ev) {
    var base = track.ideal || { w: track.idealSetup, g: 50, u: 50 };
    var p = ev && ev.weather && ev.weather.chance ? ev.weather.chance / 100 : 0;
    return { w: U.clamp(Math.round(base.w + 12 * p), 0, 100), g: base.g, u: U.clamp(Math.round(base.u - 14 * p), 0, 100) };
  }

  function curEvent() { return S.calendar[S.raceIdx]; }

  function engineerHint(track) {
    var er = S.staff.engineer ? S.staff.engineer.rating : 1;
    // Half-width of the suggested window: rookie engineer +-25, average +-20,
    // ace +-14 before any practice. The suggestion (centre) can sit anywhere in
    // that window, so with no runs it scores roughly 70-85 %. Each practice run
    // narrows the window (see practiceRun); manual tuning with driver feedback
    // is what reaches 100 %.
    var err = Math.max(6, Math.round(26 - er * 1.2));
    var r = U.rng(U.hashStr(track.id + S.seasonNo + S.raceIdx));
    var ideal = setupIdeal(track, curEvent());
    var ps = S.practice && S.practice.key === practiceKey() ? S.practice : null;
    var out = {};
    DIMS.forEach(function (k) {
      var off = r.range(-err, err), hw = err;
      if (ps && ps.hint && ps.hint[k]) { off = ps.hint[k].off; hw = ps.hint[k].hw; }
      var center = U.clamp(Math.round(ideal[k] + off), 0, 100), h = Math.round(hw);
      out[k] = { lo: U.clamp(center - h, 0, 100), hi: U.clamp(center + h, 0, 100), center: center, off: off, hw: hw };
    });
    var hwAvg = (out.w.hw + out.g.hw + out.u.hw) / 3;
    out.conf = Math.round(U.clamp(100 - hwAvg, 5, 98));   // expected setup score of the suggestion
    out.lo = out.w.lo; out.hi = out.w.hi; out.center = out.w.center;
    return out;
  }

  function practiceKey() { return S.seasonNo + ':' + S.classIdx + ':' + S.raceIdx; }
  function practiceRunsMax() { return 3 + (S.fac.simulator >= 10 ? 1 : 0); }
  // Weekend prep that survives leaving the screen (no free extra runs).
  function practiceState() {
    if (S.practice && S.practice.key === practiceKey()) return S.practice;
    var tr = RCM.Track.get(S.classIdx, curEvent().track);
    var h = engineerHint(tr);
    var prev = S.lastPrep || [];
    S.practice = {
      key: practiceKey(), runsLeft: practiceRunsMax(), runsMax: practiceRunsMax(),
      hint: { w: { off: h.w.off, hw: h.w.hw }, g: { off: h.g.off, hw: h.g.hw }, u: { off: h.u.off, hw: h.u.hw } },
      prep: [0, 1].map(function (k) {
        var pv = prev[k] || {};
        return { setup: { w: 50, g: 50, u: 50 }, tyre: pv.tyre || 'M', qmode: 'safe', plan: { stops: 'auto', fuel: 'full', energy: 1, lap: null } };
      }),
      prac: [0, 1].map(function () { return { runs: 0, best: null, last: null, fb: null }; })
    };
    return S.practice;
  }

  // One practice run for driver seat k: lap time + feedback per dimension.
  function practiceRun(k) {
    var ps = practiceState();
    var d = S.drivers[k];
    if (!d || ps.runsLeft <= 0) return null;
    var tr = RCM.Track.get(S.classIdx, curEvent().track);
    var c = cls();
    var ideal = setupIdeal(tr, curEvent());
    var e = { car: S.car, driver: effDriver(d), setup: RCM.Sim.normSetup(ps.prep[k].setup), ideal: ideal, spec: specLevels() };
    var used = ps.runsMax - ps.runsLeft;
    var seed = U.hashStr(ps.key + '|' + k + '|' + used + '|' + S.seed);
    var lap = RCM.Sim.practiceLap(e, tr, S.classIdx, seed);
    var dev = RCM.Sim.setupDev(e, tr);
    var er = S.staff.engineer ? S.staff.engineer.rating : 1;
    var r = U.rng(seed + 5);
    // Feedback quality: consistent, experienced drivers and a good engineer
    // read the car better.
    var sig = Math.max(2, 3 + (100 - d.consistency) * 0.08 + (10 - er) * 0.8 - Math.min(3, (d.starts || 0) * 0.1));
    var fb = {};
    DIMS.forEach(function (dim) {
      var pv = dev[dim] + r.gauss() * sig;
      fb[dim] = { dir: pv > 6 ? 1 : pv < -6 ? -1 : 0, big: Math.abs(pv) > 18 };
    });
    // The engineer's window narrows around the ideal with every run.
    var q = U.clamp(0.78 - er * 0.03 - (d.consistency - c.tier) * 0.003, 0.5, 0.85);
    var floorHw = 3.5 + (10 - er) * 0.5;
    DIMS.forEach(function (dim) {
      var h = ps.hint[dim];
      var nhw = Math.max(Math.min(h.hw, floorHw), h.hw * q);
      h.off = h.off * (nhw / h.hw); h.hw = nhw;
    });
    var pr = ps.prac[k];
    pr.runs++; pr.last = lap; pr.fb = fb;
    if (pr.best == null || lap < pr.best) pr.best = lap;
    ps.runsLeft--;
    save();
    return { lap: lap, fb: fb };
  }

  function defaultStopLap(stops, laps) { return Math.max(1, Math.round(stops === 2 ? laps / 3 : laps / 2)); }
  function planLaps(stops, lap, laps) {
    if (stops !== 1 && stops !== 2) return null;
    var maxL = laps - 1; // no stops on the last lap
    var l1 = U.clamp(lap || defaultStopLap(stops, laps), 1, stops === 2 ? maxL - 1 : maxL);
    if (stops === 1) return [l1];
    return [l1, U.clamp(l1 + Math.max(1, Math.round((laps - l1) / 2)), l1 + 1, maxL)];
  }
  function makePlan(pl, c) {
    pl = pl || {};
    var out = { stops: 'auto', fuel: 'full', energy: null, laps: null };
    if (c.rules.pits && c.rules.tires) {
      out.stops = (pl.stops === 0 || pl.stops === 1 || pl.stops === 2) ? pl.stops : 'auto';
      out.fuel = pl.fuel === 'light' ? 'light' : 'full';
      out.laps = planLaps(out.stops, pl.lap, c.laps);
    }
    if (c.rules.energy !== 'none') out.energy = pl.energy == null ? 1 : U.clamp(pl.energy | 0, 0, 2);
    return out;
  }
  // How many laps each compound lasts for this driver (before the cliff).
  function tyreLife(d) {
    var c = evCls(), out = {};
    var drv = 1.2 - d.tyres / 100 * 0.4, relW = 1.08 - S.car.reliability * 0.012;
    ['S', 'M', 'H'].forEach(function (k) {
      var w = D.TYRES[k].wear * 0.78 * drv * relW;
      out[k] = Math.min(c.laps, Math.floor(c.laps * 0.9 / w));
    });
    return out;
  }

  // Decide actual weather for a race from its forecast.
  function rollWeather(ev, seed) {
    var c = cls();
    if (ev.weather && ev.weather.forced) return { type: ev.weather.forced };
    if (!c.rules.weather) return { type: 'dry' };
    var r = U.rng(seed + 77);
    var p = ev.weather.chance / 100;
    var roll = r.next();
    if (roll >= p) return { type: 'dry' };
    var t = r.next();
    if (p >= 0.8) return t < 0.65 ? { type: 'wet' } : { type: 'drying', at: r.range(0.35, 0.6) };
    return t < 0.6 ? { type: 'rain', at: r.range(0.2, 0.6) } : t < 0.8 ? { type: 'wet' } : { type: 'drying', at: r.range(0.3, 0.6) };
  }

  // ---------- money ----------
  var PRIZE = [1, 0.74, 0.58, 0.47, 0.39, 0.33, 0.28, 0.24, 0.2, 0.17, 0.14, 0.12];
  function prize(pos) {
    var funds = 1 + (S.legacy.perks.funds || 0) * 0.1;
    return Math.round(econ() * 480 * (PRIZE[pos - 1] || 0.1) * funds * diffK('prize'));
  }

  var FAC_UP_A = 4, FAC_UP_B = 1.2, CAR_UP = 60, CAR_UP_EXP = 20;
  function costsPerRace() {
    var drivers = 0, staff = 0, fac = 0, car = 0;
    S.drivers.forEach(function (d) { if (d) drivers += driverSalary(d); });
    for (var k in S.staff) if (S.staff[k]) staff += staffSalary(S.staff[k]);
    // Facilities: big buildings cost more than proportionally to run.
    // Scaled so level 1 and level 20 match the old level 1 and level 5.
    for (k in S.fac) { var u = 1 + (S.fac[k] - 1) * 4 / (D.FACILITY_MAX - 1); fac += Math.round(econ() * (FAC_UP_A * u + FAC_UP_B * u * u)); }
    // Running the car: free up to level 8, small at 9, steep for level-10 parts.
    for (k in S.car) car += Math.round(econ() * CAR_UP * Math.pow(S.car[k] / 10, CAR_UP_EXP));
    var upkeep = fac + car; // 'upkeep' = facilities + car running costs
    var junior = mg('juniorCost') || 0;
    return { drivers: drivers, staff: staff, upkeep: upkeep, facilities: fac, car: car, junior: junior, total: drivers + staff + upkeep + junior };
  }

  function sponsorIncome() { return S.sponsors.reduce(function (a, s) { return a + s.perRace; }, 0); }

  function maxPartLevel() { return wsCap(S.fac.workshop); }

  function upgradeCost(part) {
    var lvl = S.car[part];
    var eng = S.staff.engineer ? S.staff.engineer.rating : 1;
    // 62 (was 70): slightly cheaper parts offset the pricier driver market.
    return Math.round(62 * econ() * Math.pow(lvl + 1, 1.45) * (1 - rndDisc(S.fac.rnd)) * (1 - eng * 0.015));
  }

  var FAC_ECON_DIV = 10, FAC_GROWTH = 1.3;
  function facilityCost(id) {
    var lvl = S.fac[id];
    // Building costs partly follow the class economy, so facilities stay
    // a real purchase in later classes instead of becoming pocket change.
    return Math.round(600 * Math.pow(FAC_GROWTH, lvl - 1) * (id === 'workshop' ? 1.2 : 1) * (1 + econ() / FAC_ECON_DIV));
  }

  function buyUpgrade(part) {
    if (S.car[part] >= maxPartLevel()) return t('Workshop too small. Upgrade the Workshop first.');
    if (projectOf(part)) return t('Already in development.');
    var c = upgradeCost(part);
    if (S.money < c) return t('Not enough money.');
    S.money -= c; S.car[part]++;
    save(); return null;
  }

  function buyFacility(id) {
    if (S.fac[id] >= D.FACILITY_MAX) return t('Already at max level.');
    var c = facilityCost(id);
    if (S.money < c) return t('Not enough money.');
    S.money -= c; S.fac[id]++;
    news(t('{0} upgraded to level {1}.', t(D.FACILITIES.filter(function (f) { return f.id === id; })[0].name), S.fac[id]));
    goals('check', { type: 'buy' });
    save(); return null;
  }

  // ---------- drivers / staff / sponsors ----------
  function signingFee(d) { return d.free ? 0 : driverValue(d); }
  // Keep at least two fee-free drivers on the market.
  function ensureFreeAgents(r) {
    var have = S.market.filter(function (m) { return m.free; }).length;
    if (have >= 2) return;
    var extra = genMarket(r).filter(function (m) { return m.free; }).slice(0, 2 - have);
    S.market = S.market.concat(extra).sort(function (a, b) { return rating(b) - rating(a); });
  }
  function releaseFee(d) { return driverSalary(d) * 2; }

  // fee: optional agreed signing fee (after a bidding war with a rival).
  function hireDriver(id, seat, fee) {
    var d = null, idx = -1;
    S.market.forEach(function (m, i) { if (m.id === id) { d = m; idx = i; } });
    if (!d) return t('Driver not found.');
    if (fee == null) fee = signingFee(d);
    var cur = S.drivers[seat];
    var total = fee + (cur ? releaseFee(cur) : 0);
    if (S.money < total) return t('Not enough money ({0} needed).', U.money(total));
    S.money -= total;
    S.market.splice(idx, 1);
    if (cur) { cur.contract = 1; S.market.push(cur); news(t('{0} has been released.', cur.name)); }
    d.morale = 70;
    delete d.free; delete d.formerTeam;
    mg('onHire', d);
    S.drivers[seat] = d;
    news(t('{0} signs for {1}!', d.first + ' ' + d.last, S.team.name));
    goals('check', { type: 'buy' });
    save(); return null;
  }

  function releaseDriver(seat) {
    var d = S.drivers[seat];
    if (!d) return null;
    var fee = releaseFee(d);
    if (S.money < fee) return t('Not enough money to pay the release fee.');
    S.money -= fee;
    S.drivers[seat] = null;
    news(t('{0} has been released.', d.name));
    save(); return null;
  }

  function extendDriver(seat) {
    var d = S.drivers[seat];
    if (!d) return null;
    var no = mg('extendBlock', d);
    if (no) return no;
    var fee = Math.round(driverSalary(d) * 4);
    if (S.money < fee) return t('Not enough money.');
    S.money -= fee; d.contract += 2; d.morale = Math.min(100, d.morale + 10);
    news(t('{0} extends the contract by 2 seasons.', d.name));
    save(); return null;
  }

  function hireStaff(role, id) {
    var list = S.staffMarket[role] || [];
    var st = null, idx = -1;
    list.forEach(function (m, i) { if (m.id === id) { st = m; idx = i; } });
    if (!st) return t('Not found.');
    var fee = staffSalary(st) * 3;
    if (S.money < fee) return t('Not enough money ({0} needed).', U.money(fee));
    S.money -= fee;
    list.splice(idx, 1);
    if (S.staff[role]) list.push(S.staff[role]);
    S.staff[role] = st;
    news(t('{0} joins as {1}.', st.name, t(D.STAFF_ROLES.filter(function (x) { return x.id === role; })[0].name)));
    save(); return null;
  }

  function signSponsor(id) {
    if (S.sponsors.length >= sponsorSlots()) return t('No free sponsor slot. Upgrade the Marketing Office.');
    var o = null, idx = -1;
    S.sponsorOffers.forEach(function (m, i) { if (m.id === id) { o = m; idx = i; } });
    if (!o) return t('Offer expired.');
    S.sponsorOffers.splice(idx, 1);
    o.racesLeft = o.seasons * cls().races;
    S.money += o.signing;
    S.sponsors.push(o);
    rescaleOffers();
    news(t('{0} is now sponsoring the team! Signing bonus {1}.', o.name, U.money(o.signing)));
    goals('onSponsor');
    save(); return null;
  }

  function dropSponsor(id) {
    S.sponsors = S.sponsors.filter(function (s) { return s.id !== id; });
    rescaleOffers();
    save();
  }

  // ---------- race results ----------
  function applyResult(res, raceState) {
    var ev = S.calendar[S.raceIdx];
    var c = cls();
    var report = { lines: [], prize: 0, sponsor: 0, bonus: 0, costs: 0, points: 0, positions: [], repDelta: 0 };
    var spc = specialOf(ev);
    report.special = spc ? spc.id : null;
    // Specials count for nothing in the championship: use a throw-away table.
    var st = spc ? { drivers: {}, teams: {} } : S.standings;
    res.forEach(function (rr) {
      var classified = !rr.dnf || rr.dnf === 'Eliminated';
      var pts = (!rr.dnf && D.POINTS[rr.pos - 1]) || 0;
      if (rr.fastest && rr.pos <= 10 && !rr.dnf) pts += 1;
      if (spc) pts = 0;
      var team = teamById(rr.teamId);
      if (!st.drivers[rr.id]) st.drivers[rr.id] = { name: rr.name, teamId: rr.teamId, pts: 0, wins: 0, podiums: 0 };
      if (!st.teams[rr.teamId]) st.teams[rr.teamId] = { name: team.name, pts: 0, wins: 0 };
      st.drivers[rr.id].pts += pts;
      st.drivers[rr.id].teamId = rr.teamId;
      st.teams[rr.teamId].pts += pts;
      if (rr.pos === 1) { st.drivers[rr.id].wins++; st.teams[rr.teamId].wins++; }
      if (rr.pos <= 3) st.drivers[rr.id].podiums++;
      rr.points = pts;
      if (rr.isPlayer) {
        report.points += pts;
        report.positions.push(classified ? rr.pos : 99);
        var pr = classified ? prize(rr.pos) : Math.round(prize(12) * 0.5);
        if (spc) pr = Math.round(pr * spc.prize);
        if (spc && classified && rr.pos <= 3) {
          S.trophies = S.trophies || [];
          S.trophies.push({ id: spc.id, pos: rr.pos, year: S.year, classIdx: S.classIdx, driver: rr.name });
          report.trophy = report.trophy && report.trophy < rr.pos ? report.trophy : rr.pos;
        }
        report.prize += pr;
        var d = S.drivers.filter(function (x) { return x && x.id === rr.id; })[0];
        if (d) {
          d.starts++;
          if (rr.pos === 1 && !rr.dnf) d.wins++;
          var exp = 6.5;
          addMorale(d, rr.dnf ? -8 : (exp - rr.pos) * 2);
          // Team orders: a Diva hates being waved past, a Team Player does not mind.
          if (rr.yielded) addMorale(d, hasTrait(d, 'diva') ? -4 : hasTrait(d, 'team') ? 2 : -1);
          if (hasTrait(d, 'fan') && classified && pts > 0) report.fanRep = (report.fanRep || 0) + (rr.pos <= 3 ? 1 : 0.5);
        }
        if (!rr.dnf && rr.pos === 1) S.stats.wins++;
        if (!rr.dnf && rr.pos <= 3) S.stats.podiums++;
      }
    });
    S.stats.races++;
    // Sponsors.
    var best = Math.min.apply(null, report.positions.length ? report.positions : [99]);
    S.sponsors.forEach(function (sp) {
      report.sponsor += sp.perRace;
      if (best <= sp.goal) { report.bonus += sp.bonus; report.lines.push(sp.goal === 1 ? t('{0} bonus (win): +{1}', sp.name, U.money(sp.bonus)) : t('{0} bonus (top {1}): +{2}', sp.name, sp.goal, U.money(sp.bonus))); }
      sp.racesLeft--;
    });
    var expired = S.sponsors.filter(function (s) { return s.racesLeft <= 0; });
    expired.forEach(function (s) { news(t('Sponsor deal with {0} has ended.', s.name)); });
    S.sponsors = S.sponsors.filter(function (s) { return s.racesLeft > 0; });
    rescaleOffers();

    var costs = costsPerRace();
    report.costs = costs.total;
    report.costBreakdown = costs;
    S.money += report.prize + report.sponsor + report.bonus - costs.total;

    // Reputation.
    var rd = report.points / 6 + (best === 1 ? 2 : 0) - (best > 10 ? 0.5 : 0);
    if (spc) rd = best === 1 ? 4 : best <= 3 ? 2.5 : best <= 6 ? 1 : 0;
    rd += report.fanRep || 0;
    report.repDelta = Math.round(rd * 10) / 10;
    S.rep = U.clamp(S.rep + rd, 0, 100);

    // Research points and development projects.
    report.rp = rpGain(best);
    rdState().rp = Math.round((rdState().rp + report.rp) * 10) / 10;
    report.projectsDone = rdState().projects.filter(function (p) { return p.left <= 1; }).map(function (p) { return p.part; });
    tickProjects();

    // Driver development between races.
    S.drivers.forEach(function (d) { if (d) develop(d, diffK('dev')); });
    // AI drivers too (slower).
    S.ai.forEach(function (t) { t.drivers.forEach(function (d) { develop(d, 0.6); }); });

    ev.done = true;
    ev.result = res.map(function (x) { return { id: x.id, name: x.name, teamId: x.teamId, pos: x.pos, dnf: x.dnf, points: x.points, isPlayer: x.isPlayer }; });
    ev.weatherActual = raceState ? raceState.weather.type : 'dry';

    var trk = RCM.Track.get(S.classIdx, ev.track);
    var bestTxt = best === 99 ? t('a double DNF') : RCM.I18N.ordinal(best);
    if (spc) news(t('{0} at {1}: best finish {2}.', t(spc.name), trk.name, bestTxt) + (best === 1 ? ' ' + t('Trophy won!') : ''));
    else news(t('Race {0} at {1}: best finish {2}, {3} pts.', S.raceIdx + 1, trk.name, bestTxt, report.points));
    nemesisRace(res, report);
    // Damage, fans and merchandise, team orders, junior team.
    mg('onRace', res, report, spc);

    // Refresh some offers.
    var r = U.rng();
    if (S.raceIdx % 2 === 1) {
      S.sponsorOffers = genSponsorOffers(r);
      // Rotate a few market drivers: random ones leave, random ones arrive
      // (not "keep the best, add the best", which ratcheted quality upward).
      var keep = r.shuffle(S.market.slice()).slice(0, 5);
      var fresh = r.shuffle(genMarket(r)).slice(0, 3);
      // Fee-free drivers (rookies, your own expired drivers) never rotate out.
      var keepFree = S.market.filter(function (m) { return m.free; });
      keep = keep.filter(function (m) { return !m.free; });
      S.market = keepFree.concat(keep, fresh.filter(function (m) { return !m.free; })).sort(function (a, b) { return rating(b) - rating(a); });
      ensureFreeAgents(r);
    }

    goals('onRace', res, raceState, report);
    S.raceIdx++;
    S.lastResult = report;
    if (S.raceIdx >= S.calendar.length) S.pending = { type: 'seasonEnd' };
    save();
    return report;
  }

  function develop(d, mult) {
    var sim = simGrowth(S.fac.simulator);
    var r = U.R;
    var room = d.potential - rating(d);
    var ageF = d.age < 22 ? 1.2 : d.age < 27 ? 0.9 : d.age < 31 ? 0.3 : 0;
    if (room > 0 && ageF > 0) {
      var g = mult * ageF * (0.25 + sim * 0.09) * Math.min(1, room / 8);
      ['pace', 'consistency', 'racecraft', 'tyres'].forEach(function (k) {
        if (r.chance(0.55)) d[k] = Math.min(99, d[k] + g * r.range(0.5, 1.6));
      });
    }
  }

  function roundDriver(d) {
    ['pace', 'consistency', 'racecraft', 'tyres'].forEach(function (k) { d[k] = Math.round(d[k] * 10) / 10; });
  }

  // ---------- season end ----------
  function sortedTeams() {
    var arr = allTeams().map(function (t) {
      var s = S.standings.teams[t.id] || { pts: 0, wins: 0 };
      return { id: t.id, name: t.name, c1: t.c1, pts: s.pts, wins: s.wins, isPlayer: !!t.isPlayer };
    });
    return arr.sort(function (a, b) { return b.pts - a.pts || b.wins - a.wins || (a.isPlayer ? 1 : -1); });
  }

  function sortedDrivers() {
    var arr = [];
    for (var id in S.standings.drivers) {
      var x = S.standings.drivers[id];
      arr.push({ id: id, name: x.name, teamId: x.teamId, pts: x.pts, wins: x.wins, podiums: x.podiums });
    }
    // Include drivers with zero points.
    allTeams().forEach(function (t) {
      t.drivers.forEach(function (d) {
        if (d && !S.standings.drivers[d.id]) arr.push({ id: d.id, name: d.name, teamId: t.id, pts: 0, wins: 0, podiums: 0 });
      });
    });
    return arr.sort(function (a, b) { return b.pts - a.pts || b.wins - a.wins; });
  }

  var TEAM_PRIZE = [2600, 1700, 1150, 750, 480, 300];

  function seasonSummary() {
    var teams = sortedTeams();
    var drivers = sortedDrivers();
    var pos = 1;
    teams.forEach(function (t, i) { if (t.isPlayer) pos = i + 1; });
    var champ = drivers[0];
    var driverChamp = champ && champ.teamId === 'player';
    var final = S.classIdx === D.CLASSES.length - 1;
    var bonus = Math.round(econ() * TEAM_PRIZE[pos - 1] * (1 + (S.legacy.perks.funds || 0) * 0.1));
    var canPromote = !final && pos <= 3;
    var nextEntry = canPromote ? entryFee(S.classIdx + 1) : 0;
    var legend = final && pos === 1;
    var nem = null, nt = nemesisTeam();
    if (nt) {
      var h = nemesisH2H(), myI = 0, thI = 0;
      teams.forEach(function (x, i) { if (x.isPlayer) myI = i; if (x.id === nt.id) thI = i; });
      nem = { name: nt.name, c1: nt.c1, me: h.me, them: h.them, won: myI < thI, bonus: myI < thI ? nemesisBonus() : 0 };
    }
    return {
      nemesis: nem,
      goals: goals('evaluate', { teamPos: pos, nemWon: nem ? nem.won : null }),
      teamPos: pos, teams: teams, drivers: drivers, driverChamp: driverChamp, champName: champ ? champ.name : '-',
      bonus: bonus, canPromote: canPromote, nextEntry: nextEntry, nextClass: canPromote ? D.CLASSES[S.classIdx + 1] : null,
      legend: legend, final: final, legacyPoints: legend ? legacyPointsFor() : 0
    };
  }

  function entryFee(ci) { return Math.round(D.CLASSES[ci].econ * 700 * diffK('entry')); }

  function legacyPointsFor() {
    return Math.round((10 + Math.max(0, 20 - S.seasonNo) + Math.round(S.stats.titles * 0.5)) * diffRow(diffLowId()).legacy);
  }

  var AI_CAR_SPREAD = 3.0;    // car-level spread between strongest and weakest rival at class entry
  var AI_DRIVER_SPREAD = 8;   // driver-rating spread between rival teams (was 12)
  var AI_CREEP_MAX = 2.5;
  // Extra rival car edge that grows with the class: gentle early, tougher late.
  function aiEdge(ci) { return 0.2 + ci * 0.09; } // how far rival cars improve while you stay in a class (was 3)
  var WEAR_ABOVE = 9; // parts above this level lose one level between seasons
  // choice: 'stay' | 'promote'
  function finishSeason(choice) {
    var sum = seasonSummary();
    var r = U.rng();
    S.money += sum.bonus;
    if (sum.teamPos === 1) { S.stats.titles++; S.rep = Math.min(100, S.rep + 8); }
    if (sum.driverChamp) {
      var ch = S.drivers.filter(function (d) { return d && d.id === sum.drivers[0].id; })[0];
      if (ch) ch.titles++;
    }
    S.history.push({
      year: S.year, classIdx: S.classIdx, teamPos: sum.teamPos, driverChamp: sum.driverChamp, champName: sum.champName,
      pts: (S.standings.teams.player || { pts: 0 }).pts
    });
    news(t('{0} {1}: {2} in the team championship.', S.year, cls().name, RCM.I18N.ordinal(sum.teamPos)) + (sum.teamPos === 1 ? t(' CHAMPIONS!') : ''));
    // Season duel with the nemesis: a board bonus and bragging rights, or a sulk.
    if (sum.nemesis && S.nemesis) {
      var nm = sum.nemesis;
      if (nm.won) {
        S.nemesis.seasonsWon++; S.money += nm.bonus; S.rep = Math.min(100, S.rep + 2);
        S.drivers.forEach(function (d) { addMorale(d, 5); });
        news(t('Season duel won: we beat {0} ({1} to {2} pts)! The board pays a bonus of {3}.', nm.name, nm.me, nm.them, U.money(nm.bonus)));
      } else {
        S.nemesis.seasonsLost++; S.rep = Math.max(0, S.rep - 1);
        S.drivers.forEach(function (d) { addMorale(d, -3); });
        news(t('Season duel lost: {0} beat us ({1} to {2} pts). They have already printed the T-shirts.', nm.name, nm.them, nm.me));
      }
    }

    // Board objectives: pay out, then the season's achievements.
    var gres = goals('settle', { teamPos: sum.teamPos, nemWon: sum.nemesis ? sum.nemesis.won : null });
    if (gres) S.history[S.history.length - 1].goals = { met: gres.met, total: gres.total };
    goals('onSeasonEnd', sum);
    mg('onSeasonEnd', sum, r);

    // Ageing, retirement, contracts.
    var expired = [];
    S.drivers.forEach(function (d, i) {
      if (!d) return;
      d.age++;
      if (d.age > 31) ['pace', 'consistency', 'racecraft', 'tyres'].forEach(function (k) { d[k] = Math.max(5, d[k] - r.range(0, 2.2) * (d.age > 35 ? 2 : 1)); });
      roundDriver(d);
      d.contract--;
      if (d.contract <= 0) {
        news(t('{0}\'s contract has expired. Re-sign them on the market without a transfer fee.', d.first + ' ' + d.last));
        S.drivers[i] = null;
        d.contract = r.int(2, 3); d.free = true; d.formerTeam = true;
        expired.push(d);
      } else if (d.age >= 40) {
        news(t('{0} retires at {1}. Thanks for the memories!', d.first + ' ' + d.last, d.age));
        S.drivers[i] = null;
      }
    });

    var promoted = false;
    if (choice === 'promote' && sum.canPromote && S.money >= sum.nextEntry) {
      S.money -= sum.nextEntry;
      S.classIdx++;
      promoted = true;
      S.stats.promotions++;
      S.classSeasons = 1;
      var kh = rndKeep(S.fac.rnd) + (S.legacy.perks.knowhow || 0);
      for (var k in S.car) S.car[k] = Math.min(kh, maxPartLevel());
      // Running projects were for the old car: cancelled, money back.
      var refund = 0;
      rd().projects.forEach(function (p) { refund += p.paid || 0; });
      if (refund) { S.money += refund; news(t('Development projects cancelled for the new car. Refund: {0}.', U.money(refund))); }
      rd().projects = [];
      S.sponsors = [];
      S.rep = Math.max(5, S.rep * 0.7);
      news(t('PROMOTED to the {0}! {1}', cls().name, t(cls().desc)));
    } else {
      S.classSeasons++;
    }

    S.year++;
    S.seasonNo++;
    if (promoted) goals('onReach');
    if (promoted) {
      setupClass(r, false);
      if (nemesisTeam()) news(t('{0} have been promoted too. Of course they have.', S.nemesis.name));
    } else {
      // AI teams evolve.
      S.ai.forEach(function (t) {
        t.strength = U.clamp(t.strength + r.range(-0.12, 0.14), 0.15, 1);
        if (t.nemesis) t.strength = U.clamp(t.strength, NEM_STR[0], NEM_STR[1]);
        D.PARTS.forEach(function (p) {
          if (S.classBase == null) { var sb = 0, nb = 0; for (var bk in S.car) { sb += S.car[bk]; nb++; } S.classBase = nb ? sb / nb : 1; }
          var cb = S.classBase;
          var target = Math.round(cb + AI_CAR_SPREAD * (t.strength - 0.5) + aiEdge(S.classIdx) + diffK('rivalCar') + Math.min(AI_CREEP_MAX, S.classSeasons * 0.8) * diffK('creep'));
          if (t.car[p.id] < target) t.car[p.id]++;
          else if (t.car[p.id] > target + 1) t.car[p.id]--;
          t.car[p.id] = U.clamp(t.car[p.id] + (r.chance(0.3) ? r.int(-1, 1) : 0), 0, 10);
        });
        t.spec = genAISpec(r, t.strength);
        t.drivers.forEach(function (d, i) {
          d.age++;
          if (d.age > 33 || r.chance(0.2)) { t.drivers[i] = genDriver(r, cls().tier, { bias: (t.strength - 0.5) * AI_DRIVER_SPREAD + diffK('rivalDrv'), spread: 4 }); uniqueName(t.drivers[i], r); }
        });
      });
      // Development race: cutting-edge parts are outdated by next season.
      var worn = 0;
      for (var wk in S.car) if (S.car[wk] > WEAR_ABOVE) { S.car[wk]--; worn++; }
      if (worn) news(t('New season, new tricks from the rivals: {0} of your top-level car parts dropped a level.', worn));
      S.market = genMarket(r);
      S.staffMarket = genStaffMarket(r);
      S.sponsorOffers = genSponsorOffers(r);
      S.calendar = genCalendar(r);
      S.raceIdx = 0;
      S.standings = { drivers: {}, teams: {} };
    }
    mg('onNewSeason', promoted);
    S.sponsors.forEach(function (sp) { if (sp.racesLeft <= 0) sp.racesLeft = 0; });
    // Drivers whose contract ran out stay available to re-sign without a fee.
    if (expired.length) S.market = expired.concat(S.market.filter(function (m) { return expired.indexOf(m) < 0; }));
    ensureFreeAgents(r);
    S.pending = null;
    goals('startSeason');
    save();
    return { promoted: promoted };
  }

  // ---------- legacy ----------
  function loadLegacy() {
    try {
      var raw = localStorage.getItem(LEGACY_KEY);
      if (raw) { var l = JSON.parse(raw); l.perks = l.perks || {}; return l; }
    } catch (e) { /* ignore */ }
    return { points: 0, perks: {}, legends: 0, spent: 0 };
  }
  function saveLegacy(l) { try { localStorage.setItem(LEGACY_KEY, JSON.stringify(l)); } catch (e) { /* ignore */ } }

  function becomeLegend() {
    var sum = seasonSummary();
    goals('onLegend', sum);
    goals('recordCareer', S, 'legend');
    var l = loadLegacy();
    l.points += sum.legacyPoints;
    l.legends = (l.legends || 0) + 1;
    l.lastTeam = S.team.name;
    saveLegacy(l);
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ }
    S = null;
    return l;
  }

  function perkCost(id, lvl) { return 5 + lvl * 5; }

  function buyPerk(id) {
    var l = loadLegacy();
    var p = D.PERKS.filter(function (x) { return x.id === id; })[0];
    var lvl = l.perks[id] || 0;
    if (lvl >= p.max) return t('Max level.');
    var c = perkCost(id, lvl);
    if (l.points < c) return t('Not enough legacy points.');
    l.points -= c; l.perks[id] = lvl + 1; l.spent = (l.spent || 0) + c;
    saveLegacy(l);
    return null;
  }

  // ---------- misc ----------
  function news(text) {
    if (!S) return;
    S.news.unshift({ y: S.year, r: S.raceIdx, text: text });
    if (S.news.length > 40) S.news.length = 40;
  }

  function save() {
    if (!S) return;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* storage full or blocked */ }
  }
  function load() {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      S = JSON.parse(raw);
      S.legacy = loadLegacy();
      if (S.fac && !S.facVersion) { for (var fk in S.fac) S.fac[fk] = migrateFac(fk, S.fac[fk]); S.facVersion = 2; }
      // Difficulty (new): old saves play on Normal.
      S.difficulty = validDiff(S.difficulty); S.diffLow = validDiff(S.diffLow || S.difficulty);
      if (S.team) { if (!S.team.style) S.team.style = 'stripes'; if (S.team.helmet === undefined) S.team.helmet = null; }
      // Development & research (new): empty tree, no projects; rivals get a spec.
      if (!S.rd || typeof S.rd !== 'object') S.rd = newRD();
      if (typeof S.rd.rp !== 'number' || !isFinite(S.rd.rp)) S.rd.rp = 0;
      if (!S.rd.tree || typeof S.rd.tree !== 'object') S.rd.tree = {};
      if (!Array.isArray(S.rd.projects)) S.rd.projects = [];
      // Time trial records (new): best lap + ghost per class/track.
      if (!S.tt || typeof S.tt !== 'object' || Array.isArray(S.tt)) S.tt = {};
      (S.ai || []).forEach(function (tm) { if (!tm.spec) tm.spec = genAISpec(U.rng(U.hashStr(String(tm.id))), tm.strength || 0.5); });
      // Driver traits (new): derived from the driver id, so they never change.
      (S.drivers || []).forEach(ensureTraits);
      (S.market || []).forEach(ensureTraits);
      (S.ai || []).forEach(function (tm) { (tm.drivers || []).forEach(ensureTraits); });
      // Nemesis (new): pick one from the current grid; keep the flag in sync.
      if (S.nemesis && typeof S.nemesis === 'object' && S.ai) {
        var nmT = nemesisTeam();
        if (nmT) nmT.nemesis = true; else S.nemesis = null;
      }
      if (!S.nemesis && S.ai && S.ai.length && S.team) assignNemesis();
      // Older saves: guarantee fee-free drivers so empty seats can always be filled.
      if (S.market) ensureFreeAgents(U.rng());
      // Achievements, career counters and board objectives (new).
      goals('ensure');
      // Damage, fans, transfers, team orders, junior team (new).
      mg('ensure');
      return S;
    } catch (e) { return null; }
  }
  // Backup code: the career plus legacy as text, so it can be copied to another device.
  function exportSave() {
    if (S) save();
    var data = { v: 1, save: null, legacy: loadLegacy() };
    try { data.save = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { /* ignore */ }
    var json = JSON.stringify(data);
    return 'RCM1:' + btoa(unescape(encodeURIComponent(json)));
  }
  // Returns an error text or null. Replaces the current career.
  function importSave(code) {
    var data;
    try {
      code = String(code || '').trim();
      if (code.charAt(0) === '{') data = JSON.parse(code);
      else {
        if (code.indexOf('RCM1:') === 0) code = code.slice(5);
        data = JSON.parse(decodeURIComponent(escape(atob(code.replace(/\s+/g, '')))));
      }
    } catch (e) { return t('This code is not a valid save.'); }
    var sv = data && (data.save || (data.team && data.classIdx != null ? data : null));
    if (!sv || !sv.team || sv.classIdx == null || !Array.isArray(sv.calendar)) return t('This code is not a valid save.');
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(sv));
      if (data.legacy && typeof data.legacy === 'object') saveLegacy(data.legacy);
    } catch (e) { return t('The browser refused to store the save.'); }
    return load() ? null : t('This code is not a valid save.');
  }

  function hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; } }
  function deleteSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ } S = null; }

  // ---------- time trial ----------
  // S.tt['classIdx:trackIdx'] = { best: lap in sim seconds, at: time stamp,
  //   g: ghost { d: [lap distance x2, ints], l: [lateral x100, ints] } sampled
  //   every TT_DT sim seconds over the best lap }.
  var TT_DT = 0.1, TT_MAX_SAMPLES = 900, TT_MAX_RECORDS = 40, TT_RP = 3;
  function ttKey(ci, ti) {
    if (ci == null) { ci = S.classIdx; ti = curEvent().track; }
    return ci + ':' + ti;
  }
  function ttRecord(key) {
    if (!S.tt) S.tt = {};
    var r = S.tt[key || ttKey()];
    return r && typeof r.best === 'number' && isFinite(r.best) ? r : null;
  }
  // Ghost as float arrays { d: [], l: [], dt } or null.
  function ttGhost(key) {
    var r = ttRecord(key);
    if (!r || !r.g || !Array.isArray(r.g.d) || !Array.isArray(r.g.l)) return null;
    return { t: r.best, dt: TT_DT, d: r.g.d.map(function (v) { return v / 2; }), l: r.g.l.map(function (v) { return v / 100; }) };
  }
  // Store a finished run's best lap (sim seconds) and its samples if it beats
  // the record. The first improvement per race weekend pays a little research.
  function ttSubmit(lap, samples, key) {
    key = key || ttKey();
    var old = ttRecord(key);
    if (!(lap > 0) || !isFinite(lap)) return { record: false, prev: old ? old.best : null, rp: 0 };
    if (old && old.best <= lap) return { record: false, prev: old.best, rp: 0 };
    var g = null;
    if (samples && samples.d && samples.d.length > 1) {
      var n = Math.min(TT_MAX_SAMPLES, samples.d.length);
      g = { d: [], l: [] };
      for (var i = 0; i < n; i++) { g.d.push(Math.round(samples.d[i] * 2)); g.l.push(Math.round(U.clamp(samples.l[i], -2, 2) * 100)); }
    }
    S.tt[key] = { best: lap, at: Date.now(), g: g };
    // Keep the save small: only the most recent records.
    var keys = Object.keys(S.tt);
    if (keys.length > TT_MAX_RECORDS) {
      keys.sort(function (a, b) { return (S.tt[a].at || 0) - (S.tt[b].at || 0); });
      for (var k = 0; k < keys.length - TT_MAX_RECORDS; k++) delete S.tt[keys[k]];
    }
    var rp = 0;
    if (old && S.ttRw !== practiceKey()) { S.ttRw = practiceKey(); rp = TT_RP; rd().rp += rp; }
    goals('check', { type: 'tt' });
    save();
    return { record: true, prev: old ? old.best : null, rp: rp };
  }

  // Testing helper: jump straight to a class (used by automated tests).
  function debugJump(ci) {
    S.classIdx = ci;
    for (var k in S.car) S.car[k] = 4;
    S.drivers = [genDriver(U.R, cls().tier, { bias: 4 }), genDriver(U.R, cls().tier, { bias: 4 })];
    S.drivers.forEach(function (d) { d.contract = 3; });
    setupClass(U.rng(), false);
    save();
  }

  function seatsFilled() { return S.drivers[0] && S.drivers[1]; }

  return {
    get state() { return S; }, set state(v) { S = v; },
    cls: cls, econ: econ, era: era, rating: rating, driverSalary: driverSalary, driverValue: driverValue, staffSalary: staffSalary,
    newGame: newGame, load: load, save: save, hasSave: hasSave, deleteSave: deleteSave,
    allTeams: allTeams, liveryColors: liveryColors, teamById: teamById, buildEntries: buildEntries, engineerHint: engineerHint, rollWeather: rollWeather,
    setupIdeal: setupIdeal, practiceState: practiceState, practiceRun: practiceRun, planLaps: planLaps, makePlan: makePlan,
    defaultStopLap: defaultStopLap, tyreLife: tyreLife,
    prize: prize, wsCap: wsCap, rndDisc: rndDisc, rndKeep: rndKeep, simGrowth: simGrowth, mktDeal: mktDeal, pitEff: pitEff, slotsAt: slotsAt, nextChange: nextChange, migrateFac: migrateFac, costsPerRace: costsPerRace, sponsorIncome: sponsorIncome, maxPartLevel: maxPartLevel, upgradeCost: upgradeCost,
    facilityCost: facilityCost, buyUpgrade: buyUpgrade, buyFacility: buyFacility, signingFee: signingFee, releaseFee: releaseFee,
    hireDriver: hireDriver, releaseDriver: releaseDriver, extendDriver: extendDriver, hireStaff: hireStaff,
    signSponsor: signSponsor, dropSponsor: dropSponsor, sponsorSlots: sponsorSlots, applyResult: applyResult,
    sortedTeams: sortedTeams, sortedDrivers: sortedDrivers, seasonSummary: seasonSummary, finishSeason: finishSeason,
    entryFee: entryFee, loadLegacy: loadLegacy, saveLegacy: saveLegacy, becomeLegend: becomeLegend, buyPerk: buyPerk, perkCost: perkCost,
    exportSave: exportSave, importSave: importSave, specialOf: specialOf, evCls: evCls, raceLaps: raceLaps, raceSeconds: raceSeconds,
    news: news, seatsFilled: seatsFilled, debugJump: debugJump, genDriver: genDriver, develop: develop, uniqueName: uniqueName, effDriver: effDriver,
    AI_DRIVER_SPREAD: AI_DRIVER_SPREAD, PRIZE: PRIZE,
    traitsFor: traitsFor, traitDef: traitDef, hasTrait: hasTrait, traitPay: traitPay, moraleDelta: moraleDelta, addMorale: addMorale,
    nemesisTeam: nemesisTeam, nemesisH2H: nemesisH2H, assignNemesis: assignNemesis, nemesisBonus: nemesisBonus,
    specLevels: specLevels, researchCost: researchCost, buyResearch: buyResearch, respecCost: respecCost, respec: respec,
    rpBase: rpBase, rpGain: rpGain, projectSlots: projectSlots, projectRaces: projectRaces, projectCost: projectCost,
    projectOf: projectOf, startProject: startProject, rushProject: rushProject, trackSuit: trackSuit, genAISpec: genAISpec,
    RUSH_RP: RUSH_RP, PROJ_RP: PROJ_RP,
    diffRow: diffRow, diffId: diffId, diffK: diffK, diffLowId: diffLowId, setDifficulty: setDifficulty, DIFF_ORDER: DIFF_ORDER,
    ttKey: ttKey, ttRecord: ttRecord, ttGhost: ttGhost, ttSubmit: ttSubmit, TT_DT: TT_DT
  };
})();
