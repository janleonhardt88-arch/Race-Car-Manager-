// Procedural track generation. A track is a closed loop resampled to evenly
// spaced points with heading and curvature, which the simulation uses to
// compute corner speeds.
RCM.Track = (function () {
  var U = RCM.U;
  var SPACING = 2;

  function catmull(p0, p1, p2, p3, t) {
    var t2 = t * t, t3 = t2 * t;
    return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  }

  function generate(cls, idx, seed) {
    var r = U.rng(seed);
    var style = r.pick(['round', 'long', 'twisty', 'kidney']);
    var n = r.int(9, 14);
    var R = r.range(250, 340);
    var ctrl = [];
    var rad = [];
    for (var i = 0; i < n; i++) rad.push(r.range(0.55, 1.0));
    // Smooth radii a little so neighbours don't fold back on each other.
    for (var pass = 0; pass < 2; pass++) {
      var nr = [];
      for (i = 0; i < n; i++) nr.push((rad[(i + n - 1) % n] + rad[i] * 2 + rad[(i + 1) % n]) / 4);
      rad = nr;
    }
    if (style === 'twisty') for (i = 0; i < n; i += 2) rad[i] *= r.range(0.7, 0.85);
    for (i = 0; i < n; i++) {
      var a = (i / n) * Math.PI * 2 + r.range(-0.18, 0.18) * (Math.PI * 2 / n);
      var rr = R * rad[i];
      var sx = 1, sy = 1;
      if (style === 'long') { sx = 1.35; sy = 0.7; }
      if (style === 'kidney') { rr *= (1 - 0.35 * Math.max(0, Math.sin(a * 2 + 1))); }
      ctrl.push({ x: Math.cos(a) * rr * sx, y: Math.sin(a) * rr * sy });
    }

    // Dense sampling of the spline.
    var dense = [];
    for (i = 0; i < n; i++) {
      var p0 = ctrl[(i + n - 1) % n], p1 = ctrl[i], p2 = ctrl[(i + 1) % n], p3 = ctrl[(i + 2) % n];
      for (var k = 0; k < 40; k++) {
        var t = k / 40;
        dense.push({ x: catmull(p0.x, p1.x, p2.x, p3.x, t), y: catmull(p0.y, p1.y, p2.y, p3.y, t) });
      }
    }
    // Resample by arc length.
    var pts = [dense[0]];
    var acc = 0;
    for (i = 1; i <= dense.length; i++) {
      var a0 = dense[i - 1], a1 = dense[i % dense.length];
      var dx = a1.x - a0.x, dy = a1.y - a0.y;
      var d = Math.sqrt(dx * dx + dy * dy);
      var pos = 0;
      while (acc + (d - pos) >= SPACING) {
        var need = SPACING - acc;
        pos += need;
        var f = pos / d;
        pts.push({ x: a0.x + dx * f, y: a0.y + dy * f });
        acc = 0;
      }
      acc += d - pos;
    }
    if (pts.length > 2) pts.pop();
    var N = pts.length;

    // Headings and signed curvature.
    var hx = new Float32Array(N), hy = new Float32Array(N), ang = new Float32Array(N), curv = new Float32Array(N);
    for (i = 0; i < N; i++) {
      var pa = pts[(i + N - 1) % N], pb = pts[(i + 1) % N];
      var ex = pb.x - pa.x, ey = pb.y - pa.y, el = Math.sqrt(ex * ex + ey * ey) || 1;
      hx[i] = ex / el; hy[i] = ey / el; ang[i] = Math.atan2(ey, ex);
    }
    var W = 4;
    for (i = 0; i < N; i++) {
      var d1 = ang[(i + W) % N] - ang[(i + N - W) % N];
      while (d1 > Math.PI) d1 -= Math.PI * 2;
      while (d1 < -Math.PI) d1 += Math.PI * 2;
      curv[i] = d1 / (2 * W * SPACING);
    }
    // Smooth curvature.
    var sc = new Float32Array(N);
    for (i = 0; i < N; i++) {
      var sum = 0;
      for (k = -3; k <= 3; k++) sum += curv[(i + k + N) % N];
      sc[i] = sum / 7;
    }
    curv = sc;

    // Put the start/finish line in the middle of the longest straight.
    var best = 0, bestLen = 0, run = 0, runStart = 0;
    for (i = 0; i < N * 2; i++) {
      var ii = i % N;
      if (Math.abs(curv[ii]) < 0.0035) {
        if (run === 0) runStart = i;
        run++;
        if (run > bestLen && run < N) { bestLen = run; best = runStart + Math.floor(run * 0.35); }
      } else run = 0;
    }
    var off = best % N;
    function rot(arr) {
      var out = new Float32Array(N);
      for (var q = 0; q < N; q++) out[q] = arr[(q + off) % N];
      return out;
    }
    var xs = new Float32Array(N), ys = new Float32Array(N);
    for (i = 0; i < N; i++) { xs[i] = pts[(i + off) % N].x; ys[i] = pts[(i + off) % N].y; }
    hx = rot(hx); hy = rot(hy); curv = rot(curv);

    // Make all tracks run clockwise on screen for consistency of pit lane side.
    var area = 0;
    for (i = 0; i < N; i++) { var j = (i + 1) % N; area += xs[i] * ys[j] - xs[j] * ys[i]; }
    var dir = area > 0 ? 1 : -1; // >0 = clockwise in screen coords (y down)

    var minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
    for (i = 0; i < N; i++) {
      if (xs[i] < minX) minX = xs[i]; if (xs[i] > maxX) maxX = xs[i];
      if (ys[i] < minY) minY = ys[i]; if (ys[i] > maxY) maxY = ys[i];
    }
    var margin = 90;
    for (i = 0; i < N; i++) { xs[i] -= minX - margin; ys[i] -= minY - margin; }

    // Corner statistics -> character and ideal setup.
    var straight = 0, slow = 0;
    for (i = 0; i < N; i++) {
      var c = Math.abs(curv[i]);
      if (c < 0.004) straight++;
      if (c > 0.014) slow++;
    }
    var straightFrac = straight / N, slowFrac = slow / N;
    var idealSetup = Math.round(U.clamp(50 + (slowFrac * 260) - (straightFrac - 0.45) * 150, 8, 92));
    var character = idealSetup > 62 ? 'Technical' : idealSetup < 38 ? 'High speed' : 'Balanced';
    // Three setup dimensions (dry baseline; the weather forecast shifts them,
    // see RCM.Game.setupIdeal). Wings = the classic downforce number above.
    // Gearing: long straights want long gears (low), hairpins short ones (high).
    // Suspension: kerb-heavy direction changes want it soft (low), smooth fast
    // sweepers stiff (high). A separate rng keeps the track layout unchanged.
    var r2 = U.rng(seed + 31);
    var entries = 0, inC = false;
    for (i = 0; i < N; i++) {
      var ca = Math.abs(curv[i]) > 0.007;
      if (ca && !inC) entries++;
      inC = ca;
    }
    var longFrac = bestLen / N, cornerDens = entries / N * 100;
    var idealGear = Math.round(U.clamp(34 + slowFrac * 160 - (longFrac - 0.16) * 160 + r2.range(-10, 10), 8, 92));
    var idealSusp = Math.round(U.clamp(30 + (straightFrac - 0.45) * 90 - (cornerDens - 2.4) * 9 - (cls.rules.gravel ? 22 : 0) + r2.range(-10, 10), 8, 92));

    // Boost pads on the longest straights (future classes).
    var pads = [];
    if (cls.rules.pads) {
      run = 0;
      var runs = [];
      for (i = 0; i < N; i++) {
        if (Math.abs(curv[i]) < 0.004) run++;
        else { if (run > 25) runs.push({ end: i, len: run }); run = 0; }
      }
      if (run > 25) runs.push({ end: N, len: run });
      runs.sort(function (a, b) { return b.len - a.len; });
      for (i = 0; i < Math.min(3, runs.length); i++) {
        var mid = runs[i].end - Math.floor(runs[i].len / 2);
        if (mid < 30 || mid > N - 30) mid = runs[i].end - Math.floor(runs[i].len * 0.75);
        pads.push({ i: (mid + N) % N, side: r.pick([-1, 1]) * r.range(0, 0.25) });
      }
    }

    var themes = cls.themes;
    var theme = themes[idx % themes.length];

    return {
      id: cls.id + '_' + idx,
      name: (RCM.D.TRACK_NAMES[cls.id] || ['Track'])[idx % (RCM.D.TRACK_NAMES[cls.id] || ['x']).length],
      seed: seed, theme: theme, n: N, spacing: SPACING, length: N * SPACING,
      x: xs, y: ys, hx: hx, hy: hy, curv: curv, dir: dir,
      w: maxX - minX + margin * 2, h: maxY - minY + margin * 2,
      width: cls.width, pads: pads,
      pitIn: N - Math.round(70 / SPACING), pitOut: Math.round(70 / SPACING),
      idealSetup: idealSetup, character: character,
      ideal: { w: idealSetup, g: idealGear, u: idealSusp },
      gravel: !!cls.rules.gravel
    };
  }

  var cache = {};
  function get(classIdx, trackIdx) {
    var key = classIdx + ':' + trackIdx;
    if (!cache[key]) {
      var cls = RCM.D.CLASSES[classIdx];
      cache[key] = generate(cls, trackIdx, 1000 + classIdx * 137 + trackIdx * 7919);
    }
    return cache[key];
  }

  function count(classIdx) {
    var cls = RCM.D.CLASSES[classIdx];
    return (RCM.D.TRACK_NAMES[cls.id] || [1, 2, 3]).length;
  }

  return { get: get, count: count, SPACING: SPACING };
})();
