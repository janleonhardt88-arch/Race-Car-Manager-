// Headless balance test: node tools/simtest.js
// Loads the game scripts into a node context and runs races / seasons.
var fs = require('fs'), path = require('path'), vm = require('vm');
var store = {};
global.localStorage = { getItem: function (k) { return store[k] || null; }, setItem: function (k, v) { store[k] = String(v); }, removeItem: function (k) { delete store[k]; } };
['util', 'i18n', 'data', 'track', 'sim', 'game'].forEach(function (f) {
  vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), { filename: f + '.js' });
});
var G = RCM.Game, D = RCM.D, U = RCM.U;
var nProj = 0, nRush = 0, _sp = G.startProject, _rp = G.rushProject;
G.startProject = function (p) { var e = _sp(p); if (!e) nProj++; return e; };
G.rushProject = function (p) { var e = _rp(p); if (!e) nRush++; return e; };

function runRace(prep, quiet) {
  var S = G.state;
  var ev = S.calendar[S.raceIdx];
  var seed = (Math.random() * 1e9) | 0;
  var weather = G.rollWeather(ev, seed);
  var b = G.buildEntries(Object.assign({ wetStart: weather.type === 'wet' }, prep || {}), seed);
  var grid = RCM.Sim.gridOrder(b.entries, b.track, S.classIdx, seed);
  var race = RCM.Sim.create({ classIdx: S.classIdx, track: b.track, laps: G.cls().laps, entries: grid, seed: seed, weather: weather });
  var steps = 0;
  // Bot "player" presses the buttons: every 0.25s, on straights, fire turbo/boost/attack when available.
  var trk = b.track, TN = trk.curv.length;
  function botButtons() {
    race.cars.forEach(function (c) {
      if (!c.e.isPlayer || c.status !== 'run') return;
      var i = Math.floor((((c.d % trk.length) + trk.length) % trk.length) / trk.spacing) % TN;
      var straight = Math.abs(trk.curv[i]) < 0.003 && Math.abs(trk.curv[(i + 20) % TN]) < 0.004;
      if (!straight) return;
      var lastLap = c.lap >= race.laps - 1;
      if (c.turbo > 0 && (lastLap || c.turbo > race.raceLeft(c) * 3.2 || c.draft > 0.35 || Math.random() < 0.15)) race.command(c.id, 'turbo');
      if (race.rules.energy === 'boost' && c.energy >= 30) race.command(c.id, 'boost');
      else if (race.rules.energy === 'battery' && c.energy > race.raceLeft(c) * 100 + 12 && Math.random() < 0.3) race.command(c.id, 'boost');
    });
  }
  while (!race.done && steps < 60 * 400) { race.step(1 / 60); steps++; if (steps % 15 === 0) botButtons(); }
  var res = race.results();
  if (!quiet) {
    console.log('  ' + b.track.name + ' (' + b.track.character + ', ' + weather.type + ') t=' + race.time.toFixed(1) + 's leaderFinish=' + race.leaderFinishT.toFixed(1) +
      ' dnf=' + res.filter(function (x) { return x.dnf; }).length + ' sc=' + race.scCount +
      ' player=' + res.filter(function (x) { return x.isPlayer; }).map(function (x) { return x.dnf ? 'DNF' : x.pos; }).join('/'));
  }
  var nan = race.cars.some(function (c) { return !isFinite(c.d); });
  if (nan) throw new Error('NaN in sim');
  G.applyResult(res, race);
  return { race: race, res: res };
}

// 1) Every class: one race, check timing.
console.log('== One race per class ==');
G.newGame({ name: 'Test' });
for (var ci = 0; ci < D.CLASSES.length; ci++) {
  console.log(D.CLASSES[ci].name);
  G.newGame({ name: 'T' + ci });
  G.state.classIdx = ci;
  regenerate();
  G.state.drivers = [G.genDriver(U.R, D.CLASSES[ci].tier), G.genDriver(U.R, D.CLASSES[ci].tier)];
  G.state.drivers.forEach(function (d) { d.contract = 5; });
  for (var k in G.state.car) G.state.car[k] = 4;
  runRace({});
  runRace({});
}

