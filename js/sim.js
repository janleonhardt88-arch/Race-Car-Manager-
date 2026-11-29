// Race simulation. Pure logic (no DOM) so it can be unit-tested in node and
// fast-forwarded instantly. Cars drive along the track centre line by
// distance; lateral offset is used for racing lines, overtakes and pit lane.
RCM.Sim = (function () {
  var U = RCM.U, D = RCM.D;

  var A_LAT = 0.004;       // lateral grip constant (normalised)
  var CAR_GAP = 13;         // following distance in world units
  var DISPLAY_FACTOR = 6.2; // sim seconds -> displayed lap-time seconds
  var START_T = 4;          // seconds of start scramble (cars hold grid lanes)
  var DRAFT_RANGE = CAR_GAP * 5; // slipstream reach behind a car
  var OVER_T = 2.6;         // length of a committed overtake attempt
  var TURBO_CHARGES = 3, TURBO_T = 2.5; // classes without BOOST/ATTACK get 3 short turbos per race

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
    fastest: ['Fastest lap for {a}!', 'Purple sector! Fastest lap: {a}.'],
    win: ['{a} WINS!', 'Chequered flag! {a} takes victory!']
  };

  function line(r, key, a, b, extra) {
    var set = (RCM.I18N && RCM.I18N.lines()) || LINES;
    var s = r.pick(set[key]);
    s = s.replace('{a}', a || '').replace('{b}', b || '');
    if (extra) for (var k in extra) s = s.replace('{' + k + '}', extra[k]);
    return s;
  }

  // Performance factors from car parts, driver and setup.
  function factors(e, track, cls) {
    var c = e.car, d = e.driver;
    var setup = e.setup == null ? 50 : e.setup;
    var mis = Math.abs(setup - track.idealSetup) / 100;
    var setupQ = 1 - 0.07 * mis;
    var dF = 1 + (d.pace - cls.tier) * 0.0022;
    var top = (1 + 0.016 * c.engine + 0.005 * c.aero) * (1 + (50 - setup) * 0.0005) * setupQ * (1 + (d.pace - cls.tier) * 0.0006);
    var grip = (1 + 0.016 * c.chassis + 0.013 * c.aero) * (1 + (setup - 50) * 0.0007) * setupQ * dF;
    var acc = (1 + 0.025 * c.engine) * (1 + (d.pace - cls.tier) * 0.0015);
    var brk = (1 + 0.02 * c.chassis) * dF;
    return { top: top, grip: grip, acc: acc, brk: brk };
  }

  function create(cfg) {
    var cls = D.CLASSES[cfg.classIdx];
    var rules = cls.rules;
    var track = cfg.track;
    var r = U.rng(cfg.seed || 1);
    var N = track.n, L = track.length, SP = track.spacing;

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
    var wet = weather.type === 'wet' || weather.type === 'drying' ? 1 : 0;

    var cars = cfg.entries.map(function (e, idx) {
      var f = factors(e, track, cls);
      return {
        id: e.id, e: e, idx: idx, f: f,
        d: -(idx * CAR_GAP * 1.15) - 8, v: 0, lat: (idx % 2 ? 0.45 : -0.45), latT: 0,
        status: 'run', lap: -1, lapStart: 0, lapTimes: [], best: Infinity,
        tyre: e.tyre || 'M', wear: 0, energy: rules.energy === 'battery' ? 100 : rules.energy === 'boost' ? 40 : 0,
        shield: 100, mode: 1, pitReq: null, boostT: 0, turbo: rules.energy === 'none' ? TURBO_CHARGES : 0, turboT: 0, overT: 0, overTarget: null, attemptT: r.range(0, 0.6),
        slowT: 0, spinT: 0, power: 1, pitPhase: 0, pitT: 0, finishT: 0, pos: idx + 1, grid: idx + 1,
        noise: 0, noiseT: 0, dnf: null, pits: 0, mistakes: 0, overtakes: 0, offT: 0, wobble: 0, sparks: 0, flame: 0,
        lastPad: -1, pitTime: 0,
        draft: 0, form: 0, formT: r.range(0, 5), overAdv: 0, overPress: 0, pressT: 0, pressK: 0, attempts: 0,
        gridLat: (idx % 2 ? 0.45 : -0.45), yieldTo: null, yieldT: 0, launchT: 0, launchMul: 1, rk: idx, wasRun: false
      };
    });

    // Slipstream strength and start variance: strongest in the low-tier classes,
    // which have no tyres/pits/weather to shuffle the order.
    var lowK = U.clamp(1 - (cfg.classIdx || 0) / 4, 0, 1);
    var DRAFT_K = 0.035 + 0.03 * lowK;
    var ADV_K = 0.075 + 0.02 * lowK;
    cars.forEach(function (c) {
      var dr = c.e.driver;
      // Reaction time, with the odd bogged-down start.
      c.launchT = 0.04 + r.next() * 0.2 + (100 - dr.consistency) * 0.0012;
      if (r.chance(0.05 + (100 - dr.consistency) * 0.0007)) c.launchT += 0.25 + r.next() * 0.35;
      c.launchMul = U.clamp(1 + r.gauss() * (0.08 + 0.04 * lowK) + (dr.racecraft - cls.tier) * 0.003, 0.72, 1.28);
    });

    // Reference speed scale: mean car laps the track in the target time.
    var mean = { top: 0, grip: 0, acc: 0, brk: 0 };
    cars.forEach(function (c) { for (var k in mean) mean[k] += c.f[k] / cars.length; });
    var targetLap = (cfg.raceSeconds || 60) / cfg.laps;
    var refT = refLap(mean, 100);
    var K = 100 * refT / targetLap;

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

    function gripMul(car) {
      var g = 1;
      if (rules.tires) {
        var ty = D.TYRES[car.tyre];
        var base = ty.dry + (ty.wet - ty.dry) * state.wetness;
        var w = car.wear;
        g = base * (1 - 0.12 * w * w);
        if (w > 1) g *= Math.max(0.6, 1 - 0.35 * (w - 1));
      } else if (rules.shield && car.shield < 30) g = 0.97;
      g *= 1 - 0.12 * state.wetness * (rules.tires ? 0 : 1);
      if (track.gravel) g *= 0.86;
      return g;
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
      displayFactor: DISPLAY_FACTOR, order: cars.slice(), started: false, seconds: cfg.raceSeconds || 60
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
      if (r.chance(0.7) && !rules.shield) startSC();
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
      }
    }

    function command(id, cmd, arg) {
      var car = null;
      for (var q = 0; q < cars.length; q++) if (cars[q].id === id) car = cars[q];
      if (!car || car.status === 'dnf' || car.status === 'fin') return false;
      if (cmd === 'mode') { car.mode = arg; return true; }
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

      // Solar flares.
      if (rules.flares && state.flares < 2 && t > 8 && r.chance(dt * 0.025)) {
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
        if (af && bf) return a.finishT - b.finishT;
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
            if (pb.spinT <= 0 && r.chance(involves ? 0.95 : 0.35)) log(line(r, 'overtake', pa.e.name, pb.e.name), 'pass', involves ? (pa.e.isPlayer ? pa : pb) : null);
          }
        }
      }
      for (q = 0; q < order.length; q++) { order[q].rk = q; order[q].wasRun = order[q].status === 'run'; }

      var leader = order[0];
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
          car.noise = r.gauss() * sig;
        }
        // Slower rhythm swings: a driver finds or loses a few tenths for a while.
        car.formT -= dt;
        if (car.formT <= 0) {
          car.formT = 3.5 + r.next() * 3;
          car.form = r.gauss() * (0.003 + (100 - car.e.driver.consistency) * 0.00008);
        }

        // Traffic: nearest car ahead on track (blocker when close, tow when further).
        var blocker = null, gapAhead = 1e9, towGap = 1e9;
        var startPhase = t < START_T;
        if (car.status === 'run' && car.spinT <= 0) {
          for (var o = 0; o < cars.length; o++) {
            var other = cars[o];
            if (other === car || other.status === 'dnf' || other.status === 'pit') continue;
            // Account for lapping: compare modulo track length.
            var gm2 = (((other.d - car.d) % L) + L) % L;
            if (gm2 <= 0 || gm2 >= DRAFT_RANGE) continue;
            if (gm2 < towGap) towGap = gm2;
            // Off the line cars stay in their grid lane and only queue behind that lane.
            if (startPhase && other.status === 'run' && Math.abs(other.lat - car.lat) > 0.5) continue;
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
        var accMul = 1;
        if (car.draft > 0.01) { fx.top *= 1 + 0.6 * DRAFT_K * car.draft; accMul *= 1 + 2 * DRAFT_K * car.draft; }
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

        var target = allowed(fx, K, car.d, car.v, gm);
        if (car.pressT > 0) { car.pressT -= dt; target *= 1 - car.pressK; }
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
          var lim = K * (rules.shield ? 0.62 : 0.36);
          target = Math.min(target, lim);
          if (car.pitPhase === 1) {
            var sNow = ((car.d % L) + L) % L;
            var rel = sNow > L / 2 ? sNow - L : sNow;
            var box = -48 + (car.e.teamSlot || 0) * 14;
            if (!rules.shield && rel >= box) { car.pitPhase = 2; car.v = 0; }
          }
          if (car.pitPhase === 2) {
            target = 0; car.v = 0;
            car.pitT -= dt;
            if (car.pitT <= 0) { car.pitPhase = 3; }
          }
          if (rules.shield) car.shield = Math.min(100, car.shield + dt * 45);
        }

        // Spin / mistake slowdowns.
        if (car.spinT > 0) { car.spinT -= dt; target = Math.min(target, K * 0.08); }
        if (car.slowT > 0) { car.slowT -= dt; target = Math.min(target, K * 0.5); }

        if (blocker && blocker !== car.overTarget && blocker.v < target && state.sc <= 0) {
          // Try to overtake.
          car.attemptT -= dt;
          if (car.attemptT <= 0 && !car.overTarget) {
            car.attemptT = 0.55;
            var lapping = car.d - blocker.d > L * 0.5;
            var easy = lapping || blocker.status === 'fin' || blocker.spinT > 0 || blocker.slowT > 0;
            var rcD = car.e.driver.racecraft - blocker.e.driver.racecraft;
            var dv = (target - blocker.v) / K;
            var p = 0.05 + rcD * 0.005 + dv * 3.5;
            if (blocker === car.yieldTo && t < car.yieldT) p *= 0.1; // just lost out to this car: no instant ping-pong
            if (curvAbs < 0.004) p += 0.06; else if (curvAbs > 0.012) p -= 0.03;
            if (car.boostT > 0) p += 0.35;
            if (car.turboT > 0) p += 0.12;
            if (car.mode === 2) p += 0.05;
            if (startPhase) p += 0.25;
            if (easy) p = 0.95;
            p = U.clamp(p, 0.03, 0.95);
            if (r.chance(p)) {
              // Commit: pull out and go side by side. Counted only if it sticks.
              var qual = easy ? 1 : U.clamp(0.5 + rcD * 0.012 + r.gauss() * 0.28, 0, 1);
              car.overTarget = blocker; car.overT = OVER_T; car.attempts++;
              car.overAdv = easy ? 0.1 : ADV_K * (0.25 + 0.75 * qual) + (car.boostT > 0 ? 0.02 : 0) + (car.turboT > 0 ? 0.01 : 0);
              car.overPress = easy ? 0 : 0.055 * qual;
              car.latT = blocker.lat > 0 ? -0.75 : 0.75;
            } else if (cls.contact && r.chance(0.12)) {
              car.v *= 0.86; blocker.v *= 0.9; car.sparks = 0.5; blocker.sparks = 0.5;
              if (rules.shield) { car.shield -= 8; blocker.shield -= 10; }
              if (car.e.isPlayer || blocker.e.isPlayer || r.chance(0.3)) log(line(r, 'contact', car.e.name, blocker.e.name), 'contact', car.e.isPlayer ? car : blocker);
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

        car.v = integrate(fx, K, car.v, target, dt, accMul);
        if (car.status === 'pit' && car.pitPhase === 2) car.v = 0;
        var prevD = car.d;
        car.d += car.v * dt;

        // Lateral: racing line toward the inside of corners, overtakes and pits.
        var lineT = U.clamp(track.curv[(idx + 5) % N] * 70, -0.65, 0.65);
        var latTarget = car.overT > 0 ? car.latT : startPhase ? car.gridLat : lineT;
        if (car.status === 'pit') latTarget = inside * 1.85;
        if (car.offT > 0) { car.offT -= dt; latTarget = car.wobble; }
        car.lat += (latTarget - car.lat) * Math.min(1, dt * (car.status === 'pit' ? 2.5 : 3));
        if (car.sparks > 0) car.sparks -= dt;
        if (car.flame > 0 && car.boostT <= 0 && car.turboT <= 0) car.flame = 0;

        // Wear and energy (per distance travelled).
        var dd = (car.d - prevD) / (state.laps * L);
        if (car.status === 'run' && dd > 0) {
          if (rules.tires) {
            var ty = D.TYRES[car.tyre];
            var wr = ty.wear * 0.78;
            if (car.tyre === 'W') wr = state.wetness > 0.5 ? ty.wear * 0.45 : ty.wear * 1.1;
            else if (state.wetness > 0.5) wr *= 0.7;
            var drv = 1.2 - car.e.driver.tyres / 100 * 0.4;
            var modeW = car.mode === 0 ? 0.6 : car.mode === 2 ? 1.5 : 1;
            var relW = 1.08 - car.e.car.reliability * 0.012;
            car.wear += dd * wr * drv * modeW * relW * (car.turboT > 0 ? 1.8 : 1);
          }
          if (rules.energy === 'battery') {
            var modeE = car.mode === 0 ? 0.8 : car.mode === 2 ? 1.22 : 1.0;
            var use = 100 * 1.03 * modeE * (car.boostT > 0 ? 1.25 : 1);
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
        if (car.status === 'run' && car.spinT <= 0 && car.slowT <= 0 && curvAbs > 0.007 && state.sc <= 0) {
          var cons = car.e.driver.consistency;
          var rate = 0.010 * cls.risk * (1.45 - cons / 100);
          rate *= car.mode === 0 ? 0.55 : car.mode === 2 ? 1.7 : 1;
          rate *= 1 + state.wetness * (rules.tires && car.tyre !== 'W' ? 2.2 : 0.7);
          if (rules.tires && car.wear > 0.95) rate *= 2;
          if (car.turboT > 0) rate *= curvAbs > 0.014 ? 4.5 : 2;
          if (track.gravel) rate *= 1.4;
          if (state.cls.rules.night) rate *= 1.2;
          if (r.chance(rate * dt)) {
            var roll = r.next();
            var crashP = 0.035 * cls.risk * (rules.bike ? 1.6 : 1);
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
        if (car.status === 'run' && car.power === 1 && t > 3) {
          var relL = car.e.car.reliability;
          var perRace = 0.045 * (1 - relL * 0.075) * (cls.reliabilityStress || 1) * (car.mode === 2 ? 1.5 : 1) * (car.turboT > 0 ? 2 : 1);
          if (car.e.crewRel) perRace *= car.e.crewRel;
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
          if (car.lap >= 0) {
            var lt = t - car.lapStart;
            car.lapTimes.push(lt);
            if (lt < car.best) car.best = lt;
            if (lt < state.fastest.t && car.lap >= 0) {
              var hadFastest = state.fastest.id !== null;
              state.fastest = { t: lt, id: car.id };
              if (hadFastest && car.lap > 0 && (car.e.isPlayer || r.chance(0.3))) log(line(r, 'fastest', car.e.name) + ' ' + U.time(lt * DISPLAY_FACTOR), 'fast', car);
            }
          }
          car.lap = lapNow; car.lapStart = t;
          if ((car.status === 'run' || car.status === 'pit') && car.lap >= state.laps) {
            car.pitPhase = 0; car.pitReq = null;
            car.status = 'fin'; car.finishT = t;
            if (!state.finished) {
              state.finished = true; state.leaderFinishT = t;
              log(line(r, 'win', car.e.name), 'win', car);
            }
          } else if (state.finished && (car.status === 'run' || car.status === 'pit')) {
            car.status = 'fin'; car.finishT = t; car.pitPhase = 0;
          }
        }

        // Pit entry/exit.
        var sMod = ((car.d % L) + L) % L;
        var iMod = Math.floor(sMod / SP);
        if (car.status === 'run' && car.pitReq && !state.finished && iMod >= track.pitIn && iMod < track.pitIn + 4 && car.lap < state.laps - 1 && car.d > 0) {
          car.status = 'pit'; car.pitPhase = 1; car.pits++;
          var crew = car.e.crew || 5;
          var base = 2.6 * (1.3 - crew * 0.05) * (1 - (car.e.pitFac || 1) * 0.035);
          var slow = r.chance(0.07 - crew * 0.004);
          var fast = !slow && r.chance(0.08 + crew * 0.012);
          car.pitT = base + (slow ? r.range(1.5, 3.5) : 0) + (fast ? -0.4 : r.range(0, 0.5));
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
          strag.forEach(function (c, k2) { c.status = 'fin'; c.finishT = t + 1 + k2; c.lapped = true; });
          state.done = true;
        }
      }
    }

    function results() {
      var list = cars.slice().sort(function (a, b) {
        var af = a.status === 'fin', bf = b.status === 'fin';
        if (af && bf) return a.finishT - b.finishT;
        if (af) return -1; if (bf) return 1;
        return b.d - a.d;
      });
      var winT = list[0].finishT;
      return list.map(function (c, k) {
        return {
          id: c.id, pos: k + 1, name: c.e.name, teamId: c.e.teamId, isPlayer: !!c.e.isPlayer,
          dnf: c.status === 'dnf' ? c.dnf : null, time: c.finishT, gap: c.status === 'fin' ? c.finishT - winT : null,
          best: c.best, pits: c.pits, grid: c.grid, mistakes: c.mistakes, overtakes: c.overtakes, lapped: !!c.lapped,
          fastest: state.fastest.id === c.id
        };
      });
    }

    state.step = step;
    state.command = command;
    state.results = results;
    state.gripMul = gripMul;
    state.raceLeft = raceLeft;
    return state;
  }

  // Quali-style grid order from performance plus noise.
  function gridOrder(entries, track, classIdx, seed) {
    var cls = D.CLASSES[classIdx];
    var r = U.rng(seed);
    return entries.map(function (e) {
      var f = factors(e, track, cls);
      var score = f.top * 0.45 + f.grip * 0.55 + r.gauss() * (0.035 + (100 - e.driver.consistency) * 0.0003);
      return { e: e, score: score };
    }).sort(function (a, b) { return b.score - a.score; }).map(function (x) { return x.e; });
  }

  return { create: create, gridOrder: gridOrder, factors: factors, DISPLAY_FACTOR: DISPLAY_FACTOR, CAR_GAP: CAR_GAP };
})();
