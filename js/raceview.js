// Race screen: renders the simulation top-down in pixel art, shows the live
// leaderboard and lets the player give live commands to their drivers.
RCM.RaceView = (function () {
  var U = RCM.U, D = RCM.D, A = RCM.Audio, SP = RCM.Sprites, t = RCM.t;
  var VW = 224, VH = 164; // internal canvas resolution

  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }

  function start(root, opts) {
    var race = opts.race, track = race.track, cls = race.cls, rules = cls.rules;
    var rt = SP.renderTrack(track, cls);
    var night = !!opts.night;
    var L = track.length, N = track.n, TW = track.width;
    var mine = race.cars.filter(function (c) { return c.e.isPlayer; });
    var focus = mine[0] || race.cars[0];
    var speed = 1, paused = false, phase = 'countdown', countdown = 0, lights = 0;
    var overview = false;
    var cam = { x: 0, y: 0 };
    var particles = [];
    var evSeen = 0;
    var last = 0, acc = 0, boardT = 0, alive = true;
    var radioFlags = {};
    var raf;

    // ---------- DOM ----------
    root.innerHTML = '';
    var wrap = el('div', 'race');
    var top = el('div', 'race-top');
    var lapEl = el('div', 'race-lap', t('LAP {0}/{1}', 0, race.laps));
    var infoEl = el('div', 'race-info', '');
    var speedBtns = el('div', 'race-speed');
    [1, 2, 4].forEach(function (s) {
      var b = el('button', 'btn-mini' + (s === 1 ? ' on' : ''), s + 'x');
      b.onclick = function () { A.sfx('click'); speed = s; paused = false; refreshSpeed(); };
      b.dataset.s = s;
      speedBtns.appendChild(b);
    });
    var pauseBtn = el('button', 'btn-mini', '||');
    pauseBtn.onclick = function () { A.sfx('click'); paused = !paused; refreshSpeed(); };
    speedBtns.appendChild(pauseBtn);
    var skipBtn = el('button', 'btn-mini', '&#9654;&#9654;|');
    skipBtn.title = 'Skip to end';
    skipBtn.onclick = function () {
      if (phase !== 'race') return;
      // Two taps to skip: first tap arms the button.
      if (!skipBtn.classList.contains('armed')) {
        skipBtn.classList.add('armed'); skipBtn.innerHTML = t('SKIP?');
        ticker.textContent = t('Tap SKIP? again to jump to the finish. Your drivers keep their current orders.');
        setTimeout(function () { skipBtn.classList.remove('armed'); skipBtn.innerHTML = '&#9654;&#9654;|'; }, 2500);
        return;
      }
      var guard = 0;
      while (!race.done && guard++ < 60 * 300) { race.step(1 / 60); autoRadio(true); }
      processEvents(true);
    };
    speedBtns.appendChild(skipBtn);
    top.appendChild(lapEl); top.appendChild(infoEl); top.appendChild(speedBtns);

    var cwrap = el('div', 'race-canvas-wrap');
    var canvas = el('canvas', 'race-canvas');
    canvas.width = VW; canvas.height = VH;
    var g = canvas.getContext('2d');
    g.imageSmoothingEnabled = false;
    cwrap.appendChild(canvas);
    var lightsEl = el('div', 'race-lights');
    for (var li = 0; li < 5; li++) lightsEl.appendChild(el('span', 'light'));
    cwrap.appendChild(lightsEl);
    var viewBtn = el('button', 'btn-mini race-view-btn', t('MAP'));
    viewBtn.onclick = function () { A.sfx('click'); overview = !overview; viewBtn.textContent = overview ? t('CAM') : t('MAP'); };
    cwrap.appendChild(viewBtn);
    var focusEl = el('div', 'race-focus', '');
    cwrap.appendChild(focusEl);
    var bannerEl = el('div', 'race-banner', '');
    cwrap.appendChild(bannerEl);

    var ticker = el('div', 'race-ticker', t('Drivers, start your engines!'));
    var board = el('div', 'race-board');
    var controls = el('div', 'race-controls');

    wrap.appendChild(top); wrap.appendChild(cwrap); wrap.appendChild(ticker); wrap.appendChild(board); wrap.appendChild(controls);
    root.appendChild(wrap);

    function refreshSpeed() {
      Array.prototype.forEach.call(speedBtns.querySelectorAll('button[data-s]'), function (b) {
        b.classList.toggle('on', !paused && +b.dataset.s === speed);
      });
      pauseBtn.classList.toggle('on', paused);
    }

    // Leaderboard rows.
    var rows = {};
    race.cars.forEach(function (c) {
      var r = el('div', 'row' + (c.e.isPlayer ? ' mine' : ''));
      r.innerHTML = '<span class="pos"></span><span class="stripe" style="background:' + c.e.color + '"></span>' +
        '<span class="nm">' + c.e.name + '</span><span class="tyre"></span><span class="gap"></span>';
      r.onclick = function () { focus = c; A.sfx('click'); };
      board.appendChild(r);
      rows[c.id] = { el: r, pos: r.querySelector('.pos'), gap: r.querySelector('.gap'), tyre: r.querySelector('.tyre') };
    });

    // Driver control panels.
    var panels = mine.map(function (c) {
      var p = el('div', 'ctrl');
      p.style.borderColor = c.e.color;
      var head = el('div', 'ctrl-head');
      head.innerHTML = '<span class="ctrl-name">' + c.e.name + '</span><span class="ctrl-pos"></span><span class="ctrl-stat"></span>';
      head.onclick = function () { focus = c; };
      p.appendChild(head);
      var btnRow = el('div', 'ctrl-btns');
      var modes = ['SAVE', 'NORM', 'PUSH'].map(function (label, m) {
        var b = el('button', 'btn-mode' + (m === 1 ? ' on' : ''), t(label));
        b.onclick = function () { A.sfx('click'); race.command(c.id, 'mode', m); syncPanel(); };
        btnRow.appendChild(b);
        return b;
      });
      var pitBtn = null, boostBtn = null, pitMenu = null;
      if (rules.pits) {
        pitBtn = el('button', 'btn-pit', rules.shield ? t('RECHARGE') : t('PIT'));
        pitBtn.onclick = function () {
          A.sfx('click');
          if (c.pitReq) { race.command(c.id, 'pit', null); syncPanel(); return; }
          if (rules.shield) { race.command(c.id, 'pit', 'R'); syncPanel(); return; }
          pitMenu.classList.toggle('open');
        };
        btnRow.appendChild(pitBtn);
        if (!rules.shield) {
          pitMenu = el('div', 'pit-menu');
          var comps = ['S', 'M', 'H'];
          if (rules.weather) comps.push('W');
          comps.forEach(function (k) {
            var b = el('button', 'tyre-btn', '<i style="background:' + D.TYRES[k].color + '"></i>' + t(D.TYRES[k].name));
            b.onclick = function () { A.sfx('radio'); race.command(c.id, 'pit', k); pitMenu.classList.remove('open'); syncPanel(); };
            pitMenu.appendChild(b);
          });
          p.appendChild(pitMenu);
        }
      }
      if (rules.energy !== 'none') {
        boostBtn = el('button', 'btn-boost', rules.energy === 'battery' ? t('ATTACK') : t('BOOST'));
        boostBtn.onclick = function () {
          if (race.command(c.id, 'boost')) A.sfx('boost'); else A.sfx('error');
          syncPanel();
        };
        btnRow.appendChild(boostBtn);
      }
      var turboBtn = null;
      if (rules.energy === 'none') {
        turboBtn = el('button', 'btn-turbo', '');
        turboBtn.onclick = function () {
          if (race.command(c.id, 'turbo')) { A.sfx('turbo'); A.voice && A.voice('turbo'); try { navigator.vibrate && navigator.vibrate(30); } catch (e) { /* ignore */ } } else A.sfx('error');
          syncPanel();
        };
        btnRow.appendChild(turboBtn);
      }
      p.appendChild(btnRow);
      var bars = el('div', 'ctrl-bars');
      p.appendChild(bars);
      controls.appendChild(p);
      return { car: c, el: p, modes: modes, pitBtn: pitBtn, boostBtn: boostBtn, turboBtn: turboBtn, pitWas: false, head: head, bars: bars };
    });

    function syncPanel() {
      panels.forEach(function (pn) {
        var c = pn.car;
        pn.modes.forEach(function (b, m) { b.classList.toggle('on', c.mode === m); });
        var out = c.status === 'dnf' || c.status === 'fin';
        pn.el.classList.toggle('out', out);
        if (pn.pitBtn) {
          pn.pitBtn.classList.toggle('on', !!c.pitReq || c.status === 'pit');
          pn.pitBtn.textContent = c.status === 'pit' ? t('IN PIT') : c.pitReq ? (rules.shield ? t('BOXING') : t('BOX {0}', t(D.TYRES[c.pitReq].name).charAt(0))) : (rules.shield ? t('RECHARGE') : t('PIT'));
        }
        if (pn.turboBtn) {
          var dots = '';
          for (var td = 0; td < 3; td++) dots += td < c.turbo ? '●' : '○';
          var tb = pn.turboBtn;
          tb.innerHTML = t('TURBO') + '<br><span class="tdots">' + dots + '</span>';
          var tOff = c.turbo <= 0 || race.sc > 0 || c.status !== 'run' || race.time < 4;
          tb.disabled = tOff && c.turboT <= 0;
          tb.classList.toggle('ready', !tOff && c.turboT <= 0);
          tb.classList.toggle('on', c.turboT > 0);
        }
        if (c.status === 'pit' && c.pitPhase === 2) { if (!pn.pitWas) { pn.pitWas = true; A.sfx('pitstop'); } } else pn.pitWas = false;
        if (pn.boostBtn) {
          var ready = rules.energy === 'boost' ? c.energy >= 30 : c.energy >= 8;
          pn.boostBtn.classList.toggle('ready', ready && c.boostT <= 0);
          pn.boostBtn.classList.toggle('on', c.boostT > 0);
        }
      });
    }

    function updatePanels() {
      panels.forEach(function (pn) {
        var c = pn.car;
        pn.head.querySelector('.ctrl-pos').textContent = c.status === 'dnf' ? t('DNF') : 'P' + c.pos;
        var st = '';
        if (c.status === 'fin') st = t('FINISHED');
        else if (c.status === 'dnf') st = t(c.dnf);
        pn.head.querySelector('.ctrl-stat').textContent = st;
        var html = '';
        if (rules.tires) {
          var w = Math.max(0, 1 - c.wear);
          html += bar(t('Tyre'), w, w < 0.25 ? '#e8443a' : w < 0.5 ? '#f2c94c' : '#3fbf6a', D.TYRES[c.tyre].color);
        }
        if (rules.shield) html += bar(t('Shield'), c.shield / 100, c.shield < 30 ? '#e8443a' : '#4ff0ff');
        if (rules.energy === 'battery') {
          var need = race.raceLeft(c) * 100;
          var low = c.energy < need - 2;
          html += bar(low ? t('Batt LOW') : t('Battery'), c.energy / 100, low ? '#e8443a' : '#3fbf6a');
        }
        if (rules.energy === 'boost') html += bar(t('Boost'), c.energy / 100, '#ffb020');
        pn.bars.innerHTML = html;
      });
      syncPanel();
    }

    function bar(label, v, col, dot, extra) {
      v = U.clamp(v, 0, 1);
      return '<div class="bar"><span class="bl">' + (dot ? '<i style="background:' + dot + '"></i>' : '') + label + '</span>' +
        '<span class="bt"><span style="width:' + Math.round(v * 100) + '%;background:' + col + '"></span></span>' +
        '<span class="bv">' + (extra || Math.round(v * 100) + '%') + '</span></div>';
    }

    // ---------- events / ticker ----------
    function processEvents(silent) {
      while (evSeen < race.events.length) {
        var ev = race.events[evSeen++];
        if (silent) continue;
        ticker.textContent = ev.text;
        ticker.className = 'race-ticker t-' + ev.type + (ev.mine ? ' mine' : '');
        if (ev.type === 'bad' && ev.mine) A.sfx('crash');
        else if (ev.type === 'bad') A.sfx('spin');
        else if (ev.type === 'mistake' && ev.mine) A.sfx('spin');
        else if (ev.type === 'pass' && ev.mine) {
          var car = race.cars.filter(function (c) { return c.id === ev.car; })[0];
          A.sfx(car && car.e.isPlayer ? 'overtake' : 'lost');
        } else if (ev.type === 'contact' && ev.mine) {
          A.sfx('contact');
        } else if (ev.type === 'pit' && ev.mine) { A.sfx('pit'); A.voice && A.voice('box'); }
        else if (ev.type === 'win') A.sfx('flag');
        else if (ev.type === 'sc') A.sfx('light');
        if (ev.type === 'info' && race.lastLapAnnounced && !race._voicedLast) { race._voicedLast = true; A.voice && A.voice('lastlap'); }
      }
      if (silent && race.events.length) ticker.textContent = race.events[race.events.length - 1].text;
    }

    function radio(c, key, text) {
      if (radioFlags[c.id + key]) return;
      radioFlags[c.id + key] = true;
      race.events.push({ t: race.time, text: t('[RADIO] {0}: {1}', c.e.name, t(text)), type: 'radio', car: c.id, mine: true });
      A.sfx('radio');
    }

    function autoRadio() {
      mine.forEach(function (c) {
        if (c.status !== 'run') return;
        if (rules.tires && c.wear > 0.8 && rules.pits) radio(c, 'tyre', 'These tyres are finished! Box?');
        if (rules.tires && !rules.pits && c.wear > 0.85) radio(c, 'tyre2', 'Tyres are cooked. Should I take it easy?');
        if (rules.tires && race.wetness > 0.45 && c.tyre !== 'W' && rules.pits) radio(c, 'wet', 'It\'s raining! I need wets!');
        if (rules.tires && race.wetness < 0.2 && c.tyre === 'W' && race.time > 10 && rules.pits) radio(c, 'dry', 'Track is drying, wets are melting!');
        if (rules.shield && c.shield < 40) radio(c, 'shield', 'Shield critical! Recharge?');
        if (rules.energy === 'battery' && c.energy < race.raceLeft(c) * 100 - 6 && race.time > 8) radio(c, 'bat', 'Battery won\'t last! Switch to SAVE!');
      });
    }

    // ---------- geometry ----------
    function carPos(c) {
      var s = ((c.d % L) + L) % L;
      var f = s / track.spacing;
      var i0 = Math.floor(f) % N, i1 = (i0 + 1) % N, t = f - Math.floor(f);
      var x = track.x[i0] + (track.x[i1] - track.x[i0]) * t;
      var y = track.y[i0] + (track.y[i1] - track.y[i0]) * t;
      var hx = track.hx[i0], hy = track.hy[i0];
      var off = c.lat * TW * 0.35;
      return { x: x - hy * off, y: y + hx * off, a: Math.atan2(hy, hx) };
    }

    // ---------- render ----------
    // Gemini art once loaded (cached per vehicle + team colours inside Sprites), else the code-drawn sprite.
    function sprite(c) {
      return SP.raceSprite(cls.vehicle, c.e.color, c.e.color2 || U.shade(c.e.color, -60), c.e.helmet);
    }

    var darkCv = SP.makeCanvas(VW, VH), dg = darkCv.getContext('2d');
    var mini = SP.miniMap(track, 52, 'rgba(255,255,255,0.7)');

    function spawn(x, y, vx, vy, life, color, size) {
      if (particles.length > 260) return;
      particles.push({ x: x, y: y, vx: vx, vy: vy, life: life, max: life, color: color, size: size || 1 });
    }

    function render(dt) {
      var vw = VW, vh = VH;
      g.imageSmoothingEnabled = false;
      g.fillStyle = rt.theme.ground; g.fillRect(0, 0, vw, vh);
      var scale, ox, oy;
      if (overview) {
        scale = Math.min(vw / track.w, vh / track.h);
        ox = (vw - track.w * scale) / 2; oy = (vh - track.h * scale) / 2;
        g.imageSmoothingEnabled = true;
        g.drawImage(rt.canvas, ox, oy, track.w * scale, track.h * scale);
        g.imageSmoothingEnabled = false;
      } else {
        var fp = carPos(focus);
        var k = Math.min(1, dt * 6);
        if (cam.x === 0 && cam.y === 0) { cam.x = fp.x; cam.y = fp.y; }
        cam.x += (fp.x - cam.x) * k; cam.y += (fp.y - cam.y) * k;
        ox = Math.round(vw / 2 - cam.x); oy = Math.round(vh / 2 - cam.y);
        scale = 1;
        g.drawImage(rt.canvas, -ox, -oy, vw, vh, 0, 0, vw, vh);
      }

      // Cars.
      var order = race.cars.slice().sort(function (a, b) { return (a.status === 'dnf' ? 0 : 1) - (b.status === 'dnf' ? 0 : 1); });
      order.forEach(function (c) {
        var p = carPos(c);
        var sx = ox + p.x * scale, sy = oy + p.y * scale;
        if (sx < -20 || sy < -20 || sx > vw + 20 || sy > vh + 20) return;
        if (overview) {
          g.fillStyle = c.e.isPlayer ? '#ffffff' : '#000000';
          g.fillRect(Math.round(sx) - 2, Math.round(sy) - 2, 5, 5);
          g.fillStyle = c.status === 'dnf' ? '#555' : c.e.color;
          g.fillRect(Math.round(sx) - 1, Math.round(sy) - 1, 3, 3);
          return;
        }
        var spr = sprite(c);
        var ang = p.a;
        if (c.spinT > 0) { c._spin = (c._spin || 0) + dt * 14; ang += c._spin; } else c._spin = 0;
        if (c.status === 'dnf') ang += 0.6;
        if (c.offT > 0) ang += Math.sin(race.time * 30) * 0.15;
        g.save();
        g.translate(Math.round(sx), Math.round(sy));
        g.rotate(ang);
        // Shadow.
        g.globalAlpha = 0.3; g.fillStyle = '#000';
        g.fillRect(-spr.width / 2 + 1, -spr.height / 2 + 2, spr.width, spr.height);
        g.globalAlpha = c.status === 'dnf' ? 0.55 : 1;
        if (rules.shield && cls.vehicle !== 'hover') { /* hovering craft */ g.translate(0, -1); }
        g.drawImage(spr, -Math.floor(spr.width / 2), -Math.floor(spr.height / 2));
        g.restore();
        g.globalAlpha = 1;
        // Player marker.
        if (c.e.isPlayer && c.status !== 'dnf') {
          g.fillStyle = '#ffffff';
          g.fillRect(Math.round(sx) - 1, Math.round(sy) - 11, 3, 1);
          g.fillRect(Math.round(sx), Math.round(sy) - 10, 1, 1);
        }
        // Particles.
        var bx = sx - Math.cos(p.a) * spr.width / 2, by = sy - Math.sin(p.a) * spr.width / 2;
        if (c.spinT > 0 || c.offT > 0) spawn(bx, by, U.R.range(-6, 6), U.R.range(-6, 6), 0.6, track.gravel || c.offT > 0 ? '#c8a878' : '#dddddd', 2);
        if (c.sparks > 0) spawn(sx, sy, U.R.range(-30, 30), U.R.range(-30, 30), 0.25, U.R.pick(['#ffe640', '#ff9a20', '#fff']), 1);
        if (c.turboT > 0 && c.status === 'run') {
          spawn(bx, by, -Math.cos(p.a) * 30 + U.R.range(-6, 6), -Math.sin(p.a) * 30 + U.R.range(-6, 6), 0.3, U.R.pick(['#ff5a1e', '#ffb020', '#fff2a0']), 3);
          spawn(bx, by, -Math.cos(p.a) * 18, -Math.sin(p.a) * 18, 0.2, '#ffffff', 2);
        }
        if (c.boostT > 0 && c.status === 'run') spawn(bx, by, -Math.cos(p.a) * 20, -Math.sin(p.a) * 20, 0.25, U.R.pick(['#4ff0ff', '#ffffff', '#ffb020']), 2);
        if (track.gravel && c.v > race.K * 0.5 && U.R.chance(0.4)) spawn(bx, by, U.R.range(-4, 4), U.R.range(-4, 4), 0.5, '#b8946a', 2);
        if (race.wetness > 0.4 && c.v > race.K * 0.4 && U.R.chance(0.5)) spawn(bx, by, U.R.range(-3, 3), U.R.range(-3, 3), 0.35, 'rgba(200,220,255,0.7)', 1);
      });

      // Particles update/draw.
      for (var i = particles.length - 1; i >= 0; i--) {
        var pt = particles[i];
        pt.life -= dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt;
        if (pt.life <= 0) { particles.splice(i, 1); continue; }
        g.globalAlpha = pt.life / pt.max;
        g.fillStyle = pt.color;
        g.fillRect(Math.round(pt.x), Math.round(pt.y), pt.size, pt.size);
      }
      g.globalAlpha = 1;

      // Night.
      var dark = 0;
      if (night) dark = U.clamp((race.time / race.seconds - 0.15) * 1.6, 0, 0.78);
      if (dark > 0.02 && !overview) {
        dg.globalCompositeOperation = 'source-over';
        dg.clearRect(0, 0, vw, vh);
        dg.fillStyle = 'rgba(4,6,24,' + dark + ')';
        dg.fillRect(0, 0, vw, vh);
        dg.globalCompositeOperation = 'destination-out';
        race.cars.forEach(function (c) {
          if (c.status === 'dnf') return;
          var p = carPos(c);
          var hx = ox + p.x + Math.cos(p.a) * 22, hy = oy + p.y + Math.sin(p.a) * 22;
          if (hx < -40 || hy < -40 || hx > vw + 40 || hy > vh + 40) return;
          var gr = dg.createRadialGradient(hx, hy, 2, hx, hy, 26);
          gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
          dg.fillStyle = gr; dg.beginPath(); dg.arc(hx, hy, 26, 0, Math.PI * 2); dg.fill();
          var gr2 = dg.createRadialGradient(ox + p.x, oy + p.y, 1, ox + p.x, oy + p.y, 10);
          gr2.addColorStop(0, 'rgba(0,0,0,0.9)'); gr2.addColorStop(1, 'rgba(0,0,0,0)');
          dg.fillStyle = gr2; dg.beginPath(); dg.arc(ox + p.x, oy + p.y, 10, 0, Math.PI * 2); dg.fill();
        });
        g.drawImage(darkCv, 0, 0);
      } else if (dark > 0.02) {
        g.fillStyle = 'rgba(4,6,24,' + dark * 0.6 + ')'; g.fillRect(0, 0, vw, vh);
      }

      // Rain.
      if (race.wetness > 0.05 || (race.weather.type === 'rain' && race.time > race.weather.at * race.seconds)) {
        var w = Math.max(race.wetness, 0.15);
        g.fillStyle = 'rgba(30,50,90,' + (0.18 * w) + ')'; g.fillRect(0, 0, vw, vh);
        g.fillStyle = 'rgba(190,210,255,0.55)';
        var n = Math.round(70 * w);
        var tt = race.time * 260;
        for (i = 0; i < n; i++) {
          var rx = ((i * 73.3 + tt * 0.35) % (vw + 20)) - 10;
          var ry = ((i * 41.7 + tt) % (vh + 20)) - 10;
          g.fillRect(Math.round(rx), Math.round(ry), 1, 3);
        }
      }

      // Solar flare flash.
      if (race.flare > 0) {
        g.fillStyle = 'rgba(255,200,80,' + (0.25 * Math.abs(Math.sin(race.time * 12))) + ')';
        g.fillRect(0, 0, vw, vh);
      }

      // Mini map.
      if (!overview) {
        g.globalAlpha = 0.85;
        g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(vw - 55, 3, 52, 52);
        g.drawImage(mini.canvas, vw - 55, 3);
        race.cars.forEach(function (c) {
          if (c.status === 'dnf') return;
          var p = carPos(c);
          g.fillStyle = c.e.isPlayer ? '#ffffff' : c.e.color;
          var s2 = c.e.isPlayer ? 3 : 2;
          g.fillRect(Math.round(vw - 55 + mini.ox + p.x * mini.scale) - 1, Math.round(3 + mini.oy + p.y * mini.scale) - 1, s2, s2);
        });
        g.globalAlpha = 1;
      }
    }

    function updateBoard() {
      var leader = race.order[0];
      var lapT = race.seconds / race.laps;
      race.order.forEach(function (c, i) {
        var r = rows[c.id];
        r.el.style.order = i;
        r.pos.textContent = c.status === 'dnf' ? '--' : (i + 1);
        var gap = '';
        if (c.status === 'dnf') gap = t('DNF');
        else if (c.status === 'pit') gap = t('PIT');
        else if (i === 0) gap = c.status === 'fin' ? t('FINISH') : t('Leader');
        else if (c.status === 'fin' && leader.status === 'fin' && !c.lapped) gap = U.gap((c.finishT - leader.finishT) * race.displayFactor);
        else {
          var dd = leader.d - c.d;
          if (dd > L) gap = t('+{0} LAP', Math.floor(dd / L));
          else gap = U.gap(dd / (L / lapT) * race.displayFactor);
        }
        r.gap.textContent = gap;
        var ti = '';
        if (rules.tires) ti = '<i style="background:' + D.TYRES[c.tyre].color + '"></i>' + Math.round(Math.max(0, 1 - c.wear) * 100) + '%';
        else if (rules.shield) ti = '<b style="color:' + (c.shield < 30 ? '#e8443a' : '#4ff0ff') + '">&#9632;</b>' + Math.round(c.shield) + '%';
        else if (rules.energy === 'battery') ti = '&#9889;' + Math.round(c.energy) + '%';
        r.tyre.innerHTML = ti;
        r.el.classList.toggle('focus', c === focus);
        r.el.classList.toggle('dnf', c.status === 'dnf');
      });
      var lapShown = Math.min(race.laps, Math.max(1, leader.lap + 1));
      lapEl.textContent = race.finished ? t('FINISH') : t('LAP {0}/{1}', lapShown, race.laps);
      var info = '';
      if (rules.weather) info += race.wetness > 0.5 ? '&#127783; ' + t('WET') + ' ' : race.wetness > 0.1 ? '&#127782; ' + t('DAMP') + ' ' : '&#9728; ' + t('DRY') + ' ';
      if (race.sc > 0) info += '<b class="sc">' + (rules.shield ? t('DRONES') : t('SC')) + '</b>';
      if (race.flare > 0) info += '<b class="sc">' + t('FLARE') + '</b>';
      infoEl.innerHTML = info;
      var fsp = Math.round(focus.v / race.K * cls.kmh[1] * 0.92);
      focusEl.innerHTML = '<span style="color:' + focus.e.color + '">&#9632;</span> ' + focus.e.name + ' P' + focus.pos + ' &middot; ' + fsp + ' km/h';
      updatePanels();
    }

    // ---------- loop ----------
    function frame(ts) {
      if (!alive) return;
      var dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016;
      last = ts;
      if (phase === 'countdown') {
        countdown += dt;
        var n = Math.min(5, Math.floor(countdown / 0.6));
        if (n > lights) { lights = n; A.sfx('countdown'); }
        Array.prototype.forEach.call(lightsEl.children, function (s, i) { s.classList.toggle('on', i < lights); });
        if (countdown > 3.0 + Math.random() * 0.02 && countdown > 3.4) {
          phase = 'race';
          lightsEl.classList.add('go');
          Array.prototype.forEach.call(lightsEl.children, function (s) { s.classList.remove('on'); });
          A.sfx('go'); A.voice && A.voice('start');
          ticker.textContent = t('LIGHTS OUT AND AWAY WE GO!');
          setTimeout(function () { lightsEl.style.display = 'none'; }, 900);
        }
      } else if (phase === 'race' && !paused) {
        acc += dt * speed;
        var steps = 0;
        while (acc >= 1 / 60 && steps < 12) { race.step(1 / 60); acc -= 1 / 60; steps++; }
        if (steps >= 12) acc = 0;
        autoRadio();
        processEvents(false);
        if (race.done) {
          phase = 'done';
          finishUI();
        }
      }
      render(paused ? 0 : dt * (phase === 'race' ? speed : 1));
      boardT -= dt;
      if (boardT <= 0) { updateBoard(); boardT = 0.2; }
      if (A.ready) A.engineUpdate(focus.v / race.K, phase === 'race' && !paused && focus.status !== 'dnf');
      raf = requestAnimationFrame(frame);
    }

    function finishUI() {
      updateBoard();
      A.engineUpdate(0, false);
      var res = race.results();
      var best = res.filter(function (r) { return r.isPlayer && !r.dnf; }).map(function (r) { return r.pos; });
      var b = best.length ? Math.min.apply(null, best) : 99;
      bannerEl.innerHTML = '<div class="flag"></div><div>' + (b === 1 ? t('VICTORY!') : b <= 3 ? t('PODIUM!') : t('FINISHED')) + '</div>';
      bannerEl.classList.add('show');
      if (b <= 3) A.sfx('win');
      if (b === 1) A.voice && A.voice('win');
      A.playMusic('results');
      var btn = el('button', 'btn big race-results-btn', t('RESULTS') + ' &#9654;');
      btn.onclick = function () { A.sfx('click'); stop(); opts.onFinish(race); };
      controls.innerHTML = '';
      controls.appendChild(btn);
    }

    function stop() {
      alive = false;
      cancelAnimationFrame(raf);
      A.engineStop();
      A.stopMusic();
    }

    var kind = cls.vehicle === 'soapbox' ? 'soap' : rules.bike ? 'bike' : rules.energy === 'battery' ? 'electric' : rules.shield ? 'future' : 'combustion';
    A.engineStart(kind);
    var clsIdx = Math.max(0, D.CLASSES.indexOf(cls));
    A.playMusic(clsIdx >= 12 ? 'race_future' : clsIdx >= 6 ? 'race' : 'race_early');
    updateBoard();
    raf = requestAnimationFrame(frame);
    return { stop: stop };
  }

  return { start: start };
})();