function regenerate() {
  // Promote helper: call finishSeason with forced promote from previous class.
  var S = G.state;
  var target = S.classIdx;
  S.classIdx = Math.max(0, target - 1);
  S.money = 1e12;
  S.standings.teams.player = { pts: 9999, wins: 99 };
  if (target === 0) { S.calendar.forEach(function (e) { e.done = true; }); return; }
  var dr = S.drivers.slice();
  G.finishSeason('promote');
  S = G.state;
  S.drivers = dr; S.drivers.forEach(function (d) { if (d) d.contract = 5; });
}

// Bot race weekend: optionally use the practice runs, then set every setup
// dimension to the engineer's centre; safe quali lap; auto strategy.
var BOT_PRACTICE = process.argv.indexOf('--practice') >= 0;
function botPrep() {
  var S = G.state;
  if (BOT_PRACTICE) { var ps = G.practiceState(); var k = 0; while (ps.runsLeft > 0) { G.practiceRun(k); k = 1 - k; } }
  var h = G.engineerHint(RCM.Track.get(S.classIdx, S.calendar[S.raceIdx].track));
  var setup = { w: h.w.center, g: h.g.center, u: h.u.center };
  return { 0: { setup: setup, qmode: 'safe' }, 1: { setup: setup, qmode: 'safe' } };
}

// Bot research: one fixed plan (no respec). Aero follows the class calendar
// (more twisty or more fast tracks), engine efficiency where fuel/energy or
// reliability stress matter, chassis grip where it rains or on gravel,
// durability always. Leftover points rush projects.
function botResearch() {
  var S = G.state, c = G.cls();
  var tw = 0;
  S.calendar.forEach(function (ev) { tw += RCM.Sim.trackTw(RCM.Track.get(S.classIdx, ev.track)); });
  var want = {
    aero: tw >= 0 ? 'df' : 'ld',
    engine: (c.rules.pits && c.rules.tires) || c.rules.energy !== 'none' || c.reliabilityStress ? 'ef' : 'pw',
    chassis: c.rules.weather || c.rules.gravel ? 'mg' : 'rs',
    reliability: 'du'
  };
  var order = ['aero', 'chassis', 'engine', 'reliability'];
  var g = 0;
  while (g++ < 20) {
    var best = null;
    order.forEach(function (a) {
      var n = S.rd.tree[a], cost = G.researchCost(a);
      if (!cost || cost > S.rd.rp) return;
      if (!best || (n ? n.l : 0) < (S.rd.tree[best] ? S.rd.tree[best].l : 0)) best = a;
    });
    if (!best) break;
    G.buyResearch(best, S.rd.tree[best] ? S.rd.tree[best].b : want[best]);
  }
  var full = order.every(function (a) { return !G.researchCost(a); });
  if (full) S.rd.projects.slice().forEach(function (p) { if (S.rd.rp >= G.RUSH_RP + 2) G.rushProject(p.part); });
}

// Events between races: the bot picks a random choice (= the average
// outcome). --noevents discards them instead (balance comparison).
var NO_EVENTS = process.argv.indexOf('--noevents') >= 0;
var nEv = 0, evMoney = 0, evRep = 0, evRP = 0, evIds = {};
function botEvent() {
  var st = G.state.story;
  if (!st || !st.ev) return;
  if (NO_EVENTS) { st.ev = null; return; }
  var v = G.eventView();
  evIds[v.id] = (evIds[v.id] || 0) + 1;
  var res = G.resolveEvent(Math.floor(Math.random() * v.opts.length));
  nEv++;
  res.chips.forEach(function (c) {
    if (c.k === 'money') evMoney += c.v / (G.econ() * 100);
    if (c.k === 'rep') evRep += c.v;
    if (c.k === 'rp') evRP += c.v;
  });
}

