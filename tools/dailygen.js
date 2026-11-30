// Daily challenge generator check: node tools/dailygen.js [--days=60] [--tries=8] [--start=2026-12-01] [--variants=lazy,bot] [--quiet]
// Builds the scenario of consecutive days and simulates each one a few times with AI-only
// driving (no player at the wheel). "lazy" gives no orders at all; "bot" presses turbo/boost on
// straights and swaps tyres when the weather turns, like a sensible watcher. Prints a table of
// the goal success share and the medal split, plus a summary per goal kind.
// --json=file  writes the rows (for --part runs), --merge=f1,f2  prints the table and summary of such files.
// --calibrate  runs the daily trial calibration (what the game does on the first visit of a day) before the tries.
// --pw=kind:a:b,...  overrides the preset car strength (for tuning), --kinds=win,top  limits the goal kinds.
var fs = require('fs'), path = require('path'), vm = require('vm');
var store = {};
global.localStorage = { getItem: function (k) { return store[k] || null; }, setItem: function (k, v) { store[k] = String(v); }, removeItem: function (k) { delete store[k]; } };
['util', 'i18n', 'data', 'track', 'sim', 'game', 'goals', 'mgmt', 'daily'].forEach(function (f) {
  vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), { filename: f + '.js' });
});
var arg = function (n, d) { var a = process.argv.filter(function (x) { return x.indexOf('--' + n + '=') === 0; })[0]; return a ? a.slice(n.length + 3) : d; };
var DAYS = +arg('days', 60), TRIES = +arg('tries', 8), START = arg('start', '2026-12-01'), VARIANTS = arg('variants', 'lazy,bot').split(',');
var QUIET = process.argv.indexOf('--quiet') >= 0, ONLY = arg('kinds', '') ? arg('kinds', '').split(',') : null;
var PART = arg('part', ''); // "i/n": run only the days with index % n === i (parallel runs)
if (arg('pw', '')) arg('pw', '').split(',').forEach(function (x) { var p = x.split(':'); RCM.Daily.KINDS[p[0]].pw = [+p[1], +p[2]]; });
var D = RCM.D, U = RCM.U, Dly = RCM.Daily;

function play(sc, attempt, variant) {
  var cr = Dly.createRace(sc, { attempt: attempt }), race = cr.race;
  var trk = race.track, TN = trk.curv.length, steps = 0, rules = race.rules;
  function bot() {
    race.cars.forEach(function (c) {
      if (!c.e.isPlayer || c.status !== 'run') return;
      if (rules.pits && rules.tires && !c.pitReq) {
        if (race.wetness > 0.55 && c.tyre !== 'W') race.command(c.id, 'pit', 'W');
        else if (race.wetness < 0.2 && c.tyre === 'W' && race.raceLeft(c) > 0.3) race.command(c.id, 'pit', 'M');
      }
      var i = Math.floor((((c.d % trk.length) + trk.length) % trk.length) / trk.spacing) % TN;
      var straight = Math.abs(trk.curv[i]) < 0.003 && Math.abs(trk.curv[(i + 20) % TN]) < 0.004;
      if (!straight) return;
      var lastLap = c.lap >= race.laps - 1;
      if (c.turbo > 0 && (lastLap || c.turbo > race.raceLeft(c) * 3.2 || c.draft > 0.35)) race.command(c.id, 'turbo');
      if (rules.energy === 'boost' && c.energy >= 30) race.command(c.id, 'boost');
      else if (rules.energy === 'battery' && c.energy > race.raceLeft(c) * 100 + 12) race.command(c.id, 'boost');
    });
  }
  while (!race.done && steps < 60 * 400) { race.step(1 / 60); steps++; if (variant === 'bot' && steps % 15 === 0) bot(); }
  return Dly.evaluate(sc, race.results());
}

