// Daily challenge: one fixed race scenario per calendar day (local date), the
// same for everybody. Class, track, weather, special mode, grid slot, a preset
// car, two preset drivers and the goal all come from the date string. It does
// not touch a career (no season effects); only a small reward is paid into a
// running career. Results, streak, medals and a 30-day history live in the
// legacy store (legacy.daily), so they survive careers and travel with the
// backup code. Pure logic (no DOM) so a node script can simulate days.
RCM.Daily = (function () {
  var U = RCM.U, D = RCM.D;
  var t = function () { return RCM.t.apply(null, arguments); };
  var HIST_MAX = 30;
  var FIELD_BASE = 5;              // rival car level before the class edge
  var GRID = 12;                   // six teams of two cars
  var TEAMS = 6;
  var MEDALS = ['', 'BRONZE', 'SILVER', 'GOLD'];
  var MEDAL_ICON = ['', '&#129353;', '&#129352;', '&#129351;'];
  var REWARD_M = [0, 25, 40, 60];  // money in class economy units, by medal
  var REWARD_RP = [0, 0, 1, 2];    // research points, by medal

  // ---------- dates ----------
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function dateKey(d) { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function dayNum(key) { var p = String(key).split('-'); return Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 864e5); }
  function keyOfDay(n) { var d = new Date(n * 864e5); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  // Seconds until the local midnight that starts the next challenge.
  function secondsToNext(now) {
    now = now || new Date();
    var n = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    return Math.max(0, Math.round((n.getTime() - now.getTime()) / 1000));
  }

  // ---------- the scenario ----------
  // Goal kinds. P = start slot of your first car. pw = how much stronger than the
  // field average the preset car is (car levels), tuned so an AI-driven car
  // reaches the goal in a fair share of tries (see tools/dailygen.js).
  var KINDS = {
    win: { P: [5, 12], pw: [0.55, 0.2] },
    podium: { P: [6, 12], pw: [-0.2, 0.15] },
    top: { P: [8, 12], pw: [-0.8, 0.12] },
    gain: { P: [8, 12], pw: [-0.9, 0.15] },
    rival: { P: [6, 11], pw: [-1.6, 0.1] },
    fastest: { P: [5, 10], pw: [0.55, 0.15] },
    nopit: { P: [4, 9], pw: [-0.2, 0.1] }
  };
  // Car strength offset per class (levels): the early classes are harder to win with the same
  // gap to the field (more variance, no pit strategy), the last ones are easier. From simulations.
  var CLASS_PW = [1, 0.6, 0.7, 0.2, -0.2, -0.1, -0.1, 0, 0.2, 0.3, 0, 0.3, 0.2, -0.5, 0.1, -0.8, -0.6];
  var SPECIAL_POOL = ['elimination', 'endurance', 'allstar', 'night', 'rain'];
  var WEATHERS = ['dry', 'dry', 'wet', 'rain', 'drying'];
  var cache = {};
  var RIVAL_K = 2.5;
  var PLAYER_C1 = '#f2c94c', PLAYER_C2 = '#1b1b29';

  function aiEdge(ci) { return 0.2 + ci * 0.09; }
  function weatherChance(type) { return type === 'dry' ? 0 : type === 'rain' ? 40 : type === 'drying' ? 90 : 100; }

  function scenario(key) {
    if (cache[key]) return cache[key];
    var r = U.rng(U.hashStr('daily:' + key));
    var ci = r.int(0, D.CLASSES.length - 1), c = D.CLASSES[ci];
    var nTracks = RCM.Track.count(ci), track = r.int(0, nTracks - 1);
    // Special mode (about every third day) and weather.
    var special = r.chance(0.34) ? r.pick(SPECIAL_POOL.filter(function (x) { return x !== 'rain' || c.rules.weather; })) : null;
    var wType = 'dry';
    if (c.rules.weather) wType = r.pick(WEATHERS);
    if (special === 'rain') wType = 'wet';
    var wx = { type: wType };
    if (wType === 'rain') wx.at = Math.round(r.range(0.2, 0.5) * 100) / 100;
    if (wType === 'drying') wx.at = Math.round(r.range(0.3, 0.55) * 100) / 100;
    var night = special === 'night' || (c.rules.night && r.chance(0.5));
    // Goal.
    var pool = ['win', 'podium', 'top', 'gain', 'rival', 'fastest'];
    if (c.rules.pits && c.rules.tires && wType === 'dry') pool.push('nopit');
    if (special === 'elimination') pool = ['win', 'podium', 'top'];
    var kind = r.pick(pool), K = KINDS[kind];
    var P = r.int(K.P[0], K.P[1]), goal = { k: kind };
    if (kind === 'top') goal.n = r.int(4, 6);
    if (kind === 'gain') goal.n = r.int(4, Math.min(7, P - 3));
    if (kind === 'fastest') goal.n = r.int(5, 6);
    if (kind === 'rival') goal.gap = P >= 4 ? r.int(1, 2) : 1;     // rival starts this many slots ahead
    if (special === 'elimination' && kind === 'top') goal.n = r.int(3, 4);
    var sc = {
      key: key, classIdx: ci, track: track, weather: wx, night: !!night, special: special, grid: P, goal: goal, pw: 0,
      laps: c.laps * (special === 'endurance' ? 2 : 1), seconds: special === 'endurance' ? 105 : 60
    };
    // Car strength above the field average: by goal and grid slot, a bit more on a drying track,
    // and for "beat the rival" relative to the rival's own team.
    var fld = aiField(sc), pw = K.pw[0] + K.pw[1] * (P - 1) + CLASS_PW[ci] + (wType === 'drying' ? 0.5 : 0);
    if (kind === 'rival') pw += RIVAL_K * (fld.str[fld.grid[P - 1 - goal.gap].teamId] - 0.5);
    sc.pw0 = sc.pw = Math.round(pw * 100) / 100;
    var cal = calStored(key);
    if (cal != null) { sc.pw = cal; sc.cal = true; }
    sc.team = playerTeam(sc, U.rng(U.hashStr('dailyteam:' + key)), fld);
    cache[key] = sc;
    return sc;
  }

  // ---------- calibration by trial races ----------
  // The formula above gets the strength about right on average, but the field, the track and the
  // goal swing it from day to day. So the first time a day is opened, the preset car is tried a few
  // times with nobody giving orders (a pure spectator) and its strength is nudged until such a
  // spectator earns about 15 % gold, 35 % silver or better and 65 % bronze or better (mean medal
  // tier CAL_TARGET). Fixed trial seeds, so every device gets about the same result; the answer
  // is remembered per day in localStorage.
  var CAL_TARGET = 1.36, CAL_SEEDS = 5, CAL_EVALS = 3, CAL_STEP = 1.6;
  function calStored(key) {
    try { var o = JSON.parse(localStorage.getItem('rcm_dcal')) || {}; return typeof o[key] === 'number' ? o[key] : null; } catch (e) { return null; }
  }
  function calStore(key, pw) {
    try {
      var o = JSON.parse(localStorage.getItem('rcm_dcal')) || {};
      o[key] = pw;
      var ks = Object.keys(o).sort(); while (ks.length > 8) delete o[ks.shift()];
      localStorage.setItem('rcm_dcal', JSON.stringify(o));
    } catch (e) { /* ignore */ }
  }
  function applyPw(sc, pw) {
    sc.pw = Math.round(pw * 100) / 100;
    sc.team = playerTeam(sc, U.rng(U.hashStr('dailyteam:' + sc.key)), aiField(sc));
  }
  function trialTier(sc, n) {
    var cr = createRace(sc, { attempt: 9000 + n }), race = cr.race, steps = 0;
    while (!race.done && steps++ < 60 * 400) race.step(1 / 60);
    return evaluate(sc, race.results()).tier;
  }
  // A calibrator advances one trial race per step(); step() returns true when finished.
  function calibrator(sc) {
    var evals = [], cur = sc.pw0, acc = 0, n = 0, done = false;
    function fit() {
      // Straight line through the evaluations (slope clamped), solved for the target tier.
      var m = evals.length, sx = 0, sy = 0, sxx = 0, sxy = 0;
      evals.forEach(function (e) { sx += e.pw; sy += e.f; sxx += e.pw * e.pw; sxy += e.pw * e.f; });
      var den = m * sxx - sx * sx, slope = den > 1e-6 ? (m * sxy - sx * sy) / den : 0.8;
      slope = U.clamp(slope, 0.35, 2.5);
      var mx = sx / m, my = sy / m;
      return mx + (CAL_TARGET - my) / slope;
    }
    return {
      step: function () {
        if (done) return true;
        acc += trialTier(sc, n++);
        if (n % CAL_SEEDS) return false;
        evals.push({ pw: cur, f: acc / CAL_SEEDS }); acc = 0; n = 0;
        var want = fit();
        if (evals.length >= CAL_EVALS) {
          done = true; var pw = U.clamp(want, sc.pw0 - 2.5, sc.pw0 + 2.5);
          applyPw(sc, pw); sc.cal = true; calStore(sc.key, sc.pw);
          return true;
        }
        cur = U.clamp(want, cur - CAL_STEP, cur + CAL_STEP);
        applyPw(sc, cur);
        return false;
      }
    };
  }
  function isCalibrated(sc) { return !!sc.cal; }
  // Blocking version (tools, tests).
  function calibrateSync(sc) { if (sc.cal) return sc; var c = calibrator(sc); while (!c.step()); return sc; }
  // Chunked version for the UI: one trial race per timer tick.
  function calibrateAsync(sc, done) {
    if (sc.cal) { done(); return; }
    var c = calibrator(sc);
    (function tick() { var fin; try { fin = c.step(); } catch (e) { fin = true; sc.cal = true; } if (fin) done(); else setTimeout(tick, 0); })();
  }

  // ---------- teams, drivers ----------
  function pickTraits(r, goal, wType, special, strong) {
    var want = [];
    if (wType !== 'dry') want.push('rain');
    if (special === 'night') want.push('night');
    if (goal.k === 'nopit') want.push('tyres');
    if (goal.k === 'gain') want.push('braker', 'rocket');
    if (goal.k === 'fastest') want.push('quali');
    if (goal.k === 'win' || goal.k === 'rival') want.push('cool');
    var first = want.length && r.chance(0.75) ? r.pick(want) : r.pick(D.TRAITS.filter(function (x) { return !x.neg; })).id;
    var out = [first], def = traitDef(first);
    if (r.chance(strong ? 0.35 : 0.5)) {
      var ok = D.TRAITS.filter(function (x) { return x.id !== first && (def.no || []).indexOf(x.id) < 0 && (x.no || []).indexOf(first) < 0 && (strong ? !x.neg : true); });
      var pk = r.pick(ok);
      if (pk) out.push(pk.id);
    }
    return out;
  }
  function traitDef(id) { return D.TRAITS.filter(function (x) { return x.id === id; })[0] || null; }

  function mkDriver(r, id, tier, bias, spread) {
    var first = r.pick(D.FIRST), last = r.pick(D.LAST);
    var base = tier + bias + r.gauss() * spread;
    function stat(b) { return Math.round(U.clamp(b + r.gauss() * 7, 8, 99)); }
    return { id: id, name: first.charAt(0) + '. ' + last, last: last, pace: stat(base), consistency: stat(base), racecraft: stat(base), tyres: stat(base), helmet: U.hsl(r.int(0, 359), 70, 55), traits: [] };
  }

  // The player team of the scenario: preset car and two drivers (stored in the scenario).
  function playerTeam(sc, r, fld) {
    var c = D.CLASSES[sc.classIdx], pw = sc.pw;
    var level = FIELD_BASE + aiEdge(sc.classIdx);
    // The strength bonus becomes whole car levels on engine, chassis and aero.
    var pts = Math.round(pw * 3), car = { engine: Math.round(level), chassis: Math.round(level), aero: Math.round(level), reliability: Math.round(level + 1) };
    var order = ['engine', 'chassis', 'aero'], o = r.int(0, 2);
    for (var i = 0; i < Math.abs(pts); i++) car[order[(o + i) % 3]] += pts > 0 ? 1 : -1;
    for (var k in car) car[k] = U.clamp(car[k], 0, 10);
    var a = mkDriver(r, 'dcA', c.tier, pw * 1.5, 2), b = mkDriver(r, 'dcB', c.tier, pw * 1.5 - 4, 2);
    var taken = {}; fld.grid.forEach(function (e) { taken[e.last] = 1; });
    while (taken[a.last]) a.last = r.pick(D.LAST);
    taken[a.last] = 1;
    while (taken[b.last]) b.last = r.pick(D.LAST);
    a.name = a.name.charAt(0) + '. ' + a.last; b.name = b.name.charAt(0) + '. ' + b.last;
    a.traits = pickTraits(r, sc.goal, sc.weather.type, sc.special, true);
    b.traits = pickTraits(r, { k: 'x' }, 'dry', null, false);
    return { name: 'Daily Racing', c1: PLAYER_C1, c2: PLAYER_C2, car: car, drivers: [a, b] };
  }

  // ---------- the race ----------
  // The five rival teams (ten cars) of a day, in their natural starting order. Independent of
  // your preset team, so the same on every try; also used to size your car against the rival.
  var fieldCache = {};
  function aiField(sc) {
    if (fieldCache[sc.key]) return fieldCache[sc.key];
    var c = D.CLASSES[sc.classIdx], track = RCM.Track.get(sc.classIdx, sc.track);
    var r = U.rng(U.hashStr('dailyfield:' + sc.key));
    var wet = sc.weather.type === 'wet' || sc.weather.type === 'drying';
    var ideal = RCM.Game.setupIdeal(track, { weather: { chance: weatherChance(sc.weather.type) } });
    var ai = [], str = {};
    var strengths = [0.95, 0.8, 0.65, 0.5, 0.35].map(function (s) { return U.clamp(s + r.range(-0.08, 0.08), 0.1, 1); });
    var colors = D.TEAM_COLORS.filter(function (x) { return x !== PLAYER_C1; }).slice();
    r.shuffle(colors);
    var used = {}, lastNames = {}, parts = D.TEAM_PARTS[RCM.Game.era(sc.classIdx)];
    var level = FIELD_BASE + aiEdge(sc.classIdx);
    strengths.forEach(function (s, i) {
      var name = '';
      for (var n = 0; n < 30; n++) { name = r.pick(parts.a) + ' ' + r.pick(parts.b); if (!used[name]) break; }
      used[name] = 1; str['ai' + i] = s;
      var car = {};
      D.PARTS.forEach(function (p) { car[p.id] = U.clamp(Math.round(level + 3 * (s - 0.5) + r.range(-0.6, 0.6)), 0, 10); });
      var err = (1 - s) * 22 + 4;
      for (var k = 0; k < 2; k++) {
        var d = mkDriver(r, 'dcR' + i + k, c.tier, (s - 0.5) * RCM.Game.AI_DRIVER_SPREAD, 4);
        for (var q = 0; q < 20 && lastNames[d.last]; q++) d.last = r.pick(D.LAST);
        lastNames[d.last] = 1; d.name = d.name.charAt(0) + '. ' + d.last;
        var dr = { pace: d.pace, consistency: d.consistency, racecraft: d.racecraft, tyres: d.tyres };
        if (sc.special === 'allstar') dr = { pace: dr.pace + 7, consistency: dr.consistency + 6, racecraft: dr.racecraft + 7, tyres: dr.tyres + 5 };
        ai.push({
          id: d.id, name: d.name, last: d.last, teamId: 'ai' + i, teamName: name, color: colors[i], color2: U.shade(colors[i], -60), helmet: d.helmet,
          isPlayer: false, driver: dr, car: car, spec: null, teamSlot: i + 1, carNo: k, traits: [], nemesis: false, ideal: ideal,
          setup: { w: U.clamp(Math.round(ideal.w + r.range(-err, err)), 0, 100), g: U.clamp(Math.round(ideal.g + r.range(-err, err)), 0, 100), u: U.clamp(Math.round(ideal.u + r.range(-err, err)), 0, 100) },
          crew: Math.round(3 + s * 6), pitFac: 1 + Math.round(s * 3), ai: r.range(0, 1), tyre: wet ? 'W' : r.pick(['M', 'M', 'H', 'S', 'M', 'S'])
        });
      }
    });
    var grid = RCM.Sim.gridOrder(ai, track, sc.classIdx, U.hashStr('dailygrid:' + sc.key));   // same grid on every try
    return (fieldCache[sc.key] = { grid: JSON.parse(JSON.stringify(grid)), str: str });
  }

  // Entries in grid order: the rivals take their natural order, your first car
  // is placed on its start slot, the second one right behind.
  function buildEntries(sc, attempt) {
    var c = D.CLASSES[sc.classIdx], track = RCM.Track.get(sc.classIdx, sc.track);
    var wet = sc.weather.type === 'wet' || sc.weather.type === 'drying';
    var ideal = RCM.Game.setupIdeal(track, { weather: { chance: weatherChance(sc.weather.type) } });
    var tp = sc.team;
    var grid = JSON.parse(JSON.stringify(aiField(sc).grid));
    var seed = U.hashStr('dailyrace:' + sc.key + ':' + (attempt || 0));
    var nopit = sc.goal.k === 'nopit';
    var cc = { laps: sc.laps, rules: c.rules };
    var mine = tp.drivers.map(function (d, k) {
      var e = {
        id: d.id, name: d.name, teamId: 'player', teamName: t(tp.name), color: tp.c1, color2: tp.c2, helmet: d.helmet, isPlayer: true,
        driver: { pace: d.pace, consistency: d.consistency, racecraft: d.racecraft, tyres: d.tyres }, car: tp.car, spec: null, teamSlot: 0, carNo: k,
        traits: d.traits.slice(), nemesis: false, ideal: ideal, tyre: wet ? 'W' : 'M',
        crew: 4, pitFac: 3, crewRel: 1 - 4 * 0.035, autoPit: !nopit, qmode: 'safe', plan: null
      };
      e.setup = RCM.Sim.normSetup({ w: U.clamp(Math.round(ideal.w + (k ? 4 : -2)), 0, 100), g: ideal.g, u: ideal.u });
      e.plan = RCM.Game.makePlan(nopit ? { stops: 0 } : {}, cc);
      return e;
    });
    var P = sc.grid, out = [], slotB = P < GRID ? P + 1 : P - 1;
    for (var slot = 1; slot <= GRID; slot++) out.push(slot === P ? mine[0] : slot === slotB ? mine[1] : grid.shift());
    // The rival of a "beat the rival" goal starts a slot or two ahead of your first car.
    if (sc.goal.k === 'rival') {
      var ri = out.indexOf(mine[0]) - sc.goal.gap;
      if (ri < 0 || out[ri].isPlayer) ri = out.indexOf(mine[0]) + 1;
      if (out[ri].isPlayer) ri = out.indexOf(mine[0]) - 1;
      out[ri].nemesis = true; out[ri].rival = true; sc._rivalId = out[ri].id;
    }
    return { entries: out, track: track, seed: seed };
  }

  function rivalOf(sc, entries) {
    for (var i = 0; i < entries.length; i++) if (entries[i].rival) return entries[i];
    return null;
  }

  // The named rival of a "beat the rival" goal: { name, team, slot } or null.
  function rivalInfo(sc) {
    if (sc.goal.k !== 'rival') return null;
    var b = buildEntries(sc, 0), e = rivalOf(sc, b.entries);
    return e ? { name: e.name, team: e.teamName, slot: b.entries.indexOf(e) + 1 } : null;
  }

  // opts: { drive: bool (take the wheel of your first car), attempt: n }
  function createRace(sc, opts) {
    opts = opts || {};
    var b = buildEntries(sc, opts.attempt);
    var race = RCM.Sim.create({
      classIdx: sc.classIdx, track: b.track, laps: sc.laps, raceSeconds: sc.seconds, elimination: sc.special === 'elimination',
      entries: b.entries, seed: b.seed, weather: sc.weather, night: !!sc.night
    });
    var driveId = null;
    if (opts.drive) { driveId = sc.team.drivers[0].id; race.cars.forEach(function (c) { if (c.id === driveId) c.e.manual = true; }); }
    return { race: race, driveId: driveId, rival: rivalOf(sc, b.entries), seed: b.seed, chance: weatherChance(sc.weather.type) };
  }

  // ---------- goals and medals ----------
  var DF = function () { return RCM.Sim.DISPLAY_FACTOR; };
  function classified(x) { return !x.dnf || x.dnf === 'Eliminated'; }
  // How the finished race went for the goal. tier 0 = missed, 1..3 = bronze..gold.
  // prog ranks tries of the same tier (higher is better).
  function evaluate(sc, res) {
    var me = null, rival = null;
    res.forEach(function (x) { if (x.id === 'dcA') me = x; if (sc._rivalId && x.id === sc._rivalId) rival = x; });
    var g = sc.goal, pos = me && classified(me) ? me.pos : 99, grid = me ? me.grid : sc.grid;
    var out = { ok: false, tier: 0, prog: 0, pos: pos, grid: grid, gain: pos < 99 ? grid - pos : 0, fastest: !!(me && me.fastest), pits: me ? me.pits : 0, margin: 0, rivalPos: null, rivalName: rival ? rival.name : null };
    if (!me || pos === 99) { out.prog = -100; return out; }
    var better, n;
    if (g.k === 'win') {
      var second = res.filter(function (x) { return x.pos === 2; })[0];
      var m = pos === 1 && second && second.gap != null ? second.gap * DF() : (pos === 1 ? 99 : 0);
      out.margin = m;
      out.ok = pos === 1;
      out.tier = !out.ok ? 0 : m >= 6 ? 3 : m >= 2 ? 2 : 1;
      out.prog = out.ok ? 100 + m : -(pos - 1) * 10;
    } else if (g.k === 'podium' || g.k === 'top' || g.k === 'nopit' || g.k === 'fastest') {
      n = g.k === 'podium' || g.k === 'nopit' ? 3 : g.n;
      out.ok = pos <= n && (g.k !== 'nopit' || me.pits === 0) && (g.k !== 'fastest' || !!me.fastest);
      better = n - pos;
      out.tier = !out.ok ? 0 : better >= n - 1 ? 3 : better >= Math.ceil((n - 1) / 2) ? 2 : 1;
      out.prog = out.ok ? 100 + better : -pos - (g.k === 'nopit' && me.pits ? 20 : 0) - (g.k === 'fastest' && !me.fastest ? 20 : 0);
    } else if (g.k === 'gain') {
      var cap = grid - 1, need = Math.min(g.n, cap), top = Math.min(g.n + 3, cap), mid = Math.min(g.n + 1, cap);
      out.ok = out.gain >= need;
      out.tier = !out.ok ? 0 : out.gain >= top ? 3 : out.gain >= mid ? 2 : 1;
      out.prog = out.gain;
    } else if (g.k === 'rival') {
      var rp = rival ? (classified(rival) ? rival.pos : 99) : 99;
      out.rivalPos = rp;
      var ahead = Math.min(rp - pos, 6);
      out.ok = pos < rp;
      out.tier = !out.ok ? 0 : ahead >= 4 ? 3 : ahead >= 2 ? 2 : 1;
      out.prog = ahead;
    }
    return out;
  }

  // A short sentence about the result.
  function detail(sc, ev) {
    if (ev.pos >= 99) return t('Retired. No finish.');
    var g = sc.goal.k, s = t('Finished P{0} (started P{1}).', ev.pos, ev.grid);
    if (g === 'win' && ev.ok && ev.margin < 90) s += ' ' + t('Won by {0}s.', ev.margin.toFixed(1));
    else if (g === 'gain') s += ' ' + (ev.gain >= 0 ? t('Gained {0} places.', ev.gain) : t('Lost {0} places.', -ev.gain));
    else if (g === 'rival') s += ' ' + (ev.rivalPos >= 99 ? t('{0} did not finish.', ev.rivalName || t('The rival')) : t('{0} finished P{1}.', ev.rivalName || t('The rival'), ev.rivalPos));
    else if (g === 'fastest') s += ' ' + (ev.fastest ? t('Fastest lap: yours!') : t('Not the fastest lap.'));
    else if (g === 'nopit') s += ' ' + (ev.pits ? t('You pitted {0} times.', ev.pits) : t('No pit stop.'));
    return s;
  }

  // ---------- text ----------
  // One sentence: the goal, then the conditions, then where.
  function goalText(sc) {
    var g = sc.goal, c = D.CLASSES[sc.classIdx], trk = RCM.Track.get(sc.classIdx, sc.track);
    var s;
    switch (g.k) {
      case 'win': s = t('Win from P{0}', sc.grid); break;
      case 'podium': s = t('Finish on the podium from P{0}', sc.grid); break;
      case 'top': s = t('Finish in the top {0} from P{1}', g.n, sc.grid); break;
      case 'gain': s = t('Gain {0} places from P{1}', g.n, sc.grid); break;
      case 'rival': s = t('Finish ahead of your rival from P{0}', sc.grid); break;
      case 'fastest': s = t('Set the fastest lap and finish in the top {0} from P{1}', g.n, sc.grid); break;
      default: s = t('Finish on the podium without a pit stop, from P{0}', sc.grid);
    }
    var w = sc.weather.type;
    if (sc.special === 'rain' || w === 'wet') s += ' ' + t('in the rain');
    else if (w === 'rain') s += ' ' + t('when the rain comes');
    else if (w === 'drying') s += ' ' + t('on a drying track');
    if (sc.special === 'elimination') s += ' ' + t('in an elimination race');
    else if (sc.special === 'endurance') s += ' ' + t('in a double-length race');
    else if (sc.special === 'allstar') s += ' ' + t('against the rival stars');
    else if (sc.special === 'night' && w === 'dry') s += ' ' + t('at night');
    return s + t(' at {0} ({1}).', trk.name, c.name);
  }
  function medalName(tier) { return tier ? t(MEDALS[tier]) : ''; }
  // What the three medals need.
  function medalRules(sc) {
    var g = sc.goal, cap = sc.grid - 1;
    switch (g.k) {
      case 'win': return [t('Win'), t('Win by 2 s or more'), t('Win by 6 s or more')];
      case 'gain': return [t('{0} places', Math.min(g.n, cap)), t('{0} places', Math.min(g.n + 1, cap)), t('{0} places', Math.min(g.n + 3, cap))];
      case 'rival': return [t('Ahead of the rival'), t('2 places ahead'), t('4 places ahead')];
      default:
        var n = g.k === 'podium' || g.k === 'nopit' ? 3 : g.n;
        return [t('Finish P{0}', n), t('Finish P{0}', n - Math.ceil((n - 1) / 2)), t('Finish P1')];
    }
  }

  // ---------- stored progress (legacy store) ----------
  function normDaily(d) {
    d = d && typeof d === 'object' ? d : {};
    if (!Array.isArray(d.hist)) d.hist = [];
    d.hist = d.hist.filter(function (h) { return h && typeof h.k === 'string'; }).slice(-HIST_MAX);
    if (typeof d.streak !== 'number') d.streak = 0;
    if (typeof d.best !== 'number') d.best = 0;
    if (typeof d.total !== 'number') d.total = 0;
    if (typeof d.lastOk !== 'string') d.lastOk = '';
    if (typeof d.claimed !== 'string') d.claimed = '';
    if (!d.medals || typeof d.medals !== 'object') d.medals = {};
    [1, 2, 3].forEach(function (k) { if (typeof d.medals[k] !== 'number') d.medals[k] = 0; });
    return d;
  }
  function load() { return normDaily(RCM.Game.loadLegacy().daily); }
  function store(d) { var l = RCM.Game.loadLegacy(); l.daily = d; RCM.Game.saveLegacy(l); }
  function entryOf(d, key) { for (var i = 0; i < d.hist.length; i++) if (d.hist[i].k === key) return d.hist[i]; return null; }
  // The running streak as of "today": broken when the last success is older than yesterday.
  function liveStreak(d, key) {
    if (!d.lastOk) return 0;
    var gap = dayNum(key) - dayNum(d.lastOk);
    return gap <= 1 && gap >= 0 ? d.streak : 0;
  }

  function status(key) {
    key = key || dateKey();
    var d = load(), e = entryOf(d, key);
    return {
      key: key, entry: e, ok: !!(e && e.ok), tier: e ? e.tier || 0 : 0, tries: e ? e.tries || 0 : 0,
      streak: liveStreak(d, key), bestStreak: d.best, total: d.total, medals: d.medals,
      medalCount: d.medals[1] + d.medals[2] + d.medals[3], hist: d.hist, claimed: d.claimed === key, canClaim: !!(e && e.ok) && d.claimed !== key
    };
  }
  function today() { var key = dateKey(); return { key: key, sc: scenario(key), st: status(key) }; }

  // A finished try: keep the best result of the day, update streak and medals.
  // Returns { ev, first, better, streak, ach }.
  function record(sc, ev) {
    var d = load(), key = sc.key, e = entryOf(d, key), first = false, better = false;
    if (!e) {
      e = { k: key, ok: false, tier: 0, prog: -1000, pos: 99, grid: sc.grid, tries: 0 };
      d.hist.push(e);
      d.hist.sort(function (a, b) { return dayNum(a.k) - dayNum(b.k); });
      if (d.hist.length > HIST_MAX) d.hist = d.hist.slice(-HIST_MAX);
      e = entryOf(d, key);
    }
    e.tries++;
    if (ev.tier > e.tier || (ev.tier === e.tier && ev.prog > e.prog)) {
      better = true;
      if (e.tier) d.medals[e.tier]--;
      if (ev.tier) d.medals[ev.tier]++;
      if (ev.ok && !e.ok) first = true;
      e.ok = ev.ok; e.tier = ev.tier; e.prog = Math.round(ev.prog * 100) / 100; e.pos = ev.pos; e.grid = ev.grid;
    }
    if (first) {
      d.total++;
      var gap = d.lastOk ? dayNum(key) - dayNum(d.lastOk) : 99;
      d.streak = gap === 1 ? d.streak + 1 : gap === 0 ? d.streak : 1;
      if (gap >= 0) d.lastOk = key;
      if (d.streak > d.best) d.best = d.streak;
    }
    store(d);
    var ach = RCM.Goals ? RCM.Goals.onDaily({ total: d.total, best: d.best, gold: d.medals[3] }) : [];
    return { ev: ev, first: first, better: better, streak: liveStreak(d, key), ach: ach, tier: e.tier };
  }

  // Small reward into the running career, once per day (the first goal met).
  // Returns { money, rp, tier } or null.
  function claim(key) {
    key = key || dateKey();
    var S = RCM.Game.state, d = load(), e = entryOf(d, key);
    if (!S || !e || !e.ok || d.claimed === key) return null;
    var tier = e.tier || 1, money = Math.round(RCM.Game.econ() * REWARD_M[tier]), rp = REWARD_RP[tier];
    S.money += money;
    if (rp && S.rd) S.rd.rp = Math.round((S.rd.rp + rp) * 10) / 10;
    d.claimed = key; store(d);
    RCM.Game.news(t('Daily challenge reward: {0}{1}.', U.money(money), rp ? ' + ' + t('{0} research points', rp) : ''));
    RCM.Game.save();
    return { money: money, rp: rp, tier: tier };
  }
  function rewardPreview(tier) {
    var S = RCM.Game.state;
    return { money: S ? Math.round(RCM.Game.econ() * REWARD_M[tier]) : 0, rp: REWARD_RP[tier] };
  }

  // Finish a race: evaluate, record, pay out. race = the sim state.
  function finish(sc, race) {
    var res = race.results();
    var ev = evaluate(sc, res);
    var rec = record(sc, ev);
    var reward = rec.first && RCM.Game.state ? claim(sc.key) : null;
    return { res: res, ev: ev, rec: rec, reward: reward, text: detail(sc, ev) };
  }

  return {
    dateKey: dateKey, dayNum: dayNum, keyOfDay: keyOfDay, secondsToNext: secondsToNext, scenario: scenario, calibrateSync: calibrateSync, calibrateAsync: calibrateAsync, isCalibrated: isCalibrated, today: today, status: status,
    createRace: createRace, rivalInfo: rivalInfo, buildEntries: buildEntries, evaluate: evaluate, detail: detail, goalText: goalText, medalRules: medalRules,
    medalName: medalName, record: record, claim: claim, finish: finish, rewardPreview: rewardPreview, load: load,
    MEDAL_ICON: MEDAL_ICON, KINDS: KINDS, HIST_MAX: HIST_MAX
  };
})();
