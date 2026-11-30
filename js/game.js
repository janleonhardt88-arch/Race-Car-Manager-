// Game state, generation, economy, season flow, save/load and legacy.
RCM.Game = (function () {
  var U = RCM.U, D = RCM.D;
  var SAVE_KEY = 'rcm_save_v1';
  var LEGACY_KEY = 'rcm_legacy_v1';
  var S = null; // current state
  var t = function () { return RCM.t.apply(null, arguments); };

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
    return d;
  }

  function rating(d) { return Math.round(d.pace * 0.45 + d.consistency * 0.2 + d.racecraft * 0.2 + d.tyres * 0.15); }

  function driverSalary(d, ci) {
    var c = D.CLASSES[ci == null ? S.classIdx : ci];
    return Math.round(c.econ * 14 * Math.pow(1.08, rating(d) - c.tier) * (d.titles ? 1.15 : 1));
  }
  // Transfer value: rises much faster with quality than the wage does, so a
  // clearly-better driver is a real investment compared to car parts.
  function driverValue(d, ci) {
    var c = D.CLASSES[ci == null ? S.classIdx : ci];
    return Math.round(c.econ * 150 * Math.pow(1.15, rating(d) - c.tier) * (d.titles ? 1.15 : 1));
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

  // carry: rival identities (from S.story.rivals) that enter this class with
  // you: they keep id, name, colours and boss, but get a new car and drivers.
  function genAITeams(ci, r, carry) {
    var c = D.CLASSES[ci];
    carry = (carry || []).slice(0, 5);
    var used = {}; used[S.team.name] = 1;
    var reg = S.story ? S.story.rivals : {};
    for (var rk in reg) used[reg[rk].name] = 1;
    var taken = carry.map(function (x) { return x.c1; });
    var colors = D.TEAM_COLORS.filter(function (x) { return x !== S.team.c1 && taken.indexOf(x) < 0; });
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
    // Carried rivals take random strength slots.
    var slots = r.shuffle([0, 1, 2, 3, 4]);
    var byIdx = {};
    carry.forEach(function (x, k) { byIdx[slots[k]] = x; });
    var ci2 = 0;
    for (var i = 0; i < 5; i++) {
      var s = strengths[i];
      var idt = byIdx[i];
      var t = idt ? { id: idt.id, name: idt.name, c1: idt.c1, c2: idt.c2 || U.shade(idt.c1, -60), boss: idt.boss, strength: s, car: {}, drivers: [] } : {
        id: 'ai' + i + '_' + U.uid().slice(0, 4), name: teamName(r, ci, used), c1: colors[ci2], c2: U.shade(colors[ci2], -60),
        boss: bossName(r), strength: s, car: {}, drivers: []
      };
      if (!idt) ci2++;
      D.PARTS.forEach(function (p) { t.car[p.id] = U.clamp(Math.round(base + AI_CAR_SPREAD * (s - 0.5) + aiEdge(ci) + r.range(-0.6, 0.6)), 0, 10); });
      t.spec = genAISpec(r, s);
      for (var k = 0; k < 2; k++) {
        var dr = genDriver(r, c.tier, { bias: (s - 0.5) * AI_DRIVER_SPREAD, spread: 4 });
        uniqueName(dr, r);
        t.drivers.push(dr);
      }
      teams.push(t);
      regRival(t, ci);
    }
    return teams;
  }
  function bossName(r) { var n = genName(r); return n.first + ' ' + n.last; }

  // Rival research spec: a random branch per area (some areas left open),
  // stronger teams research a bit deeper. Re-rolled every season, so each
  // year different tracks suit different rivals.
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
      var base = e * 60 * (0.6 + S.rep / 90) * (1 + mktDeal(S.fac.marketing) * 0.09) * (1 + com * 0.045) * r.range(0.8, 1.2) * sf;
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
    return order.map(function (ti, k) {
      return { track: ti, weather: weatherFor(r, c), night: c.rules.night && k % 2 === 1, done: false, result: null };
    });
  }

  // ---------- new game ----------
  function newGame(opts) {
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
      story: newStory()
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
    S.drivers.forEach(function (d) { hofDriver(d); });
    news(t('Welcome to {0}! First stop: the {1}. Mum says we have to be home for dinner.', S.team.name, c.name), 'title');
    var tm = r.pick(S.ai);
    rivalQuote(tm, r.pick(D.QUOTES.taunt.early));
    save();
    return S;
  }

  function setupClass(r, fresh, carry) {
    S.ai = genAITeams(S.classIdx, r, carry);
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
    news(t('Development project finished: {0} is now level {1} (+{2} research points).', nm, S.car[p.part], PROJ_RP), 'car');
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
          isPlayer: !!t.isPlayer, driver: effDriver(d), car: t.car, spec: t.isPlayer ? specLevels() : (t.spec || null), teamSlot: slot, carNo: k
        };
        e.ideal = ideal;
        if (t.isPlayer) {
          var p = prep[k] || {};
          e.setup = RCM.Sim.normSetup(p.setup);
          e.tyre = p.tyre || 'M';
          e.crew = S.staff.crew ? S.staff.crew.rating : 3;
          e.pitFac = pitEff(S.fac.pitlane);
          e.crewRel = 1 - (S.staff.crew ? S.staff.crew.rating : 3) * 0.035;
          e.autoPit = p.autoPit !== false;
          e.qmode = p.qmode === 'push' ? 'push' : 'safe';
          e.plan = makePlan(p.plan, c);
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
    // Half-width of the suggested window: rookie engineer +-10, average +-7, ace +-2.
    // The centre is off by up to 70% of that, so the ideal is always inside the
    // window but a poor engineer leaves real guesswork. Practice runs narrow it.
    var err = Math.max(2, Math.round(11 - er * 0.9));
    var r = U.rng(U.hashStr(track.id + S.seasonNo + S.raceIdx));
    var ideal = setupIdeal(track, curEvent());
    var ps = S.practice && S.practice.key === practiceKey() ? S.practice : null;
    var out = {};
    DIMS.forEach(function (k) {
      var off = r.range(-err, err) * 0.7, hw = err;
      if (ps && ps.hint && ps.hint[k]) { off = ps.hint[k].off; hw = ps.hint[k].hw; }
      var center = U.clamp(Math.round(ideal[k] + off), 0, 100), h = Math.round(hw);
      out[k] = { lo: U.clamp(center - h, 0, 100), hi: U.clamp(center + h, 0, 100), center: center, off: off, hw: hw };
    });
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
    var q = U.clamp(0.72 - er * 0.02 - (d.consistency - c.tier) * 0.003, 0.5, 0.85);
    DIMS.forEach(function (dim) {
      var h = ps.hint[dim];
      var nhw = Math.max(2, h.hw * q);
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
    var c = cls(), out = {};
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
    return Math.round(econ() * 480 * (PRIZE[pos - 1] || 0.1) * funds);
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
    return { drivers: drivers, staff: staff, upkeep: upkeep, facilities: fac, car: car, total: drivers + staff + upkeep };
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
    news(t('{0} upgraded to level {1}.', t(D.FACILITIES.filter(function (f) { return f.id === id; })[0].name), S.fac[id]), 'car');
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

  function hireDriver(id, seat) {
    var d = null, idx = -1;
    S.market.forEach(function (m, i) { if (m.id === id) { d = m; idx = i; } });
    if (!d) return t('Driver not found.');
    var fee = signingFee(d);
    var cur = S.drivers[seat];
    var total = fee + (cur ? releaseFee(cur) : 0);
    if (S.money < total) return t('Not enough money ({0} needed).', U.money(total));
    S.money -= total;
    S.market.splice(idx, 1);
    if (cur) { cur.contract = 1; S.market.push(cur); news(t('{0} has been released.', cur.name), 'team'); }
    d.morale = 70;
    delete d.free; delete d.formerTeam;
    S.drivers[seat] = d;
    news(t('{0} signs for {1}!', d.first + ' ' + d.last, S.team.name), 'team');
    save(); return null;
  }

  function releaseDriver(seat) {
    var d = S.drivers[seat];
    if (!d) return null;
    var fee = releaseFee(d);
    if (S.money < fee) return t('Not enough money to pay the release fee.');
    S.money -= fee;
    S.drivers[seat] = null;
    news(t('{0} has been released.', d.name), 'team');
    save(); return null;
  }

  function extendDriver(seat) {
    var d = S.drivers[seat];
    if (!d) return null;
    var fee = Math.round(driverSalary(d) * 4);
    if (S.money < fee) return t('Not enough money.');
    S.money -= fee; d.contract += 2; d.morale = Math.min(100, d.morale + 10);
    news(t('{0} extends the contract by 2 seasons.', d.name), 'team');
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
    news(t('{0} is now sponsoring the team! Signing bonus {1}.', o.name, U.money(o.signing)), 'money');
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
    var st = S.standings;
    res.forEach(function (rr) {
      var pts = (!rr.dnf && D.POINTS[rr.pos - 1]) || 0;
      if (rr.fastest && rr.pos <= 10 && !rr.dnf) pts += 1;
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
        report.positions.push(rr.dnf ? 99 : rr.pos);
        var pr = rr.dnf ? Math.round(prize(12) * 0.5) : prize(rr.pos);
        report.prize += pr;
        var d = S.drivers.filter(function (x) { return x && x.id === rr.id; })[0];
        if (d) {
          d.starts++;
          if (rr.pos === 1 && !rr.dnf) d.wins++;
          var exp = 6.5;
          d.morale = U.clamp(d.morale + (rr.dnf ? -8 : (exp - rr.pos) * 2), 5, 100);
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
    expired.forEach(function (s) { news(t('Sponsor deal with {0} has ended.', s.name), 'money'); });
    S.sponsors = S.sponsors.filter(function (s) { return s.racesLeft > 0; });
    rescaleOffers();

    var costs = costsPerRace();
    report.costs = costs.total;
    report.costBreakdown = costs;
    S.money += report.prize + report.sponsor + report.bonus - costs.total;

    // Reputation.
    var rd = report.points / 6 + (best === 1 ? 2 : 0) - (best > 10 ? 0.5 : 0);
    report.repDelta = Math.round(rd * 10) / 10;
    S.rep = U.clamp(S.rep + rd, 0, 100);

    // Research points and development projects.
    report.rp = rpGain(best);
    rdState().rp = Math.round((rdState().rp + report.rp) * 10) / 10;
    report.projectsDone = rdState().projects.filter(function (p) { return p.left <= 1; }).map(function (p) { return p.part; });
    tickProjects();

    // Driver development between races.
    S.drivers.forEach(function (d) { if (d) develop(d, 1); });
    // AI drivers too (slower).
    S.ai.forEach(function (t) { t.drivers.forEach(function (d) { develop(d, 0.6); }); });

    ev.done = true;
    ev.result = res.map(function (x) { return { id: x.id, name: x.name, teamId: x.teamId, pos: x.pos, dnf: x.dnf, points: x.points, isPlayer: x.isPlayer }; });
    ev.weatherActual = raceState ? raceState.weather.type : 'dry';

    var trk = RCM.Track.get(S.classIdx, ev.track);
    var bestTxt = best === 99 ? t('a double DNF') : RCM.I18N.ordinal(best);
    news(t('Race {0} at {1}: best finish {2}, {3} pts.', S.raceIdx + 1, trk.name, bestTxt, report.points), 'race');

    var r = U.rng();
    storyAfterRace(res, report, r);

    // Refresh some offers.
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

    S.raceIdx++;
    S.lastResult = report;
    if (S.raceIdx >= S.calendar.length) S.pending = { type: 'seasonEnd' };
    else rollEvent(r);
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
    return {
      teamPos: pos, teams: teams, drivers: drivers, driverChamp: driverChamp, champName: champ ? champ.name : '-',
      bonus: bonus, canPromote: canPromote, nextEntry: nextEntry, nextClass: canPromote ? D.CLASSES[S.classIdx + 1] : null,
      legend: legend, final: final, legacyPoints: legend ? legacyPointsFor() : 0
    };
  }

  function entryFee(ci) { return Math.round(D.CLASSES[ci].econ * 700); }

  function legacyPointsFor() {
    return 10 + Math.max(0, 20 - S.seasonNo) + Math.round(S.stats.titles * 0.5);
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
      if (ch) { ch.titles++; hofDriver(ch); }
    }
    S.history.push({
      year: S.year, classIdx: S.classIdx, teamPos: sum.teamPos, driverChamp: sum.driverChamp, champName: sum.champName,
      pts: (S.standings.teams.player || { pts: 0 }).pts
    });
    news(t('{0} {1}: {2} in the team championship.', S.year, cls().name, RCM.I18N.ordinal(sum.teamPos)) + (sum.teamPos === 1 ? t(' CHAMPIONS!') : ''), 'title');
    storySeasonEnd(sum);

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

    var promoted = false, carry = null;
    if (choice === 'promote' && sum.canPromote && S.money >= sum.nextEntry) {
      S.money -= sum.nextEntry;
      setRecord('fastPromo', S.classSeasons, { from: S.classIdx });
      carry = pickCarry(sum, r);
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
      news(t('PROMOTED to the {0}! {1}', cls().name, t(cls().desc)), 'title');
    } else {
      S.classSeasons++;
    }

    S.year++;
    S.seasonNo++;
    if (promoted) {
      setupClass(r, false, carry);
      (carry || []).forEach(function (x) {
        var tm = activeAI(x.id);
        if (x.follow) { news(t('{0} have been promoted too. They followed you to the {1}!', x.name, cls().name), 'rival'); rivalQuote(tm, r.pick(D.QUOTES.follow)); }
        else news(t('Old rivals return: {0} are back in the {1}. Head-to-head: {2}-{3}.', x.name, cls().name, x.rw, x.rl), 'rival');
        delete x.follow;
      });
    } else {
      // AI teams evolve.
      S.ai.forEach(function (t) {
        t.strength = U.clamp(t.strength + r.range(-0.12, 0.14), 0.15, 1);
        D.PARTS.forEach(function (p) {
          if (S.classBase == null) { var sb = 0, nb = 0; for (var bk in S.car) { sb += S.car[bk]; nb++; } S.classBase = nb ? sb / nb : 1; }
          var cb = S.classBase;
          var target = Math.round(cb + AI_CAR_SPREAD * (t.strength - 0.5) + aiEdge(S.classIdx) + Math.min(AI_CREEP_MAX, S.classSeasons * 0.8));
          if (t.car[p.id] < target) t.car[p.id]++;
          else if (t.car[p.id] > target + 1) t.car[p.id]--;
          t.car[p.id] = U.clamp(t.car[p.id] + (r.chance(0.3) ? r.int(-1, 1) : 0), 0, 10);
        });
        t.spec = genAISpec(r, t.strength);
        t.drivers.forEach(function (d, i) {
          d.age++;
          if (d.age > 33 || r.chance(0.2)) { t.drivers[i] = genDriver(r, cls().tier, { bias: (t.strength - 0.5) * AI_DRIVER_SPREAD, spread: 4 }); uniqueName(t.drivers[i], r); }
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
    S.sponsors.forEach(function (sp) { if (sp.racesLeft <= 0) sp.racesLeft = 0; });
    // Drivers whose contract ran out stay available to re-sign without a fee.
    if (expired.length) S.market = expired.concat(S.market.filter(function (m) { return expired.indexOf(m) < 0; }));
    ensureFreeAgents(r);
    S.pending = null;
    save();
    return { promoted: promoted };
  }

  // ---------- story & world: rivals, nemesis, duels, events, records ----------
  // S.story = {
  //   rivals: { id: { id, name, c1, c2, boss, met: [classIdx], seasons, rw, rl (races
  //            you / they finished ahead), sw, sl (seasons ahead / behind), titles } },
  //   nemesis, ev (pending event { id, vars }), evLast, evQueue, evSeen, bet,
  //   records: { key: { v, y, ci, ... } }, streak, season (wins/pod/dnf this season),
  //   hof: { drivers: {...}, staff: {...} }, champs: [{ y, ci, team, tc, tp, drv, dteam, dp }] }
  function newStory() {
    return { rivals: {}, nemesis: null, ev: null, evLast: -9, evQueue: [], evSeen: {}, bet: null, records: {}, ann: {},
      streak: { win: 0, pod: 0 }, season: { wins: 0, pod: 0, dnf: 0 }, hof: { drivers: {}, staff: {} }, champs: [] };
  }
  function story() { if (!S.story || typeof S.story !== 'object') S.story = newStory(); return S.story; }
  // Old saves: fill missing fields, give rivals a boss, register them.
  function initStory() {
    var st = story(), d = newStory();
    for (var k in d) {
      if (Array.isArray(d[k]) ? !Array.isArray(st[k]) : (st[k] === undefined || (d[k] !== null && typeof st[k] !== typeof d[k]))) st[k] = d[k];
    }
    if (!st.hof.drivers) st.hof.drivers = {};
    if (!st.hof.staff) st.hof.staff = {};
    (S.ai || []).forEach(function (tm) { if (!tm.boss) tm.boss = bossName(U.rng(U.hashStr(String(tm.id)))); regRival(tm, S.classIdx); });
    (S.drivers || []).forEach(function (dr) { if (dr) { if (dr.podiums == null) dr.podiums = 0; hofDriver(dr); } });
    if (st.ev && !evById(st.ev.id)) st.ev = null;
  }
  function regRival(tm, ci) {
    if (!S.story) return null;
    var reg = S.story.rivals, x = reg[tm.id];
    if (!x) x = reg[tm.id] = { id: tm.id, name: tm.name, c1: tm.c1, c2: tm.c2, boss: tm.boss || '?', met: [], seasons: 0, rw: 0, rl: 0, sw: 0, sl: 0, titles: 0 };
    if (ci != null && x.met.indexOf(ci) < 0) x.met.push(ci);
    return x;
  }
  function rivalById(id) { return S.story && S.story.rivals[id] || null; }
  function activeAI(id) { for (var i = 0; i < S.ai.length; i++) if (S.ai[i].id === id) return S.ai[i]; return null; }
  function rivalQuote(tm, q) {
    if (!tm) return;
    news(t('{0} boss {1}: "{2}"', tm.name, tm.boss || '?', t(q, S.team.name)), 'rival');
  }

  // Nemesis: the rival that beat you most often, plus a bonus for being close
  // in this season's points. Needs a few encounters first.
  function nemesisScore(x) {
    var sc = x.rl + x.sl * 3 - x.rw * 0.25;
    var tm = activeAI(x.id);
    if (tm) {
      var my = (S.standings.teams.player || { pts: 0 }).pts, th = (S.standings.teams[x.id] || { pts: 0 }).pts;
      sc += Math.max(0, 5 - Math.abs(my - th) / 6);
    }
    return sc;
  }
  function nemesis() { var id = S.story && S.story.nemesis; return id ? rivalById(id) : null; }
  function updateNemesis(r) {
    var st = story(), best = null, bs = -1e9;
    for (var id in st.rivals) {
      var x = st.rivals[id];
      if (x.rw + x.rl < 3) continue;
      var sc = nemesisScore(x);
      if (sc > bs) { bs = sc; best = x; }
    }
    // Small hysteresis: the current nemesis keeps the title when it is close.
    if (st.nemesis && best && best.id !== st.nemesis && rivalById(st.nemesis) && nemesisScore(rivalById(st.nemesis)) >= bs - 1.5) best = rivalById(st.nemesis);
    if (best && best.id !== st.nemesis) {
      st.nemesis = best.id;
      news(t('{0} is your new nemesis! Head-to-head: {1}-{2}.', best.name, best.rw, best.rl), 'rival');
      rivalQuote(activeAI(best.id) || best, r.pick(D.QUOTES.nemesis));
      return true;
    }
    return false;
  }

  // Closest championship rival for each of your drivers, with a running duel tally.
  function aiDriverById(id) {
    for (var i = 0; i < S.ai.length; i++) for (var j = 0; j < S.ai[i].drivers.length; j++) if (S.ai[i].drivers[j].id === id) return { d: S.ai[i].drivers[j], tm: S.ai[i] };
    return null;
  }
  function updateDuels(res) {
    var pos = {};
    res.forEach(function (rr) { pos[rr.id] = rr.dnf ? 99 : rr.pos; });
    var st = S.standings.drivers;
    S.drivers.forEach(function (d) {
      if (!d || pos[d.id] == null) return;
      var du = d.duel;
      if (du && pos[du.id] != null && !(pos[d.id] === 99 && pos[du.id] === 99)) {
        if (pos[d.id] < pos[du.id]) du.w++; else du.l++;
      }
      var my = (st[d.id] || { pts: 0 }).pts;
      var cand = null, cd = 1e9;
      S.ai.forEach(function (tm) {
        tm.drivers.forEach(function (x) {
          var dd = Math.abs((st[x.id] || { pts: 0 }).pts - my) + (pos[x.id] != null ? Math.abs(pos[x.id] - pos[d.id]) * 0.1 : 5);
          if (dd < cd) { cd = dd; cand = { x: x, tm: tm }; }
        });
      });
      if (!cand) return;
      var cur = du && aiDriverById(du.id);
      var curGap = cur ? Math.abs((st[du.id] || { pts: 0 }).pts - my) : 1e9;
      if (!cur || (curGap > 20 && cd < curGap - 10)) {
        d.duel = { id: cand.x.id, name: cand.x.name, team: cand.tm.name, c1: cand.tm.c1, w: 0, l: 0 };
      } else { du.name = cur.d.name; du.team = cur.tm.name; du.c1 = cur.tm.c1; }
    });
  }

  // Records. Higher is better unless low: true.
  var REC_LOW = { fastPromo: 1 };
  function setRecord(key, v, extra) {
    var st = story(), rec = st.records[key];
    var better = !rec || (REC_LOW[key] ? v < rec.v : v > rec.v);
    if (!better) return false;
    var old = rec ? rec.v : null;
    var o = { v: v, y: S.year, ci: S.classIdx };
    for (var k in extra || {}) o[k] = extra[k];
    st.records[key] = o;
    // Announce once per season and record (not the very first value).
    var tag = S.year + ':' + S.classIdx;
    if (old != null && (old > 0 || REC_LOW[key]) && st.ann[key] !== tag) {
      st.ann[key] = tag;
      news(recordText(key, o), 'record');
    }
    return true;
  }
  function recordText(key, o) {
    switch (key) {
      case 'winsSeason': return t('New team record: {0} wins in one season!', o.v);
      case 'ptsSeason': return t('New team record: {0} points in one season!', o.v);
      case 'comeback': return t('New team record: {0} climbed {1} places (P{2} to P{3})!', o.who, o.v, o.from, o.to);
      case 'winStreak': return t('New team record: {0} wins in a row!', o.v);
      case 'podStreak': return t('New team record: {0} podiums in a row!', o.v);
      case 'fastPromo': return t('New team record: promoted after just {0} season(s)!', o.v);
      case 'dnfSeason': return t('Dubious new record: {0} retirements in one season.', o.v);
    }
    return '';
  }

  // Hall of fame entries survive after drivers and staff leave.
  function hofDriver(d) {
    if (!d || !S.story) return null;
    var h = S.story.hof.drivers[d.id];
    if (!h) h = S.story.hof.drivers[d.id] = { name: d.first + ' ' + d.last, helmet: d.helmet, starts: 0, wins: 0, podiums: 0, titles: 0, pts: 0, best: 99, y0: S.year, y1: S.year, ci: S.classIdx };
    h.starts = Math.max(h.starts, d.starts || 0); h.wins = Math.max(h.wins, d.wins || 0); h.titles = Math.max(h.titles, d.titles || 0);
    h.podiums = Math.max(h.podiums, d.podiums || 0); h.y1 = S.year; h.ci = Math.max(h.ci, S.classIdx);
    return h;
  }
  function hofScore(h) { return h.titles * 10 + h.wins * 3 + h.podiums + h.pts / 50; }
  function hallOfFame() {
    var st = story(), drs = [], sts = [];
    for (var k in st.hof.drivers) drs.push(st.hof.drivers[k]);
    for (k in st.hof.staff) sts.push(st.hof.staff[k]);
    drs.sort(function (a, b) { return hofScore(b) - hofScore(a); });
    sts.sort(function (a, b) { return b.titles * 3 + b.seasons + b.rating * 0.3 - (a.titles * 3 + a.seasons + a.rating * 0.3); });
    return { drivers: drs, staff: sts, champs: st.champs.slice().reverse() };
  }

  // Called from applyResult after points and money are booked.
  function storyAfterRace(res, report, r) {
    var st = story();
    var mine = res.filter(function (x) { return x.isPlayer; });
    var best = Math.min.apply(null, mine.map(function (x) { return x.dnf ? 99 : x.pos; }).concat([99]));
    var won = best === 1, pod = best <= 3;
    // Season counters, streaks, records.
    if (won) st.season.wins++;
    if (pod) st.season.pod++;
    mine.forEach(function (x) { if (x.dnf) st.season.dnf++; });
    st.streak.win = won ? st.streak.win + 1 : 0;
    st.streak.pod = pod ? st.streak.pod + 1 : 0;
    if (st.season.wins) setRecord('winsSeason', st.season.wins);
    var pts = (S.standings.teams.player || { pts: 0 }).pts;
    if (pts) setRecord('ptsSeason', pts);
    if (st.streak.win >= 2) setRecord('winStreak', st.streak.win);
    if (st.streak.pod >= 2) setRecord('podStreak', st.streak.pod);
    if (st.season.dnf >= 2) setRecord('dnfSeason', st.season.dnf);
    var trk = RCM.Track.get(S.classIdx, S.calendar[S.raceIdx].track).name;
    mine.forEach(function (x) {
      if (!x.dnf && x.grid && x.grid - x.pos >= 3) setRecord('comeback', x.grid - x.pos, { who: x.name, from: x.grid, to: x.pos, track: trk });
    });
    // Driver career stats and hall of fame.
    mine.forEach(function (x) {
      var d = S.drivers.filter(function (q) { return q && q.id === x.id; })[0];
      if (!d) return;
      if (!x.dnf && x.pos <= 3) d.podiums = (d.podiums || 0) + 1;
      d.careerPts = (d.careerPts || 0) + (x.points || 0);
      var h = hofDriver(d);
      h.pts = d.careerPts;
      if (!x.dnf) h.best = Math.min(h.best, x.pos);
    });
    // Head-to-head against every rival team (best car vs best car).
    var tbest = {};
    res.forEach(function (x) { if (!x.isPlayer) tbest[x.teamId] = Math.min(tbest[x.teamId] || 99, x.dnf ? 99 : x.pos); });
    for (var id in tbest) {
      var rv = regRival(activeAI(id) || { id: id, name: '?' }, S.classIdx);
      if (best < tbest[id]) rv.rw++; else if (best > tbest[id]) rv.rl++;
    }
    // Bet from an earlier event.
    if (st.bet) {
      var b = st.bet; st.bet = null;
      if (tbest[b.rid] != null && best !== tbest[b.rid]) {
        if (best < tbest[b.rid]) { S.money += b.stake; news(t('Bet won! {0} pays you {1}.', b.name, U.money(b.stake)), 'event'); }
        else { S.money -= b.stake; news(t('Bet lost. You pay {0} to {1}.', U.money(b.stake), b.name), 'event'); }
      }
    }
    updateDuels(res);
    var newNem = updateNemesis(r);
    // Rival quotes now and then.
    if (!newNem && r.chance(0.3)) {
      var nm = nemesis(), ntm = nm && activeAI(nm.id);
      if (ntm && tbest[ntm.id] != null && tbest[ntm.id] < best && r.chance(0.7)) rivalQuote(ntm, r.pick(D.QUOTES.gloat));
      else if (ntm && tbest[ntm.id] != null && best < tbest[ntm.id] && r.chance(0.6)) rivalQuote(ntm, r.pick(D.QUOTES.sour));
      else rivalQuote(r.pick(S.ai), r.pick(D.QUOTES.taunt[era(S.classIdx)]));
    }
  }

  // Season end: champions, season head-to-heads, staff hall of fame.
  function storySeasonEnd(sum) {
    var st = story();
    var champTeam = sum.teams[0], champDrv = sum.drivers[0];
    if (champTeam) {
      var dt = champDrv ? teamById(champDrv.teamId) : null;
      st.champs.push({ y: S.year, ci: S.classIdx, team: champTeam.name, tc: champTeam.c1, tp: !!champTeam.isPlayer,
        drv: champDrv ? champDrv.name : '-', dteam: dt ? dt.name : '-', dc: dt ? dt.c1 : '#888', dp: !!sum.driverChamp });
      if (st.champs.length > 150) st.champs.shift();
      if (!champTeam.isPlayer) { var rv = rivalById(champTeam.id); if (rv) rv.titles++; }
    }
    sum.teams.forEach(function (tm, i) {
      if (tm.isPlayer) return;
      var x = rivalById(tm.id); if (!x) return;
      x.seasons++;
      if (i + 1 > sum.teamPos) x.sw++; else x.sl++;
    });
    if (champDrv) {
      if (sum.driverChamp) news(t('{0} is the {1} drivers\' champion!', champDrv.name, cls().name), 'title');
      else news(t('{0} ({1}) wins the {2} drivers\' title.', champDrv.name, teamById(champDrv.teamId).name, cls().name), 'title');
    }
    for (var role in S.staff) {
      var sf = S.staff[role]; if (!sf) continue;
      var key = sf.id || sf.name;
      var h = st.hof.staff[key] || (st.hof.staff[key] = { name: sf.name, role: role, rating: sf.rating, seasons: 0, titles: 0 });
      h.seasons++; h.rating = Math.max(h.rating, sf.rating);
      if (sum.teamPos === 1) h.titles++;
    }
    st.season = { wins: 0, pod: 0, dnf: 0 };
  }

  // Which rival teams come along when you move up: some of this season's top
  // teams get promoted too, and now and then an old rival reappears.
  function pickCarry(sum, r) {
    var st = story(), out = [];
    sum.teams.filter(function (x) { return !x.isPlayer; }).slice(0, 3).forEach(function (x) {
      var rv = rivalById(x.id);
      if (rv && out.length < 2 && r.chance(0.45)) { rv.follow = true; out.push(rv); }
    });
    var cur = {}; S.ai.forEach(function (x) { cur[x.id] = 1; });
    var old = [];
    for (var id in st.rivals) if (!cur[id] && st.rivals[id].met.length) old.push(st.rivals[id]);
    if (old.length && r.chance(0.3)) {
      old.sort(function (a, b) { return (b.rw + b.rl) - (a.rw + a.rl); });
      var back = old[Math.min(old.length - 1, r.int(0, 2))];
      back.follow = false; out.push(back);
    }
    return out;
  }

  // ----- events between races -----
  var EV_CHANCE = 0.4, EV_CHANCE_AFTER = 0.1;
  function evById(id) { for (var i = 0; i < D.EVENTS.length; i++) if (D.EVENTS[i].id === id) return D.EVENTS[i]; return null; }
  function evNeedOk(e) {
    return (e.need || []).every(function (n) {
      if (n === 'sponsor') return S.sponsors.length > 0;
      if (n === 'two') return !!(S.drivers[0] && S.drivers[1]);
      if (n === 'eng') return !!S.staff.engineer;
      if (n === 'rival') return S.ai.length > 0;
      return true;
    }) && S.drivers.some(function (d) { return d; });
  }
  function evEligible(e) {
    if (e.chainOnly) return false;
    if (e.era !== 'any' && e.era !== era(S.classIdx)) return false;
    return evNeedOk(e);
  }
  function makeVars(e, r, old) {
    old = old || {};
    var seats = [0, 1].filter(function (k) { return S.drivers[k]; });
    var seat = old.did && S.drivers.some(function (d) { return d && d.id === old.did; }) ? S.drivers.findIndex(function (d) { return d && d.id === old.did; }) : r.pick(seats);
    var d = S.drivers[seat], d2 = S.drivers[1 - seat];
    var nm = nemesis(), ntm = nm && activeAI(nm.id);
    var tm = old.rid && activeAI(old.rid) ? activeAI(old.rid) : (ntm && r.chance(0.6) ? ntm : r.pick(S.ai));
    var sp = S.sponsors.length ? r.pick(S.sponsors) : null;
    var parts = D.PARTS.map(function (p) { return p.id; });
    var neg = (e.opts || []).some(function (o) { return (o.lose && o.lose.part < 0) || (o.fx && o.fx.part < 0); });
    var okParts = parts.filter(function (p) { return neg ? S.car[p] > 0 : S.car[p] < maxPartLevel(); });
    var part = old.part || r.pick(okParts.length ? okParts : parts);
    var ev = S.calendar[S.raceIdx];
    return {
      seat: seat, did: d ? d.id : null, d: d ? d.name : '?', d2: d2 ? d2.name : '?', rid: tm ? tm.id : null, rival: tm ? tm.name : '?', boss: tm ? tm.boss : '?',
      eng: S.staff.engineer ? S.staff.engineer.name : '?', sp: sp ? sp.name : '?', part: part,
      track: ev ? RCM.Track.get(S.classIdx, ev.track).name : '', stake: Math.round(1.5 * econ() * 100)
    };
  }
  function rollEvent(r) {
    var st = story();
    if (st.ev || S.pending) return null;
    var n = S.stats.races;
    for (var i = 0; i < st.evQueue.length; i++) {
      var q = st.evQueue[i];
      if (q.at > n) continue;
      st.evQueue.splice(i, 1);
      var qe = evById(q.id);
      if (qe && evNeedOk(qe)) { st.ev = { id: q.id, vars: makeVars(qe, r, q.vars) }; st.evLast = n; return st.ev; }
      i--;
    }
    if (!r.chance(n - st.evLast <= 1 ? EV_CHANCE_AFTER : EV_CHANCE)) return null;
    var pool = D.EVENTS.filter(evEligible);
    if (!pool.length) return null;
    var tot = 0, w = pool.map(function (e) { var x = 1 / (1 + 2 * (st.evSeen[e.id] || 0)); tot += x; return x; });
    var roll = r.range(0, tot), pick = pool[pool.length - 1];
    for (i = 0; i < pool.length; i++) { roll -= w[i]; if (roll <= 0) { pick = pool[i]; break; } }
    st.evSeen[pick.id] = (st.evSeen[pick.id] || 0) + 1;
    st.ev = { id: pick.id, vars: makeVars(pick, r) };
    st.evLast = n;
    return st.ev;
  }
  // Fill {d}, {rival}, ... in an (already translated) text.
  function evFill(s, v) {
    return String(s).replace(/\{(d2|d|rival|boss|eng|sp|track|part|stake)\}/g, function (m, k) {
      if (k === 'part') return t(D.PARTS.filter(function (p) { return p.id === v.part; })[0].name);
      if (k === 'stake') return U.money(v.stake);
      return v[k] == null ? '?' : v[k];
    });
  }
  function evDriver(v, which) {
    var d = S.drivers.filter(function (x) { return x && x.id === v.did; })[0] || S.drivers[v.seat] || null;
    if (which === 2) return S.drivers.filter(function (x) { return x && x !== d; })[0] || null;
    return d;
  }
  // Effects as a list of chips { k, v, who } (amounts already in money etc).
  function fxChips(fx, v) {
    var out = [];
    if (!fx) return out;
    var M = econ() * 100;
    if (fx.money) out.push({ k: 'money', v: Math.round(fx.money * M) });
    if (fx.partPay) out.push({ k: 'money', v: Math.round(fx.partPay * upgradeCost(v.part)) });
    if (fx.bet) out.push({ k: 'bet', v: Math.round(fx.bet * M) });
    if (fx.rep) out.push({ k: 'rep', v: fx.rep });
    if (fx.mor) out.push({ k: 'mor', v: fx.mor, who: v.d });
    if (fx.mor2) out.push({ k: 'mor', v: fx.mor2, who: v.d2 });
    if (fx.morAll) out.push({ k: 'mor', v: fx.morAll, who: '*' });
    if (fx.pot) out.push({ k: 'pot', v: fx.pot, who: v.d });
    if (fx.rp) out.push({ k: 'rp', v: fx.rp });
    if (fx.part) out.push({ k: 'part', v: fx.part, who: v.part });
    if (fx.spon) out.push(S.sponsors.length ? { k: 'spon', v: Math.round(fx.spon * 100) } : { k: 'rep', v: Math.round(fx.spon * 20) });
    if (fx.eng) out.push({ k: 'eng', v: fx.eng });
    return out;
  }
  function eventView() {
    var st = story();
    if (!st.ev) return null;
    var e = evById(st.ev.id), v = st.ev.vars;
    if (!e) { st.ev = null; return null; }
    return {
      id: e.id, icon: e.icon, era: e.era, title: evFill(t(e.title), v), text: evFill(t(e.text), v),
      opts: e.opts.map(function (o) {
        return { label: evFill(t(o.l), v), chips: fxChips(o.fx, v), p: o.p || null, win: o.p ? fxChips(o.win, v) : null, lose: o.p ? fxChips(o.lose, v) : null };
      })
    };
  }
  function applyFx(fx, v, out) {
    if (!fx) return;
    var M = econ() * 100, d = evDriver(v), d2 = evDriver(v, 2), R = rd();
    var add = function (k, val, who) { out.push({ k: k, v: val, who: who }); };
    if (fx.money) { var m = Math.round(fx.money * M); S.money += m; add('money', m); }
    if (fx.partPay) { var pp = Math.round(fx.partPay * upgradeCost(v.part)); S.money += pp; add('money', pp); }
    if (fx.rep) { S.rep = U.clamp(S.rep + fx.rep, 0, 100); add('rep', fx.rep); }
    if (fx.mor && d) { d.morale = U.clamp(d.morale + fx.mor, 5, 100); add('mor', fx.mor, d.name); }
    if (fx.mor2 && d2) { d2.morale = U.clamp(d2.morale + fx.mor2, 5, 100); add('mor', fx.mor2, d2.name); }
    if (fx.morAll) { S.drivers.forEach(function (x) { if (x) x.morale = U.clamp(x.morale + fx.morAll, 5, 100); }); add('mor', fx.morAll, '*'); }
    if (fx.pot && d) { d.potential = U.clamp(d.potential + fx.pot, 10, 99); add('pot', fx.pot, d.name); }
    if (fx.rp) { R.rp = Math.max(0, Math.round((R.rp + fx.rp) * 10) / 10); add('rp', fx.rp); }
    if (fx.part) {
      var before = S.car[v.part];
      S.car[v.part] = U.clamp(before + fx.part, 0, Math.max(before, maxPartLevel()));
      if (S.car[v.part] !== before) add('part', S.car[v.part] - before, v.part);
    }
    if (fx.spon) {
      if (S.sponsors.length) { S.sponsors.forEach(function (sp) { sp.perRace = Math.round(sp.perRace * (1 + fx.spon)); }); add('spon', Math.round(fx.spon * 100)); }
      else { var rp = Math.round(fx.spon * 20); S.rep = U.clamp(S.rep + rp, 0, 100); add('rep', rp); }
    }
    if (fx.eng && S.staff.engineer) {
      var e0 = S.staff.engineer.rating;
      S.staff.engineer.rating = U.clamp(e0 + fx.eng, 1, 10);
      if (S.staff.engineer.rating !== e0) add('eng', S.staff.engineer.rating - e0);
    }
    if (fx.bet && v.rid) { story().bet = { rid: v.rid, name: v.rival, stake: Math.round(fx.bet * M) }; add('bet', Math.round(fx.bet * M)); }
    if (fx.chain) story().evQueue.push({ id: fx.chain, at: S.stats.races + U.R.int(2, 4), vars: { did: v.did, rid: v.rid, part: v.part } });
  }
  // Resolve the pending event with choice i. Returns { title, text, chips, ok }.
  function resolveEvent(i, rng) {
    var st = story();
    if (!st.ev) return null;
    var e = evById(st.ev.id), v = st.ev.vars;
    var o = e && e.opts[i];
    if (!o) { st.ev = null; save(); return null; }
    var r = rng || U.R, out = [], txt = o.r, ok = null;
    applyFx(o.fx, v, out);
    if (o.p) {
      ok = r.chance(o.p);
      applyFx(ok ? o.win : o.lose, v, out);
      txt = ok ? o.rw : o.rl;
    }
    st.ev = null;
    var title = evFill(t(e.title), v), text = evFill(t(txt || ''), v);
    news(title + ': ' + text, 'event');
    save();
    return { title: title, text: text, chips: out, ok: ok, icon: e.icon };
  }

  function storySummary() {
    var st = story(), nm = nemesis();
    var duels = S.drivers.filter(function (d) { return d && d.duel; }).map(function (d) { return { me: d.name, du: d.duel }; });
    var rivals = [];
    for (var id in st.rivals) { var x = st.rivals[id]; if (x.rw + x.rl > 0 || activeAI(id)) rivals.push(x); }
    rivals.sort(function (a, b) { return (activeAI(b.id) ? 1000 : 0) + b.rw + b.rl - ((activeAI(a.id) ? 1000 : 0) + a.rw + a.rl); });
    return { nemesis: nm, nemesisActive: !!(nm && activeAI(nm.id)), duels: duels, rivals: rivals, records: st.records };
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
  // cat: race | rival | event | record | title | team | money | car (default: info)
  function news(text, cat) {
    if (!S) return;
    S.news.unshift({ y: S.year, r: S.raceIdx, text: text, cat: cat || 'info' });
    if (S.news.length > 60) S.news.length = 60;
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
      if (S.team) { if (!S.team.style) S.team.style = 'stripes'; if (S.team.helmet === undefined) S.team.helmet = null; }
      // Development & research (new): empty tree, no projects; rivals get a spec.
      if (!S.rd || typeof S.rd !== 'object') S.rd = newRD();
      if (typeof S.rd.rp !== 'number' || !isFinite(S.rd.rp)) S.rd.rp = 0;
      if (!S.rd.tree || typeof S.rd.tree !== 'object') S.rd.tree = {};
      if (!Array.isArray(S.rd.projects)) S.rd.projects = [];
      (S.ai || []).forEach(function (tm) { if (!tm.spec) tm.spec = genAISpec(U.rng(U.hashStr(String(tm.id))), tm.strength || 0.5); });
      // Older saves: guarantee fee-free drivers so empty seats can always be filled.
      if (S.market) ensureFreeAgents(U.rng());
      // Story & world (new): rivals registry, events, records, hall of fame.
      initStory();
      return S;
    } catch (e) { return null; }
  }
  function hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; } }
  function deleteSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ } S = null; }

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
    cls: cls, econ: econ, era: era, rating: rating, driverSalary: driverSalary, staffSalary: staffSalary,
    newGame: newGame, load: load, save: save, hasSave: hasSave, deleteSave: deleteSave,
    allTeams: allTeams, liveryColors: liveryColors, teamById: teamById, buildEntries: buildEntries, engineerHint: engineerHint, rollWeather: rollWeather,
    setupIdeal: setupIdeal, practiceState: practiceState, practiceRun: practiceRun, planLaps: planLaps, makePlan: makePlan,
    defaultStopLap: defaultStopLap, tyreLife: tyreLife,
    prize: prize, wsCap: wsCap, rndDisc: rndDisc, rndKeep: rndKeep, simGrowth: simGrowth, mktDeal: mktDeal, pitEff: pitEff, slotsAt: slotsAt, nextChange: nextChange, migrateFac: migrateFac, costsPerRace: costsPerRace, sponsorIncome: sponsorIncome, maxPartLevel: maxPartLevel, upgradeCost: upgradeCost,
    facilityCost: facilityCost, buyUpgrade: buyUpgrade, buyFacility: buyFacility, signingFee: signingFee, releaseFee: releaseFee,
    hireDriver: hireDriver, releaseDriver: releaseDriver, extendDriver: extendDriver, hireStaff: hireStaff,
    signSponsor: signSponsor, dropSponsor: dropSponsor, sponsorSlots: sponsorSlots, applyResult: applyResult,
    sortedTeams: sortedTeams, sortedDrivers: sortedDrivers, seasonSummary: seasonSummary, finishSeason: finishSeason,
    entryFee: entryFee, loadLegacy: loadLegacy, becomeLegend: becomeLegend, buyPerk: buyPerk, perkCost: perkCost,
    news: news, seatsFilled: seatsFilled, debugJump: debugJump, genDriver: genDriver,
    specLevels: specLevels, researchCost: researchCost, buyResearch: buyResearch, respecCost: respecCost, respec: respec,
    rpBase: rpBase, rpGain: rpGain, projectSlots: projectSlots, projectRaces: projectRaces, projectCost: projectCost,
    projectOf: projectOf, startProject: startProject, rushProject: rushProject, trackSuit: trackSuit, genAISpec: genAISpec,
    RUSH_RP: RUSH_RP, PROJ_RP: PROJ_RP,
    eventView: eventView, resolveEvent: resolveEvent, rollEvent: rollEvent, evById: evById, storySummary: storySummary,
    hallOfFame: hallOfFame, recordText: recordText, nemesis: nemesis, rivalById: rivalById, activeAI: activeAI, initStory: initStory,
    forceEvent: function (id) { var e = evById(id) || D.EVENTS[0]; story().ev = { id: e.id, vars: makeVars(e, U.R) }; save(); return story().ev; }
  };
})();