// 2) Long progression simulation with a simple bot manager.
console.log('\n== Bot career ==');
store = {};
G.newGame({ name: 'Bot Racing' });
var totalRaces = 0, ws10 = 0, ws20 = 0;
for (var season = 0; season < 70; season++) {
  var S = G.state;
  // Bot: fill seats, sign sponsors, buy upgrades with spare money keeping a buffer.
  for (var seat = 0; seat < 2; seat++) {
    var cur = S.drivers[seat];
    var budget = S.money * 0.5;
    var cands = S.market.filter(function (d) { return G.signingFee(d) + (cur ? G.releaseFee(cur) : 0) < budget; })
      .sort(function (a, b) { return G.rating(b) - G.rating(a); });
    if (cands.length && (!cur || G.rating(cands[0]) > G.rating(cur) + 5)) G.hireDriver(cands[0].id, seat);
    if (!S.drivers[seat]) {
      var cheap = S.market.slice().sort(function (a, b) { return G.signingFee(a) - G.signingFee(b); });
      if (S.money < G.signingFee(cheap[0])) S.money = G.signingFee(cheap[0]);
      G.hireDriver(cheap[0].id, seat);
    }
  }
  while (S.calendar.length > S.raceIdx) {
    while (S.sponsors.length < G.sponsorSlots() && S.sponsorOffers.length) G.signSponsor(S.sponsorOffers[0].id);
    var buffer = G.costsPerRace().total * 3;
    botResearch();
    // Development projects first (better value), on the weakest parts.
    var pparts = ['engine', 'chassis', 'aero', 'reliability'].sort(function (a, b) { return S.car[a] - S.car[b]; });
    pparts.forEach(function (p) {
      if (S.rd.projects.length < G.projectSlots() && !G.projectOf(p) && S.car[p] < G.maxPartLevel() && S.money - G.projectCost(p) > buffer) G.startProject(p);
    });
    var guard = 0;
    while (guard++ < 50) {
      var parts = ['engine', 'chassis', 'aero', 'reliability'].filter(function (q) { return !G.projectOf(q); }).sort(function (a, b) { return S.car[a] - S.car[b]; });
      var p = parts[0];
      if (!p) break;
      if (S.car[p] >= G.maxPartLevel()) {
        var fc = G.facilityCost('workshop');
        if (G.maxPartLevel() < 10 && S.money - fc > buffer) { G.buyFacility('workshop'); continue; }
        var others = ['rnd', 'marketing', 'simulator', 'pitlane'].sort(function (a, b) { return S.fac[a] - S.fac[b]; });
        if (S.fac[others[0]] < D.FACILITY_MAX && S.money - G.facilityCost(others[0]) > buffer * 3) { G.buyFacility(others[0]); continue; }
        break;
      }
      if (S.money - G.upgradeCost(p) > buffer) G.buyUpgrade(p); else break;
    }
    // upgrade drivers if much better is affordable
    runRace(botPrep(), true);
    totalRaces++;
    botEvent();
  }
  if (!ws10 && G.state.fac.workshop >= 10) ws10 = season + 1;
  if (!ws20 && G.state.fac.workshop >= 20) ws20 = season + 1;
  var sum = G.seasonSummary();
  console.log('S' + (season + 1) + ' ' + G.cls().short + ' teamPos=' + sum.teamPos + ' money=' + U.money(S.money) + ' car=' +
    JSON.stringify(S.car) + ' fac=' + ['workshop', 'rnd', 'simulator', 'marketing', 'pitlane'].map(function (k) { return S.fac[k]; }).join('/') + ' entry=' + U.money(sum.nextEntry) + ' drivers=' + S.drivers.map(function (d) { return d ? G.rating(d) : '-'; }).join('/') + ' tier=' + G.cls().tier +
    ' rp=' + Math.floor(S.rd.rp) + ' spec=' + Object.keys(G.specLevels()).map(function (k) { return k + G.specLevels()[k]; }).join(','));
  if (sum.legend) { console.log('LEGEND after ' + (season + 1) + ' seasons, ' + totalRaces + ' races; workshop 10 at season ' + (ws10 || '-') + ', 20 at season ' + (ws20 || '-') + '; projects ' + nProj + ', rushed ' + nRush);
    var stt = G.state.story, hof = G.hallOfFame(), sm = G.storySummary();
    console.log('events ' + nEv + ' (' + Object.keys(evIds).length + ' distinct), money ' + evMoney.toFixed(1) + ' x econ*100, rep ' + evRep + ', RP ' + evRP.toFixed(1) +
      '; rivals met ' + Object.keys(stt.rivals).length + ', nemesis ' + (sm.nemesis ? sm.nemesis.name + ' ' + sm.nemesis.rw + '-' + sm.nemesis.rl : '-') +
      '; champs ' + hof.champs.length + '; records ' + Object.keys(stt.records).map(function (k) { return k + '=' + stt.records[k].v; }).join(' '));
    break; }
  G.finishSeason(sum.canPromote && S.money > sum.nextEntry + G.costsPerRace().total * 4 ? 'promote' : 'stay');
}
