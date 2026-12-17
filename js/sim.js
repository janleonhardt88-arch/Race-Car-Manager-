// Race simulation. Pure logic (no DOM) so it can be unit-tested in node and
// fast-forwarded instantly. Cars drive along the track centre line by
// distance; lateral offset is used for racing lines, overtakes and pit lane.
RCM.Sim = (function () {
  var U = RCM.U, D = RCM.D;

  var A_LAT = 0.004;       // lateral grip constant (normalised)
  var CAR_GAP = 13;         // following distance in world units
  var DISPLAY_FACTOR = 6.2; // sim seconds -> displayed lap-time seconds
  var LANE_W = 0.5;          // lateral separation at which cars no longer block each other
  function lapping2(a, b) { return a.lap > b.lap; }
  var START_T = 4;          // seconds of start scramble (cars hold grid lanes)
  var DRAFT_RANGE = CAR_GAP * 5; // slipstream reach behind a car
  var OVER_T = 2.6;         // length of a committed overtake attempt
  var TURBO_CHARGES = 3, TURBO_T = 2.5; // classes without BOOST/ATTACK get 3 short turbos per race
  var FUEL_FULL = 1.2, FUEL_LIGHT = 0.65, FUEL_K = 0.03;  // tank in race distances; pace gain per unit burnt
  var FUEL_BURN = [0.82, 1, 1.15];                        // per mode SAVE/NORM/PUSH
  var PIT_STOP_T = 1.2, PIT_LANE_V = 0.55; // stationary time scale and pit-lane speed limit (x K)
  // Pit stop timing game (driven car only): a marker sweeps once across a bar
  // in PIT_SWEEP sim seconds after the car stops; a tap in the green zone is a
  // quicker stop, in the yellow zone a normal one, anywhere else a slower one.
  var PIT_GAME = { sweep: 1.0, g0: 0.56, g1: 0.72, y0: 0.44, y1: 0.84, fast: 0.4, slow: 0.6 };
  // Track features (track.features): jumps and the rough shortcut.
  //  JUMP: air time (sim s) = t0 + tv * speed share; a clean take-off lands with
  //        a tiny speed gain, a messy one wobbles and loses a moment.
  //  SC:   speed cap on the rough surface (share of top speed), mistake rate
  //        multiplier, AI appetite (base chance per pass, + traits/situation).
  var JUMP = { t0: 0.18, tv: 0.26, minV: 0.35, gain: 1.006, slow: 0.3 };
  var SC = { t: 0.96, mist: 3, ai: 0.035, hot: 0.08, crash: 0.04, late: 0.08, manLat: 0.45 };
  // Driven car (e.manual) at the grip limit. Speed is compared with the corner
  // speed here (car.vLim); the ratio is car.limR.
  //  trac: on the throttle the car cannot power past this share of vLim
  //        (no creeping over the limit in a long corner).
  //  sq:   from here the tyres squeal (marks, sound), no push yet.
  //  us:   from here the car understeers: pushed wide at p0 + p1 * over
  //        (lat units per s, over = limR - us) and scrubs speed. Small overs
  //        are easy to catch (steering does 2.2/s); from about +0.25 it wins.
  //  rec/recK: after a slide the car keeps scrubbing (recK per s) until it is
  //        back under rec x vLim, and does not accelerate meanwhile.
  //  lead/leadY: reaction lead (s) of the brake cue (red) and its early stage (yellow).
  //  tagT: how long one reason tag stays before another may replace it.
  //  brk:  brake strength of the driven car (share of the AI brake).
  var MAN = { brk: 0.6, trac: 0.985, sq: 1.0, us: 1.03, p0: 0.15, p1: 8, scrub0: 0.12, scrub: 3.2, rec: 0.93, recK: 0.8, lead: 0.5, leadY: 1.1, tagT: 1.5 };

  var LINES = {
    overtake: ['{a} dives past {b}!', '{a} makes it stick on {b}.', 'Lovely move by {a} on {b}.', '{a} sends it! {b} is demoted.',
      '{a} goes around the outside of {b}. Brave!', '{b} left the door open and {a} said thank you.'],
    mistake: ['{a} runs wide.', '{a} has a moment!', '{a} locks up into the corner.', '{a} takes a scenic detour.', '{a} clips the kerb and wobbles.'],
    spin: ['{a} SPINS! Round and round...', '{a} does a 360. Style points: 10. Lap time: not so much.', '{a} is facing the wrong way!'],
    crash: ['BIG CRASH for {a}! Out of the race.', '{a} is in the wall. The wall won.', '{a} has binned it. That\'s the end of that.',
      '{a} goes off and stays off. Race over.'],
    bikeCrash: ['{a} HIGHSIDES! Rider OK, bike less so.', '{a} lowsides into the gravel. Out!', '{a} and the bike part ways. DNF.'],
    failure: ['Smoke from {a}! Engine failure.', '{a} grinds to a halt. Mechanical problem.', 'Oh no, {a}\'s car has given up on life.',
      '{a} pulls over. Something went bang.'],
    powerLoss: ['{a} reports a loss of power.', '{a} is limping. Something is not right.', 'Gearbox trouble for {a}.'],
    pit: ['{a} pits for {t} tyres.', '{a} dives into the pit lane. {t} tyres going on.'],
    pitFast: ['Rapid stop for {a}! {s}s.', 'Lightning crew work for {a}: {s}s.'],
    pitSlow: ['Slow stop for {a}! Wheel nut drama. {s}s.', 'The crew fumbles {a}\'s stop. {s}s.'],
    recharge: ['{a} flies through the recharge lane.'],
    sc: ['SAFETY CAR deployed. Field bunches up.', 'Safety car is out. Time for a cup of tea.'],
    drone: ['RECOVERY DRONES deployed. Speed limit in force.', 'Drones are clearing the debris. Hold position!'],
    scEnd: ['Safety car is in. GREEN GREEN GREEN!', 'Racing resumes!'],
    rain: ['It\'s starting to rain! Who will gamble on wets?', 'Rain is falling. The track is getting slippery.'],
    dry: ['The track is drying out! Slicks will be faster soon.', 'Sun is out. Dry line appearing.'],
    turbo: ['{a} hits the TURBO!', '{a} mashes the turbo button!', 'Turbo on for {a}! Hold on tight!'],
    flare: ['SOLAR FLARE! Shields and boosters scrambled!', 'A solar flare hits the field! Systems flicker!'],
    lastLap: ['LAST LAP!', 'White flag! One lap to go!'],
    contact: ['Contact between {a} and {b}!', '{a} and {b} trade paint!', 'Rubbing is racing! {a} bumps {b}.'],
    shieldDown: ['{a}\'s shield collapses! Craft destroyed!', '{a} has exploded. Do not worry, the pilot is fine. Probably.'],
    battery: ['{a} has run out of battery!', '{a}\'s battery is flat. Coasting...'],
    fuel: ['{a} is out of fuel!', '{a} coughs and splutters. Tank empty!'],
    swap: ['Team orders! {a} lets {b} through.', '{a} waves teammate {b} past.'],
    fastest: ['Fastest lap for {a}!', 'Purple sector! Fastest lap: {a}.'],
    elim: ['{a} is ELIMINATED!', 'Last place at the line: {a} is out!', 'The axe falls on {a}.'],
    win: ['{a} WINS!', 'Chequered flag! {a} takes victory!'],
    // Duels with the nemesis team ({t} = their team name).
    nemPass: ['{a} passes {b}! Take THAT, {t}!', '{a} breezes past {b}. The {t} pit wall is fuming.', 'Sweet revenge: {a} gets one over on {b} of {t}!',
      '{a} overtakes {b}. Somewhere a {t} engineer throws a headset.'],
    nemLost: ['Arch-rival {a} of {t} barges past {b} and waves. Cheeky!', 'Ouch! {a} gets by {b}. {t} will never let us forget this.',
      '{a} passes {b}. The {t} garage is laughing.'],
    nemContact: ['{a} and {b} bang wheels. This rivalry is getting personal!', 'Contact between the rivals {a} and {b}! The paddock gasps.']
  };

  // Driver traits (RCM.D.TRAITS) as a lookup map for the sim.
  // Damage carried over from the last race (player cars, e.dmg 0..1): full
  // damage costs this much top speed / grip / acceleration and raises the
  // breakdown rate by fail x (1 + fail * dmg).
  var DMG = { top: 0.035, grip: 0.03, acc: 0.04, fail: 1.5 };
  function traitMap(list) {
    var m = {};
    (list || []).forEach(function (id) { m[id] = 1; });
    return m;
  }
  // Small, fixed trait effects (see RCM.D.TRAITS for the wording).
  var TR = {
    rainGrip: 0.03, rainMist: 0.4,        // grip x(1+0.03*wetness), mistakes x(1-0.4*wetness)
    hotP: 0.05, hotAdv: 1.1, hotMist: 1.2, hotContact: 1.5,
    tyreWear: 0.92, brakeP: 0.07, brakeBrk: 1.02,
    rocketT: 0.05, rocketMul: 0.05, quali: 0.02,
    coolLast: 0.6, coolPress: 0.5, smoothNoise: 0.75, smoothP: 0.03,
    crashP: 1.8, crashMist: 1.1, nightGrip: 1.015, nightMist: 0.7,
    teamLet: 0.88, divaLet: 0.97
  };

  function line(r, key, a, b, extra) {
    var set = (RCM.I18N && RCM.I18N.lines()) || LINES;
    var s = r.pick(set[key]);
    s = s.replace('{a}', a || '').replace('{b}', b || '');
    if (extra) for (var k in extra) s = s.replace('{' + k + '}', extra[k]);
    return s;
  }

  // Setup: three dimensions 0..100 (w = wings/downforce, g = gearing, u =
  // suspension). Old entries may carry a single number (= wings).
  var SETUP_WT = { w: 0.5, g: 0.3, u: 0.2 };
  function normSetup(s) {
    if (s == null) return { w: 50, g: 50, u: 50 };
    if (typeof s === 'number') return { w: s, g: 50, u: 50 };
    return { w: s.w == null ? 50 : s.w, g: s.g == null ? 50 : s.g, u: s.u == null ? 50 : s.u };
  }
  function idealOf(e, track) { return e.ideal || track.ideal || { w: track.idealSetup, g: 50, u: 50 }; }
  // Signed mismatch per dimension (value - ideal), in setup points.
  function setupDev(e, track) {
    var s = normSetup(e.setup), id = idealOf(e, track);
    return { w: s.w - id.w, g: s.g - id.g, u: s.u - id.u };
  }

  // Research specialisation (RCM.D.RESEARCH): e.spec maps branch id -> level
  // 0..3. Effects are small multipliers that depend on the track character
  // (tw: -1 = flat-out, +1 = twisty), the wetness (0..1) and the class rules.
  // Each branch helps on matching conditions and costs a little elsewhere.
  var SPEC_K = 0.85;
  function trackTw(track) { return U.clamp(((track.idealSetup == null ? 50 : track.idealSetup) - 50) / 25, -1, 1); }
  function specFx(spec, track, cls, wet) {
    var o = { top: 1, grip: 1, acc: 1, brk: 1, fuel: 1, energy: 1, fail: 1, wear: 1, mist: 1 };
    if (!spec) return o;
    var tw = trackTw(track), tws = Math.max(0, tw), fst = Math.max(0, -tw);
    var w = U.clamp(wet || 0, 0, 1), dry = 1 - w, grav = cls.rules.gravel ? 1 : 0, k = SPEC_K;
    var L = function (id) { return spec[id] || 0; };
    var l;
    // Aero: downforce vs drag.
    if ((l = L('df'))) { o.grip *= 1 + l * k * (0.0075 * tws + 0.002 * w - 0.002 * fst); o.top *= 1 - l * k * 0.001 * fst; }
    if ((l = L('ld'))) { o.top *= 1 + l * k * (0.004 * fst - 0.0008 * tws); o.grip *= 1 - l * k * 0.0025 * tws; }
    // Engine: power vs efficiency.
    if ((l = L('pw'))) { o.top *= 1 + l * k * 0.0016 * (0.5 + fst); o.acc *= 1 + l * k * 0.003; o.fuel *= 1 + l * 0.04; o.energy *= 1 + l * 0.025; o.fail *= 1 + l * 0.12; }
    if ((l = L('ef'))) { o.top *= 1 - l * k * 0.0006; o.fuel *= 1 - l * 0.05; o.energy *= 1 - l * 0.03; o.fail *= 1 - l * 0.12; }
    // Chassis: mechanical grip vs responsiveness.
    if ((l = L('mg'))) { o.grip *= 1 + l * k * (0.006 * w + 0.004 * grav - 0.0015 * dry * tws); o.mist *= 1 - l * 0.06; }
    if ((l = L('rs'))) { o.grip *= 1 + l * k * (0.004 * tws * dry - 0.004 * w - 0.003 * grav); o.brk *= 1 + l * k * 0.003; o.mist *= 1 + l * 0.03; }
    // Reliability: durability vs lightweight.
    if ((l = L('du'))) { o.fail *= 1 - l * 0.14; o.wear *= 1 - l * 0.04; o.acc *= 1 - l * k * 0.001; }
    if ((l = L('lw'))) { o.acc *= 1 + l * k * 0.004; o.brk *= 1 + l * k * 0.003; o.fail *= 1 + l * 0.12; o.wear *= 1 + l * 0.03; }
    return o;
  }

  // Performance factors from car parts, driver and setup (+ research spec).
  function factors(e, track, cls, wet) {
    var f = baseFactors(e, track, cls);
    if (!e.spec) return f;
    var x = specFx(e.spec, track, cls, wet);
    f.top *= x.top; f.grip *= x.grip; f.acc *= x.acc; f.brk *= x.brk;
    return f;
  }
  function baseFactors(e, track, cls) {
    var c = e.car, d = e.driver;
    var s = normSetup(e.setup), dv = setupDev(e, track);
    // Weighted mismatch: equal error on all three dims costs what the old
    // single slider did (7% at 100 points off). Small directional terms give
    // each dimension its own flavour but stay below the mismatch slope, so the
    // ideal is always the optimum.
    var mis = (SETUP_WT.w * Math.abs(dv.w) + SETUP_WT.g * Math.abs(dv.g) + SETUP_WT.u * Math.abs(dv.u)) / 100;
    var setupQ = 1 - 0.07 * mis;
    var dF = 1 + (d.pace - cls.tier) * 0.0022;
    var top = (1 + 0.016 * c.engine + 0.005 * c.aero) * (1 + (50 - s.w) * 0.00015) * (1 + (50 - s.g) * 0.0001) * setupQ * (1 + (d.pace - cls.tier) * 0.0006);
    var grip = (1 + 0.016 * c.chassis + 0.013 * c.aero) * (1 + (s.w - 50) * 0.0002) * setupQ * dF;
    var acc = (1 + 0.025 * c.engine) * (1 + (s.g - 50) * 0.00012) * (1 - 0.07 * SETUP_WT.g * Math.abs(dv.g) / 100) * (1 + (d.pace - cls.tier) * 0.0015);
    var brk = (1 + 0.02 * c.chassis) * dF;
    // Unrepaired damage (player cars only, 0..1): a bent car is slower everywhere.
    var dm = e.dmg || 0;
    if (dm > 0) { top *= 1 - DMG.top * dm; grip *= 1 - DMG.grip * dm; acc *= 1 - DMG.acc * dm; brk *= 1 - DMG.grip * dm; }
    return { top: top, grip: grip, acc: acc, brk: brk };
  }

  function create(cfg) {
    var cls = D.CLASSES[cfg.classIdx];
    var rules = cls.rules;
    var track = cfg.track;
    var r = U.rng(cfg.seed || 1);
    var N = track.n, L = track.length, SP = track.spacing;
    // Solo run (time trial, driven qualifying lap): one car, rolling run-up to
    // the line, no wear, fuel, battery drain, failures or flares.
    var SOLO = !!cfg.solo;

    // Per-sample unit corner speed.
    var vcu = new Float32Array(N);
    for (var i = 0; i < N; i++) {
      var c = Math.abs(track.curv[i]);
      vcu[i] = c < 1e-5 ? 99 : Math.sqrt(A_LAT / c);
    }

    // Track inside direction at start line (for pit lane side).
    var cx = 0, cy = 0;
    for (i = 0; i < N; i++) { cx += track.x[i]; cy += track.y[i]; }
    cx /= N; cy /= N;
    var nx0 = -track.hy[0], ny0 = track.hx[0];
    var inside = ((cx - track.x[0]) * nx0 + (cy - track.y[0]) * ny0) > 0 ? 1 : -1;

    var weather = cfg.weather || { type: 'dry' };
    var FEAT = track.features ? track.features : { jumps: [], tunnels: [], shortcut: null };
    var SCUT = FEAT.shortcut, SC_RATIO = SCUT ? SCUT.arc / SCUT.len : 1;
    var rs = U.rng((cfg.seed || 1) + 5151); // own rng for shortcut choices
    // Night race (the event flag; older callers fall back to the class rule).
    var NIGHT = cfg.night != null ? !!cfg.night : !!rules.night;
    // Own rng for nemesis commentary, so the race rng stream is unaffected.
    var rl = U.rng((cfg.seed || 1) + 4242);
    var wet = weather.type === 'wet' || weather.type === 'drying' ? 1 : 0;
    // Fuel matters in the classes with pit stops and tyres: a full tank lasts
    // the race even on PUSH; a light one is faster but needs a refuel stop.
    var FUEL_ON = !SOLO && !!(rules.pits && rules.tires);

    // Average wetness over the race, for the research spec (grip in the rain).
    var wetAvg = { wet: 1, drying: 0.5, rain: 0.4 }[weather.type] || 0;
    var cars = cfg.entries.map(function (e, idx) {
      var f = factors(e, track, cls, wetAvg);
      var tr = traitMap(e.traits);
      if (tr.braker) f.brk *= TR.brakeBrk;
      if (tr.night && NIGHT) f.grip *= TR.nightGrip;
      return {
        id: e.id, e: e, idx: idx, f: f, tr: tr, sx: specFx(e.spec, track, cls, wetAvg),
        d: -(idx * CAR_GAP * 1.15) - 8, v: 0, lat: (idx % 2 ? 0.45 : -0.45), latT: 0,
        status: 'run', lap: -1, lapStart: 0, lapTimes: [], best: Infinity,
        tyre: e.tyre || 'M', wear: 0, energy: rules.energy === 'battery' ? 100 : rules.energy === 'boost' ? 40 : 0,
        shield: 100, mode: 1, pitReq: null, boostT: 0, turbo: rules.energy === 'none' ? TURBO_CHARGES : 0, turboT: 0, overT: 0, overTarget: null, attemptT: r.range(0, 0.6),
        slowT: 0, spinT: 0, power: 1, pitPhase: 0, pitT: 0, finishT: 0, pos: idx + 1, grid: idx + 1,
        noise: 0, noiseT: 0, dnf: null, pits: 0, mistakes: 0, overtakes: 0, offT: 0, wobble: 0, sparks: 0, flame: 0,
        lastPad: -1, pitTime: 0,
        draft: 0, form: 0, formT: r.range(0, 5), overAdv: 0, overPress: 0, pressT: 0, pressK: 0, attempts: 0,
        lineOff: r.range(-0.3, 0.3), lineT: r.range(1, 6), huntLat: null, coverT: 0,
        gridLat: (idx % 2 ? 0.45 : -0.45), yieldTo: null, yieldT: 0, launchT: 0, launchMul: 1, rk: idx, wasRun: false,
        // Strategy (player plan; AI ignores it), fuel, team orders, debrief data.
        plan: e.plan || null, fuel: FUEL_ON ? (e.plan && e.plan.fuel === 'light' ? FUEL_LIGHT : FUEL_FULL) : 0, fuelOut: false,
        manualT: 0, letBy: null, letT: 0, holdT: 0, susMis: Math.abs(setupDev(e, track).u) / 100,
        stints: [{ tyre: e.tyre || 'M', from: 1, to: 0, wear: 0, cliff: 0 }], pitLaps: [],
        airT: 0, airMax: 0, jumps: 0, landT: 0, scOn: false, scWant: !!e.scWant, scUsed: 0, scSaved: 0, scEnd: 0
      };
    });

    // Slipstream strength and start variance: strongest in the low-tier classes,
    // which have no tyres/pits/weather to shuffle the order.
    var lowK = U.clamp(1 - (cfg.classIdx || 0) / 4, 0, 1);
    var DRAFT_K = 0.055 + 0.03 * lowK;
    var ADV_K = 0.095 + 0.02 * lowK;
    cars.forEach(function (c) {
      var dr = c.e.driver;
      // Reaction time, with the odd bogged-down start.
      c.launchT = 0.04 + r.next() * 0.2 + (100 - dr.consistency) * 0.0012;
      if (r.chance(0.05 + (100 - dr.consistency) * 0.0007)) c.launchT += 0.25 + r.next() * 0.35;
      c.launchMul = U.clamp(1 + r.gauss() * (0.08 + 0.04 * lowK) + (dr.racecraft - cls.tier) * 0.003, 0.72, 1.28);
      if (c.tr.rocket) { c.launchT = Math.max(0.02, c.launchT - TR.rocketT); c.launchMul = Math.min(1.33, c.launchMul + TR.rocketMul); }
      if (SOLO) { c.launchT = 0; c.launchMul = 1; c.d = -L * 0.3; c.lat = c.gridLat = 0; c.plan = null; }
    });

    // Reference speed scale: mean car laps the track in the target time.
    var mean = { top: 0, grip: 0, acc: 0, brk: 0 };
    cars.forEach(function (c) { for (var k in mean) mean[k] += c.f[k] / cars.length; });
    var targetLap = (cfg.raceSeconds || 60) / cfg.laps;
    // cfg.K: fixed speed scale (solo runs use the practice scale so their lap
    // times compare with practice and with other solo runs on this track).
    var K = cfg.K || 100 * refLap(mean, 100) / targetLap;
    // Shortcut speed: set so a clean run through it is only a little quicker
    // than the steady corner speed around the arc it cuts.
    var SC_VK = 0.7;
    if (SCUT) {
      var ta = 0, gq = Math.sqrt(mean.grip * (track.gravel ? 0.86 : 1));
      for (var sq = SCUT.a; sq !== SCUT.b; sq = (sq + 1) % N) ta += SP / Math.min(K * mean.top, K * gq * vcu[sq]);
      SC_VK = U.clamp(SCUT.len / (ta * SC.t) / K / mean.top, 0.3, 0.95);
    }

    function refLap(f, k) {
      var d = 0, v = 0, t = 0, dt = 1 / 60, lapsDone = 0, t0 = 0;
      while (lapsDone < 2 && t < 600) {
        var tv = allowed(f, k, d, v, 1);
        v = integrate(f, k, v, tv, dt, 1);
        d += v * dt; t += dt;
        if (d >= L * (lapsDone + 1)) { lapsDone++; if (lapsDone === 1) t0 = t; }
      }
      return t - t0;
    }

    function gripMul(car) { return gripAt(car, state.wetness, car.wear); }
    // Grip multiplier for a given wetness and tyre wear (the driven car uses it
    // to find out why it lost grip).
    function gripAt(car, wetness, w) {
      var g = 1;
      if (rules.tires) {
        var ty = D.TYRES[car.tyre];
        var base = ty.dry + (ty.wet - ty.dry) * wetness;
        g = base * (1 - 0.12 * w * w);
        if (w > 1) g *= Math.max(0.6, 1 - 0.35 * (w - 1));
      } else if (rules.shield && car.shield < 30) g = 0.97;
      g *= 1 - 0.12 * wetness * (rules.tires ? 0 : 1);
      if (track.gravel) g *= 0.86;
      if (car.tr && car.tr.rain) g *= 1 + TR.rainGrip * wetness;
      return g;
    }
    // Driven car: reason tag (shown above the car) for losing grip or speed.
    // car.whyN counts tags so the view can tell a new one from an old one.
    function tagWhy(car, why, force) {
      var t = state.time;
      if (!force && car.why && t - car.whyT < MAN.tagT) return;
      if (car.why !== why || t - car.whyT > 0.4) car.whyN = (car.whyN || 0) + 1;
      car.why = why; car.whyT = t;
    }
    // Why did the driven car slide? The first cause without which it would not
    // have slid at this speed, else plain too fast.
    function slideWhy(car, gm) {
      var lim = car.v / car.vLim;
      if (rules.tires && car.tyre === 'W' && state.wetness < 0.35) {
        var gmM = gm * D.TYRES.M.dry / D.TYRES.W.dry;
        if (lim / Math.sqrt(gmM / gm) <= MAN.us) return 'wetTyres';
      }
      var wetLoss = gripAt(car, 0, car.wear) / gm, wearLoss = gripAt(car, state.wetness, 0) / gm;
      if (wetLoss > 1.02 && wetLoss >= wearLoss && lim / Math.sqrt(wetLoss) <= MAN.us) return 'wet';
      if (wearLoss > 1.02 && lim / Math.sqrt(wearLoss) <= MAN.us) return 'worn';
      if (wetLoss > 1.02 && lim / Math.sqrt(wetLoss) <= MAN.us) return 'wet';
      if (wetLoss > 1.08) return 'fastWet'; // too fast even for a dry track, but the wet made it worse
      if (car.turboT > 0 || car.boostT > 0 || state.time - (car.boostEndT || -9) < 1.2) return 'turbo';
      if (car.slingT > 0 || car.draft > 0.3 || state.time - (car.slingEndT || -9) < 1.2) return 'tow';
      return 'fast';
    }

    function modeMul(car) { return car.mode === 0 ? 0.982 : car.mode === 2 ? 1.013 : 1; }

    // Max allowed speed now given corners ahead and braking capability.
    function allowed(f, k, d, v, gm) {
      var top = k * f.top;
      var gk = k * Math.sqrt(f.grip * gm);
      var brk = k * 1.5 * f.brk;
      var s = ((d % L) + L) % L;
      var i0 = Math.floor(s / SP);
      var best = top;
      var vc0 = gk * vcu[i0];
      if (vc0 < best) best = vc0;
      var maxDist = (top * top) / (2 * brk);
      var M = Math.min(N - 1, Math.ceil(maxDist / SP));
      for (var j = 1; j <= M; j++) {
        var vc = gk * vcu[(i0 + j) % N];
        if (vc >= best) continue;
        var lim = Math.sqrt(vc * vc + 2 * brk * j * SP);
        if (lim < best) best = lim;
      }
      return best;
    }

    function integrate(f, k, v, target, dt, accMul) {
      var top = k * f.top;
      if (v < target) {
        var a = k * 0.8 * f.acc * accMul * (1 - 0.8 * Math.pow(Math.min(1, v / top), 2));
        v = Math.min(target, v + a * dt);
      } else {
        v = Math.max(target, v - k * 1.7 * f.brk * dt);
      }
      return v;
    }

    var state = {
      cls: cls, rules: rules, track: track, cars: cars, time: 0, K: K, laps: cfg.laps, inside: inside,
      wetness: wet, weather: weather, sc: 0, scCount: 0, flare: 0, flares: 0, events: [], finished: false, done: false,
      leaderFinishT: 0, fastest: { t: Infinity, id: null }, lastLapAnnounced: false, rainAnnounced: false,
      displayFactor: DISPLAY_FACTOR, order: cars.slice(), started: false, seconds: cfg.raceSeconds || 60,
      fuelOn: FUEL_ON, fuelLight: FUEL_LIGHT, wetLap: null, dryLap: null, solo: SOLO, pitGame: PIT_GAME
    };

    function log(text, type, car) {
      state.events.push({ t: state.time, text: text, type: type || 'info', car: car ? car.id : null, mine: car ? !!car.e.isPlayer : false });
    }

    function startSC() {
      if (state.sc > 0 || state.scCount >= 2) return;
      state.sc = 6.5; state.scCount++;
      log(line(r, rules.shield ? 'drone' : 'sc'), 'sc');
    }

    function retire(car, reason, key) {
      car.status = 'dnf'; car.dnf = reason; car.v = 0;
      car.latT = (car.lat >= 0 ? 1 : -1) * 1.9;
      log(line(r, key, car.e.name), 'bad', car);
      state.events[state.events.length - 1].kind = key;
      if (r.chance(0.7) && !rules.shield) startSC();
    }

    function leadLap() {
      var m = 0;
      for (var q = 0; q < cars.length; q++) if (cars[q].lap + 1 > m) m = cars[q].lap + 1;
      return Math.max(1, Math.min(state.laps, m));
    }

    function raceLeft(car) {
      return Math.max(0, (state.laps * L - car.d) / (state.laps * L));
    }

    // ---- AI and auto strategy ----
    function aiThink(car, dt) {
      var e = car.e;
      if (car.status !== 'run') return;
      var left = raceLeft(car);
      if (!e.isPlayer) {
        // Pace mode.
        var m = 1;
        if (car.lap >= state.laps - 1) m = 2;
        if (rules.tires && car.wear > 0.85 && left > 0.15 && !rules.pits) m = 0;
        if (rules.energy === 'battery') {
          var need = left * 100 * 1.0;
          if (car.energy < need * 1.02) m = 0; else if (car.energy > need * 1.15 && m < 2) m = 2;
        }
        car.mode = m;
        // Pit decision.
        if (rules.pits && !car.pitReq) {
          if (rules.tires) {
            var wantW = state.wetness > 0.55, haveW = car.tyre === 'W';
            var lapsLeft = left * state.laps;
            if (wantW !== haveW && lapsLeft > 0.9) car.pitReq = wantW ? 'W' : (lapsLeft < state.laps * 0.5 ? 'S' : 'M');
            else if (car.wear > 0.88 && lapsLeft > 1.0 + (e.ai || 0) * 0.3) car.pitReq = lapsLeft < state.laps * 0.55 ? 'S' : 'M';
          } else if (rules.shield) {
            if (car.shield < 35 && left > 0.12) car.pitReq = 'R';
          }
        }
        // Boost.
        if (rules.energy === 'boost' && car.boostT <= 0 && car.energy >= 30 && state.sc <= 0 && state.flare <= 0) {
          var idx = Math.floor((((car.d % L) + L) % L) / SP);
          if (Math.abs(track.curv[idx]) < 0.003 && Math.abs(track.curv[(idx + 20) % N]) < 0.004 && r.chance(dt * 1.5)) command(car.id, 'boost');
        }
        if (rules.energy === 'battery' && car.boostT <= 0 && car.energy > left * 100 + 12 && r.chance(dt * 0.3)) command(car.id, 'boost');
        // Turbo: on straights, when tucked up behind someone, on the last lap, or to spend surplus charges.
        if (car.turbo > 0 && car.turboT <= 0 && state.sc <= 0 && state.time > START_T + 2) {
          var ti = Math.floor((((car.d % L) + L) % L) / SP);
          if (Math.abs(track.curv[ti]) < 0.003 && Math.abs(track.curv[(ti + 25) % N]) < 0.004) {
            var lastL = car.lap >= state.laps - 1;
            var want = (car.overTarget && r.chance(dt * 3)) || (car.draft > 0.35 && r.chance(dt * 0.6)) ||
              (lastL && r.chance(dt * (car.turbo > 1 ? 1.2 : 0.5))) || (car.turbo > left * 3.2 && r.chance(dt * 0.25));
            if (want) command(car.id, 'turbo');
          }
        }
      } else {
        // Player cars: only auto-safety (fallback pit if tyre totally gone & auto-pit enabled).
        if (e.autoPit && rules.pits && !car.pitReq) {
          if (rules.tires && car.wear > 0.95 && left > 0.15) car.pitReq = left < 0.5 ? 'S' : 'M';
          if (rules.shield && car.shield < 25 && left > 0.1) car.pitReq = 'R';
        }
        var pl = car.plan;
        if (pl) {
          // Planned stops: box at the end of the planned lap (1-based).
          if (rules.pits && rules.tires && pl.laps && !car.pitReq) {
            for (var pi = 0; pi < pl.laps.length; pi++) {
              if (car.pits === pi && car.lap === pl.laps[pi] - 1) { car.pitReq = autoTyre(car); break; }
            }
          }
          // Energy assist (0 conservative, 1 balanced, 2 aggressive); a manual
          // mode tap pauses it for a while.
          if (car.manualT > 0) car.manualT -= dt;
          else if (pl.energy != null && rules.energy !== 'none') energyAssist(car, pl.energy, left, dt);
        }
      }
      // Fuel safety for everyone: refuel before the tank runs dry.
      if (FUEL_ON && rules.pits && !car.pitReq && car.lap < state.laps - 1) {
        var lapF = 1 / state.laps;
        if (car.fuel < lapF * 1.35 * FUEL_BURN[2] * car.sx.fuel && car.fuel < left * FUEL_BURN[car.mode] * car.sx.fuel + 0.01) car.pitReq = autoTyre(car);
      }
    }

    function autoTyre(car) {
      var lapsLeft = raceLeft(car) * state.laps;
      if (rules.weather && state.wetness > 0.55) return 'W';
      if (car.wear < 0.45 && car.tyre !== 'W') return car.tyre;
      return lapsLeft < state.laps * 0.45 ? 'S' : 'M';
    }

    var EA = { lo: [1.06, 1.02, 0.99], hi: [1.25, 1.15, 1.07], atk: [20, 12, 6], bThr: [60, 30, 30], bRate: [0.6, 1.5, 3] };
    function energyAssist(car, k, left, dt) {
      k = U.clamp(k | 0, 0, 2);
      var idx = Math.floor((((car.d % L) + L) % L) / SP);
      var straight = Math.abs(track.curv[idx]) < 0.003 && Math.abs(track.curv[(idx + 20) % N]) < 0.004;
      if (rules.energy === 'battery') {
        var need = left * 100, m = 1;
        if (car.lap >= state.laps - 1 && k > 0) m = 2;
        if (car.energy < need * EA.lo[k]) m = 0; else if (car.energy > need * EA.hi[k]) m = 2;
        car.mode = m;
        if (straight && car.boostT <= 0 && car.energy > need + EA.atk[k] && r.chance(dt * 0.3)) command(car.id, 'boost');
      } else if (rules.energy === 'boost') {
        if (straight && car.boostT <= 0 && state.sc <= 0 && state.flare <= 0 &&
          ((car.energy >= EA.bThr[k] && r.chance(dt * EA.bRate[k])) || (car.overTarget && car.energy >= 30 && r.chance(dt * 2)))) command(car.id, 'boost');
      }
    }

    function command(id, cmd, arg) {
      var car = null;
      for (var q = 0; q < cars.length; q++) if (cars[q].id === id) car = cars[q];
      if (!car || car.status === 'dnf' || car.status === 'fin') return false;
      if (cmd === 'mode') { car.mode = arg; if (car.e.isPlayer) car.manualT = 10; return true; }
      if (cmd === 'order') {
        // Team orders between the two cars of one team: 'swap' (the car ahead
        // lets its teammate through) or 'hold' (no fighting for a while).
        var mate = null;
        for (var mq = 0; mq < cars.length; mq++) if (cars[mq] !== car && cars[mq].e.teamId === car.e.teamId) mate = cars[mq];
        if (!mate || mate.status !== 'run' || car.status !== 'run') return false;
        var front = car.d >= mate.d ? car : mate, back = front === car ? mate : car;
        if (arg === 'swap') { front.yielded = true; front.letBy = back; front.letT = 7; front.holdT = 0; back.holdT = 0; log(line(r, 'swap', front.e.name, back.e.name), 'info', front); }
        else if (arg === 'hold') { back.holdT = 15; front.holdT = 15; front.letBy = null; front.letT = 0; back.heldBack = true; }
        return true;
      }
      if (cmd === 'shortcut') { car.scWant = !!arg; return true; }
      if (cmd === 'pitgame') {
        // Tap in the pit stop timing game (driven car, standing in its box).
        if (!car.e.manual || car.status !== 'pit' || car.pitPhase !== 2 || car.pitGame !== 'wait') return false;
        var gp = (state.time - car.pitGameT0) / PIT_GAME.sweep;
        var res = gp >= PIT_GAME.g0 && gp <= PIT_GAME.g1 ? 'perfect' : gp >= PIT_GAME.y0 && gp <= PIT_GAME.y1 ? 'ok' : 'miss';
        var dT = res === 'perfect' ? -PIT_GAME.fast * car.pitTime : res === 'miss' ? PIT_GAME.slow * car.pitTime : 0;
        if (car.pitT + dT < 0.05) dT = 0.05 - car.pitT;
        car.pitT += dT; car.pitTime += dT; car.pitGame = res; car.pitGameD = dT;
        if (res === 'perfect') car.pitPerfect = (car.pitPerfect || 0) + 1;
        car._pitMsg = res === 'perfect' ? 'fast' : res === 'miss' ? 'slow' : null;
        return res;
      }
      if (cmd === 'pit') {
        if (!rules.pits) return false;
        if (arg === null) { car.pitReq = null; return true; }
        car.pitReq = rules.shield ? 'R' : (arg || 'M');
        return true;
      }
      if (cmd === 'turbo') {
        if (rules.energy !== 'none' || car.turbo <= 0 || car.turboT > 0 || car.status !== 'run' || state.sc > 0 || state.time < START_T) return false;
        car.turbo--; car.turboT = TURBO_T; car.flame = 1;
        if (car.e.isPlayer || r.chance(0.2)) log(line(r, 'turbo', car.e.name), 'info', car);
        return true;
      }
      if (cmd === 'boost') {
        if (car.boostT > 0 || state.flare > 0) return false;
        if (rules.energy === 'boost' && car.energy >= 30 && state.sc <= 0) { car.energy -= 30; car.boostT = 2.6; car.flame = 1; return true; }
        if (rules.energy === 'battery' && car.energy >= 8 && state.sc <= 0) { car.energy -= 6; car.boostT = 4; return true; }
        return false;
      }
      return false;
    }

    // Crossing a jump crest or the shortcut entry between prevD and car.d.
    function crossed(prevD, d, i) {
      var p = i * SP;
      return Math.floor((d - p) / L) > Math.floor((prevD - p) / L);
    }
    function featureCross(car, prevD, manual) {
      for (var j = 0; j < FEAT.jumps.length; j++) {
        if (!crossed(prevD, car.d, FEAT.jumps[j].i) || car.airT > 0 || car.v < K * JUMP.minV) continue;
        car.airT = car.airMax = JUMP.t0 + JUMP.tv * Math.min(1.2, car.v / K);
        car.jumps++;
        car.airClean = Math.abs(car.lat) < 0.7 && car.offT <= 0 && car.slowT <= 0 && car.spinT <= 0 && !(car.slide > 0.05);
      }
      if (SCUT && !car.scOn && crossed(prevD, car.d, SCUT.a) && car.spinT <= 0 && !car.pitReq && !car.overTarget && state.sc <= 0 && car.lap >= 0) {
        var take;
        if (manual) take = car.lat * SCUT.side > SC.manLat;
        else if (car.e.isPlayer) take = car.scWant;
        else {
          var ct = car.tr, p = SC.ai + (ct.hothead ? SC.hot : 0) + (ct.crash ? SC.crash : 0) - (ct.smooth ? 0.02 : 0);
          if (car.lap >= state.laps - 1 && car.pos > 1) p += SC.late;
          take = rs.chance(p);
        }
        if (take) {
          var arcD = ((SCUT.b - SCUT.a + N) % N) * SP;
          car.scOn = true; car.scUsed++;
          car.scEnd = car.d - (((car.d - SCUT.a * SP) % L) + L) % L + arcD;
          if (car.e.isPlayer) { log(RCM.t('{0} takes the shortcut!', car.e.name), 'info', car); state.events[state.events.length - 1].kind = 'shortcut'; }
        }
      }
    }

    // ---- main step ----
    function step(dt) {
      if (state.done) return;
      state.time += dt;
      var t = state.time;

      // Weather changes.
      if (weather.type === 'rain' && t > weather.at * state.seconds) {
        if (!state.rainAnnounced) { state.rainAnnounced = true; log(line(r, 'rain'), 'weather'); }
        state.wetness = Math.min(1, state.wetness + dt / 7);
      }
      if (weather.type === 'drying' && t > weather.at * state.seconds) {
        if (!state.rainAnnounced) { state.rainAnnounced = true; log(line(r, 'dry'), 'weather'); }
        state.wetness = Math.max(0, state.wetness - dt / 9);
      }
      // Lap on which the track turned (for the strategy debrief).
      if (state.wetLap == null && weather.type === 'rain' && state.wetness >= 0.5) state.wetLap = leadLap();
      if (state.dryLap == null && weather.type === 'drying' && state.rainAnnounced && state.wetness <= 0.45) state.dryLap = leadLap();

      // Solar flares.
      if (rules.flares && !SOLO && state.flares < 2 && t > 8 && r.chance(dt * 0.025)) {
        state.flares++; state.flare = 3;
        log(line(r, 'flare'), 'weather');
        cars.forEach(function (c) { if (c.status === 'run') { c.shield -= 12; c.boostT = 0; } });
      }
      if (state.flare > 0) state.flare -= dt;

      var scWas = state.sc;
      if (state.sc > 0) { state.sc -= dt; if (state.sc <= 0 && scWas > 0) log(line(r, 'scEnd'), 'sc'); }

      // Order by distance (finished cars by finish time first).
      var order = cars.slice().sort(function (a, b) {
        var af = a.status === 'fin', bf = b.status === 'fin';
        if (af && bf) return (b.lapsDone || 0) - (a.lapsDone || 0) || a.finishT - b.finishT;
        if (af) return -1; if (bf) return 1;
        var ad = a.status === 'dnf', bd = b.status === 'dnf';
        if (ad && !bd) return 1; if (bd && !ad) return -1;
        return b.d - a.d;
      });
      for (var q = 0; q < order.length; q++) order[q].pos = q + 1;
      state.order = order;

      // Real overtakes: two cars that were both racing last step and have now
      // swapped places on track. This is the only place passes are counted.
      if (t > START_T) {
        for (q = 0; q < order.length; q++) {
          var pa = order[q];
          if (pa.status !== 'run' || !pa.wasRun) continue;
          for (var q2 = q + 1; q2 < order.length; q2++) {
            var pb = order[q2];
            if (pb.status !== 'run' || !pb.wasRun || pa.rk < pb.rk) continue;
            pa.overtakes++;
            var involves = pa.e.isPlayer || pb.e.isPlayer;
            if (pb.spinT <= 0 && r.chance(involves ? 0.95 : 0.35)) {
              var nk = pa.e.isPlayer && pb.e.nemesis ? 'nemPass' : pa.e.nemesis && pb.e.isPlayer ? 'nemLost' : null;
              log(nk ? line(rl, nk, pa.e.name, pb.e.name, { t: (pa.e.nemesis ? pa : pb).e.teamName }) : line(r, 'overtake', pa.e.name, pb.e.name), 'pass', involves ? (pa.e.isPlayer ? pa : pb) : null);
              // Presentation metadata only. The commentary subject can also be the car being passed.
              var passEvent = state.events[state.events.length - 1];
              passEvent.by = pa.id;
              passEvent.side = pa.lat < pb.lat ? -1 : 1;
            }
          }
        }
      }
      for (q = 0; q < order.length; q++) { order[q].rk = q; order[q].wasRun = order[q].status === 'run'; }

      var leader = order[0];
      // Elimination special: the last car still running is out at the end of every lap.
      if (cfg.elimination && !state.finished && leader.lap >= 1 && leader.lap > (state.elimLap || 0)) {
        state.elimLap = leader.lap;
        var running = order.filter(function (c) { return c.status === 'run' || c.status === 'pit'; });
        if (running.length > 3) {
          var out = running[running.length - 1];
          out.status = 'dnf'; out.dnf = 'Eliminated'; out.v *= 0.5; out.pitPhase = 0;
          out.latT = (out.lat >= 0 ? 1 : -1) * 1.9;
          log(line(r, 'elim', out.e.name), 'bad', out);
        }
      }
      if (!state.lastLapAnnounced && leader.lap === state.laps - 1 && state.laps > 1) {
        state.lastLapAnnounced = true; log(line(r, 'lastLap'), 'info'); state.events[state.events.length - 1].lastLap = true;
      }

      for (q = 0; q < order.length; q++) {
        var car = order[q];
        if (car.status === 'dnf') { car.lat += (car.latT - car.lat) * Math.min(1, dt * 2); car.v *= 0.9; continue; }

        aiThink(car, dt);

        var idx = Math.floor((((car.d % L) + L) % L) / SP);
        var curvAbs = Math.abs(track.curv[idx]);
        var gm = gripMul(car);
        var mm = modeMul(car);

        // Driver consistency noise.
        car.noiseT -= dt;
        if (car.noiseT <= 0) {
          car.noiseT = 0.8;
          var sig = 0.003 + (100 - car.e.driver.consistency) * 0.00012;
          car.noise = r.gauss() * sig * (car.tr.smooth ? TR.smoothNoise : 1);
        }
        // Slower rhythm swings: a driver finds or loses a few tenths for a while.
        car.formT -= dt;
        if (car.formT <= 0) {
          car.formT = 5 + r.next() * 5;
          car.form = r.gauss() * (0.015 + (100 - car.e.driver.consistency) * 0.00018) * (car.tr.smooth ? TR.smoothNoise : 1);
        }

        // Traffic: nearest car ahead on track (blocker when close, tow when further).
        var blocker = null, gapAhead = 1e9, towGap = 1e9;
        var startPhase = t < START_T;
        if (car.status === 'run' && car.spinT <= 0) {
          for (var o = 0; o < cars.length; o++) {
            var other = cars[o];
            if (other === car || other.status === 'dnf' || other.status === 'pit' || other.scOn || car.scOn) continue;
            // Account for lapping: compare modulo track length.
            var gm2 = (((other.d - car.d) % L) + L) % L;
            if (gm2 <= 0 || gm2 >= DRAFT_RANGE) continue;
            if (gm2 < towGap && !(car.e.manual && Math.abs(other.lat - car.lat) > 0.7)) towGap = gm2;
            // Off the line cars stay in their grid lane and only queue behind that lane.
            // Side by side: a car in another lane does not block (wide tracks allow 2-3 abreast).
            if (other.status === 'run' && Math.abs(other.lat - car.lat) > LANE_W) continue;
            if (gm2 < CAR_GAP * 1.6 && gm2 < gapAhead) { gapAhead = gm2; blocker = other; }
          }
        }

        // Slipstream: a close follower gets a tow, mostly on the straights.
        var tow = 0;
        if (towGap < DRAFT_RANGE && state.sc <= 0 && car.status === 'run') {
          tow = U.clamp((DRAFT_RANGE - towGap) / (DRAFT_RANGE - CAR_GAP), 0, 1);
          tow *= curvAbs < 0.004 ? 1 : curvAbs > 0.014 ? 0.35 : 1 - 0.65 * (curvAbs - 0.004) / 0.01;
        }
        car.draft += (tow - car.draft) * Math.min(1, dt * 3);

        // Committed overtake in progress: has it worked, or is it off?
        var alongside = false;
        if (car.overTarget) {
          var tg = car.overTarget;
          var rel = (((tg.d - car.d) % L) + L) % L;
          if (car.status !== 'run' || car.spinT > 0 || tg.status === 'dnf' || tg.status === 'pit' || state.sc > 0 || (rel > CAR_GAP * 2.5 && rel <= L / 2)) {
            car.overTarget = null; car.overT = Math.min(car.overT, 0.3);
          } else if (rel > L / 2) {
            // Through! The passed car needs a moment to regroup.
            car.overTarget = null; car.overT = Math.min(car.overT, 0.45);
            tg.attemptT = Math.max(tg.attemptT, 3.5); tg.yieldTo = car; tg.yieldT = t + 12;
          } else alongside = rel < CAR_GAP * 0.8;
        }

        var f = car.f;
        var fm = 1 + car.form;
        var fx = { top: f.top * mm * (1 + car.noise) * fm * car.power, grip: f.grip * mm * (1 + car.noise) * fm * fm, acc: f.acc * car.power, brk: f.brk };
        // Driving yourself: the grip limit does not wander with the AI driver's
        // random rhythm (it moved the corner limit without any visible sign).
        // Its brake is softer (MAN.brk) so a short tap does not throw away half the
        // speed; the brake advice (allowed) uses the same strength.
        if (car.e.manual) { fx.grip = f.grip * mm; fx.brk = f.brk * MAN.brk; }
        var accMul = 1;
        if (car.e.manual && car.status === 'run') {
          // Driving yourself: a small edge over the AI, a strong tow, and a slingshot
          // when you pull out of the slipstream with the charge built up behind a car.
          // e.edgeK / e.draftK: career difficulty scales the edge and the tow (1 = normal).
          var edgeK = car.e.edgeK || 1, towK = car.e.draftK || 1;
          fx.top *= edgeK === 1 ? 1.03 : 1 + 0.03 * edgeK; fx.grip *= edgeK === 1 ? 1.06 : 1 + 0.06 * edgeK;
          if (car.draft > 0.01) { fx.top *= 1 + 2.4 * DRAFT_K * towK * car.draft; accMul *= 1 + 5 * DRAFT_K * towK * car.draft; }
          if (car.draft > 0.3) car.sling = Math.min(1, (car.sling || 0) + dt * 0.55 * car.draft);
          else if (car.sling > 0) {
            if (car.sling > 0.3 && !(car.slingT > 0)) { car.slingT = 1.2 + 2 * car.sling; car.slingMax = car.slingT; car.slingHit = (car.slingHit || 0) + 1; }
            car.sling = Math.max(0, car.sling - dt * 1.5);
          }
          if (car.slingT > 0) { car.slingT -= dt; fx.top *= 1.11; accMul *= 1.7; if (car.slingT <= 0) car.slingEndT = t; }
          if (car.turboT > 0 || car.boostT > 0) car.boostEndT = t;
        } else if (car.draft > 0.01) { fx.top *= 1 + 0.6 * DRAFT_K * car.draft; accMul *= 1 + 2 * DRAFT_K * car.draft; }
        if (car.overTarget) {
          // Side-by-side phase: the attacker carries extra speed, the defender is
          // squeezed off the ideal line (how much depends on the racecraft duel).
          var adv = car.overAdv;
          fx.top *= 1 + adv * 0.3; fx.grip *= (1 + adv * 0.9) * (1 + adv * 0.9); fx.brk *= 1 + adv; accMul *= 1 + 3 * adv;
          if (alongside && car.overPress > 0) { car.overTarget.pressT = Math.max(0.12, dt * 3); car.overTarget.pressK = car.overPress; }
        }
        if (startPhase && car.status === 'run') accMul *= car.launchMul;
        if (car.boostT > 0) {
          car.boostT -= dt;
          if (rules.energy === 'boost') { fx.top *= 1.2; accMul = 1.8; }
          else { fx.top *= 1.05; fx.grip *= 1.03; }
        }
        if (car.turboT > 0) {
          car.turboT -= dt;
          if (state.sc > 0 || car.status !== 'run') car.turboT = 0;
          else { fx.top *= 1.09; accMul *= 1.7; }
        }
        if (rules.energy === 'battery' && car.energy <= 0) { fx.top *= 0.62; accMul = 0.5; }
        if (rules.shield && car.shield < 30) fx.top *= 0.97;
        if (FUEL_ON) {
          // Lighter car = faster: every bit of fuel burnt (or not loaded) helps.
          var fl = FUEL_FULL - car.fuel;
          fx.top *= 1 + FUEL_K * fl; fx.grip *= 1 + FUEL_K * 0.5 * fl;
          if (car.fuel <= 0 && car.status === 'run') { fx.top *= 0.62; accMul = 0.5; }
        }

        var target = allowed(fx, K, car.d, car.v, gm);
        // On the shortcut: straight but rough; brake for what comes after its exit.
        if (car.scOn) target = Math.min(K * fx.top * SC_VK, allowed(fx, K, car.scEnd, car.v, gm));
        var manual = car.e.manual && car.status === 'run';
        if (manual) {
          car.adv = target; // what a good driver would do here (brake advice)
          // Brake cue with reaction lead: the allowed speed a little further on.
          // Faster than that = brake now (advL, red) / brake soon (advY, yellow).
          car.advL = car.scOn ? target : Math.min(target, allowed(fx, K, car.d + car.v * MAN.lead, car.v, gm));
          car.advY = car.scOn ? target : Math.min(car.advL, allowed(fx, K, car.d + car.v * MAN.leadY, car.v, gm));
        }
        if (car.pressT > 0) { car.pressT -= dt; target *= 1 - car.pressK * (car.tr.cool ? TR.coolPress : 1); }
        // Team orders: the car ahead lifts to let its teammate through.
        if (car.holdT > 0) car.holdT -= dt;
        if (car.letBy) {
          car.letT -= dt;
          var lb = car.letBy, relB = (((car.d - lb.d) % L) + L) % L;
          if (car.letT <= 0 || lb.status !== 'run' || car.status !== 'run' || relB > L / 2) { car.letBy = null; car.letT = 0; }
          else if (relB < CAR_GAP * 4) target *= car.tr.team ? TR.teamLet : car.tr.diva ? TR.divaLet : 0.93;
        }
        if (t < car.launchT) target = 0;

        // Finished: cool-down lap.
        if (car.status === 'fin') target = Math.min(target, K * 0.45);

        // Safety car.
        if (state.sc > 0 && car.status === 'run') {
          var ahead = q > 0 ? order[q - 1] : null;
          var capV = K * 0.5;
          if (ahead && ahead.status === 'run' && ahead.d - car.d > CAR_GAP * 1.3) capV = K * 0.75;
          target = Math.min(target, capV);
        }

        // Pit lane.
        if (car.status === 'pit') {
          var lim = K * (rules.shield ? 0.62 : PIT_LANE_V);
          target = Math.min(target, lim);
          if (car.pitPhase === 1) {
            var sNow = ((car.d % L) + L) % L;
            var rel = sNow > L / 2 ? sNow - L : sNow;
            var box = -48 + (car.e.teamSlot || 0) * 14;
            if (!rules.shield && rel >= box) {
              car.pitPhase = 2; car.v = 0;
              if (car.e.manual) { car.pitGame = 'wait'; car.pitGameT0 = t; }
            }
          }
          if (car.pitPhase === 2) {
            target = 0; car.v = 0;
            car.pitT -= dt;
            // Timing game not played (or too late): a normal stop.
            if (car.pitGame === 'wait' && (t - car.pitGameT0 >= PIT_GAME.sweep || car.pitT <= 0)) car.pitGame = 'ok';
            if (car.pitT <= 0) { car.pitPhase = 3; }
          }
          if (rules.shield) car.shield = Math.min(100, car.shield + dt * 45);
        }

        // Spin / mistake slowdowns.
        if (car.spinT > 0) { car.spinT -= dt; target = Math.min(target, K * 0.08); }
        if (car.slowT > 0) { car.slowT -= dt; target = Math.min(target, K * 0.5); }

        if (blocker && !manual && !(car.airT > 0) && blocker !== car.overTarget && blocker.v < target && state.sc <= 0) {
          // Try to overtake.
          car.attemptT -= dt;
          if (car.attemptT <= 0 && !car.overTarget) {
            car.attemptT = 0.55;
            var lapping = car.d - blocker.d > L * 0.5;
            var easy = lapping || blocker.status === 'fin' || blocker.spinT > 0 || blocker.slowT > 0 || blocker.letBy === car;
            var holding = car.holdT > 0 && blocker.e.teamId === car.e.teamId && !easy;
            var rcD = car.e.driver.racecraft - blocker.e.driver.racecraft;
            var dv = (target - blocker.v) / K;
            var p = 0.18 + rcD * 0.006 + dv * 6;
            if (blocker === car.yieldTo && t < car.yieldT) p *= 0.1; // just lost out to this car: no instant ping-pong
            if (curvAbs < 0.004) p += 0.12; else if (curvAbs > 0.012) p -= 0.03;
            if (car.boostT > 0) p += 0.35;
            if (car.turboT > 0) p += 0.12;
            if (car.mode === 2) p += 0.05;
            if (car.tr.hothead) p += TR.hotP;
            if (car.tr.braker && curvAbs >= 0.004) p += TR.brakeP;
            if (car.tr.smooth) p -= TR.smoothP;
            if (startPhase) p += 0.25;
            if (easy) p = 0.95;
            p = U.clamp(p, 0.03, 0.95);
            if (holding) p = 0;
            if (r.chance(p)) {
              // Commit: pull out and go side by side. Counted only if it sticks.
              var qual = easy ? 1 : U.clamp(0.5 + rcD * 0.012 + r.gauss() * 0.28, 0, 1);
              car.overTarget = blocker; car.overT = OVER_T; car.attempts++;
              car.overAdv = easy ? 0.1 : ADV_K * (0.25 + 0.75 * qual) * (car.tr.hothead ? TR.hotAdv : 1) + (car.boostT > 0 ? 0.02 : 0) + (car.turboT > 0 ? 0.01 : 0);
              car.overPress = easy ? 0 : 0.055 * qual;
              car.latT = blocker.lat > 0 ? -0.75 : 0.75;
            } else if (!holding && cls.contact && r.chance(0.12 * (car.tr.hothead ? TR.hotContact : 1))) {
              car.v *= 0.86; blocker.v *= 0.9; car.sparks = 0.5; blocker.sparks = 0.5;
              if (blocker.e.manual) tagWhy(blocker, 'contact', true);
              car.contacts = (car.contacts || 0) + 1; blocker.contacts = (blocker.contacts || 0) + 1;
              if (rules.shield) { car.shield -= 8; blocker.shield -= 10; }
              if (car.e.isPlayer || blocker.e.isPlayer || r.chance(0.3)) {
                var nemC = (car.e.isPlayer && blocker.e.nemesis) || (car.e.nemesis && blocker.e.isPlayer);
                log(nemC ? line(rl, 'nemContact', car.e.name, blocker.e.name) : line(r, 'contact', car.e.name, blocker.e.name), 'contact', car.e.isPlayer ? car : blocker);
              }
            }
          }
          if (car.overTarget !== blocker && !holding && state.sc <= 0 && !startPhase) {
            // Look for a gap: pull out to the side with more room.
            if (car.huntLat == null || Math.abs(car.huntLat - blocker.lat) < LANE_W) {
              var side = blocker.lat > 0.15 ? -1 : blocker.lat < -0.15 ? 1 : (r.chance(0.5) ? 1 : -1);
              car.huntLat = U.clamp(blocker.lat + side * (LANE_W + 0.25), -0.95, 0.95);
            }
            car.huntT = 0.9;
            // The defender may move over to cover (racecraft duel), losing a little speed.
            if (blocker.status === 'run' && blocker.coverT <= 0 && !lapping2(car, blocker) && r.chance(dt * (0.6 + (blocker.e.driver.racecraft - car.e.driver.racecraft) * 0.02))) {
              blocker.coverT = 0.8; blocker.coverLat = car.huntLat;
            }
          }
          if (car.overTarget !== blocker) {
            // Stuck behind: match speed, keep a gap.
            var follow = blocker.v + (gapAhead - CAR_GAP) * (gapAhead < CAR_GAP ? 1.4 : 2);
            target = Math.min(target, Math.max(0, follow));
          }
        }
        if (car.overT > 0) {
          car.overT -= dt;
          if (car.overT <= 0 && car.overTarget) {
            // Move did not stick: back out of it, lose momentum, regroup.
            car.overTarget = null; car.v *= 0.96; car.attemptT = 2.5 + r.next() * 2;
          }
        }

        if (manual) {
          // Player at the wheel: flat out unless braking.
          var inp = state.input;
          var mt = inp.brake ? 0 : K * fx.top * 1.2;
          if (state.sc > 0 || startPhase || t < car.launchT || car.spinT > 0 || car.slowT > 0) mt = Math.min(mt, target);
          if (car.offT > 0 && Math.abs(car.lat) > 1.4) mt = Math.min(mt, K * 0.42); // on the grass
          if (car.scOn) mt = Math.min(mt, K * fx.top * SC_VK * 1.03);
          // Traction: on the throttle the car only accelerates up to the grip limit
          // here; above it, it neither accelerates nor brakes by itself.
          var vT = K * Math.sqrt(fx.grip * gm) * vcu[idx] * MAN.trac;
          if (!inp.brake && !car.scOn && !(car.airT > 0) && mt > vT) mt = Math.max(Math.min(car.v, mt), vT);
          if (car.slideRec) mt = Math.min(mt, car.v);
          target = mt;
        }
        // In the air: no grip to brake or accelerate.
        if (car.airT > 0) {
          car.airT -= dt;
          if (car.airT <= 0) {
            car.airT = 0; car.landT = 0.45;
            if (car.airClean) car.v *= JUMP.gain;
            else {
              car.slowT = Math.max(car.slowT, JUMP.slow); car.offT = Math.max(car.offT, 0.5); car.wobble = (car.lat >= 0 ? 1 : -1) * 0.9;
              if (manual) tagWhy(car, 'landing', true);
            }
          }
        } else car.v = integrate(fx, K, car.v, target, dt, accMul);
        if (car.landT > 0) car.landT -= dt;
        if (manual) {
          // Too fast for this corner: squeal first, then the car pushes wide and
          // scrubs speed, the more the faster (see MAN). No spins when you drive
          // yourself: you only lose the line and some speed.
          var cv0 = track.curv[idx];
          var vHere = K * Math.sqrt(fx.grip * gm) * vcu[idx];
          var inCorner = Math.abs(cv0) > 0.002 && !car.scOn && !(car.airT > 0);
          car.vLim = vHere; car.limR = inCorner ? car.v / vHere : 0;
          if (inCorner && car.limR > MAN.us) {
            var ov = car.limR - MAN.us;
            if (!(car.slide > 0)) tagWhy(car, slideWhy(car, gm));
            car.slide = ov + 0.001;
            car.lat -= (cv0 > 0 ? 1 : -1) * (MAN.p0 + MAN.p1 * ov) * dt;
            car.v *= 1 - Math.min(0.6, (MAN.scrub0 + ov) * dt * MAN.scrub);
            car.slideRec = true;
          } else {
            car.slide = 0;
            // After a slide the front tyres keep scrubbing until the car is back
            // a little under the limit: running wide costs time, braking right does not.
            if (car.slideRec && inCorner && car.limR > MAN.rec) car.v *= 1 - MAN.recK * dt;
            else car.slideRec = false;
          }
          // Contact with the car ahead in the same lane.
          if (blocker && gapAhead < CAR_GAP * 0.8 && blocker.status !== 'fin') {
            tagWhy(car, 'contact', true);
            car.v = Math.min(car.v, blocker.v * 0.92);
            car.sparks = 0.4; blocker.sparks = 0.3; blocker.v *= 0.97;
            if (rules.shield) car.shield -= dt * 25;
            if (!car.bumpT || t - car.bumpT > 2) { car.bumpT = t; car.contacts = (car.contacts || 0) + 1; log(line(r, 'contact', car.e.name, blocker.e.name), 'contact', car); }
          }
        }
        if (car.status === 'pit' && car.pitPhase === 2) car.v = 0;
        var prevD = car.d;
        if (car.scOn) {
          car.d += car.v * dt * SC_RATIO; car.scSaved += car.v * dt * (SC_RATIO - 1);
          if (car.d >= car.scEnd || car.status !== 'run') car.scOn = false;
        } else car.d += car.v * dt;
        if (car.status === 'run' && car.d > 0) featureCross(car, prevD, manual);

        // Lateral: racing line toward the inside of corners, overtakes and pits.
        car.lineT -= dt;
        if (car.lineT <= 0) { car.lineT = 3 + r.next() * 5; car.lineOff = r.range(-0.35, 0.35); }
        var lineT = U.clamp(track.curv[(idx + 5) % N] * 70 + car.lineOff, -0.85, 0.85);
        if (car.huntT > 0) { car.huntT -= dt; if (car.huntT <= 0) car.huntLat = null; }
        if (car.coverT > 0) car.coverT -= dt;
        var latTarget = car.overT > 0 ? car.latT : startPhase ? car.gridLat : car.huntT > 0 && car.huntLat != null ? car.huntLat : car.coverT > 0 ? car.coverLat : lineT;
        if (car.coverT > 0) car.v *= 1 - dt * 0.04;
        if (car.status === 'pit') latTarget = inside * 1.85;
        if (car.offT > 0) { car.offT -= dt; latTarget = car.wobble; }
        if (car.airT > 0) { /* airborne: no steering */ }
        else if (car.scOn && !manual) car.lat += (0 - car.lat) * Math.min(1, dt * 3);
        else if (manual && car.spinT <= 0) {
          car.lat = U.clamp(car.lat + (state.input.steer || 0) * dt * 2.2, -1.75, 1.75);
          if (Math.abs(car.lat) > 1.4) {
            // Tagged every tick while off (not only on the edge crossing): once an
            // earlier tag has run out, the grass one shows and stays while off.
            car.offGrass = true; tagWhy(car, 'grass');
            car.offT = Math.max(car.offT, 0.15);
          } else { car.offGrass = false; if (car.offT > 0) car.offT -= dt; }
        } else car.lat += (latTarget - car.lat) * Math.min(1, dt * (car.status === 'pit' ? 2.5 : 3));
        if (car.sparks > 0) car.sparks -= dt;
        if (car.flame > 0 && car.boostT <= 0 && car.turboT <= 0) car.flame = 0;

        // Wear and energy (per distance travelled).
        var dd = (car.d - prevD) / (state.laps * L);
        if (car.status === 'run' && dd > 0) {
          if (rules.tires && !SOLO) {
            var ty = D.TYRES[car.tyre];
            var wr = ty.wear * 0.78;
            if (car.tyre === 'W') wr = state.wetness > 0.5 ? ty.wear * 0.45 : ty.wear * 1.1;
            else if (state.wetness > 0.5) wr *= 0.7;
            var drv = (1.2 - car.e.driver.tyres / 100 * 0.4) * (car.tr.tyres ? TR.tyreWear : 1);
            var modeW = car.mode === 0 ? 0.6 : car.mode === 2 ? 1.5 : 1;
            var relW = 1.08 - car.e.car.reliability * 0.012;
            car.wear += dd * wr * drv * modeW * relW * car.sx.wear * (car.turboT > 0 ? 1.8 : 1);
            var stn = car.stints[car.stints.length - 1];
            stn.wear = car.wear;
            if (car.wear > 0.8 && !stn.cliff) stn.cliff = Math.max(1, car.lap + 1);
          }
          if (FUEL_ON) {
            car.fuel = Math.max(0, car.fuel - dd * FUEL_BURN[car.mode] * car.sx.fuel * (car.turboT > 0 ? 1.3 : 1));
            if (car.fuel <= 0 && !car.fuelOut) { car.fuelOut = true; log(line(r, 'fuel', car.e.name), 'bad', car); }
          }
          if (rules.energy === 'battery' && !SOLO) {
            var modeE = car.mode === 0 ? 0.8 : car.mode === 2 ? 1.22 : 1.0;
            var use = 100 * 1.03 * modeE * car.sx.energy * (car.boostT > 0 ? 1.25 : 1);
            car.energy = Math.max(0, car.energy - dd * use);
            if (car.energy <= 0 && !car.batteryFlat) { car.batteryFlat = true; log(line(r, 'battery', car.e.name), 'bad', car); }
          }
          if (rules.energy === 'boost') car.energy = Math.min(100, car.energy + dt * 2.2);
        }

        // Boost pads.
        if (track.pads.length && car.status === 'run') {
          for (var pq = 0; pq < track.pads.length; pq++) {
            var pi = track.pads[pq].i;
            if (idx >= pi && idx < pi + 6 && car.lastPad !== pq) {
              car.lastPad = pq;
              car.energy = Math.min(100, car.energy + 22);
              if (car.boostT <= 0) { car.boostT = 0.6; car.flame = 1; }
            }
          }
        }

        // Mistakes (only in corners, only while racing).
        if (!manual && car.status === 'run' && car.spinT <= 0 && car.slowT <= 0 && (curvAbs > 0.007 || car.scOn) && !(car.airT > 0) && state.sc <= 0) {
          var cons = car.e.driver.consistency;
          var rate = 0.010 * cls.risk * (1.45 - cons / 100);
          rate *= car.mode === 0 ? 0.55 : car.mode === 2 ? 1.7 : 1;
          rate *= 1 + state.wetness * (rules.tires && car.tyre !== 'W' ? 2.2 : 0.7);
          if (rules.tires && car.wear > 0.95) rate *= 2;
          if (car.turboT > 0) rate *= curvAbs > 0.014 ? 4.5 : 2;
          if (track.gravel) rate *= 1.4;
          rate *= 1 + 0.6 * car.susMis; // wrong suspension: nervous over kerbs and bumps
          rate *= car.sx.mist;
          if (car.e.mistK) rate *= car.e.mistK;
          if (state.cls.rules.night) rate *= 1.2;
          // Personalities.
          var ct = car.tr;
          if (ct.rain) rate *= 1 - TR.rainMist * state.wetness;
          if (ct.hothead) rate *= TR.hotMist;
          if (ct.crash) rate *= TR.crashMist;
          if (ct.cool && car.lap >= state.laps - 1) rate *= TR.coolLast;
          if (ct.night && NIGHT) rate *= TR.nightMist;
          if (car.scOn) rate *= SC.mist;
          if (r.chance(rate * dt)) {
            var roll = r.next();
            var crashP = 0.035 * cls.risk * (rules.bike ? 1.6 : 1) * (ct.crash ? TR.crashP : 1);
            car.mistakes++;
            if (roll < crashP) {
              if (rules.shield) {
                car.shield -= 45; car.spinT = 1.0; car.sparks = 1;
                log(line(r, 'spin', car.e.name), 'bad', car);
              } else {
                retire(car, 'Crash', rules.bike ? 'bikeCrash' : 'crash');
              }
            } else if (roll < 0.2) {
              car.spinT = 1.1 + r.next() * 0.6; car.offT = 1.6; car.wobble = (car.lat >= 0 ? 1 : -1) * 1.5;
              if (rules.shield) car.shield -= 20;
              log(line(r, 'spin', car.e.name), 'mistake', car);
            } else {
              car.slowT = 0.45 + r.next() * 0.4; car.offT = 0.9; car.wobble = (car.lat >= 0 ? 1 : -1) * 1.3;
              if (rules.shield) car.shield -= 8;
              if (car.e.isPlayer || r.chance(0.3)) log(line(r, 'mistake', car.e.name), 'mistake', car);
            }
          }
        }

        // Mechanical failures.
        if (!SOLO && car.status === 'run' && car.power === 1 && t > 3) {
          var relL = car.e.car.reliability;
          var perRace = 0.045 * (1 - relL * 0.075) * (cls.reliabilityStress || 1) * (car.mode === 2 ? 1.5 : 1) * (car.turboT > 0 ? 2 : 1);
          if (car.e.crewRel) perRace *= car.e.crewRel;
          perRace *= car.sx.fail;
          if (car.e.failK) perRace *= car.e.failK;
          if (car.e.dmg) perRace *= 1 + DMG.fail * car.e.dmg;
          if (r.chance(perRace / state.seconds * dt)) {
            if (r.chance(0.55)) retire(car, 'Mechanical', 'failure');
            else { car.power = 0.86; log(line(r, 'powerLoss', car.e.name), 'bad', car); }
          }
        }

        if (rules.shield && car.status === 'run' && car.shield <= 0) {
          car.shield = 0;
          retire(car, 'Destroyed', 'shieldDown');
          continue;
        }

        // Lap crossing.
        var lapNow = Math.floor(car.d / L);
        if (lapNow > car.lap) {
          // The line is crossed somewhere inside this step: interpolate, so lap times are not
          // all multiples of one step (two clean laps used to show the identical time).
          var tCross = t - Math.min(dt, Math.max(0, car.d - lapNow * L) / Math.max(car.v, 1e-6));
          if (car.lap >= 0) {
            var lt = tCross - car.lapStart;
            car.lapTimes.push(lt);
            if (lt < car.best) car.best = lt;
            if (lt < state.fastest.t && car.lap >= 0) {
              var hadFastest = state.fastest.id !== null;
              state.fastest = { t: lt, id: car.id };
              if (hadFastest && car.lap > 0 && (car.e.isPlayer || r.chance(0.3))) log(line(r, 'fastest', car.e.name) + ' ' + U.time(lt * DISPLAY_FACTOR), 'fast', car);
            }
          }
          car.lap = lapNow; car.lapStart = tCross;
          if ((car.status === 'run' || car.status === 'pit') && car.lap >= state.laps) {
            car.pitPhase = 0; car.pitReq = null;
            car.status = 'fin'; car.finishT = t; car.lapsDone = car.lap;
            if (!state.finished) {
              state.finished = true; state.leaderFinishT = t;
              if (!SOLO) log(line(r, 'win', car.e.name), 'win', car);
            }
          } else if (state.finished && (car.status === 'run' || car.status === 'pit')) {
            car.status = 'fin'; car.finishT = t; car.pitPhase = 0;
            car.lapsDone = car.lap; if (car.lap < state.laps) car.lapped = true; // flagged a lap down
          }
        }

        // Pit entry/exit.
        var sMod = ((car.d % L) + L) % L;
        var iMod = Math.floor(sMod / SP);
        if (car.status === 'run' && car.pitReq && !state.finished && iMod >= track.pitIn && iMod < track.pitIn + 4 && car.lap < state.laps - 1 && car.d > 0) {
          car.status = 'pit'; car.pitPhase = 1; car.pits++;
          var crew = car.e.crew || 5;
          var base = PIT_STOP_T * (1.3 - crew * 0.05) * (1 - (car.e.pitFac || 1) * 0.035);
          var slow = r.chance(0.07 - crew * 0.004);
          var fast = !slow && r.chance(0.08 + crew * 0.012);
          car.pitT = base + (slow ? r.range(1.5, 3.5) : 0) + (fast ? -0.4 : r.range(0, 0.5));
          // Driven car: an average stop; the timing game in the box decides the rest.
          if (car.e.manual) { slow = fast = false; car.pitT = base + 0.25; car.pitGame = null; car.pitGameD = 0; }
          car.pitLaps.push(car.lap + 1);
          if (FUEL_ON) {
            // Refuel enough to finish even on PUSH; time grows with the amount.
            var needF = raceLeft(car) * FUEL_BURN[2] * car.sx.fuel + 0.04;
            car.refuel = Math.max(0, needF - car.fuel);
            if (car.refuel > 0.02) car.pitT += 0.1 + 0.4 * car.refuel;
          }
          car.pitTime = car.pitT;
          if (rules.shield) log(line(r, 'recharge', car.e.name), 'pit', car);
          else {
            log(line(r, 'pit', car.e.name, null, { t: RCM.t(D.TYRES[car.pitReq].name) }), 'pit', car);
            car._pitMsg = slow ? 'slow' : fast ? 'fast' : null;
          }
        }
        if (car.status === 'pit') {
          if (car.pitPhase === 3) {
            car.tyre = car.pitReq || car.tyre; car.wear = 0;
            if (FUEL_ON && car.refuel > 0) { car.fuel += car.refuel; car.refuel = 0; car.fuelOut = false; }
            if (rules.tires) {
              car.stints[car.stints.length - 1].to = car.lap + 1;
              car.stints.push({ tyre: car.tyre, from: car.lap + 2, to: 0, wear: 0, cliff: 0 });
            }
            if (car._pitMsg && (car.e.isPlayer || r.chance(0.4))) log(line(r, car._pitMsg === 'fast' ? 'pitFast' : 'pitSlow', car.e.name, null, { s: car.pitTime.toFixed(1) }), 'pit', car);
            car.pitReq = null; car.pitPhase = 4;
          }
          if ((car.pitPhase === 4 || (rules.shield && car.pitPhase === 1)) && sMod < L / 2 && iMod >= track.pitOut) {
            car.status = 'run'; car.pitPhase = 0; car.pitReq = null;
          }
        }
      }

      // Done when everyone finished/retired, or long after the leader.
      if (state.finished) {
        var allIn = true;
        for (q = 0; q < cars.length; q++) if (cars[q].status === 'run' || cars[q].status === 'pit') allIn = false;
        if (allIn || t - state.leaderFinishT > state.seconds * 0.6) {
          // Classify stragglers by distance.
          var strag = cars.filter(function (c) { return c.status === 'run' || c.status === 'pit'; })
            .sort(function (a, b) { return b.d - a.d; });
          strag.forEach(function (c, k2) { c.status = 'fin'; c.finishT = t + 1 + k2; c.lapped = true; c.lapsDone = Math.max(0, c.lap) - 0.5; });
          state.done = true;
        }
      }
    }

    function results() {
      var list = cars.slice().sort(function (a, b) {
        var af = a.status === 'fin', bf = b.status === 'fin';
        if (af && bf) return (b.lapsDone || 0) - (a.lapsDone || 0) || a.finishT - b.finishT;
        if (af) return -1; if (bf) return 1;
        return b.d - a.d;
      });
      var winT = list[0].finishT;
      return list.map(function (c, k) {
        return {
          id: c.id, pos: k + 1, name: c.e.name, teamId: c.e.teamId, isPlayer: !!c.e.isPlayer,
          dnf: c.status === 'dnf' ? c.dnf : null, time: c.finishT, gap: c.status === 'fin' ? c.finishT - winT : null,
          best: c.best, pits: c.pits, grid: c.grid, mistakes: c.mistakes, overtakes: c.overtakes, lapped: !!c.lapped,
          fastest: state.fastest.id === c.id, yielded: !!c.yielded, heldBack: !!c.heldBack, contacts: c.contacts || 0,
          // Debrief data (shown for the player's cars).
          setupDev: setupDev(c.e, track), pitLaps: c.pitLaps.slice(), fuelOut: c.fuelOut, qmode: c.e.qmode || null,
          stints: c.stints.map(function (s, k) { return { tyre: s.tyre, from: s.from, to: s.to || Math.max(s.from, Math.min(state.laps, c.lap + (c.status === 'dnf' ? 1 : 0))), wear: s.wear, cliff: s.cliff }; })
        };
      });
    }

    state.input = { steer: 0, brake: false };
    state.step = step;
    state.command = command;
    state.results = results;
    state.gripMul = gripMul;
    state.MAN = MAN;
    state.raceLeft = raceLeft;
    state.forceSC = startSC; // debug / testing hook
    state.features = FEAT; state.scRatio = SC_RATIO;
    return state;
  }

  // Quali-style grid order from performance plus noise. e.qmode === 'push':
  // a faster lap on average, but a mistake can drop the driver well down.
  // The push rolls use their own rng so 'safe' grids stay as before.
  var PUSH_GAIN = 0.024, PUSH_LOSS = 0.075;
  function qualiTrait(e) { return e.traits && e.traits.indexOf('quali') >= 0 ? TR.quali : 0; }
  function pushRisk(d) { return U.clamp(0.14 + (100 - d.consistency) * 0.0022, 0.12, 0.36); }
  function gridOrder(entries, track, classIdx, seed) {
    var cls = D.CLASSES[classIdx];
    var r = U.rng(seed), rp = U.rng(seed + 911);
    return entries.map(function (e) {
      var f = factors(e, track, cls);
      var score = f.top * 0.45 + f.grip * 0.55 + r.gauss() * (0.06 + (100 - e.driver.consistency) * 0.0004) + qualiTrait(e);
      var roll = rp.next();
      e.qMistake = false;
      if (e.qmode === 'push') {
        if (roll < pushRisk(e.driver)) { score -= PUSH_LOSS; e.qMistake = true; } else score += PUSH_GAIN;
      }
      return { e: e, score: score };
    }).sort(function (a, b) { return b.score - a.score; }).map(function (x) { return x.e; });
  }

  // Headless solo lap for practice runs: same physics as the race (corner
  // speeds, braking, acceleration) for a single car on dry Medium tyres.
  // K is fixed per class/track from a reference car, so better parts and a
  // better setup both show up as a quicker lap.
  function soloLap(track, f, K) {
    var N = track.n, L = track.length, SP = track.spacing;
    var vcu = track._vcu;
    if (!vcu) {
      vcu = track._vcu = new Float32Array(N);
      for (var i = 0; i < N; i++) { var c = Math.abs(track.curv[i]); vcu[i] = c < 1e-5 ? 99 : Math.sqrt(A_LAT / c); }
    }
    var gm = track.gravel ? 0.86 : 1;
    var top = K * f.top, gk = K * Math.sqrt(f.grip * gm), brk = K * 1.5 * f.brk;
    var maxDist = (top * top) / (2 * brk), M = Math.min(N - 1, Math.ceil(maxDist / SP));
    var d = 0, v = 0, t = 0, dt = 1 / 60, laps = 0, t0 = 0;
    while (laps < 2 && t < 600) {
      var i0 = Math.floor((d % L) / SP), best = top;
      if (gk * vcu[i0] < best) best = gk * vcu[i0];
      for (var j = 1; j <= M; j++) {
        var vc = gk * vcu[(i0 + j) % N];
        if (vc >= best) continue;
        var lim = Math.sqrt(vc * vc + 2 * brk * j * SP);
        if (lim < best) best = lim;
      }
      if (v < best) v = Math.min(best, v + K * 0.8 * f.acc * (1 - 0.8 * Math.pow(Math.min(1, v / top), 2)) * dt);
      else v = Math.max(best, v - K * 1.7 * f.brk * dt);
      d += v * dt; t += dt;
      if (d >= L * (laps + 1)) {
        var tc = t - (d - L * (laps + 1)) / Math.max(v, 1e-6); // exact crossing time
        laps++;
        if (laps === 1) t0 = tc; else t = tc;
      }
    }
    return t - t0;
  }
  // Fixed speed scale per class/track from a reference car (practice, time
  // trial and the driven qualifying lap all use it, so their times compare).
  function practiceK(track, classIdx) {
    var cls = D.CLASSES[classIdx];
    var ref = { top: 1.09, grip: 1.09, acc: 1.12, brk: 1.08 };
    if (!track._pK) track._pK = {};
    var key = classIdx + ':' + (cls.laps || 5);
    if (!track._pK[key]) track._pK[key] = 100 * soloLap(track, ref, 100) / (60 / cls.laps);
    return track._pK[key];
  }
  function practiceLap(e, track, classIdx, seed) {
    var cls = D.CLASSES[classIdx];
    var K = practiceK(track, classIdx);
    var r = U.rng(seed);
    var lap = soloLap(track, factors(e, track, cls), K);
    var sig = 0.001 + (100 - e.driver.consistency) * 0.00002;
    return lap * (1 + r.gauss() * sig) * DISPLAY_FACTOR;
  }

  // Qualifying with one lap driven by the player. The others keep exactly the
  // order gridOrder gives them (same rng draws). Each gets a lap time: its
  // clean headless solo lap at the practice scale, shifted by its share of the
  // grid score that is noise / push gain / push mistake (QK converts score
  // units to a lap-time fraction, measured from the lap model). The times are
  // made monotonic along that order, then the driven lap (sim seconds, same
  // scale) slots in where it fits. Returns { grid, times } (times in sim s).
  var QK = 0.6;
  function qualiGrid(entries, track, classIdx, seed, drivenId, drivenLap) {
    var cls = D.CLASSES[classIdx], K = practiceK(track, classIdx);
    var order = gridOrder(entries, track, classIdx, seed);
    var r = U.rng(seed), rp = U.rng(seed + 911), extra = {};
    // Re-draw the same rolls gridOrder used, in entry order, for the score extras.
    entries.forEach(function (e) {
      var x = r.gauss() * (0.06 + (100 - e.driver.consistency) * 0.0004) + qualiTrait(e), roll = rp.next();
      if (e.qmode === 'push') x += roll < pushRisk(e.driver) ? -PUSH_LOSS : PUSH_GAIN;
      extra[e.id] = x;
    });
    var others = order.filter(function (e) { return e.id !== drivenId; });
    var driven = order.filter(function (e) { return e.id === drivenId; })[0];
    var times = {}, prev = 0;
    others.forEach(function (e) {
      var tm = soloLap(track, factors(e, track, cls), K) * (1 - QK * extra[e.id]);
      if (tm < prev + 0.0005) tm = prev + 0.0005;
      times[e.id] = prev = tm;
    });
    var grid = others.slice();
    if (driven) {
      var at = 0;
      while (at < others.length && times[others[at].id] <= drivenLap) at++;
      grid.splice(at, 0, driven);
      times[drivenId] = drivenLap;
      driven.qMistake = false;
    }
    return { grid: grid, times: times };
  }
  // Clean solo lap (sim seconds) of an entry at the practice scale.
  function refSoloLap(e, track, classIdx) { return soloLap(track, factors(e, track, D.CLASSES[classIdx]), practiceK(track, classIdx)); }

  // Lap-time gain (fraction, + = faster) of e's research spec on this track
  // versus no spec, from the same headless solo lap as practice.
  function specGain(e, track, classIdx, wet) {
    if (!e.spec) return 0;
    var cls = D.CLASSES[classIdx];
    var base = soloLap(track, baseFactors(e, track, cls), 100);
    var withS = soloLap(track, factors(e, track, cls, wet), 100);
    return base / withS - 1;
  }

  return { DMG: DMG, create: create, gridOrder: gridOrder, factors: factors, specFx: specFx, specGain: specGain, trackTw: trackTw, normSetup: normSetup, setupDev: setupDev, practiceLap: practiceLap,
    pushRisk: pushRisk, TRAIT_FX: TR, practiceK: practiceK, qualiGrid: qualiGrid, refSoloLap: refSoloLap, DISPLAY_FACTOR: DISPLAY_FACTOR, CAR_GAP: CAR_GAP };
})();
