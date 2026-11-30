// Board objectives, achievements and the hall of fame across careers.
// Pure game logic (no DOM). RCM.Game calls the hooks; RCM.UI only reads.
//   S.goals = { no: seasonNo, list: [{ k, n }], paid, res }   season objectives
//   S.ach   = { id: { y: year, n: seasonNo } }                unlocked achievements
//   S.cr    = { pp, sp, dw: { driverId: { n, w } }, reach: { classIdx: seasonNo } }
//   legacy.hall = { careers: [...], races, ach: { id: 1 }, best, climb }  (survives careers)
RCM.Goals = (function () {
  var U = RCM.U, D = RCM.D;
  var t = function () { return RCM.t.apply(null, arguments); };
  function S() { return RCM.Game.state; }
  function econ() { return RCM.Game.econ(); }
  var queue = []; // unlock notices waiting for the UI: { id, money, rep }

  // ---------- board objectives ----------
  // m = money in units of the class economy, rep = reputation, rp = research points.
  var OBJ = {
    pos: { ic: '&#127937;', m: 120, rep: 2, rp: 1 },
    podiums: { ic: '&#129353;', m: 90, rep: 1, rp: 0 },
    wins: { ic: '&#129351;', m: 100, rep: 1, rp: 1 },
    rival: { ic: '&#9876;&#65039;', m: 90, rep: 1, rp: 1 },
    special: { ic: '&#127942;', m: 90, rep: 1, rp: 0 },
    budget: { ic: '&#128176;', m: 50, rep: 0.5, rp: 0 }
  };
  var MISS_REP = 1.5;

  // Strength of a team: car levels plus the average driver rating.
  function power(car, drivers, tier) {
    var c = 0, k;
    for (k in car) c += (car[k] || 0) * (k === 'reliability' ? 0.5 : 1);
    var r = 0, n = 0;
    (drivers || []).forEach(function (d) { r += d ? RCM.Game.rating(d) : tier - 10; n++; });
    return c + (n ? r / n : 0) * 0.35;
  }
  // 1 = strongest of the six teams.
  function teamRank() {
    var s = S(), tier = RCM.Game.cls().tier;
    var mine = power(s.car, s.drivers, tier), rank = 1;
    (s.ai || []).forEach(function (a) { if (power(a.car || {}, a.drivers, tier) > mine) rank++; });
    return rank;
  }

  // Stats of this season's championship races (specials do not count).
  function seasonStats() {
    var st = { total: 0, races: 0, podiums: 0, wins: 0, dnf: 0, raceWins: 0 };
    (S().calendar || []).forEach(function (ev) {
      if (ev.special) return;
      st.total++;
      if (!ev.done || !ev.result) return;
      st.races++;
      var won = false;
      ev.result.forEach(function (r) {
        if (!r.isPlayer) return;
        if (r.dnf && r.dnf !== 'Eliminated') { st.dnf++; return; }
        if (r.pos <= 3) st.podiums++;
        if (r.pos === 1) { st.wins++; won = true; }
      });
      if (won) st.raceWins++;
    });
    return st;
  }
  function specialLeft() { return (S().calendar || []).some(function (ev) { return ev.special && !ev.done; }); }
  function trophiesThisSeason() {
    var s = S();
    return (s.trophies || []).filter(function (x) { return x.year === s.year && x.classIdx === s.classIdx; }).length;
  }

  // Set the objectives for the running season (2-3, scaled to the team).
  function startSeason() {
    var s = S(); if (!s) return null;
    var r = U.rng(U.hashStr('goals:' + s.seed + ':' + s.seasonNo + ':' + s.classIdx));
    var rank = teamRank();
    var last = (s.history || [])[(s.history || []).length - 1];
    var base = last && last.classIdx === s.classIdx ? Math.round((last.teamPos + rank) / 2) : rank;
    var n = U.clamp(base - (base >= 4 ? 1 : 0), 1, 5);
    var R = Math.max(1, (s.calendar || []).filter(function (e) { return !e.special; }).length);
    var list = [{ k: 'pos', n: n }];
    var pool = [{ k: 'podiums', n: U.clamp(Math.round(R * (0.85 - 0.14 * (rank - 1))), 1, R) }];
    if (rank <= 3) pool.push({ k: 'wins', n: U.clamp(Math.round(R * (rank === 1 ? 0.4 : rank === 2 ? 0.2 : 0.12)), 1, R) });
    if (RCM.Game.nemesisTeam()) pool.push({ k: 'rival' });
    if (specialLeft()) pool.push({ k: 'special' });
    pool.push({ k: 'budget' });
    r.shuffle(pool);
    var count = s.seasonNo === 1 && s.classIdx === 0 ? 2 : 3;
    list = list.concat(pool.slice(0, count - 1));
    s.goals = { no: s.seasonNo, list: list, paid: false };
    return s.goals;
  }

  // Defaults for new fields (old saves) and objectives for the running season.
  function ensure(silent) {
    var s = S(); if (!s) return;
    if (!s.cr || typeof s.cr !== 'object') s.cr = {};
    var c = s.cr;
    if (typeof c.pp !== 'number') c.pp = 0;
    if (typeof c.sp !== 'number') c.sp = 0;
    if (!c.dw || typeof c.dw !== 'object') c.dw = {};
    if (!c.reach || typeof c.reach !== 'object') { c.reach = {}; c.reach[s.classIdx] = s.classIdx === 0 ? 1 : s.seasonNo; }
    if (!s.ach || typeof s.ach !== 'object' || Array.isArray(s.ach)) {
      s.ach = {};
      // An older career: everything it already earned is carried over quietly.
      check({ type: 'state', silent: true });
    }
    if (!s.goals || typeof s.goals !== 'object' || s.goals.no !== s.seasonNo || !Array.isArray(s.goals.list)) startSeason();
  }

  function rewardOf(o) {
    var d = OBJ[o.k];
    return { money: Math.round(econ() * d.m), rep: d.rep, rp: d.rp };
  }
  function describe(o) {
    switch (o.k) {
      case 'pos': return o.n === 1 ? t('Win the team championship') : t('Finish the team championship in the top {0}', o.n);
      case 'podiums': return o.n === 1 ? t('Score a podium finish') : t('Score {0} podium finishes', o.n);
      case 'wins': return o.n === 1 ? t('Win a race') : t('Win {0} races', o.n);
      case 'rival': var nm = S().nemesis; return t('Beat {0} in the season duel', nm ? nm.name : t('NEMESIS'));
      case 'special': return t('Win a trophy in a special event');
      default: return t('Keep the budget above zero at season end');
    }
  }

  // Objectives with progress. sum (from seasonSummary) makes it final.
  // Entry: { o, text, ic, cur, tgt, ok, reward, label? }.
  function evaluate(fin) {
    var s = S(); if (!s || !s.goals) return [];
    var ss = seasonStats();
    var pos = fin ? fin.teamPos : (function () { var p = 1; RCM.Game.sortedTeams().forEach(function (x, i) { if (x.isPlayer) p = i + 1; }); return p; })();
    var h = RCM.Game.nemesisH2H();
    return s.goals.list.map(function (o) {
      var e = { o: o, k: o.k, ic: OBJ[o.k].ic, text: describe(o), tgt: o.n || 1, cur: 0, ok: false, reward: rewardOf(o) };
      if (o.k === 'pos') { e.cur = pos; e.ok = pos <= o.n; e.sure = false; }
      else if (o.k === 'podiums') { e.cur = ss.podiums; e.ok = ss.podiums >= o.n; }
      else if (o.k === 'wins') { e.cur = ss.wins; e.ok = ss.wins >= o.n; }
      else if (o.k === 'rival') { e.cur = h ? h.me : 0; e.them = h ? h.them : 0; e.ok = fin && fin.nemWon != null ? !!fin.nemWon : !!h && h.me > h.them; }
      else if (o.k === 'special') { e.cur = Math.min(1, trophiesThisSeason()); e.ok = e.cur >= 1; }
      else { e.cur = s.money; e.ok = s.money >= 0; }
      // Counts that are already reached cannot be lost any more.
      e.sure = e.ok && (o.k === 'podiums' || o.k === 'wins' || o.k === 'special');
      return e;
    });
  }
  // Pay out at season end. Returns { met, total, money, rep, rp } or null.
  function settle(fin) {
    var s = S(); if (!s || !s.goals || s.goals.paid) return null;
    var list = evaluate(fin), met = 0, money = 0, rep = 0, rp = 0;
    list.forEach(function (e) { if (e.ok) { met++; money += e.reward.money; rep += e.reward.rep; rp += e.reward.rp; } });
    s.goals.paid = true;
    if (met) {
      s.money += money; s.rep = U.clamp(s.rep + rep, 0, 100);
      if (s.rd) s.rd.rp = Math.round((s.rd.rp + rp) * 10) / 10;
      RCM.Game.news(t('Board objectives: {0} of {1} met. Bonus {2}.', met, list.length, U.money(money)));
    } else if (list.length) {
      s.rep = U.clamp(s.rep - MISS_REP, 0, 100);
      RCM.Game.news(t('Board objectives: none met. The board is disappointed.'));
    }
    s.goals.res = { met: met, total: list.length, money: money, rep: rep, rp: rp };
    return s.goals.res;
  }

  // ---------- achievements ----------
  function era(ci) { return RCM.Game.era(ci); }
  function hist(s, fn) { return (s.history || []).some(fn); }
  function race(c, fn) { return c && c.type === 'race' && c.rows.some(fn); }
  function won(x) { return x.rr.pos === 1 && !x.rr.dnf; }
  function onPodium(x) { return x.rr.pos <= 3 && !x.rr.dnf; }

  // m = money (x class economy), rep = reputation. Hidden ones show as ???.
  var ACH = [
    { id: 'firstWin', ic: '&#129351;', name: 'Maiden Victory', desc: 'Win your first race.', rw: { m: 40 }, f: function (s) { return s.stats.wins >= 1; } },
    { id: 'back', ic: '&#128640;', name: 'Comeback Kid', desc: 'Win a race from the back of the grid.', rw: { m: 60 }, f: function (s, c) {
      return race(c, function (x) { return won(x) && c.special !== 'reverse' && x.rr.grid >= Math.max(5, Math.ceil(c.res.length * 0.6)); }); } },
    { id: 'wetWin', ic: '&#127783;&#65039;', name: 'Splash and Dash', desc: 'Win a race in the wet.', rw: { m: 50 }, f: function (s, c) {
      return race(c, function (x) { return won(x) && c.weather && c.weather !== 'dry'; }); } },
    { id: 'oneTwo', ic: '&#127894;&#65039;', name: 'One-Two!', desc: 'Finish first and second with both cars.', rw: { m: 70 }, f: function (s, c) {
      return c && c.type === 'race' && c.rows.length === 2 && c.rows.every(function (x) { return x.rr.pos <= 2 && !x.rr.dnf; }); } },
    { id: 'doublePodium', ic: '&#127881;', name: 'Double Podium', desc: 'Put both cars on the podium in one race.', rw: { rep: 1 }, f: function (s, c) {
      return c && c.type === 'race' && c.rows.length === 2 && c.rows.every(onPodium); } },
    { id: 'fastest', ic: '&#9201;&#65039;', name: 'Purple Sector', desc: 'Set the fastest lap of a race.', f: function (s, c) {
      return race(c, function (x) { return x.rr.fastest && !x.rr.dnf; }); } },
    { id: 'overtakes', ic: '&#128168;', name: 'Overtaking Machine', desc: 'Make 8 overtakes with one car in a single race.', rw: { m: 40 }, f: function (s, c) {
      return race(c, function (x) { return (x.rr.overtakes || 0) >= 8; }); } },
    { id: 'safety', ic: '&#128678;', name: 'Cool Under Yellow', desc: 'Win a race with two safety car phases.', hidden: true, rw: { rep: 1 }, f: function (s, c) {
      return race(c, function (x) { return won(x) && c.sc >= 2; }); } },
    { id: 'sling', ic: '&#127919;', name: 'Slingshot Artist', desc: 'Use 5 slingshots in one race you drive yourself.', rw: { m: 50 }, f: function (s, c) {
      return race(c, function (x) { return x.manual && x.sling >= 5; }); } },
    { id: 'driveWin', ic: '&#127918;', name: 'Hands on the Wheel', desc: 'Win a race you drive yourself.', rw: { m: 80 }, f: function (s, c) {
      return race(c, function (x) { return x.manual && won(x); }); } },
    { id: 'pitPerfect', ic: '&#128295;', name: 'Perfect Stop', desc: 'Hit the green zone in the pit stop mini game.', f: function (s, c) {
      return race(c, function (x) { return x.manual && x.pp >= 1; }); } },
    { id: 'pitTen', ic: '&#129668;', name: 'Pit Wizard', desc: 'Make 10 perfect pit stops in the mini game.', rw: { m: 60 }, f: function (s) { return s.cr.pp >= 10; } },
    { id: 'races10', ic: '&#127937;', name: 'Regular', desc: 'Complete 10 races.', f: function (s) { return s.stats.races >= 10; } },
    { id: 'races50', ic: '&#127937;', name: 'Veteran', desc: 'Complete 50 races.', rw: { m: 60 }, f: function (s) { return s.stats.races >= 50; } },
    { id: 'races100', ic: '&#127937;', name: 'Centurion', desc: 'Complete 100 races.', rw: { m: 120 }, f: function (s) { return s.stats.races >= 100; } },
    { id: 'wins10', ic: '&#127941;', name: 'Winning Habit', desc: 'Win 10 races.', rw: { m: 80 }, f: function (s) { return s.stats.wins >= 10; } },
    { id: 'titleEarly', ic: '&#127942;', name: 'Local Hero', desc: 'Win a team championship in the first four classes.', rw: { m: 80 }, f: function (s) {
      return hist(s, function (h) { return h.teamPos === 1 && era(h.classIdx) === 'early'; }); } },
    { id: 'titleMid', ic: '&#127942;', name: 'Road Champion', desc: 'Win a team championship in classes 5 to 12.', rw: { m: 100 }, f: function (s) {
      return hist(s, function (h) { return h.teamPos === 1 && era(h.classIdx) === 'mid'; }); } },
    { id: 'titleFuture', ic: '&#127942;', name: 'Champion of Tomorrow', desc: 'Win a team championship in classes 13 to 17.', rw: { m: 120 }, f: function (s, c) {
      return !!(c && c.legend) || hist(s, function (h) { return h.teamPos === 1 && era(h.classIdx) === 'future'; }); } },
    { id: 'legend', ic: '&#11088;', name: 'Living Legend', desc: 'Win the Ultimate League.', hidden: true, f: function (s, c) {
      return !!(c && c.legend) || hist(s, function (h) { return h.teamPos === 1 && h.classIdx === D.CLASSES.length - 1; }); } },
    { id: 'cleanSeason', ic: '&#129532;', name: 'Clean Sheet', desc: 'Finish a season without a single DNF.', rw: { m: 70 }, f: function (s, c) {
      return !!(c && c.type === 'season' && c.ss.races >= 3 && c.ss.dnf === 0); } },
    { id: 'perfectSeason', ic: '&#128175;', name: 'Perfect Season', desc: 'Win every championship race of a season.', hidden: true, rw: { rep: 3 }, f: function (s, c) {
      return !!(c && c.type === 'season' && c.ss.total >= 4 && c.ss.raceWins === c.ss.total); } },
    { id: 'promo1', ic: '&#11014;&#65039;', name: 'Moving Up', desc: 'Get promoted to the next class.', rw: { m: 40 }, f: function (s) { return s.stats.promotions >= 1; } },
    { id: 'promo5', ic: '&#128640;', name: 'Rising Star', desc: 'Get promoted 5 times.', rw: { m: 100 }, f: function (s) { return s.stats.promotions >= 5; } },
    { id: 'rival1', ic: '&#9876;&#65039;', name: 'Rival Beaten', desc: 'Win a season duel against your nemesis.', rw: { rep: 1 }, f: function (s) { return !!s.nemesis && s.nemesis.seasonsWon >= 1; } },
    { id: 'rival3', ic: '&#128481;&#65039;', name: 'Nemesis Crusher', desc: 'Win 3 season duels against your nemesis.', rw: { rep: 2 }, f: function (s) { return !!s.nemesis && s.nemesis.seasonsWon >= 3; } },
    { id: 'spAny', ic: '&#127917;', name: 'Special Guest', desc: 'Win a trophy at a special event.', rw: { m: 40 }, f: function (s) { return (s.trophies || []).length >= 1; } },
    { id: 'spWin', ic: '&#129351;', name: 'Gold Standard', desc: 'Win a special event.', rw: { m: 70 }, f: function (s) { return (s.trophies || []).some(function (x) { return x.pos === 1; }); } },
    { id: 'spAll', ic: '&#127775;', name: 'Grand Slam', desc: 'Win every type of special event.', rw: { m: 150 }, f: function (s) {
      return D.SPECIALS.every(function (sp) { return (s.trophies || []).some(function (x) { return x.id === sp.id && x.pos === 1; }); }); } },
    { id: 'ttRecord', ic: '&#9201;&#65039;', name: 'Lap Hunter', desc: 'Set a best lap in a time trial.', f: function (s) { return Object.keys(s.tt || {}).length >= 1; } },
    { id: 'facMax', ic: '&#127959;&#65039;', name: 'Fully Loaded', desc: 'Build a facility to its maximum level.', rw: { rep: 2 }, f: function (s) {
      for (var k in s.fac) if (s.fac[k] >= D.FACILITY_MAX) return true; return false; } },
    { id: 'sponsor10', ic: '&#129309;', name: 'Sponsor Magnet', desc: 'Sign 10 sponsor deals.', rw: { m: 50 }, f: function (s) { return s.cr.sp >= 10; } },
    { id: 'traitDiva', ic: '&#128133;', name: 'Diva Wrangler', desc: 'Have a Diva in your driver seat.', hidden: true, f: function (s) {
      return s.drivers.some(function (d) { return RCM.Game.hasTrait(d, 'diva'); }); } },
    // Daily challenge (checked with ctx.type 'daily'; the stats come from RCM.Daily and live outside the career).
    { id: 'dcFirst', ic: '&#128197;', name: 'Daily Driver', desc: 'Reach the goal of a daily challenge.', rw: { m: 40 }, daily: true, f: function (s, c) {
      return !!(c && c.type === 'daily' && c.daily.total >= 1); } },
    { id: 'dcStreak', ic: '&#128293;', name: 'Weekly Habit', desc: 'Reach the daily challenge goal on 7 days in a row.', rw: { m: 90 }, daily: true, f: function (s, c) {
      return !!(c && c.type === 'daily' && c.daily.best >= 7); } },
    { id: 'dcGold', ic: '&#127941;', name: 'Golden Day', desc: 'Earn a gold medal in the daily challenge.', rw: { rep: 1 }, daily: true, f: function (s, c) {
      return !!(c && c.type === 'daily' && c.daily.gold >= 1); } },
    { id: 'millionaire', ic: '&#128181;', name: 'Millionaire', desc: 'Have $1,000,000 in the bank.', rw: { rep: 2 }, f: function (s) { return s.money >= 1000000; } }
  ];
  function achDef(id) { for (var i = 0; i < ACH.length; i++) if (ACH[i].id === id) return ACH[i]; return null; }

  function rewardOfAch(a) {
    var r = a.rw || {};
    return { money: r.m ? Math.round(econ() * r.m) : 0, rep: r.rep || 0 };
  }

  // The one central check. ctx.type: 'race' | 'season' | 'tt' | 'buy' | 'state'.
  // Returns the ids unlocked by this call.
  function check(ctx) {
    var s = S(); if (!s || !s.ach) return [];
    ctx = ctx || {};
    if (!s.cr) ensure();
    var got = [];
    ACH.forEach(function (a) {
      if (s.ach[a.id]) return;
      var ok = false;
      try { ok = !!a.f(s, ctx); } catch (e) { ok = false; }
      if (!ok) return;
      s.ach[a.id] = { y: s.year, n: s.seasonNo };
      got.push(a.id);
      if (ctx.silent) return;
      var rw = rewardOfAch(a);
      if (rw.money) s.money += rw.money;
      if (rw.rep) s.rep = U.clamp(s.rep + rw.rep, 0, 100);
      queue.push({ id: a.id, money: rw.money, rep: rw.rep });
      RCM.Game.news(t('Achievement unlocked: {0}', t(a.name)));
    });
    if (got.length) hallAch(got);
    return got;
  }
  function takeNew() { var q = queue; queue = []; return q; }
  // The daily challenge changed its stats ({ total, best, gold }). Works without a career: the
  // achievements then go to the hall of fame only. Returns the ids reached for the first time.
  function onDaily(stats) {
    var h = hall(), fresh = [], ctx = { type: 'daily', daily: stats };
    var ids = ACH.filter(function (a) { if (!a.daily) return false; try { return !!a.f(null, ctx); } catch (e) { return false; } }).map(function (a) { return a.id; });
    ids.forEach(function (id) { if (!h.ach[id]) fresh.push(id); });
    if (S() && S().ach) check(ctx);
    if (fresh.length) hallAch(fresh);
    return fresh;
  }

  // ---------- game hooks ----------
  function onRace(res, rs, report) {
    var s = S(); if (!s) return;
    ensure();
    var rows = res.filter(function (r) { return r.isPlayer; }).map(function (r) {
      var car = null;
      if (rs && rs.cars) rs.cars.forEach(function (c) { if (c.id === r.id) car = c; });
      return { rr: r, manual: !!(car && car.e && car.e.manual), sling: (car && car.slingHit) || 0, pp: (car && car.pitPerfect) || 0 };
    });
    rows.forEach(function (x) {
      if (won(x)) {
        var d = s.cr.dw[x.rr.id] || (s.cr.dw[x.rr.id] = { n: x.rr.name, w: 0 });
        d.w++; d.n = x.rr.name;
      }
      if (x.manual) s.cr.pp += x.pp;
    });
    var ev = s.calendar[s.raceIdx] || {};
    check({ type: 'race', res: res, rows: rows, report: report, weather: rs && rs.weather ? rs.weather.type : 'dry', sc: (rs && rs.scCount) || 0, special: ev.special || null });
  }
  function onSeasonEnd(sum) { check({ type: 'season', sum: sum, ss: seasonStats() }); }
  function onLegend(sum) { check({ type: 'season', legend: true, sum: sum, ss: seasonStats() }); }
  function onSponsor() { var s = S(); if (!s) return; ensure(); s.cr.sp++; check({ type: 'buy' }); }
  function onReach() { var s = S(); if (!s) return; ensure(); s.cr.reach[s.classIdx] = s.seasonNo; }

  // ---------- hall of fame (stored with the legacy data) ----------
  function normHall(h) {
    h = h && typeof h === 'object' ? h : {};
    if (!Array.isArray(h.careers)) h.careers = [];
    if (typeof h.races !== 'number') h.races = 0;
    if (!h.ach || typeof h.ach !== 'object') h.ach = {};
    if (!h.best || typeof h.best !== 'object') h.best = {};
    if (!h.climb || typeof h.climb !== 'object') h.climb = {};
    return h;
  }
  function hall() { return normHall(RCM.Game.loadLegacy().hall); }
  function writeHall(h) { var l = RCM.Game.loadLegacy(); l.hall = h; RCM.Game.saveLegacy(l); }
  function hallAch(ids) {
    var h = hall();
    ids.forEach(function (id) { h.ach[id] = 1; });
    writeHall(h);
  }
  // Add a finished career (a game state object) to the hall of fame.
  // how: 'legend' (state is still in its last season) or 'quit'.
  function recordCareer(st, how) {
    if (!st || !st.team || (st.seasonNo || 1) < 2) return null;
    var h = hall(), legend = how === 'legend';
    var titles = (st.stats && st.stats.titles) || 0, hi = st.classIdx || 0, i;
    (st.history || []).forEach(function (x) { if (x.classIdx > hi) hi = x.classIdx; });
    if (legend) titles++;
    var seasons = legend ? st.seasonNo : Math.max(1, st.seasonNo - 1);
    var bd = null, dw = (st.cr && st.cr.dw) || {};
    for (var id in dw) if (!bd || dw[id].w > bd.wins) bd = { name: dw[id].n, wins: dw[id].w };
    (st.drivers || []).forEach(function (d) { if (d && (!bd || d.wins > bd.wins)) bd = { name: d.name, wins: d.wins || 0 }; });
    var e = {
      id: st.created || Date.now(), team: st.team.name, seasons: seasons, cls: hi, titles: titles,
      wins: (st.stats && st.stats.wins) || 0, races: (st.stats && st.stats.races) || 0, legend: legend, best: bd, year: st.year,
      diff: st.diffLow || st.difficulty || 'normal'
    };
    var had = false;
    for (i = 0; i < h.careers.length; i++) if (h.careers[i].id === e.id) { h.careers[i] = e; had = true; }
    if (!had) { h.careers.push(e); h.races += e.races; }
    if (h.careers.length > 30) h.careers = h.careers.slice(-30);
    if (!h.best.wins || e.wins > h.best.wins.v) h.best.wins = { v: e.wins, team: e.team };
    if (!h.best.titles || e.titles > h.best.titles.v) h.best.titles = { v: e.titles, team: e.team };
    var reach = (st.cr && st.cr.reach) || {};
    for (var ci in reach) {
      var n = reach[ci], cur = h.climb[ci];
      if (typeof n === 'number' && (!cur || n < cur.s)) h.climb[ci] = { s: n, team: e.team };
    }
    // The finished career's unlocked achievements count towards the all-time total.
    for (var aid in (st.ach || {})) h.ach[aid] = 1;
    writeHall(h);
    return e;
  }
  function hallView() {
    var h = hall();
    return { careers: h.careers.slice().reverse(), races: h.races, best: h.best, climb: h.climb, achAll: Object.keys(h.ach).filter(achDef).length, total: ACH.length };
  }

  return {
    ACH: ACH, OBJ: OBJ, achDef: achDef, rewardOfAch: rewardOfAch,
    startSeason: startSeason, ensure: ensure, evaluate: evaluate, settle: settle, describe: describe, seasonStats: seasonStats,
    check: check, takeNew: takeNew, onDaily: onDaily, onRace: onRace, onSeasonEnd: onSeasonEnd, onLegend: onLegend, onSponsor: onSponsor, onReach: onReach,
    recordCareer: recordCareer, hallView: hallView, hall: hall, MISS_REP: MISS_REP
  };
})();