var rows = [], t0 = Date.now(), base = Dly.dayNum(START), MERGE = arg('merge', '');
if (MERGE) {
  MERGE.split(',').forEach(function (f) { rows = rows.concat(JSON.parse(fs.readFileSync(f, 'utf8'))); });
  rows.sort(function (a, b) { return a.i - b.i; });
} else {
  for (var i = 0; i < DAYS; i++) {
    if (PART) { var pp = PART.split('/'); if (i % +pp[1] !== +pp[0]) continue; }
    var key = Dly.keyOfDay(base + i), sc = Dly.scenario(key);
    if (process.argv.indexOf('--calibrate') >= 0) Dly.calibrateSync(sc);
    if (ONLY && ONLY.indexOf(sc.goal.k) < 0) continue;
    var row = { i: i, key: key, tries: TRIES, sc: { classIdx: sc.classIdx, weather: sc.weather, special: sc.special, goal: sc.goal, grid: sc.grid, pw: sc.pw } };
    VARIANTS.forEach(function (v) {
      var ok = 0, med = [0, 0, 0, 0];
      for (var a = 0; a < TRIES; a++) { var ev = play(sc, a, v); if (ev.ok) ok++; med[ev.tier]++; }
      row[v] = { ok: ok, med: med };
    });
    rows.push(row);
  }
  if (arg('json', '')) fs.writeFileSync(arg('json', ''), JSON.stringify(rows));
}
if (MERGE) TRIES = rows[0].tries;
var byKind = {};
rows.forEach(function (row) {
  var sc = row.sc, k = sc.goal.k;
  byKind[k] = byKind[k] || { n: 0 };
  VARIANTS.forEach(function (v) { byKind[k][v] = (byKind[k][v] || 0) + row[v].ok; });
  byKind[k].n++;
  if (!QUIET) {
    var c = D.CLASSES[sc.classIdx], g = sc.goal;
    console.log(row.key + ' ' + (c.short + '    ').slice(0, 5) + ' ' + (sc.weather.type + '   ').slice(0, 6) + ' ' + ((sc.special || '-') + '        ').slice(0, 11) + ' ' +
      ((g.k + (g.n ? g.n : '') + ' P' + sc.grid) + '           ').slice(0, 13) + ' pw' + sc.pw.toFixed(1) + '  ' +
      VARIANTS.map(function (v) { return v + ' ' + ('  ' + Math.round(100 * row[v].ok / TRIES)).slice(-3) + '% (B' + row[v].med[1] + ' S' + row[v].med[2] + ' G' + row[v].med[3] + ')'; }).join('  '));
  }
});
console.log('\n== Summary (' + rows.length + ' days x ' + TRIES + ' tries) ==');
VARIANTS.forEach(function (v) {
  var tot = 0, inr = 0, none = 0, all = 0, n = rows.length;
  rows.forEach(function (r) { var p = r[v].ok / TRIES; tot += p; if (p >= 0.15 && p <= 0.6) inr++; if (r[v].ok === 0) none++; if (r[v].ok === TRIES) all++; });
  console.log(v + ': mean success ' + (100 * tot / n).toFixed(0) + '%, days within 15-60%: ' + inr + '/' + n + ', never met: ' + none + ', always met: ' + all);
});
VARIANTS.forEach(function (v) {
  var m = [0, 0, 0, 0], n = 0;
  rows.forEach(function (r) { for (var k = 0; k < 4; k++) m[k] += r[v].med[k]; n += TRIES; });
  console.log(v + ' medals: gold ' + Math.round(100 * m[3] / n) + '%, silver or better ' + Math.round(100 * (m[2] + m[3]) / n) + '%, bronze or better ' + Math.round(100 * (m[1] + m[2] + m[3]) / n) + '%');
});
console.log('Per goal kind (mean success, days): ' + Object.keys(byKind).sort().map(function (k) {
  return k + ' ' + VARIANTS.map(function (v) { return v + ' ' + Math.round(100 * byKind[k][v] / (byKind[k].n * TRIES)) + '%'; }).join('/') + ' (' + byKind[k].n + ')';
}).join('; '));
console.log('Classes seen: ' + Object.keys(rows.reduce(function (m, r) { m[D.CLASSES[r.sc.classIdx].short] = 1; return m; }, {})).length + ', specials: ' +
  rows.filter(function (r) { return r.sc.special; }).length + ', wet-ish: ' + rows.filter(function (r) { return r.sc.weather.type !== 'dry'; }).length +
  ', distinct goal kinds: ' + Object.keys(byKind).length);
