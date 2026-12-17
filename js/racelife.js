// Race extras that do not belong to the simulation: the replay recorder and
// highlight picker, the weather radar forecast, and the photo album.
RCM.RaceLife = (function () {
  var U = RCM.U, t = RCM.t;

  // ---------- replay recorder ----------
  // 10 samples per second of race time for every car: distance, lateral,
  // status/flags, position, air height; plus wetness and safety car per
  // sample. Fixed-size typed arrays, so memory stays bounded.
  var HZ = 10;
  function recorder(race) {
    var cars = race.cars, n = cars.length;
    var cap = Math.ceil((race.seconds * 1.8 + 15) * HZ);
    var Dd = new Float32Array(cap * n), Lt = new Int8Array(cap * n), Fl = new Uint8Array(cap * n), Ps = new Uint8Array(cap * n), Ah = new Uint8Array(cap * n);
    var Wt = new Uint8Array(cap), Sc = new Uint8Array(cap);
    var k = 0, marks = [], seen = {};
    var ST = { run: 0, pit: 1, fin: 2, dnf: 3 }, STN = ['run', 'pit', 'fin', 'dnf'];
    function write(i) {
      var o = i * n;
      for (var j = 0; j < n; j++) {
        var c = cars[j];
        Dd[o + j] = c.d;
        Lt[o + j] = Math.max(-127, Math.min(127, Math.round((c.lat || 0) * 60)));
        Fl[o + j] = (ST[c.status] || 0) | (c.spinT > 0 ? 4 : 0) | (c.offT > 0 ? 8 : 0) | (c.boostT > 0 || c.turboT > 0 || c.slingT > 0 ? 16 : 0) |
          (c.scOn ? 32 : 0) | (c.sparks > 0 ? 64 : 0) | (c.landT > 0 ? 128 : 0);
        Ps[o + j] = c.pos || 0;
        Ah[o + j] = c.airT > 0 ? Math.round(255 * Math.sin(Math.PI * (1 - c.airT / (c.airMax || 1)))) : 0;
      }
      Wt[i] = Math.round(U.clamp(race.wetness || 0, 0, 1) * 255);
      Sc[i] = race.sc > 0 ? 1 : 0;
    }
    function tick() {
      while (k < cap && race.time >= k / HZ) { write(k); k++; }
      for (var j = 0; j < n; j++) {
        var c = cars[j], s = seen[c.id] || (seen[c.id] = { sl: 0, j: 0 });
        if ((c.slingHit || 0) > s.sl) { s.sl = c.slingHit; marks.push({ t: race.time, type: 'sling', car: c.id }); }
        if (c.e.isPlayer && (c.jumps || 0) > s.j) { s.j = c.jumps; marks.push({ t: race.time, type: 'jump', car: c.id }); }
      }
    }
    // Put the recorded state at time tm onto the race (cars and race fields).
    function apply(tm) {
      if (k < 2) return;
      var f = U.clamp(tm * HZ, 0, k - 1.001), i = Math.floor(f), u = f - i, near = u < 0.5 ? i : i + 1;
      var o = i * n, o2 = (i + 1) * n, on = near * n;
      for (var j = 0; j < n; j++) {
        var c = cars[j], fl = Fl[on + j];
        c.d = Dd[o + j] + (Dd[o2 + j] - Dd[o + j]) * u;
        c.lat = (Lt[o + j] + (Lt[o2 + j] - Lt[o + j]) * u) / 60;
        c.v = Math.max(0, (Dd[o2 + j] - Dd[o + j]) * HZ);
        c.status = STN[fl & 3];
        c.spinT = fl & 4 ? 0.5 : 0; c.offT = fl & 8 ? 0.3 : 0; c.boostT = fl & 16 ? 0.3 : 0; c.turboT = 0; c.slingT = 0;
        c.scOn = !!(fl & 32); c.sparks = fl & 64 ? 0.2 : 0; c.landT = fl & 128 ? 0.3 : 0; c.airT = 0;
        c._rh = (Ah[o + j] + (Ah[o2 + j] - Ah[o + j]) * u) / 255;
        c.pos = Ps[on + j] || c.pos;
      }
      race.wetness = Wt[near] / 255; race.sc = Sc[near] ? 1 : 0; race.flare = 0; race.time = tm;
      race.order = cars.slice().sort(function (a, b) { return a.pos - b.pos; });
    }
    function posAt(tm, j) { var i = Math.min(k - 1, Math.max(0, Math.round(tm * HZ))); return Ps[i * n + j]; }
    function statusAt(tm, j) { var i = Math.min(k - 1, Math.max(0, Math.round(tm * HZ))); return STN[Fl[i * n + j] & 3]; }
    return { tick: tick, apply: apply, posAt: posAt, statusAt: statusAt, marks: marks, length: function () { return k / HZ; }, samples: function () { return k; }, bytes: cap * n * 8 + cap * 2 };
  }

  // ---------- highlight picker ----------
  // Scores moments (start, finish, photo finish, lead changes, the player's
  // passes, crashes, slingshots, jumps, shortcuts) and returns up to 3
  // non-overlapping 5 s clips in race order: { t0, t1, focus, head, text }.
  var CLIP = 5;
  function highlights(race, rec) {
    var cars = race.cars, n = cars.length, end = rec.length();
    var byId = {};
    cars.forEach(function (c, j) { byId[c.id] = j; });
    var nm = function (j) { return cars[j].e.name; };
    var cand = [];
    function add(tm, score, focus, head, text, pass) { cand.push({ pass: !!pass, t: tm, score: score, focus: focus, head: head, text: text }); }
    // The start: who leads after the first seconds.
    var lead5 = 0;
    for (var j = 0; j < n; j++) if (rec.posAt(5, j) === 1) lead5 = j;
    var gained = cars.some(function (c, q) { return c.e.isPlayer && rec.posAt(5, q) < c.grid; });
    add(2.5, gained ? 5 : 4, lead5, t('THE START'), t('{0} leads the field away.', nm(lead5)));
    // Lead changes from the recorded positions.
    var prevLead = -1;
    for (var tm = 6; tm < end; tm += 0.5) {
      var ld = -1;
      for (j = 0; j < n; j++) if (rec.posAt(tm, j) === 1) ld = j;
      if (ld >= 0 && prevLead >= 0 && ld !== prevLead && rec.statusAt(tm, prevLead) === 'run' && rec.statusAt(tm, ld) === 'run') {
        var mineL = cars[ld].e.isPlayer || cars[prevLead].e.isPlayer;
        add(tm, mineL ? 10 : 8, ld, t('LEAD CHANGE'), t('{0} takes the lead from {1}!', nm(ld), nm(prevLead)), true);
      }
      if (ld >= 0) prevLead = ld;
    }
    // Commentary events.
    race.events.forEach(function (ev) {
      var j2 = ev.car != null && byId[ev.car] != null ? byId[ev.car] : -1;
      if (j2 < 0 || ev.t < 4) return;
      if (ev.type === 'pass' && ev.mine) add(ev.t, 6, j2, t('OVERTAKE'), ev.text, true);
      else if (ev.type === 'bad' && (ev.kind === 'crash' || ev.kind === 'bikeCrash' || ev.kind === 'shieldDown')) add(ev.t, ev.mine ? 8 : 6, j2, t('CRASH'), ev.text);
      else if (ev.type === 'bad') add(ev.t, ev.mine ? 3 : 1, j2, t('DRAMA'), ev.text);
      else if (ev.type === 'mistake') add(ev.t, ev.mine ? 3 : 1.5, j2, t('DRAMA'), ev.text);
      else if (ev.type === 'contact' && ev.mine) add(ev.t, 3, j2, t('CONTACT'), ev.text);
      else if (ev.kind === 'shortcut') add(ev.t, 3.5, j2, t('SHORTCUT'), ev.text);
    });
    rec.marks.forEach(function (m) {
      var j3 = byId[m.car];
      if (m.type === 'sling') add(m.t, 5, j3, t('SLINGSHOT'), t('{0} fires the slingshot!', nm(j3)));
      else if (m.type === 'jump') add(m.t, 2.5, j3, t('BIG AIR'), t('{0} flies over the crest.', nm(j3)));
    });
    // The finish and photo finishes.
    var fin = cars.map(function (c, q) { return { c: c, q: q }; }).filter(function (x) { return x.c.status === 'fin' && !x.c.lapped; })
      .sort(function (a, b) { return a.c.finishT - b.c.finishT; });
    if (fin.length) {
      var w = fin[0], ft = w.c.finishT;
      if (fin.length > 1 && fin[1].c.finishT - ft < 0.05) {
        add(ft - 1.5, 11, w.q, t('PHOTO FINISH'), t('{0} beats {1} by {2}s!', w.c.e.name, fin[1].c.e.name, ((fin[1].c.finishT - ft) * race.displayFactor).toFixed(3)));
      } else add(ft - 1.5, 5, w.q, t('THE FINISH'), t('{0} wins!', w.c.e.name));
      for (var f = 1; f < fin.length; f++) {
        var a = fin[f - 1], b = fin[f];
        if (b.c.finishT - a.c.finishT < 0.06 && (a.c.e.isPlayer || b.c.e.isPlayer)) {
          add(b.c.finishT - 1.5, 7, a.c.e.isPlayer ? a.q : b.q, t('PHOTO FINISH'), t('{0} beats {1} by {2}s!', a.c.e.name, b.c.e.name, ((b.c.finishT - a.c.finishT) * race.displayFactor).toFixed(3)));
        }
      }
    }
    // Greedy pick; each pick makes more of the same kind less attractive (variety).
    var pick = [], used = {};
    while (pick.length < 3) {
      var bestC = null, bestS = -1e9;
      cand.forEach(function (cd) {
        if (pick.indexOf(cd) >= 0 || pick.some(function (p) { return Math.abs(p.t - cd.t) < CLIP + 0.5; })) return;
        var sc = cd.score - 3 * (used[cd.head] || 0);
        if (sc > bestS || (sc === bestS && cd.t < bestC.t)) { bestS = sc; bestC = cd; }
      });
      if (!bestC) break;
      pick.push(bestC); used[bestC.head] = (used[bestC.head] || 0) + 1;
    }
    pick.sort(function (x, y) { return x.t - y.t; });
    return pick.map(function (p) {
      var t0 = U.clamp(p.t - 3, 0, Math.max(0, end - CLIP)), t1 = Math.min(end, t0 + CLIP);
      return { pass: p.pass, t0: t0, t1: t1, at: p.t, focus: p.focus, head: p.head, text: p.text, score: p.score };
    });
  }

  // ---------- weather radar ----------
  // Forecast of the weather over the race from the real rolled weather. A
  // change (rain starting, track drying) is shown as a band lo..hi around a
  // centre c (race seconds); the error shrinks as the moment approaches and
  // with a better chief engineer, and is zero once it happens, so the band
  // always contains the true time. o: { w, seconds, now, eng, seed, chance }.
  function forecast(o) {
    var w = o.w || { type: 'dry' }, S = o.seconds || 60, now = o.now || 0, eng = U.clamp(o.eng || 1, 1, 10);
    var out = { wetStart: w.type === 'wet' || w.type === 'drying', trans: null, maybe: 0, seconds: S, now: now };
    if (w.type === 'rain' || w.type === 'drying') {
      var T = (w.at || 0.5) * S, dist = Math.max(0, T - now);
      var r = U.rng((o.seed || 1) + 313), bias = r.range(-0.85, 0.85);
      var sig = dist * (0.6 - 0.045 * eng);
      var c = T + bias * sig, half = dist > 0 ? sig + 1 : 0;
      out.trans = { c: c, lo: c - half, hi: c + half, toWet: w.type === 'rain', known: dist <= 0 };
    } else if (w.type === 'dry' && (o.chance || 0) >= 30) {
      out.maybe = (o.chance / 100) * Math.max(0, 1 - now / (S * 0.35));
    }
    return out;
  }
  var C_DRY = 'rgba(255,205,80,0.55)', C_WET = 'rgba(63,141,224,0.95)';
  // HTML strip from time `from` to `to` (race seconds), lap ticks, label.
  function radarHtml(fc, from, to, laps, compact) {
    var span = Math.max(1, to - from), pc = function (x) { return U.clamp((x - from) / span * 100, 0, 100).toFixed(1); };
    var a = fc.wetStart ? C_WET : C_DRY, b = fc.wetStart ? C_DRY : C_WET, tr = fc.trans, bg, unc = '';
    if (!tr) bg = a;
    else {
      var lo = Math.max(from, Math.min(tr.lo, tr.hi)), hi = Math.max(from, tr.hi);
      bg = 'linear-gradient(90deg,' + a + ' 0%,' + a + ' ' + pc(lo) + '%,' + b + ' ' + pc(hi) + '%,' + b + ' 100%)';
      if (!tr.known && hi > from) unc = '<i class="rb-unc" data-lo="' + tr.lo.toFixed(2) + '" data-hi="' + tr.hi.toFixed(2) + '" style="left:' + pc(lo) + '%;width:' + Math.max(1, pc(hi) - pc(lo)) + '%"></i>';
    }
    var maybe = fc.maybe > 0.02 ? '<i class="rb-maybe" style="opacity:' + Math.min(0.9, fc.maybe * 1.4).toFixed(2) + '"></i>' : '';
    var ticks = '', lapT = fc.seconds / laps;
    for (var l = 1; l < laps; l++) { var x = l * lapT; if (x > from && x < to) ticks += '<b style="left:' + pc(x) + '%"></b>'; }
    var lapOf = function (x) { return U.clamp(Math.floor(x / lapT) + 1, 1, laps); };
    var lbl;
    if (!tr) lbl = fc.wetStart ? t('Wet all race') : fc.maybe > 0.05 ? t('Showers possible') : t('Dry all race');
    else if (tr.known || tr.hi <= fc.now) lbl = tr.toWet ? t('Raining now') : t('Drying now');
    else {
      var l0 = lapOf(Math.max(fc.now, tr.lo)), l1 = lapOf(tr.hi);
      lbl = (tr.toWet ? t('Rain') : t('Drying')) + ' ' + (l0 === l1 ? t('lap {0}', l0) : t('laps {0}-{1}', l0, l1));
    }
    return '<div class="radar' + (compact ? ' compact' : '') + '"><span class="rb-l">' + (compact ? '&#128225; ' : '') + lbl + '</span><div class="rb-bar" style="background:' + bg + '">' + maybe + unc + ticks +
      '<span class="rb-fin"></span></div></div>';
  }

  // ---------- photo album (own localStorage key, not in the save) ----------
  var ALBUM_KEY = 'rcm_album', ALBUM_MAX = 6;
  function album() {
    try { var a = JSON.parse(localStorage.getItem(ALBUM_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function writeAlbum(list) {
    while (true) {
      try { localStorage.setItem(ALBUM_KEY, JSON.stringify(list)); return true; } catch (e) {
        if (list.length <= 1) return false;
        list.pop(); // storage full: drop the oldest photo and try again
      }
    }
  }
  // Adds a photo { img (jpeg data URL), title }; returns 'ok', 'trimmed' or 'full'.
  function albumAdd(p) {
    var list = album(), before = list.length;
    list.unshift({ id: 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1e4), at: Date.now(), img: p.img, title: p.title || '' });
    while (list.length > ALBUM_MAX) list.pop();
    if (!writeAlbum(list)) return 'full';
    return list.length < Math.min(ALBUM_MAX, before + 1) ? 'trimmed' : 'ok';
  }
  function albumDel(id) { writeAlbum(album().filter(function (p) { return p.id !== id; })); }

  // Colour filters applied to the composed photo (pixel loop, works everywhere).
  var FILTERS = ['none', 'vivid', 'bw', 'sunset'];
  var FILTER_CSS = { none: '', vivid: 'saturate(1.6) contrast(1.12)', bw: 'grayscale(1) contrast(1.18)', sunset: 'sepia(0.35) saturate(1.5) hue-rotate(-14deg) brightness(1.04)' };
  function applyFilter(g, w, h, name) {
    if (!name || name === 'none') return;
    var im = g.getImageData(0, 0, w, h), d = im.data;
    for (var i = 0; i < d.length; i += 4) {
      var r = d[i], gg = d[i + 1], b = d[i + 2], l = 0.299 * r + 0.587 * gg + 0.114 * b;
      if (name === 'bw') { var v = (l - 128) * 1.18 + 128; r = gg = b = v; }
      else if (name === 'vivid') {
        r = l + (r - l) * 1.6; gg = l + (gg - l) * 1.6; b = l + (b - l) * 1.6;
        r = (r - 128) * 1.12 + 128; gg = (gg - 128) * 1.12 + 128; b = (b - 128) * 1.12 + 128;
      } else if (name === 'sunset') {
        var y = (i / 4 / w | 0) / h; // warm sky at the top, purple dusk at the bottom
        r = r * 1.14 + 24 - 8 * y; gg = gg * 0.95 + 8 - 10 * y; b = b * 0.8 + 4 + 16 * y;
      }
      d[i] = r < 0 ? 0 : r > 255 ? 255 : r; d[i + 1] = gg < 0 ? 0 : gg > 255 ? 255 : gg; d[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
    }
    g.putImageData(im, 0, 0);
  }

  return { recorder: recorder, highlights: highlights, forecast: forecast, radarHtml: radarHtml, album: album, albumAdd: albumAdd, albumDel: albumDel,
    FILTERS: FILTERS, FILTER_CSS: FILTER_CSS, applyFilter: applyFilter, ALBUM_MAX: ALBUM_MAX };
})();
