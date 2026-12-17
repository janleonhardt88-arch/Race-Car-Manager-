// Race screen: renders the simulation (HD top-down view with a follow camera,
// or a tilted chase view), shows the live leaderboard and lets the player give
// live commands to their drivers.
RCM.RaceView = (function () {
  var U = RCM.U, D = RCM.D, A = RCM.Audio, SP = RCM.Sprites, t = RCM.t;
  var stats = { render: 0, n: 0, dt: 0, frames: 0, tiles: 0, tileMs: 0 };
  var forceFx = null; // debug: RCM.RaceView.fx(true|false) pins the effects level
  var CAM_ICON = '<svg width="13" height="10" viewBox="0 0 13 10" style="vertical-align:-1px;margin-right:4px" fill="currentColor">' +
    '<rect x="0" y="2" width="9" height="7" rx="1.5"/><path d="M9 5l4-2.5v6L9 6z"/><circle cx="3" cy="1.6" r="1.6"/><circle cx="6.6" cy="1.6" r="1.6"/></svg>';

  function escH(x) { return String(x).replace(/[&<>"]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; }); }
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }

  function start(root, opts) {
    var race = opts.race, track = race.track, cls = race.cls, rules = cls.rules;
    document.documentElement.dataset.era = RCM.UI.eraOf(D.CLASSES.indexOf(cls));
    debugRace = race; // console hook: RCM.RaceView.race() (e.g. force rain / safety car in tests)
    var night = !!opts.night;
    var world = SP.buildWorld(track, cls, { night: night });
    var L = track.length, N = track.n, TW = track.width;
    var mine = race.cars.filter(function (c) { return c.e.isPlayer; });
    var focus = mine[0] || race.cars[0];
    // Drive mode: the player steers one car; the view takes (almost) the whole screen.
    var drive = opts.drive ? race.cars.filter(function (c) { return c.id === opts.drive; })[0] || null : null;
    if (drive) focus = drive;
    // Solo run: opts.solo = { ghost: { t, dt, d: [], l: [] } | null, title, exit }.
    var solo = drive && opts.solo ? opts.solo : null;
    var GHOST_DT = solo && solo.ghost && solo.ghost.dt ? solo.ghost.dt : 0.1, GHOST_MAX = 900;
    var ghost = solo && solo.ghost && solo.ghost.d && solo.ghost.d.length > 1 ? solo.ghost : null;
    var rec = solo ? { lap: -1, d: [], l: [], best: null, flash: false } : null;
    var ghostCar = null, ghostOn = false;
    if (solo) race._soloRec = rec;
    var speed = 1, paused = false, phase = 'countdown', countdown = 0, lights = 0;
    var overview = false;
    var cam = { x: 0, y: 0, rot: 0, init: false };
    var particles = [];
    var evSeen = 0;
    var last = 0, acc = 0, boardT = 0, alive = true;
    var radioFlags = {};
    var raf;
    // Replay buffer for the post-race highlights, highlight playback, photo mode.
    var LIFE = RCM.RaceLife;
    var recR = !solo && LIFE ? LIFE.recorder(race) : null;
    var hl = null, photo = null;
    race._life = { rec: recR, hl: null, photos: 0 }; // test hooks
    // Track features: shortcut chord geometry (sample a -> b).
    var feat = track.features || { jumps: [], tunnels: [], shortcut: null };
    var scut = feat.shortcut, scArc = scut ? ((scut.b - scut.a + N) % N) * track.spacing : 0;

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
      skipBtn.classList.remove('armed'); skipBtn.innerHTML = '&#9654;&#9654;|';
      var guard = 0;
      closePrompt();
      while (!race.done && guard++ < 60 * 300) { race.step(1 / 60); if (recR) recR.tick(); autoRadio(true); checkPrompts(true); }
      processEvents(true);
    };
    speedBtns.appendChild(skipBtn);
    top.appendChild(lapEl); top.appendChild(infoEl); top.appendChild(speedBtns);
    // Weather radar strip (classes with weather).
    var radarEl = rules.weather && !solo && LIFE ? el('div', 'race-radar', '') : null, radarHtml = '';
    function updateRadar() {
      if (!radarEl || hl) return;
      var fc = LIFE.forecast({ w: race.weather, seconds: race.seconds, now: race.time, eng: opts.eng || 1, seed: opts.seed || 1, chance: opts.chance || 0 });
      var h = LIFE.radarHtml(fc, race.time, Math.max(race.seconds, race.time + 1), race.laps);
      if (h !== radarHtml) { radarHtml = h; radarEl.innerHTML = h; }
    }

    var cwrap = el('div', 'race-canvas-wrap');
    cwrap.style.overflow = 'hidden';
    cwrap.style.background = 'linear-gradient(180deg,' + world.sky[0] + ' 0%,' + world.sky[1] + ' 30%,' + world.theme.ground + ' 70%)';
    var canvas = el('canvas');
    canvas.style.cssText = 'position:absolute;left:0;top:0;display:block;pointer-events:none;';
    var g = canvas.getContext('2d');
    cwrap.appendChild(canvas);
    var hud = el('canvas');
    hud.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block;pointer-events:none;';
    var hg = hud.getContext('2d');
    cwrap.appendChild(hud);
    var lightsEl = el('div', 'race-lights');
    for (var li = 0; li < 5; li++) lightsEl.appendChild(el('span', 'light'));
    cwrap.appendChild(lightsEl);
    var viewBtn = el('button', 'btn-mini race-view-btn', t('MAP'));
    viewBtn.style.zIndex = '3';
    viewBtn.onclick = function () { A.sfx('click'); overview = !overview; if (phase === 'done') bannerEl.classList.toggle('show', !overview); viewBtn.textContent = overview ? t('CAM') : t('MAP'); layout(); };
    cwrap.appendChild(viewBtn);
    // Camera toggle: top-down <-> tilted chase view (remembered).
    var camBtn = el('button', 'btn-mini race-cam-btn', '');
    camBtn.style.cssText = 'position:absolute;left:4px;top:36px;z-index:3;opacity:0.9;';
    function camLabel() { camBtn.innerHTML = CAM_ICON + (tiltOn ? t('CAM 2D') : t('CAM 3D')); }
    camBtn.onclick = function () {
      A.sfx('click'); tiltOn = !tiltOn;
      if (phase === 'done' && finishCard) bannerEl.classList.remove('show');
      try { localStorage.setItem('rcm_cam', tiltOn ? 'tilt' : 'top'); } catch (e) { /* ignore */ }
      if (overview) { overview = false; viewBtn.textContent = t('MAP'); }
      camLabel(); layout();
    };
    cwrap.appendChild(camBtn);
    var focusEl = el('div', 'race-focus', '');
    cwrap.appendChild(focusEl);
    var bannerEl = el('div', 'race-banner', '');
    cwrap.appendChild(bannerEl);
    var promptEl = el('div', 'radio-prompt', '');
    cwrap.appendChild(promptEl);

    var ticker = el('div', 'race-ticker', t('Drivers, start your engines!'));
    var tickRow = el('div', 'race-tickrow');
    tickRow.appendChild(ticker);
    var board = el('div', 'race-board');
    var controls = el('div', 'race-controls');
    // Leaderboard view: 0 = short (top 3 + own cars with the car ahead), 1 = all, 2 = hidden (focus view).
    var boardMode = 0, scrollUntil = 0;
    function browseBoard() { scrollUntil = performance.now() + 4000; }
    board.addEventListener('pointerdown', browseBoard);
    board.addEventListener('wheel', browseBoard, { passive: true });
    try { boardMode = Math.max(0, Math.min(2, +localStorage.getItem('rcm_board') || 0)); } catch (e) { /* ignore */ }
    var boardBtn = el('button', 'race-board-btn', '');
    boardBtn.setAttribute('aria-label', t('Leaderboard'));
    function boardLabel() {
      boardBtn.innerHTML = '<span class="bb-i">&#9776;</span><span>' + (boardMode === 0 ? t('TOP') : boardMode === 1 ? t('ALL') : t('OFF')) + '</span>';
      board.style.display = boardMode === 2 ? 'none' : '';
      board.classList.toggle('full', boardMode === 1);
    }
    boardBtn.onclick = function () {
      A.sfx('click'); boardMode = (boardMode + 1) % 3;
      try { localStorage.setItem('rcm_board', String(boardMode)); } catch (e) { /* ignore */ }
      boardLabel(); updateBoard();
    };
    tickRow.appendChild(boardBtn);

    wrap.appendChild(top); if (radarEl) wrap.appendChild(radarEl); wrap.appendChild(cwrap); wrap.appendChild(tickRow); wrap.appendChild(board); wrap.appendChild(controls);
    root.appendChild(wrap);

    // ---------- drive mode controls ----------
    var dHud = null, dCue = null, cueK = 0, cueT = -9;
    function driveRunning() { return drive && (drive.status === 'run' || drive.status === 'pit'); }
    if (drive) {
      wrap.classList.add('drive');
      cwrap.appendChild(ticker); ticker.classList.add('drive-ticker'); tickRow.style.display = 'none';
      cwrap.appendChild(el('div', 'drive-minimap', ''));
      viewBtn.style.display = 'none'; camBtn.style.display = 'none';
      dHud = el('div', 'drive-hud', '<div class="dh-pos"></div><div class="dh-lap"></div><div class="dh-spd"></div><div class="dh-cue"><i></i><span></span></div><div class="dh-draft"><span class="dd-l"></span><span class="dd-bar"><i></i></span></div>');
      dCue = dHud.children[3];
      var dSling = el('div', 'drive-sling', t('SLINGSHOT!')); cwrap.appendChild(dSling);
      var slingSeen = 0, draftSnd = 0;
      var dSc = scut ? el('div', 'drive-sc', '') : null;
      if (dSc) cwrap.appendChild(dSc);
      cwrap.appendChild(dHud);
      var pad = el('div', 'drive-pad');
      var small = el('div', 'dp-row dp-small');
      var big = el('div', 'dp-row dp-big');
      if (rules.pits && !solo) {
        var dPit = el('button', 'dp-btn dp-mini', t('PIT'));
        var dMenu = el('div', 'pit-menu dp-pitmenu');
        dPit.onclick = function () {
          A.sfx('click');
          if (drive.pitReq) { race.command(drive.id, 'pit', null); }
          else if (rules.shield) race.command(drive.id, 'pit', 'R');
          else { dMenu.classList.toggle('open'); return; }
          syncDrive();
        };
        if (!rules.shield) {
          ['S', 'M', 'H'].concat(rules.weather ? ['W'] : []).forEach(function (k) {
            var b = el('button', 'tyre-btn', '<i style="background:' + D.TYRES[k].color + '"></i>' + t(D.TYRES[k].name));
            b.onclick = function () { A.sfx('radio'); race.command(drive.id, 'pit', k); dMenu.classList.remove('open'); syncDrive(); };
            dMenu.appendChild(b);
          });
          pad.appendChild(dMenu);
        }
        small.appendChild(dPit);
      }
      var dPow = el('button', 'dp-btn dp-mini dp-power', rules.energy === 'battery' ? t('ATTACK') : rules.energy === 'boost' ? t('BOOST') : t('TURBO'));
      dPow.onclick = function () {
        var ok = race.command(drive.id, rules.energy === 'none' ? 'turbo' : 'boost');
        A.sfx(ok ? (rules.energy === 'none' ? 'turbo' : 'boost') : 'error');
        if (ok) { try { navigator.vibrate && navigator.vibrate(30); } catch (e) { /* ignore */ } }
      };
      small.appendChild(dPow);
      var keys = { l: false, r: false, b: false };
      // Buttons win over tilt; tilt steers analog when no arrow is held.
      function apply() {
        var ks = (keys.r ? 1 : 0) - (keys.l ? 1 : 0);
        race.input.steer = ks !== 0 || !tilt.on ? ks : tilt.v; race.input.brake = keys.b;
      }
      function hold(btn, k) {
        var on = function (e) { e.preventDefault(); keys[k] = true; btn.classList.add('on'); apply(); };
        var off = function (e) { if (e) e.preventDefault(); keys[k] = false; btn.classList.remove('on'); apply(); };
        btn.addEventListener('pointerdown', on);
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { btn.addEventListener(ev, off); });
        btn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      }
      var bL = el('button', 'dp-btn dp-steer', '&#9664;'), bB = el('button', 'dp-btn dp-brake', t('BRAKE')), bR = el('button', 'dp-btn dp-steer', '&#9654;');
      hold(bL, 'l'); hold(bB, 'b'); hold(bR, 'r');
      big.appendChild(bL); big.appendChild(bB); big.appendChild(bR);
      pad.appendChild(small); pad.appendChild(big);
      cwrap.appendChild(pad);
      var onKey = function (e) {
        var down = e.type === 'keydown';
        if (pgWaiting() && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); if (down && !e.repeat) pitTap(); return; }
        if (e.key === 'ArrowLeft' || e.key === 'a') keys.l = down;
        else if (e.key === 'ArrowRight' || e.key === 'd') keys.r = down;
        else if (e.key === 'ArrowDown' || e.key === ' ' || e.key === 's') keys.b = down;
        else return;
        e.preventDefault(); apply();
      };
      window.addEventListener('keydown', onKey); window.addEventListener('keyup', onKey);
      var syncDrive = function () {
        if (dPit) { dPit.classList.toggle('on', !!drive.pitReq || drive.status === 'pit'); dPit.textContent = drive.status === 'pit' ? t('IN PIT') : drive.pitReq ? t('BOX {0}', drive.pitReq === 'R' ? '' : t(D.TYRES[drive.pitReq].name).charAt(0)) : (rules.shield ? t('RECHARGE') : t('PIT')); }
        var ready = rules.energy === 'none' ? drive.turbo > 0 && drive.turboT <= 0 : rules.energy === 'boost' ? drive.energy >= 30 : drive.energy >= 8;
        dPow.classList.toggle('ready', ready && race.time > 4);
        dPow.classList.toggle('on', drive.turboT > 0 || drive.boostT > 0);
        if (rules.energy === 'none') dPow.textContent = t('TURBO') + ' ' + drive.turbo;
      };
      if (!rules.pits || solo) dPit = null;
      var updateDriveHud = function () {
        var n = race.cars.filter(function (c) { return c.status !== 'dnf'; }).length;
        if (solo) updateSoloHud();
        else dHud.children[0].innerHTML = drive.status === 'dnf' ? t('DNF') : 'P' + drive.pos + '<small>/' + race.cars.length + '</small>';
        dHud.children[1].textContent = t('LAP {0}/{1}', Math.min(race.laps, Math.max(1, drive.lap + 1)), race.laps);
        dHud.children[2].textContent = Math.round(drive.v / race.K * cls.kmh[1] * 0.92) + ' km/h';
        // Slipstream: label + charge bar; slingshot flash when it fires.
        var dr = drive.draft || 0, dd = dHud.children[4];
        dd.classList.toggle('show', driveRunning() && (dr > 0.15 || drive.sling > 0.05 || drive.slingT > 0));
        dd.classList.toggle('full', (drive.sling || 0) >= 0.3);
        dd.firstChild.textContent = drive.slingT > 0 ? t('SLINGSHOT!') : t('SLIPSTREAM') + (dr > 0.15 ? ' +' + Math.round(dr * 100) + '%' : '');
        dd.lastChild.firstChild.style.width = Math.round((drive.slingT > 0 ? drive.slingT / (drive.slingMax || 1) : (drive.sling || 0)) * 100) + '%';
        if ((drive.slingHit || 0) > slingSeen) {
          slingSeen = drive.slingHit; A.sfx('boost');
          try { navigator.vibrate && navigator.vibrate([20, 30, 40]); } catch (e) { /* ignore */ }
          dSling.classList.remove('show'); void dSling.offsetWidth; dSling.classList.add('show');
        }
        if (dr > 0.5 && race.time - draftSnd > 1.6 && driveRunning()) { draftSnd = race.time; A.sfx('pass'); }
        updateCue();
        if (dSc) {
          var toSc = ((scut.a * track.spacing - drive.d) % L + L) % L;
          var showSc = driveRunning() && !drive.scOn && toSc < 110 && toSc > 2;
          dSc.classList.toggle('show', showSc);
          if (showSc) dSc.innerHTML = scut.side > 0 ? t('SHORTCUT: keep right') + ' &#9654;' : '&#9664; ' + t('SHORTCUT: keep left');
        }
        if (!driveRunning()) { wrap.classList.add('drive-done'); keys.l = keys.r = keys.b = false; apply(); }
        if (pg) updatePitGame();
        syncDrive();
        void n;
      };
      // Compact brake cue under the speed: red = too fast for what comes, brake
      // now (with a reaction lead); yellow = a corner you will need to brake for
      // shortly. Hidden when the speed is fine. Shown at least 0.25 s (no flicker).
      var updateCue = function () {
        var k = 0, c = drive;
        if (c.status === 'run' && c.advL != null && !c.scOn && race.sc <= 0 && !(c.airT > 0) && race.time > c.launchT + 0.5) {
          var brk = race.input.brake;
          if (brk ? c.v > c.adv * 1.01 : c.v > c.advL * 1.01) k = 2;
          else if (!brk && c.v > c.advY * 1.01) k = 1;
        }
        var now = performance.now();
        if (k < cueK && now - cueT < 250) return;
        if (k !== cueK) {
          cueK = k; cueT = now;
          dCue.className = 'dh-cue' + (k === 2 ? ' red' : k === 1 ? ' yellow' : '');
          dCue.lastChild.textContent = k === 2 ? t('BRAKE NOW') : k === 1 ? t('CORNER') : '';
        }
      };
      opts._driveHud = updateDriveHud;
      opts._unkey = function () {
        window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKey);
        window.removeEventListener('deviceorientation', onOrient); clearTimeout(tilt.timer);
      };

      // ----- tilt steering (deviceorientation), remembered per device -----
      var TILT_DEAD = 4, TILT_FULL = 22; // degrees: dead zone, full lock
      var tilt = { on: false, v: 0, got: false, timer: 0 };
      var dTilt = el('button', 'dp-btn dp-mini dp-tilt', t('TILT'));
      dTilt.setAttribute('aria-pressed', 'false');
      small.appendChild(dTilt);
      function tiltToast(msg) { try { if (RCM.UI && RCM.UI.toast) RCM.UI.toast(msg, true); } catch (e) { /* ignore */ } }
      function setTilt(on, store) {
        tilt.on = on; dTilt.classList.toggle('on', on); dTilt.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (!on) { window.removeEventListener('deviceorientation', onOrient); clearTimeout(tilt.timer); tilt.v = 0; }
        if (store) { try { localStorage.setItem('rcm_tilt', on ? '1' : '0'); } catch (e) { /* ignore */ } }
        apply();
      }
      function onOrient(e) {
        if (e.gamma == null && e.beta == null) return;
        tilt.got = true;
        var ang = 0;
        try { ang = screen.orientation && screen.orientation.angle != null ? screen.orientation.angle : (window.orientation || 0); } catch (er) { ang = window.orientation || 0; }
        var raw = ang === 90 ? (e.beta || 0) : (ang === -90 || ang === 270) ? -(e.beta || 0) : (e.gamma || 0);
        var a = Math.abs(raw);
        tilt.v = a < TILT_DEAD ? 0 : (raw > 0 ? 1 : -1) * Math.min(1, (a - TILT_DEAD) / (TILT_FULL - TILT_DEAD));
        if (tilt.on) apply();
      }
      // Listen and wait for real sensor data; no data in time = not available here.
      function listenTilt(onFail) {
        tilt.got = false;
        window.addEventListener('deviceorientation', onOrient);
        clearTimeout(tilt.timer);
        tilt.timer = setTimeout(function () { if (alive && tilt.on && !tilt.got) onFail(); }, 1500);
      }
      function tiltUnavailable() { setTilt(false, true); tiltToast(t('Tilt steering is not available here. Use the buttons.')); }
      function startTilt(fromTap) {
        var DOE = window.DeviceOrientationEvent;
        if (!DOE) { if (fromTap) tiltUnavailable(); else setTilt(false, true); return; }
        if (typeof DOE.requestPermission === 'function') {
          // iOS: permission can only be asked from a tap.
          if (!fromTap) {
            setTilt(true, false);
            listenTilt(function () { setTilt(false, false); tiltToast(t('Tap TILT to steer by tilting your phone.')); });
            return;
          }
          var pr;
          try { pr = DOE.requestPermission(); } catch (e) { tiltUnavailable(); return; }
          Promise.resolve(pr).then(function (st) {
            if (!alive) return;
            if (st === 'granted') { setTilt(true, true); listenTilt(tiltUnavailable); }
            else { setTilt(false, true); tiltToast(t('No access to the motion sensor. Steer with the buttons.')); }
          }, function () { if (alive) tiltUnavailable(); });
          return;
        }
        setTilt(true, fromTap);
        listenTilt(tiltUnavailable);
      }
      dTilt.onclick = function () { A.sfx('click'); if (tilt.on) setTilt(false, true); else startTilt(true); };
      var tiltPref = false;
      try { tiltPref = localStorage.getItem('rcm_tilt') === '1'; } catch (e) { /* ignore */ }
      if (tiltPref) startTilt(false);

      // ----- pit stop timing game (driven car, classes with a pit box) -----
      var pg = null, pgShown = null, pgHideAt = 0, PG = race.pitGame;
      function pgWaiting() { return !!pg && drive.status === 'pit' && drive.pitPhase === 2 && drive.pitGame === 'wait'; }
      function pitTap() {
        var res = race.command(drive.id, 'pitgame');
        if (!res) return;
        A.sfx(res === 'perfect' ? 'overtake' : res === 'miss' ? 'error' : 'click');
        try { navigator.vibrate && navigator.vibrate(res === 'perfect' ? [20, 30, 20] : 30); } catch (e) { /* ignore */ }
        updatePitGame();
      }
      if (rules.pits && !rules.shield && PG) {
        pg = el('div', 'pit-game', '<div class="pg-t"></div><div class="pg-bar"><i class="pg-y"></i><i class="pg-g"></i><b class="pg-m"></b></div><button class="pg-stop">' + t('STOP') + '</button>');
        var pgY = pg.querySelector('.pg-y'), pgG = pg.querySelector('.pg-g');
        pgY.style.left = (PG.y0 * 100) + '%'; pgY.style.width = ((PG.y1 - PG.y0) * 100) + '%';
        pgG.style.left = (PG.g0 * 100) + '%'; pgG.style.width = ((PG.g1 - PG.g0) * 100) + '%';
        var pgStop = pg.querySelector('.pg-stop');
        pgStop.addEventListener('pointerdown', function (e) { e.preventDefault(); pitTap(); });
        pgStop.addEventListener('contextmenu', function (e) { e.preventDefault(); });
        cwrap.appendChild(pg);
      }
      var updatePitGame = function () {
        var inPit = drive.status === 'pit' && drive.pitPhase > 0 && drive.pitPhase < 4;
        var st = drive.pitGame;
        if (inPit && drive.pitPhase === 1) pgShown = null;
        if (!inPit && !(pgShown && performance.now() < pgHideAt)) { pg.classList.remove('show'); return; }
        pg.classList.add('show');
        var txt = '', pos = 0, live = false;
        if (drive.pitPhase === 1 && drive.status === 'pit') txt = t('PIT STOP! Get ready...');
        else if (st === 'wait') { live = true; pos = U.clamp((race.time - drive.pitGameT0) / PG.sweep, 0, 1); txt = t('Tap STOP in the green zone!'); }
        else if (st) {
          if (pgShown !== st) { pgShown = st; pgHideAt = performance.now() + 1600; pg.dataset.res = st; }
          var dd = Math.abs(drive.pitGameD || 0) * race.displayFactor;
          txt = st === 'perfect' ? t('PERFECT STOP! -{0}s', dd.toFixed(1)) : st === 'miss' ? t('Fumbled! +{0}s', dd.toFixed(1)) : t('Normal stop.');
          pos = -1;
        }
        pg.classList.toggle('live', live);
        pg.classList.toggle('done', !!st && st !== 'wait');
        if (!st || st === 'wait') pg.dataset.res = '';
        pg.firstChild.textContent = txt;
        var m = pg.querySelector('.pg-m');
        m.style.display = pos < 0 ? 'none' : '';
        if (pos >= 0) m.style.left = (pos * 100) + '%';
      };

      // ----- solo runs (time trial, driven qualifying lap): lap timer, best, ghost -----
      if (solo) {
        wrap.classList.add('solo');
        var ttEl = el('div', 'dh-tt', '<span class="tt-best"></span><span class="tt-delta"></span>');
        dHud.appendChild(ttEl);
        var dBest = el('div', 'drive-sling drive-best', t('NEW BEST LAP!')); cwrap.appendChild(dBest);
        if (solo.title) ticker.textContent = solo.title;
      }
      var updateSoloHud = function () {
        var DF = race.displayFactor;
        var lapOn = drive.lap >= 0 && drive.status === 'run';
        var tl = lapOn ? race.time - drive.lapStart : 0;
        dHud.children[0].textContent = drive.status === 'fin' && rec.best ? U.time(rec.best.t * DF) : U.time(tl * DF);
        var best = bestLap();
        ttEl.firstChild.textContent = best ? t('BEST {0}', U.time(best * DF)) : t('BEST --:--.---');
        var dl = lapOn && ghost ? ghostDelta(drive.d - drive.lap * L, tl) : null;
        ttEl.lastChild.textContent = dl == null ? '' : (dl < 0 ? '-' : '+') + Math.abs(dl * DF).toFixed(2);
        ttEl.lastChild.className = 'tt-delta ' + (dl == null ? '' : dl < 0 ? 'fast' : 'slow');
        if (rec.flash) { rec.flash = false; A.sfx('overtake'); dBest.classList.remove('show'); void dBest.offsetWidth; dBest.classList.add('show'); }
      };
    }

    // ---------- solo run: lap recording and ghost ----------
    function bestLap() {
      var b = ghost ? ghost.t : null;
      if (rec && rec.best && (b == null || rec.best.t < b)) b = rec.best.t;
      return b;
    }
    // Time the ghost needed to reach lap distance dRel (null when unknown).
    function ghostDelta(dRel, tl) {
      var d = ghost.d, n = d.length;
      if (dRel <= d[0]) return null;
      if (dRel >= d[n - 1]) return tl - ghost.t;
      var lo = 0, hi = n - 1;
      while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (d[mid] < dRel) lo = mid; else hi = mid; }
      var u = (dRel - d[lo]) / Math.max(1e-6, d[hi] - d[lo]);
      return tl - (lo + u) * ghost.dt;
    }
    // After every sim step: samples (lap distance, lateral) every GHOST_DT of lap time.
    function recordStep() {
      var c = drive;
      if (c.lap !== rec.lap) {
        if (rec.lap >= 0 && c.lapTimes.length > rec.lap) {
          var lt = c.lapTimes[rec.lap];
          if (!rec.best || lt < rec.best.t) {
            rec.best = { t: lt, d: rec.d, l: rec.l };
            if (!ghost || lt < ghost.t) { ghost = { t: lt, dt: GHOST_DT, d: rec.d.slice(), l: rec.l.slice() }; rec.flash = true; }
          }
        }
        rec.lap = c.lap; rec.d = []; rec.l = [];
      }
      if (c.lap >= 0 && c.lap < race.laps && c.status === 'run') {
        var tl = race.time - c.lapStart;
        while (rec.d.length * GHOST_DT <= tl + 1e-9 && rec.d.length < GHOST_MAX) { rec.d.push(c.d - c.lap * L); rec.l.push(c.lat); }
      }
    }
    function updateGhost() {
      ghostOn = false;
      if (!ghost || drive.lap < 0 || drive.lap >= race.laps || drive.status !== 'run') return;
      var k = (race.time - drive.lapStart) / ghost.dt, n = ghost.d.length;
      if (k >= n - 1) return;
      var i = Math.floor(k), u = k - i;
      if (!ghostCar) {
        ghostCar = { id: 'ghost', idx: 0, ghost: true, status: 'run', v: 0, lat: 0, d: 0,
          e: { color: '#cfe8ff', color2: '#6f9fe0', helmet: '#ffffff', name: '' } };
      }
      ghostCar.d = drive.lap * L + ghost.d[i] + (ghost.d[i + 1] - ghost.d[i]) * u;
      ghostCar.lat = ghost.l[i] + (ghost.l[i + 1] - ghost.l[i]) * u;
      ghostOn = true;
    }
    if (solo && solo.exit) {
      var exitBtn = el('button', 'btn-mini race-exit', t('QUIT'));
      exitBtn.onclick = function () { A.sfx('click'); stop(); opts.onFinish(race, true); };
      top.appendChild(exitBtn);
    }

    function refreshSpeed() {
      Array.prototype.forEach.call(speedBtns.querySelectorAll('button[data-s]'), function (b) {
        b.classList.toggle('on', !paused && +b.dataset.s === speed);
      });
      pauseBtn.classList.toggle('on', paused);
    }

    // Seat number is stable across qualifying and grid changes.
    function second(c) { return c.e.carNo === 1; }
    function badge(c) {
      if (!c.e.isPlayer) return '';
      return '<svg class="driver-mark" viewBox="0 0 16 16" aria-hidden="true"><path stroke="#070815" stroke-width="2" fill="' +
        (second(c) ? '#71e6ff" d="M8 1L15 8 8 15 1 8Z' : '#fff" d="M8 1L15 14H1Z') + '"/></svg>';
    }
    function markCar(ctx, c, x, y, d) {
      var r = 5 * d;
      ctx.save(); ctx.translate(x, y); ctx.beginPath(); ctx.moveTo(0, -r);
      if (second(c)) { ctx.lineTo(r, 0); ctx.lineTo(0, r); ctx.lineTo(-r, 0); }
      else { ctx.lineTo(r, r); ctx.lineTo(-r, r); }
      ctx.closePath(); ctx.lineWidth = d * 1.6; ctx.lineJoin = 'round';
      ctx.fillStyle = c.status === 'dnf' ? '#999' : second(c) ? '#71e6ff' : '#fff';
      ctx.strokeStyle = '#070815'; ctx.fill(); ctx.stroke(); ctx.restore();
    }

    // Leaderboard rows.
    var rows = {};
    race.cars.forEach(function (c) {
      var r = el('div', 'row' + (c.e.isPlayer ? ' mine' : ''));
      r.innerHTML = '<span class="pos"></span><span class="stripe" style="background:' + c.e.color + '"></span>' +
        badge(c) + '<span class="nm">' + escH(c.e.name) + '</span><span class="tyre"></span><span class="gap"></span>';
      r.onclick = function () { focus = c; A.sfx('click'); };
      board.appendChild(r);
      rows[c.id] = { el: r, pos: r.querySelector('.pos'), gap: r.querySelector('.gap'), tyre: r.querySelector('.tyre') };
    });

    // Driver control panels.
    var panels = mine.map(function (c) {
      var p = el('div', 'ctrl');
      p.style.borderColor = c.e.color;
      var head = el('div', 'ctrl-head');
      head.innerHTML = badge(c) + '<span class="ctrl-name">' + escH(c.e.name) + '</span><span class="ctrl-pos"></span><span class="ctrl-stat"></span>';
      var bars = el('div', 'ctrl-bars');
      head.appendChild(bars);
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
      var scBtn = null;
      if (scut && !c.e.manual) {
        // Live toggle: take the rough shortcut on the next laps (or not).
        scBtn = el('button', 'btn-sc', '');
        scBtn.onclick = function () { A.sfx('click'); race.command(c.id, 'shortcut', !c.scWant); syncPanel(); };
        btnRow.appendChild(scBtn);
      }
      controls.appendChild(p);
      return { car: c, el: p, modes: modes, pitBtn: pitBtn, scBtn: scBtn, boostBtn: boostBtn, turboBtn: turboBtn, pitWas: false, head: head, bars: bars };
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
        if (pn.scBtn) {
          pn.scBtn.classList.toggle('on', !!c.scWant);
          pn.scBtn.innerHTML = t('S-CUT') + '<br>' + (c.scWant ? t('ON') : t('OFF'));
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
        if (race.fuelOn && c.plan && c.plan.fuel === 'light') html += bar(t('Fuel'), c.fuel / race.fuelLight, c.fuel < 0.12 ? '#e8443a' : '#c08cff');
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
        ticker.className = 'race-ticker' + (drive ? ' drive-ticker' : '') + ' t-' + ev.type + (ev.mine ? ' mine' : '');
        if (ev.type === 'bad') bump(ev.mine ? 10 : 4);
        else if (ev.type === 'contact') bump(ev.mine ? 5 : 2);
        else if (ev.type === 'mistake' && ev.mine) bump(3);
        if (ev.type === 'bad' && ev.mine) A.sfx('crash');
        else if (ev.type === 'bad') A.sfx('spin');
        else if (ev.type === 'mistake' && ev.mine) A.sfx('spin');
        else if (ev.type === 'pass' && ev.mine) {
          var car = race.cars.filter(function (c) { return c.id === ev.by; })[0];
          A.passBy(ev.side, cls.kmh[1]);
          A.sfx(car && car.e.isPlayer ? 'overtake' : 'lost');
        } else if (ev.type === 'contact' && ev.mine) {
          A.sfx('contact');
        } else if (ev.type === 'pit' && ev.mine) { A.sfx('pit'); A.voice && A.voice('box'); }
        else if (ev.type === 'win') A.sfx('flag');
        else if (ev.type === 'sc') A.sfx('light');
        if (ev.lastLap && !race._voicedLast) { race._voicedLast = true; A.voice && A.voice('lastlap'); }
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

    // ---------- radio prompts: short 2-button decisions ----------
    // Rain / drying / safety car: box this lap or stay out (one call for both
    // cars). Team orders when the two cars run nose to tail. Each prompt
    // auto-dismisses after a few seconds with a sensible default.
    var prompt = null, promptFlags = {}, scSeen = 0, teamCool = 0;
    var canTyreCall = rules.pits && rules.tires;
    function boxable(c) { return c.status === 'run' && !c.pitReq && c.lap < race.laps - 1; }
    function boxAll(tyreFn) {
      mine.forEach(function (c) { if (boxable(c)) race.command(c.id, 'pit', tyreFn(c)); });
      A.sfx('radio'); syncPanel();
    }
    function slickFor(c) { return race.raceLeft(c) < 0.45 ? 'S' : 'M'; }
    function showPrompt(p, skipping) {
      if (skipping) { if (p.def) p.def(); return; }
      A.radioOpen(true);
      prompt = p; p.until = performance.now() + (p.ms || 6000); p.simUntil = race.time + 9;
      promptEl.innerHTML = '<div class="rp-text"><svg class="inline-art" aria-hidden="true" viewBox="0 0 24 24" stroke="#101c33" stroke-width="2">' +
        '<path d="M6 9L18 2" stroke="#bce4ff"/><rect x="2" y="8" width="20" height="14" rx="3" fill="#6593be"/>' +
        '<circle cx="8" cy="15" r="4" fill="#bce4ff"/><path d="M14 13h5m-5 4h5"/></svg> ' + escH(p.text) + '</div><div class="rp-btns"></div><div class="rp-bar"></div>';
      var row = promptEl.querySelector('.rp-btns');
      p.btns.forEach(function (b) {
        var bt = el('button', b.def ? 'def' : '', escH(b.label));
        bt.onclick = function () { A.sfx('click'); closePrompt(); b.fn(); };
        row.appendChild(bt);
      });
      promptEl.classList.add('show'); promptEl.classList.toggle('slim', !!p.slim);
      A.sfx('radio');
    }
    function closePrompt() { if (prompt) A.radioOpen(false); prompt = null; promptEl.classList.remove('show'); promptEl.innerHTML = ''; }
    function tickPrompt() {
      if (!prompt) return;
      var left = (prompt.until - performance.now()) / (prompt.ms || 6000);
      var bar = promptEl.querySelector('.rp-bar');
      if (bar) bar.style.transform = 'scaleX(' + U.clamp(left, 0, 1) + ')';
      if (left <= 0 || race.time > prompt.simUntil || race.finished) { var p = prompt; closePrompt(); if (p.def && !race.finished) p.def(); }
    }
    function checkPrompts(skipping) {
      var running = mine.filter(function (c) { return c.status === 'run'; });
      if (!running.length || race.finished) return;
      if (canTyreCall && race.rainAnnounced && !promptFlags.wx) {
        promptFlags.wx = true;
        if (race.weather.type === 'rain' && running.some(function (c) { return c.tyre !== 'W' && boxable(c); })) {
          var boxW = function () { boxAll(function () { return 'W'; }); };
          showPrompt({ text: t('Rain is coming! Box this lap for wets?'), def: boxW, btns: [{ label: t('BOX FOR WETS'), fn: boxW, def: true }, { label: t('STAY OUT'), fn: function () { } }] }, skipping);
          return;
        }
        if (race.weather.type === 'drying' && running.some(function (c) { return c.tyre === 'W' && boxable(c); })) {
          var boxS = function () { boxAll(slickFor); };
          showPrompt({ text: t('Track is drying! Box for slicks?'), def: boxS, btns: [{ label: t('BOX FOR SLICKS'), fn: boxS, def: true }, { label: t('STAY OUT'), fn: function () { } }] }, skipping);
          return;
        }
      }
      if (canTyreCall && race.scCount > scSeen && race.sc > 0) {
        scSeen = race.scCount;
        if (running.some(boxable)) {
          var worn = running.reduce(function (a, c) { return a + c.wear; }, 0) / running.length;
          var boxSC = function () { boxAll(function (c) { return race.wetness > 0.55 ? 'W' : slickFor(c); }); };
          var stay = function () { };
          showPrompt({ text: t('Safety car! A pit stop is cheap now. Box?'), def: worn > 0.4 ? boxSC : stay,
            btns: [{ label: t('BOX BOTH'), fn: boxSC, def: worn > 0.4 }, { label: t('STAY OUT'), fn: stay, def: worn <= 0.4 }] }, skipping);
          return;
        }
      }
      // Team orders: only when the car behind is clearly faster and stuck.
      teamOrderCheck(running, skipping);
    }
    var toStuck = 0, toLast = 0, toCount = 0, toDone = {};
    function paceOf(c) {
      var m = c.mode === 0 ? 0.982 : c.mode === 2 ? 1.013 : 1;
      return c.f.top * Math.sqrt(c.f.grip) * (rules.tires ? 1 - 0.07 * c.wear * c.wear : 1) * m;
    }
    function teamOrderCheck(running, skipping) {
      var dtT = race.time - toLast; toLast = race.time;
      if (skipping || running.length !== 2 || race.sc > 0 || race.time < 20 || toCount >= 2) { toStuck = 0; return; }
      var mode = 'ask';
      try { mode = (JSON.parse(localStorage.getItem('rcm_settings')) || {}).teamOrders || 'ask'; } catch (e) { /* ignore */ }
      if (mode === 'never') return;
      var a = running[0].d >= running[1].d ? running[0] : running[1], b = a === running[0] ? running[1] : running[0];
      var close = Math.abs(a.pos - b.pos) === 1 && a.d - b.d < RCM.Sim.CAR_GAP * 2.2 && a.lap >= 1 && a.lap < race.laps - 2 && !a.letBy && b.holdT <= 0;
      if (!close || prompt) { toStuck = 0; return; }
      toStuck += Math.max(0, Math.min(dtT, 0.5));
      var adv = paceOf(b) / paceOf(a) - 1;
      var key = a.id + '>' + b.id;
      if (toStuck < 5 || adv < 0.003 || toDone[key]) return;
      toDone[key] = true; toCount++; toStuck = 0;
      if (mode === 'auto') { race.command(a.id, 'order', 'swap'); ticker.textContent = t('Team orders: {0} lets {1} through.', a.e.name, b.e.name); return; }
      showPrompt({ text: t('{0} is faster than {1}. Team orders?', b.e.name, a.e.name), ms: 5000, def: null, slim: true,
        btns: [{ label: t('LET {0} PASS', b.e.name.split(' ').pop().toUpperCase()), fn: function () { race.command(a.id, 'order', 'swap'); } },
          { label: t('HOLD'), fn: function () { race.command(a.id, 'order', 'hold'); } }] }, false);
    }

    // ---------- geometry ----------
    var TX = track.x, TY = track.y, THX = track.hx, THY = track.hy;
    function carPos(c, out) {
      out = out || {};
      var s = ((c.d % L) + L) % L;
      if (scut && c.scOn) {
        // On the shortcut: straight along the chord from its entry to its exit.
        var u2 = U.clamp((((s - scut.a * track.spacing) % L) + L) % L / scArc, 0, 1);
        var ax = TX[scut.a], ay = TY[scut.a], dxs = TX[scut.b] - ax, dys = TY[scut.b] - ay, ls = Math.sqrt(dxs * dxs + dys * dys) || 1;
        var hxs = dxs / ls, hys = dys / ls, offs = (c.lat || 0) * TW * 0.25;
        out.x = ax + dxs * u2 - hys * offs; out.y = ay + dys * u2 + hxs * offs; out.a = Math.atan2(hys, hxs); out.hx = hxs; out.hy = hys;
        return out;
      }
      var f = s / track.spacing;
      var i0 = Math.floor(f) % N, i1 = (i0 + 1) % N, u = f - Math.floor(f);
      var x = TX[i0] + (TX[i1] - TX[i0]) * u, y = TY[i0] + (TY[i1] - TY[i0]) * u;
      var hx = THX[i0] + (THX[i1] - THX[i0]) * u, hy = THY[i0] + (THY[i1] - THY[i0]) * u;
      var hl = Math.sqrt(hx * hx + hy * hy) || 1;
      hx /= hl; hy /= hl;
      var off = (c.lat || 0) * TW * 0.35;
      out.x = x - hy * off; out.y = y + hx * off; out.a = Math.atan2(hy, hx); out.hx = hx; out.hy = hy;
      return out;
    }

    function sprite(c) { return c._s || (c._s = SP.carSprite(cls.vehicle, c.e.color, c.e.color2 || U.shade(c.e.color, -60), c.e.helmet || '#ffffff')); }

    // ---------- render setup ----------
    var theme = world.theme;
    var glowTheme = !!theme.glow;
    var hover = !!rules.shield;
    var tiltOn = false;
    try { tiltOn = localStorage.getItem('rcm_cam') === 'tilt'; } catch (e) { /* ignore */ }
    var lowFx = false;
    var cssW = 375, cssH = 274, dpr = 1, rdpr = 1, cw = 1, ch = 1, zoom = 4, tiltNow = false, anchorX = 0, anchorY = 0;
    var VIEW_UNITS = 98;          // world units across the view in top-down mode
    var DRIVE_UNITS = 62;         // drive mode: closer camera, the own car stays a decent size
    var TILT_DEG = 52;
    var proj = null, camM = null, cars3d = null, nightA = 0;
    // Body height of each vehicle as a share of its width (for the 3D view).
    var BODY_H = { soapbox: 0.42, kart: 0.32, superkart: 0.3, bike: 0.5, superbike: 0.45, formula: 0.3, fpro: 0.29, touring: 0.48, rally: 0.5, gt: 0.4,
      proto: 0.46, apex: 0.3, eformula: 0.3, hover: 0.4, antigrav: 0.34, orbital: 0.36, ultimate: 0.36 };
    // World point -> screen (css px) through the canvas transform and the CSS tilt.
    function project(x, y, out) {
      var m = camM, pr = proj;
      var u = (m.cr * x - m.sr * y + m.e) / rdpr, v = (m.sr * x + m.cr * y + m.f) / rdpr;
      var X = u - pr.cw / 2, Y = v - pr.ch;
      var k = pr.P / (pr.P - Y * pr.sn);
      out.x = pr.left + pr.cw / 2 + X * k; out.y = pr.top + pr.ch + Y * pr.cs * k;
      return out;
    }
    // Darkened copies of a car sprite for the side walls.
    var sideCache = {};
    function sideOf(img, a) {
      var key = (img._sid || (img._sid = Math.random().toString(36).slice(2))) + a;
      if (sideCache[key]) return sideCache[key];
      var cv = SP.makeCanvas(img.width, img.height), cg = cv.getContext('2d');
      cg.drawImage(img, 0, 0);
      cg.globalCompositeOperation = 'source-atop';
      cg.fillStyle = 'rgba(8,8,16,' + a + ')'; cg.fillRect(0, 0, cv.width, cv.height);
      sideCache[key] = cv;
      return cv;
    }
    var pA = {}, pB = {}, pC = {};
    // ---------- 3D scene (tilted camera) ----------
    // Everything that stands up from the ground is drawn on the HUD layer through
    // project(): upright scenery, tunnel walls/roofs/portals, jump ramps, rain spray
    // and the cars, sorted far to near. The sky and the horizon fog go underneath.
    var SCN = { sky: 0, bill: 0, cars: 0, marker: 0 };
    race._scene = SCN; // test hook
    var sceneCv = SP.makeCanvas(2, 2), sceneG = sceneCv.getContext('2d'), sg = sceneG;
    function st(a, b, c, e, f, h) { var D = dpr; sg.setTransform(a * D, b * D, c * D, e * D, f * D, h * D); }
    // Ground point -> screen (css px) plus the local scale (css px per world unit) and canvas row.
    function gp(x, y, out) {
      var m = camM, pr = proj;
      var u = (m.cr * x - m.sr * y + m.e) / rdpr, v = (m.sr * x + m.cr * y + m.f) / rdpr;
      var Y = v - pr.ch, kk = pr.P / (pr.P - Y * pr.sn);
      out.x = pr.left + pr.cw / 2 + (u - pr.cw / 2) * kk; out.y = pr.top + pr.ch + Y * pr.cs * kk;
      out.k = m.unit * kk; out.u = u; out.v = v;
      return out;
    }
    function horizonY() { var pr = proj, kk = pr.P / (pr.P + pr.ch * pr.sn); return pr.top + pr.ch - pr.ch * pr.cs * kk; }
    // Far objects fade in from the horizon fog.
    function fogA(v) { return U.clamp(v / (proj.ch * 0.14), 0, 1); }
    // Scenery right in front of the camera fades out instead of filling the view.
    function nearA(sy) { return U.clamp((cssH * 1.0 - sy) / (cssH * 0.16), 0, 1); }
    // Image standing on the ground line A -> B (world), height hW world units, in slices
    // so the near end is taller than the far end.
    var qA = {}, qB = {};
    function drawPanel(img, ax, ay, bx, by, hW, slices) {
      gp(ax, ay, qA); gp(bx, by, qB);
      var iw = img.width, ih = img.height, n = slices || 1, sn = proj.sn;
      for (var i = 0; i < n; i++) {
        var t0 = i / n, t1 = (i + 1) / n;
        var x0 = qA.x + (qB.x - qA.x) * t0, y0 = qA.y + (qB.y - qA.y) * t0, x1 = qA.x + (qB.x - qA.x) * t1, y1 = qA.y + (qB.y - qA.y) * t1;
        var k = qA.k + (qB.k - qA.k) * (t0 + t1) / 2, h = hW * k * sn, sw = iw / n;
        var ox = (x1 - x0) / sw, oy = (y1 - y0) / sw;
        st(ox, oy, 0, h / ih, x0, y0 - h);
        sg.drawImage(img, i * sw, 0, sw + (i < n - 1 ? 0.6 : 0), ih, 0, 0, sw + (i < n - 1 ? 0.6 : 0), ih);
      }
      st(1, 0, 0, 1, 0, 0);
    }
    // Flat quad in screen space from four lifted points.
    function fillQuad(p0, p1, p2, p3) { sg.beginPath(); sg.moveTo(p0[0], p0[1]); sg.lineTo(p1[0], p1[1]); sg.lineTo(p2[0], p2[1]); sg.lineTo(p3[0], p3[1]); sg.closePath(); sg.fill(); }
    function lifted(x, y, hW) { gp(x, y, pC); return [pC.x, pC.y - hW * pC.k * proj.sn, pC.k]; }
    var tintCache = {};
    function tinted(img, col, a, key) {
      if (tintCache[key]) return tintCache[key];
      var cv = SP.makeCanvas(img.width, img.height), cg = cv.getContext('2d');
      cg.drawImage(img, 0, 0); cg.globalCompositeOperation = 'source-atop'; cg.fillStyle = SP.rgba(col, a); cg.fillRect(0, 0, cv.width, cv.height);
      tintCache[key] = cv;
      return cv;
    }
    // Sky strip by theme: 0 day, 1 dusk/night, 2 space.
    var skyIdx = track.theme === 'space' ? 2 : (theme.dark || track.theme === 'neon') ? 1 : 0;
    function drawSky(d, wet) {
      var yH = horizonY(), strips = SP.skyStrips(track.theme), fogC;
      if (strips) {
        var Hs = Math.max(yH + 2, cssH * 0.24), st0 = strips[skyIdx], Ws = st0.width * Hs / st0.height;
        var O = -cam.rot * cssW / 1.1, i0 = Math.floor(-O / Ws) - 1;
        var nightMix = skyIdx === 0 && night ? U.clamp(nightA / 0.8, 0, 1) : 0;
        var layer = function (img, a) {
          hg.globalAlpha = a;
          for (var i = i0; O + i * Ws < cssW; i++) {
            var x = O + i * Ws;
            if (((i % 2) + 2) % 2) { hg.setTransform(-d, 0, 0, d, (x + Ws) * d, 0); hg.drawImage(img, 0, yH - Hs, Ws + 0.5, Hs); }
            else { hg.setTransform(d, 0, 0, d, 0, 0); hg.drawImage(img, x, yH - Hs, Ws + 0.5, Hs); }
          }
          hg.setTransform(1, 0, 0, 1, 0, 0); hg.globalAlpha = 1;
        };
        layer(st0, 1);
        fogC = st0.fog;
        if (nightMix > 0.01) {
          layer(strips[1], nightMix);
          fogC = fogC.map(function (v, k) { return Math.round(v + (strips[1].fog[k] - v) * nightMix); });
        }
      } else {
        var gs = hg.createLinearGradient(0, 0, 0, yH * d);
        gs.addColorStop(0, world.sky[0]); gs.addColorStop(1, world.sky[1]);
        hg.fillStyle = gs; hg.fillRect(0, 0, hud.width, yH * d + 1);
        var hc = SP.rgba(world.sky[1], 1).match(/\d+/g);
        fogC = [+hc[0], +hc[1], +hc[2]];
      }
      if (wet > 0.05) { hg.fillStyle = 'rgba(70,80,96,' + (0.55 * Math.min(1, wet * 1.3)).toFixed(3) + ')'; hg.fillRect(0, 0, hud.width, yH * d + 1); }
      // Distance fog over the far ground.
      var fc = fogC.join(','), fd = Math.max(24, cssH * (glowTheme ? 0.12 : 0.2));
      var gf = hg.createLinearGradient(0, yH * d - 1, 0, (yH + fd) * d);
      gf.addColorStop(0, 'rgba(' + fc + ',0.95)'); gf.addColorStop(0.35, 'rgba(' + fc + ',0.5)'); gf.addColorStop(1, 'rgba(' + fc + ',0)');
      hg.fillStyle = gf; hg.fillRect(0, yH * d - 1, hud.width, fd * d + 1);
      SCN.sky = strips ? 2 : 1;
    }

    // One car as a box: painted lid (top-down sprite), side and rear faces from the
    // side/rear views, and a front face when the car points at the camera (spins). Without
    // a front view such cars keep the stacked-wall body.
    var BOX = { L: {}, R: {} };
    function drawCar3D(c, alpha) {
      var spr = sprite(c), ang = c._ang, ca = Math.cos(ang), sa = Math.sin(ang);
      var x = c._p.x, y = c._p.y;
      gp(x, y, pA);
      gp(x + ca, y + sa, pB); var fx = pB.x - pA.x, fy = pB.y - pA.y;
      gp(x - sa, y + ca, pC); var sx = pC.x - pA.x, sy = pC.y - pA.y;
      var k = pA.k, sn = proj.sn;
      var liftW = (hover ? 1.2 + Math.sin(race.time * 5 + c.idx) * 0.35 : 0) + (c._h ? c._h * spr.wid * 2.4 : 0) + (c._ramp || 0);
      var views = c.ghost ? null : SP.carViews(cls.vehicle, c.e.color, c.e.color2 || U.shade(c.e.color, -60), c.e.helmet || '#ffffff');
      var cfx = Math.cos(cam.rot), cfy = Math.sin(cam.rot), along = ca * cfx + sa * cfy;
      sg.globalAlpha = alpha;
      sg.imageSmoothingEnabled = true;
      var L = spr.len, Wd = spr.wid;
      if (!views || (along < -0.25 && !views.front)) {
        // Fallback: stacked darker walls under the painted roof.
        var hpx = Wd * (BODY_H[cls.vehicle] || 0.4) * k * sn, lift = liftW * k * sn;
        var layers = c.ghost ? 0 : Math.max(2, Math.min(lowFx ? 14 : 30, Math.round(hpx * dpr / 0.6)));
        var shades = [sideOf(spr.img, 0.7), sideOf(spr.img, 0.58), sideOf(spr.img, 0.46), sideOf(spr.img, 0.32)];
        for (var i = 0; i < layers; i++) {
          st(fx, fy, sx, sy, pA.x, pA.y - lift - hpx * i / layers);
          sg.drawImage(shades[Math.min(3, Math.floor(i / layers * 4))], -L / 2, -Wd / 2, L, Wd);
        }
        st(fx, fy, sx, sy, pA.x, pA.y - lift - hpx);
        sg.drawImage(spr.img, -L / 2, -Wd / 2, L, Wd);
        st(1, 0, 0, 1, 0, 0);
        return { x: pA.x, y: pA.y - lift - hpx, r: Math.sqrt(fx * fx + fy * fy) * L / 2 };
      }
      var side = views.side, rear = views.rear;
      var Hs = L * side.height / side.width, Hr = Wd * 1.12 * rear.height / rear.width, Hl = Math.min(Hs, Hr) * 0.5;
      // Lid: the top-down sprite at roof height (slightly inset so the faces frame it).
      var lidL = liftW + Hl;
      st(fx, fy, sx, sy, pA.x, pA.y - lidL * k * sn);
      sg.drawImage(spr.img, -L * 0.47, -Wd * 0.45, L * 0.94, Wd * 0.9);
      st(1, 0, 0, 1, 0, 0);
      // Left of the heading (world y points down): (sa, -ca).
      var lx = sa, ly = -ca, hw2 = Wd / 2, hl = L / 2;
      var leftVis = -(lx * cfx + ly * cfy), lift2 = liftW;
      var bx0 = x - ca * hl, by0 = y - sa * hl, fx0 = x + ca * hl, fy0 = y + sa * hl;
      var sideA = Math.abs(leftVis);
      if (sideA > 0.12) {
        var o = leftVis > 0 ? 1 : -1, ox = lx * hw2 * o * 0.85, oy = ly * hw2 * o * 0.85;
        sg.globalAlpha = alpha * U.clamp((sideA - 0.12) / 0.2, 0, 1);
        liftPanel(side, bx0 + ox, by0 + oy, fx0 + ox, fy0 + oy, Hs, lift2);
      }
      if (along > -0.25) {
        sg.globalAlpha = alpha * U.clamp((along + 0.25) / 0.35, 0, 1);
        var rw = Wd * 0.56;
        liftPanel(rear, bx0 + lx * rw, by0 + ly * rw, bx0 - lx * rw, by0 - ly * rw, Hr, lift2);
      }
      if (along < 0 && views.front) {
        // Seen from the front the car's right is on screen left, so the panel runs right to left.
        var front = views.front, fw = Wd * 0.56;
        sg.globalAlpha = alpha * U.clamp(-along / 0.25, 0, 1);
        liftPanel(front, fx0 - lx * fw, fy0 - ly * fw, fx0 + lx * fw, fy0 + ly * fw, Wd * 1.12 * front.height / front.width, lift2);
      }
      sg.globalAlpha = 1;
      return { x: pA.x, y: pA.y - (liftW + Hs * 0.5) * k * sn, r: Math.max(Math.sqrt(fx * fx + fy * fy) * L / 2, Hs * k) };
    }
    // Panel standing on a lifted ground line.
    function liftPanel(img, ax, ay, bx, by, hW, liftW) {
      gp(ax, ay, qA); gp(bx, by, qB);
      var ya = qA.y - liftW * qA.k * proj.sn, yb = qB.y - liftW * qB.k * proj.sn, k = (qA.k + qB.k) / 2, h = hW * k * proj.sn;
      st((qB.x - qA.x) / img.width, (yb - ya) / img.width, 0, h / img.height, qA.x, ya - h);
      sg.drawImage(img, 0, 0);
      st(1, 0, 0, 1, 0, 0);
    }

    // Static 3D pieces of the track features (built once).
    var HRT = 0, tunPieces = [], rampPieces = [];
    (function () {
      var hwT = TW / 2 + 3.2, portalAsp = 0.77;
      HRT = hwT * 2 * portalAsp * 0.62;
      (world.tunnels || []).forEach(function (tn) {
        var Lp = tn.L, Rp = tn.R, n = Lp.length / 2;
        for (var q = 0; q < n - 1; q++) tunPieces.push({ tn: tn, q: q, x: (Lp[q * 2] + Rp[q * 2] + Lp[q * 2 + 2] + Rp[q * 2 + 2]) / 4, y: (Lp[q * 2 + 1] + Rp[q * 2 + 1] + Lp[q * 2 + 3] + Rp[q * 2 + 3]) / 4 });
        tunPieces.push({ tn: tn, portal: 0, x: (Lp[0] + Rp[0]) / 2, y: (Lp[1] + Rp[1]) / 2 });
        tunPieces.push({ tn: tn, portal: n - 1, x: (Lp[n * 2 - 2] + Rp[n * 2 - 2]) / 2, y: (Lp[n * 2 - 1] + Rp[n * 2 - 1]) / 2 });
      });
      (feat.jumps || []).forEach(function (j) { rampPieces.push({ i: j.i }); });
    })();
    var RAMP_LEN = 6, RAMP_H = 3.2;
    function trackPt(f, off) {
      var i0 = Math.floor(f), u = f - i0, a = ((i0 % N) + N) % N, b = (a + 1) % N;
      var hx = THX[a] + (THX[b] - THX[a]) * u, hy = THY[a] + (THY[b] - THY[a]) * u, l = Math.sqrt(hx * hx + hy * hy) || 1;
      return [TX[a] + (TX[b] - TX[a]) * u - hy / l * off, TY[a] + (TY[b] - TY[a]) * u + hx / l * off];
    }
    function drawRamp(j) {
      var hwR = TW / 2 + 2.5, ramp = SP.uprightImg('ramp');
      var a0 = trackPt(j.i - RAMP_LEN, -hwR), b0 = trackPt(j.i - RAMP_LEN, hwR), a1 = trackPt(j.i, -hwR), b1 = trackPt(j.i, hwR);
      var A0 = lifted(a0[0], a0[1], 0), B0 = lifted(b0[0], b0[1], 0), A1 = lifted(a1[0], a1[1], RAMP_H), B1 = lifted(b1[0], b1[1], RAMP_H);
      var gr = sg.createLinearGradient(0, (A0[1] + B0[1]) / 2, 0, (A1[1] + B1[1]) / 2);
      gr.addColorStop(0, world.gravel ? '#8a6c48' : '#6c6c74'); gr.addColorStop(1, world.gravel ? '#d8b888' : '#b8b8c4');
      sg.fillStyle = gr; fillQuad(A0, B0, B1, A1);
      // Planks across the face and warning stripes on the lip.
      sg.strokeStyle = 'rgba(40,26,12,0.45)'; sg.lineWidth = 1; sg.beginPath();
      for (var pk = 1; pk < 6; pk++) {
        var t = pk / 6, pa = lifted(trackPt(j.i - RAMP_LEN * (1 - t), -hwR)[0], trackPt(j.i - RAMP_LEN * (1 - t), -hwR)[1], RAMP_H * t);
        var pb = lifted(trackPt(j.i - RAMP_LEN * (1 - t), hwR)[0], trackPt(j.i - RAMP_LEN * (1 - t), hwR)[1], RAMP_H * t);
        sg.moveTo(pa[0], pa[1]); sg.lineTo(pb[0], pb[1]);
      }
      sg.stroke();
      sg.lineWidth = 3; sg.strokeStyle = '#1a1a1a'; sg.beginPath(); sg.moveTo(A1[0], A1[1]); sg.lineTo(B1[0], B1[1]); sg.stroke();
      sg.setLineDash([5, 5]); sg.strokeStyle = '#ffcc22'; sg.stroke(); sg.setLineDash([]);
      // Side walls of the wedge.
      [[a0, a1], [b0, b1]].forEach(function (s3) {
        var p0 = lifted(s3[0][0], s3[0][1], 0), p1 = lifted(s3[1][0], s3[1][1], 0), p2 = lifted(s3[1][0], s3[1][1], RAMP_H);
        sg.fillStyle = world.gravel ? '#5a4632' : '#3e3e48'; fillQuad(p0, p1, p2, p2);
        if (ramp) drawPanel(ramp, s3[0][0], s3[0][1], s3[1][0], s3[1][1], RAMP_H * 1.12, 1);
      });
    }
    function drawTunnelPiece(pc, focusY) {
      var tn = pc.tn, Lp = tn.L, Rp = tn.R, th = world.theme, q = pc.q;
      // Fade everything close to the camera so the player's car is never hidden.
      var near = U.clamp((cssH * 0.86 - pc.sy) / (cssH * 0.3), 0, 1), wallNear = U.clamp((cssH * 1.05 - pc.sy) / (cssH * 0.2), 0, 1);
      if (pc.portal != null) {
        var pi = pc.portal, img = SP.uprightImg('portal');
        var a = near * fogA(pc.v) * (focusY != null && pc.sy > focusY ? 0.2 : 1);
        if (!img || a < 0.02) return;
        sg.globalAlpha = a;
        var tint = tinted(img, th.edge2 || '#4ff0ff', 0.18, 'portal');
        drawPanel(tint, Lp[pi * 2], Lp[pi * 2 + 1], Rp[pi * 2], Rp[pi * 2 + 1], HRT / 0.62, 4);
        sg.globalAlpha = 1;
        return;
      }
      var A0 = lifted(Lp[q * 2], Lp[q * 2 + 1], 0), B0 = lifted(Rp[q * 2], Rp[q * 2 + 1], 0), A1 = lifted(Lp[q * 2 + 2], Lp[q * 2 + 3], 0), B1 = lifted(Rp[q * 2 + 2], Rp[q * 2 + 3], 0);
      var A0t = lifted(Lp[q * 2], Lp[q * 2 + 1], HRT), B0t = lifted(Rp[q * 2], Rp[q * 2 + 1], HRT), A1t = lifted(Lp[q * 2 + 2], Lp[q * 2 + 3], HRT), B1t = lifted(Rp[q * 2 + 2], Rp[q * 2 + 3], HRT);
      var fa = fogA(pc.v);
      // Inside, the roof over the focus car area fades away.
      var aboveFocus = focusY != null && pc.sy > focusY - cssH * 0.12 ? 0.2 : 1;
      sg.globalAlpha = 0.88 * wallNear * fa; sg.fillStyle = '#120c26'; fillQuad(A0, A1, A1t, A0t);
      sg.fillStyle = '#1a1234'; fillQuad(B0, B1, B1t, B0t);
      var roofA = 0.74 * near * fa * aboveFocus;
      sg.globalAlpha = roofA; sg.fillStyle = q % 2 ? '#2a2050' : '#251c48'; fillQuad(A0t, A1t, B1t, B0t);
      if (q % 6 === 0) {
        // Neon ribs: full on the walls, fading over the roof like the roof itself.
        sg.globalAlpha = 0.95 * wallNear * fa; sg.strokeStyle = q % 10 ? (th.edge2 || '#4ff0ff') : (th.edge || '#ff4fd8'); sg.lineWidth = 1.6;
        sg.beginPath(); sg.moveTo(A0[0], A0[1]); sg.lineTo(A0t[0], A0t[1]); sg.moveTo(B0t[0], B0t[1]); sg.lineTo(B0[0], B0[1]); sg.stroke();
        sg.globalAlpha = q % 12 ? 0 : Math.min(1, roofA); sg.strokeStyle = q % 10 ? (th.edge2 || '#4ff0ff') : (th.edge || '#ff4fd8'); sg.lineWidth = 1.6;
        sg.beginPath(); sg.moveTo(A0t[0], A0t[1]); sg.lineTo(B0t[0], B0t[1]); sg.stroke();
      }
      sg.globalAlpha = 1;
    }

    var bP = {};
    function drawScene3D(list, wet) {
      if (!proj || !camM) return;
      var d = dpr;
      // Night: the scene goes to an offscreen layer first so only the objects get darker.
      var off = nightA > 0.02;
      if (off) {
        if (sceneCv.width !== hud.width || sceneCv.height !== hud.height) { sceneCv.width = hud.width; sceneCv.height = hud.height; }
        sg = sceneG; sg.setTransform(1, 0, 0, 1, 0, 0); sg.clearRect(0, 0, sceneCv.width, sceneCv.height);
      } else { sg = hg; drawSky(d, wet); }
      st(1, 0, 0, 1, 0, 0);
      var items = [], chMax = proj.ch * 1.04, cwM = proj.cw;
      // Upright scenery.
      var bills = world.bills || [], nb = 0;
      for (var i = 0; i < bills.length; i++) {
        var b = bills[i], img = SP.uprightImg(b.n);
        if (!img) continue;
        gp(b.x, b.y, bP);
        var mU = b.w * camM.unit;
        if (bP.v < 0 || bP.v > chMax || bP.u < -mU - 20 || bP.u > cwM + mU + 20) continue;
        var w = b.w * bP.k, h = w * img.height / img.width, lift = b.lift * bP.k * proj.sn;
        items.push({ z: bP.y, t: 0, img: img, x: bP.x - w / 2, y: bP.y - h - lift, w: w, h: h, a: fogA(bP.v) * nearA(bP.y) });
        nb++;
      }
      // Panels: grandstands, pit building, start gantry, sponsor boards.
      var quads = world.quads || [];
      for (i = 0; i < quads.length; i++) {
        var qd = quads[i], qi = qd.brand ? SP.boardImg(qd.brand, qd.n === 'holo') : SP.uprightImg(qd.n);
        if (!qi) continue;
        gp(qd.ax, qd.ay, qA); gp(qd.bx, qd.by, qB);
        if ((qA.v < 0 && qB.v < 0) || (qA.v > chMax && qB.v > chMax)) continue;
        if (Math.max(qA.u, qB.u) < -60 || Math.min(qA.u, qB.u) > cwM + 60) continue;
        var len = Math.sqrt((qd.bx - qd.ax) * (qd.bx - qd.ax) + (qd.by - qd.ay) * (qd.by - qd.ay));
        var hq = len * qi.height / qi.width, kq = Math.max(qA.k, qB.k);
        items.push({ z: (qA.y + qB.y) / 2, t: 1, qd: qd, img: qi, h: hq, x: Math.min(qA.x, qB.x), y: Math.min(qA.y, qB.y) - hq * kq * proj.sn, w: Math.abs(qB.x - qA.x), hh: hq * kq * proj.sn + Math.abs(qB.y - qA.y), a: Math.min(fogA(Math.max(qA.v, qB.v)), 1) * nearA(Math.max(qA.y, qB.y) - 20) });
        nb++;
      }
      // Tunnel pieces and ramps.
      tunPieces.forEach(function (pc) {
        gp(pc.x, pc.y, bP);
        if (bP.v < -10 || bP.v > chMax + 30 || bP.u < -80 || bP.u > cwM + 80) return;
        pc.sy = bP.y; pc.v = bP.v;
        items.push({ z: bP.y + (pc.portal != null ? 0.5 : 0), t: 2, pc: pc });
      });
      rampPieces.forEach(function (rp) {
        var cpt = trackPt(rp.i, 0); gp(cpt[0], cpt[1], bP);
        if (bP.v < 0 || bP.v > chMax + 40) return;
        items.push({ z: bP.y, t: 3, j: rp });
      });
      // Rain spray: soft puffs that rise behind the wheels.
      for (i = 0; i < particles.length; i++) {
        var pt = particles[i];
        if (pt.t !== 'spray') continue;
        gp(pt.x, pt.y, bP);
        if (bP.v < 0 || bP.v > chMax) continue;
        var kq2 = pt.life / pt.max, ss = (pt.s + (1 - kq2) * pt.g) * bP.k * 1.3;
        items.push({ z: bP.y + 0.2, t: 4, x: bP.x, y: bP.y - ss * 0.35 - (1 - kq2) * ss * 0.4, s: ss, a: kq2 * 0.32 * fogA(bP.v) });
      }
      // Cars.
      list.forEach(function (c) { gp(c._p.x, c._p.y, bP); items.push({ z: bP.y + 0.1, t: 5, c: c, a: (c.ghost ? 0.42 : c.status === 'dnf' ? 0.6 : 1) * fogA(bP.v) }); });
      items.sort(function (a, b2) { return a.z - b2.z; });
      // The focus car: anything nearer that overlaps it is drawn see-through.
      var fy = null, fr = null;
      if (focus && focus._p && list.indexOf(focus) >= 0) {
        gp(focus._p.x, focus._p.y, bP); fy = bP.y;
        var rr2 = sprite(focus).len * bP.k * 0.75;
        fr = { x0: bP.x - rr2, x1: bP.x + rr2, y0: bP.y - rr2 * 1.4, y1: bP.y + rr2 * 0.3 };
      }
      var cover = function (it) {
        if (!fr || it.z <= fy + 0.2) return 1;
        var y1 = it.t === 1 ? it.y + it.hh : it.y + it.h;
        return it.x < fr.x1 && it.x + it.w > fr.x0 && it.y < fr.y1 && y1 > fr.y0 ? 0.3 : 1;
      };
      var nc = 0, puffImg = PUFF.spray;
      items.forEach(function (it) {
        if ((it.t === 0 || it.t === 1) && it.a < 0.02) return;
        if (it.t === 0) {
          sg.globalAlpha = it.a * cover(it);
          sg.drawImage(it.img, it.x, it.y, it.w, it.h);
        } else if (it.t === 1) {
          sg.globalAlpha = it.a * cover(it);
          var qd2 = it.qd;
          drawPanel(it.img, qd2.ax, qd2.ay, qd2.bx, qd2.by, it.h, qd2.n === 'board' || qd2.n === 'holo' ? 2 : 6);
        } else if (it.t === 2) drawTunnelPiece(it.pc, fy);
        else if (it.t === 3) drawRamp(it.j);
        else if (it.t === 4) { sg.globalAlpha = it.a; sg.drawImage(puffImg, it.x - it.s / 2, it.y - it.s / 2, it.s, it.s); }
        else { drawCar3D(it.c, it.a); nc++; }
        sg.globalAlpha = 1;
      });
      sg.setTransform(1, 0, 0, 1, 0, 0); sg.globalAlpha = 1;
      if (off) {
        sg.globalCompositeOperation = 'source-atop';
        sg.fillStyle = 'rgba(4,6,24,' + (nightA * 0.75) + ')'; sg.fillRect(0, 0, sceneCv.width, sceneCv.height);
        sg.globalCompositeOperation = 'source-over';
        drawSky(d, wet);
        hg.drawImage(sceneCv, 0, 0);
      }
      SCN.bill = nb; SCN.cars = nc;
    }
    var lightCv = SP.makeCanvas(2, 2), lg = lightCv.getContext('2d');
    var vignette = null;
    var mini = null, miniSize = 0, ovBg = null;
    var mapOrder = race.cars.filter(function (c) { return !c.e.isPlayer; }).concat(mine);

    var lastCssW = 0, lastCssH = 0;
    function layout() {
      // The track view takes whatever height the other bars leave (flex), never less than a minimum.
      cssW = cwrap.clientWidth || 375;
      cssH = cwrap.clientHeight || Math.round(cssW * 164 / 224);
      lastCssW = cssW; lastCssH = cssH;
      dpr = Math.min(3, window.devicePixelRatio || 1);
      tiltNow = (tiltOn || !!drive) && !overview;
      zoom = Math.max(2.5, Math.min(drive ? 9 : 7, cssW / (drive ? DRIVE_UNITS : VIEW_UNITS)));
      var st = canvas.style;
      if (!tiltNow) {
        rdpr = lowFx ? Math.min(dpr, 2) : dpr;
        cw = cssW; ch = cssH;
        st.left = '0px'; st.top = '0px'; st.width = cssW + 'px'; st.height = cssH + 'px';
        st.transform = ''; st.transformOrigin = '';
        anchorX = cw / 2; anchorY = ch / 2;
      } else {
        // Canvas plane tilted back around its bottom edge: solve its height so its far
        // edge lands ~84% up the view, and widen it to cover the shrunken far edge.
        var th = TILT_DEG * Math.PI / 180, cs = Math.cos(th), sn = Math.sin(th);
        var P = cssH * 3, fH = cssH * 0.84;
        var Hc = fH * P / (cs * P - fH * sn);
        var kTop = P / (P + Hc * sn);
        var Wc = cssW / kTop * 1.06;
        rdpr = Math.min(dpr, lowFx ? 1.2 : 1.5);
        cw = Wc; ch = Hc;
        st.left = ((cssW - Wc) / 2) + 'px'; st.top = (cssH - Hc) + 'px'; st.width = Wc + 'px'; st.height = Hc + 'px';
        st.transformOrigin = '50% 100%';
        st.transform = 'perspective(' + P + 'px) rotateX(' + TILT_DEG + 'deg)';
        proj = { left: (cssW - Wc) / 2, top: cssH - Hc, cw: Wc, ch: Hc, P: P, cs: cs, sn: sn };
        anchorX = cw / 2; anchorY = ch - Hc * (drive ? 0.36 : 0.3);
        zoom *= 1.08;
      }
      canvas.width = Math.max(1, Math.round(cw * rdpr)); canvas.height = Math.max(1, Math.round(ch * rdpr));
      hud.width = Math.round(cssW * dpr); hud.height = Math.round(cssH * dpr);
      lightCv.width = Math.max(1, Math.round(canvas.width / 2)); lightCv.height = Math.max(1, Math.round(canvas.height / 2));
      // Vignette for the HUD layer.
      vignette = SP.makeCanvas(hud.width, hud.height);
      var vg = vignette.getContext('2d');
      var gr = vg.createRadialGradient(hud.width / 2, hud.height / 2, hud.height * 0.45, hud.width / 2, hud.height / 2, hud.width * 0.75);
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.35)');
      vg.fillStyle = gr; vg.fillRect(0, 0, hud.width, hud.height);
      var ms = Math.round(64 * dpr);
      if (ms !== miniSize) { miniSize = ms; mini = SP.miniMap(track, ms, 'rgba(255,255,255,0.75)'); }
      setTileScale();
    }

    // ---------- static world tiles ----------
    var TILE_PX = 512, tileS = 8, TS = 64, tiles = {}, tileCount = 0, tileClock = 0, tileVer = -1, tileMode = false;
    var skids = [], pendingSkids = [];
    function setTileScale() {
      // Tilted view: most of the ground is far away and shrunk, so coarser tiles suffice.
      var s = Math.max(3, Math.min(lowFx ? 6 : 9, Math.round(zoom * (photo ? Math.max(1, photo.z) : 1) * (tiltNow ? rdpr * 0.8 : dpr))));
      if (s !== tileS || tileVer !== world.version() || tileMode !== tiltNow) { tileS = s; TS = TILE_PX / s; tiles = {}; tileCount = 0; tileVer = world.version(); tileMode = tiltNow; }
    }
    function drawSkid(tg, k) {
      tg.strokeStyle = skids[k + 5]; tg.lineWidth = skids[k + 4];
      tg.beginPath(); tg.moveTo(skids[k], skids[k + 1]); tg.lineTo(skids[k + 2], skids[k + 3]); tg.stroke();
    }
    function makeTile(tx, ty) {
      var tm0 = performance.now();
      var cv = SP.makeCanvas(TILE_PX + 2, TILE_PX + 2), tg = cv.getContext('2d');
      var x0 = tx * TS - 1 / tileS, y0 = ty * TS - 1 / tileS;
      world.draw(tg, tileS, x0, y0, TILE_PX + 2, TILE_PX + 2, tileMode);
      tg.setTransform(tileS, 0, 0, tileS, -x0 * tileS, -y0 * tileS);
      tg.lineCap = 'round';
      var x1 = x0 + TS + 2, y1 = y0 + TS + 2;
      for (var k = 0; k < skids.length; k += 6) {
        if (Math.max(skids[k], skids[k + 2]) < x0 - 1 || Math.min(skids[k], skids[k + 2]) > x1 + 1 || Math.max(skids[k + 1], skids[k + 3]) < y0 - 1 || Math.min(skids[k + 1], skids[k + 3]) > y1 + 1) continue;
        drawSkid(tg, k);
      }
      var t2 = { cv: cv, g: tg, x0: x0, y0: y0, used: tileClock };
      stats.tiles++; stats.tileMs += performance.now() - tm0;
      tiles[tx + ',' + ty] = t2; tileCount++;
      if (tileCount > (lowFx ? 16 : 28)) {
        var oldK = null, oldU = 1e15;
        for (var key in tiles) if (tiles[key].used < oldU) { oldU = tiles[key].used; oldK = key; }
        if (oldK) { delete tiles[oldK]; tileCount--; }
      }
      return t2;
    }
    function flushSkids() {
      if (!pendingSkids.length) return;
      for (var n = 0; n < pendingSkids.length; n++) skids.push(pendingSkids[n]);
      var start = skids.length - pendingSkids.length;
      pendingSkids.length = 0;
      for (var key in tiles) {
        var tl = tiles[key], x0 = tl.x0, y0 = tl.y0, x1 = x0 + TS + 2 / tileS, y1 = y0 + TS + 2 / tileS, set = false;
        for (var k = start; k < skids.length; k += 6) {
          if (Math.max(skids[k], skids[k + 2]) < x0 - 1 || Math.min(skids[k], skids[k + 2]) > x1 + 1 || Math.max(skids[k + 1], skids[k + 3]) < y0 - 1 || Math.min(skids[k + 1], skids[k + 3]) > y1 + 1) continue;
          if (!set) { tl.g.setTransform(tileS, 0, 0, tileS, -x0 * tileS, -y0 * tileS); tl.g.lineCap = 'round'; set = true; }
          drawSkid(tl.g, k);
        }
      }
      if (skids.length > 6 * 2500) skids.splice(0, skids.length - 6 * 2000);
    }
    function addSkid(x1, y1, x2, y2, w, col) { pendingSkids.push(x1, y1, x2, y2, w, col); }

    // ---------- effect sprites ----------
    function puff(col) {
      var cv = SP.makeCanvas(64, 64), pg = cv.getContext('2d');
      var gr = pg.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, SP.rgba(col, 0.9)); gr.addColorStop(0.5, SP.rgba(col, 0.45)); gr.addColorStop(1, SP.rgba(col, 0));
      pg.fillStyle = gr; pg.fillRect(0, 0, 64, 64);
      return cv;
    }
    var PUFF = { smoke: puff('#d8d8d8'), dust: puff('#c8a878'), spray: puff('#e8f0ff'), dark: puff('#3a3a3a'), snow: puff('#ffffff') };
    var flameCv = (function () {
      var cv = SP.makeCanvas(96, 40), fg = cv.getContext('2d');
      fg.translate(0, 20); fg.scale(1, 0.42);
      var gr = fg.createRadialGradient(10, 0, 0, 10, 0, 86);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.15, 'rgba(255,240,150,0.95)'); gr.addColorStop(0.45, 'rgba(255,130,30,0.75)'); gr.addColorStop(1, 'rgba(255,40,0,0)');
      fg.fillStyle = gr; fg.beginPath(); fg.ellipse(10, 0, 86, 46, 0, 0, Math.PI * 2); fg.fill();
      return cv;
    })();
    var blueFlameCv = (function () {
      var cv = SP.makeCanvas(96, 40), fg = cv.getContext('2d');
      fg.translate(0, 20); fg.scale(1, 0.42);
      var gr = fg.createRadialGradient(10, 0, 0, 10, 0, 86);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.2, 'rgba(150,240,255,0.9)'); gr.addColorStop(0.5, 'rgba(60,140,255,0.6)'); gr.addColorStop(1, 'rgba(40,0,255,0)');
      fg.fillStyle = gr; fg.beginPath(); fg.ellipse(10, 0, 86, 46, 0, 0, Math.PI * 2); fg.fill();
      return cv;
    })();
    function cone(warm) {
      var cv = SP.makeCanvas(128, 96), cg = cv.getContext('2d');
      var gr = cg.createRadialGradient(0, 48, 2, 0, 48, 128);
      gr.addColorStop(0, warm ? 'rgba(255,244,210,1)' : 'rgba(0,0,0,1)'); gr.addColorStop(0.6, warm ? 'rgba(255,240,200,0.45)' : 'rgba(0,0,0,0.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      cg.fillStyle = gr;
      cg.beginPath(); cg.moveTo(0, 42); cg.lineTo(128, 0); cg.lineTo(128, 96); cg.lineTo(0, 54); cg.closePath(); cg.fill();
      return cv;
    }
    var coneCut = cone(false), coneGlow = cone(true);
    var glowCache = {};
    function glowSprite(col) {
      if (glowCache[col]) return glowCache[col];
      var cv = SP.makeCanvas(64, 64), gg = cv.getContext('2d');
      var gr = gg.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, SP.rgba(col, 0.85)); gr.addColorStop(0.4, SP.rgba(col, 0.35)); gr.addColorStop(1, SP.rgba(col, 0));
      gg.fillStyle = gr; gg.fillRect(0, 0, 64, 64);
      glowCache[col] = cv;
      return cv;
    }

    // ---------- particles ----------
    var MAXP = 320;
    function spawn(type, x, y, vx, vy, life, size, grow) {
      var cap = lowFx ? MAXP / 2 : MAXP;
      if (particles.length >= cap) return;
      particles.push({ t: type, x: x, y: y, vx: vx, vy: vy, life: life, max: life, s: size, g: grow || 0, r: Math.random() * 6 });
    }
    function fxChance(p) { return Math.random() < (lowFx ? p * 0.5 : p); }

    // ---------- camera ----------
    var shake = 0;
    function bump(a) { shake = Math.min(14, shake + a); }
    function passWeight() {
      if (!hl || photo || !hl.clips[hl.i].pass) return 0;
      var u = Math.max(0, 1 - Math.abs(hl.tm - hl.clips[hl.i].at) / 1.25);
      return u * u * (3 - 2 * u);
    }
    function camTarget(dtR) {
      var fp = carPos(focus);
      var vr = U.clamp(focus.v / race.K, 0, 1.3);
      // A brief lead on release, eased back by the follow spring.
      var look = tiltNow ? 4 : 6 + vr * 12;
      if (focus.slingT > 0 && focus.slingMax) look += 3 * Math.exp(-3 * (focus.slingMax - focus.slingT));
      var side = passWeight() * 5;
      var tx = fp.x + fp.hx * look - fp.hy * side, ty = fp.y + fp.hy * look + fp.hx * side;
      if (!cam.init) { cam.x = tx; cam.y = ty; cam.rot = fp.a; cam.init = true; }
      var k = 1 - Math.exp(-dtR * 5);
      cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k;
      var da = fp.a - cam.rot;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      cam.rot += (da + passWeight() * 0.58) * (1 - Math.exp(-dtR * 3.5));
    }

    var tmpP = {};
    var lightsShown = 0;

    function render(dt, dtR) {
      var t0 = performance.now();
      var W = canvas.width, Hh = canvas.height;
      if (world.version() !== tileVer) setTileScale();
      flushSkids();
      tileClock++;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.imageSmoothingEnabled = true;
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      g.fillStyle = theme.ground; g.fillRect(0, 0, W, Hh);
      hg.setTransform(1, 0, 0, 1, 0, 0);
      hg.clearRect(0, 0, hud.width, hud.height);

      if (overview) { renderOverview(W, Hh); return; }

      if (photo) { cam.x = photo.x; cam.y = photo.y; shake = 0; } else camTarget(dtR);
      shake *= Math.exp(-dtR * 7);
      var sx = 0, sy = 0;
      if (shake > 0.2) { sx = (Math.random() - 0.5) * shake; sy = (Math.random() - 0.5) * shake; }
      var S = zoom * rdpr * (photo ? photo.z : 1);
      var rot = tiltNow ? -cam.rot - Math.PI / 2 : 0;
      var cr = Math.cos(rot) * S, sr = Math.sin(rot) * S;
      var ax = anchorX * rdpr + sx * rdpr, ay = anchorY * rdpr + sy * rdpr;
      var e = ax - (cr * cam.x - sr * cam.y), f = ay - (sr * cam.x + cr * cam.y);
      // World-space rectangle that is visible (bounding box of the rotated view).
      var corners = [0, 0, W, 0, 0, Hh, W, Hh], vx0 = 1e9, vy0 = 1e9, vx1 = -1e9, vy1 = -1e9;
      var det = cr * cr + sr * sr;
      for (var ci = 0; ci < 8; ci += 2) {
        var px = corners[ci] - e, py = corners[ci + 1] - f;
        var wx = (cr * px + sr * py) / det, wy = (-sr * px + cr * py) / det;
        if (wx < vx0) vx0 = wx; if (wx > vx1) vx1 = wx; if (wy < vy0) vy0 = wy; if (wy > vy1) vy1 = wy;
      }
      g.setTransform(cr, sr, -sr, cr, e, f);
      camM = { cr: cr, sr: sr, e: e, f: f, unit: S / rdpr };
      // Static layer from cached tiles.
      var tx0 = Math.floor(vx0 / TS), tx1 = Math.floor(vx1 / TS), ty0 = Math.floor(vy0 / TS), ty1 = Math.floor(vy1 / TS);
      for (var ty = ty0; ty <= ty1; ty++) {
        for (var tx = tx0; tx <= tx1; tx++) {
          var tl = tiles[tx + ',' + ty] || makeTile(tx, ty);
          tl.used = tileClock;
          g.drawImage(tl.cv, 1, 1, TILE_PX, TILE_PX, tx * TS, ty * TS, TS, TS);
        }
      }
      // Pre-render one tile ahead of the camera per frame.
      var fpp = carPos(focus, tmpP);
      var ahx = Math.floor((fpp.x + fpp.hx * 90) / TS), ahy = Math.floor((fpp.y + fpp.hy * 90) / TS);
      var done = false;
      for (var oy = -1; oy <= 1 && !done; oy++) for (var ox = -1; ox <= 1 && !done; ox++) {
        if (!tiles[(ahx + ox) + ',' + (ahy + oy)]) { makeTile(ahx + ox, ahy + oy); done = true; }
      }

      var M = 24;
      function inView(x, y) { return x > vx0 - M && x < vx1 + M && y > vy0 - M && y < vy1 + M; }

      // Wet track: darker, with rain rings.
      var wet = race.wetness || 0;
      if (wet > 0.05) {
        g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
        g.fillStyle = 'rgba(15,25,45,' + (0.22 * wet) + ')'; g.fillRect(0, 0, W, Hh);
        g.restore();
        world.drawPuddles(g, Math.min(0.85, wet * 1.1), function (x, y) { return x > vx0 - 10 && x < vx1 + 10 && y > vy0 - 10 && y < vy1 + 10; });
        if (dt > 0 && fxChance(0.9 * wet)) for (var rr = 0; rr < 3; rr++) spawn('ring', U.R.range(vx0, vx1), U.R.range(vy0, vy1), 0, 0, 0.5, 0.4, 3);
      }

      // Per-car state & ground effects.
      var cars = race.cars, vis = [];
      for (var n = 0; n < cars.length; n++) {
        var c = cars[n];
        c._s = SP.carSprite(cls.vehicle, c.e.color, c.e.color2 || U.shade(c.e.color, -60), c.e.helmet || '#ffffff');
        var p = carPos(c, c._p || (c._p = {}));
        if (dt > 0) {
          var latRate = ((c.lat || 0) - (c._plat == null ? c.lat : c._plat)) / dt;
          c._plat = c.lat;
          var yawT = U.clamp(Math.atan2(latRate * TW * 0.35, Math.max(c.v, 8)), -0.45, 0.45);
          c._yaw = (c._yaw || 0) + (yawT - (c._yaw || 0)) * Math.min(1, dtR * 10);
          c._acc = c._pv == null ? 0 : (c.v - c._pv) / dt;
          c._pv = c.v;
        }
        if (!inView(p.x, p.y)) { c._sk = null; continue; }
        vis.push(c);
        var spr = sprite(c);
        var ang = p.a + (c._yaw || 0);
        if (c.spinT > 0) { c._spin = (c._spin || 0) + dt * 14; ang += c._spin; } else c._spin = 0;
        if (c.status === 'dnf') ang += 0.6;
        if (c.offT > 0) ang += Math.sin(race.time * 30) * 0.12;
        // Jumps: height share 0..1 (live from the sim, or from the replay buffer).
        c._h = c._rh != null ? c._rh : c.airT > 0 ? Math.sin(Math.PI * (1 - c.airT / (c.airMax || 1))) : 0;
        // 3D: ride up the ramp face before the crest (visual only).
        c._ramp = 0;
        if (feat.jumps.length && !c.scOn) {
          var fi = (((c.d % L) + L) % L) / track.spacing;
          feat.jumps.forEach(function (jj) { var rr0 = fi - (jj.i - RAMP_LEN); if (rr0 > 0 && rr0 < RAMP_LEN) c._ramp = RAMP_H * rr0 / RAMP_LEN; });
        }
        if (c.landT > 0) ang += Math.sin(race.time * 38 + c.idx) * 0.1 * Math.min(1, c.landT * 3);
        c._ang = ang;
        if (dt <= 0 || c.status === 'dnf') continue;
        var ca = Math.cos(ang), sa = Math.sin(ang);
        var bx = p.x - ca * spr.len * 0.45, by = p.y - sa * spr.len * 0.45;
        var vr = c.v / race.K;
        var braking = c._acc < -race.K * 0.55 && vr > 0.3 && c.status === 'run';
        // Driven car at or over the grip limit: marks and smoke before it slides wide.
        var squeal = c === drive && c.status === 'run' && (c.slide > 0 || c.limR > (race.MAN ? race.MAN.sq : 1));
        var sliding = c.spinT > 0 || c.offT > 0 || braking || squeal;
        // Skid marks (wheeled vehicles on tarmac or gravel).
        if (!hover && sliding && c.v > 6 && !c._h) {
          var wx2 = -sa * spr.wid * 0.36, wy2 = ca * spr.wid * 0.36;
          var lx = bx + wx2, ly = by + wy2, rx2 = bx - wx2, ry2 = by - wy2;
          if (c._sk) {
            var col = world.gravel ? 'rgba(80,55,30,0.35)' : 'rgba(18,18,20,' + (c.spinT > 0 ? 0.42 : 0.3) + ')';
            addSkid(c._sk[0], c._sk[1], lx, ly, spr.wid * 0.2, col);
            addSkid(c._sk[2], c._sk[3], rx2, ry2, spr.wid * 0.2, col);
          }
          c._sk = [lx, ly, rx2, ry2];
        } else c._sk = null;
        // Tyre smoke / dust / spray.
        var onGrass = c.offT > 0 && Math.abs(c.lat) > 1.2;
        if (!hover && (c.spinT > 0 || braking || (squeal && c.slide > 0)) && fxChance(c.spinT > 0 || c.slide > 0.05 ? 0.9 : 0.6)) {
          var kind = world.gravel || onGrass ? 'dust' : track.theme === 'snow' ? 'snow' : 'smoke';
          spawn(kind, bx + U.R.range(-1, 1), by + U.R.range(-1, 1), U.R.range(-3, 3) - ca * c.v * 0.05, U.R.range(-3, 3) - sa * c.v * 0.05, U.R.range(0.7, 1.3), spr.wid * 0.8, spr.wid * 2.2);
        }
        if (world.gravel && vr > 0.35 && fxChance(0.55)) spawn('dust', bx, by, -ca * 6 + U.R.range(-3, 3), -sa * 6 + U.R.range(-3, 3), U.R.range(0.6, 1.1), spr.wid * 0.7, spr.wid * 2.6);
        if (onGrass && fxChance(0.6)) spawn('dust', bx, by, U.R.range(-4, 4), U.R.range(-4, 4), 0.7, spr.wid * 0.6, spr.wid * 1.6);
        if (wet > 0.3 && vr > 0.35 && !hover && fxChance(0.7 * wet)) spawn('spray', bx, by, -ca * c.v * 0.3 + U.R.range(-4, 4), -sa * c.v * 0.3 + U.R.range(-4, 4), 0.45, spr.wid * 0.6, spr.wid * 2);
        if (c.sparks > 0) for (var sk = 0; sk < 3; sk++) spawn('spark', p.x + U.R.range(-2, 2), p.y + U.R.range(-2, 2), U.R.range(-45, 45) - ca * 20, U.R.range(-45, 45) - sa * 20, U.R.range(0.15, 0.35), 1, 0);
        if (c.status === 'run' && (c.turboT > 0 || c.boostT > 0) && fxChance(0.5)) spawn(hover ? 'spray' : 'dark', bx - ca * 3, by - sa * 3, -ca * 10, -sa * 10, 0.4, spr.wid * 0.5, spr.wid * 1.4);
      }

      // Car shadows.
      var sh = hover ? 2.2 : 0.9;
      g.globalAlpha = hover ? 0.32 : 0.5;
      var shA = g.globalAlpha;
      vis.forEach(function (c) {
        var spr = sprite(c), shd = spr.shadow, k = spr.len / spr.img.width, h = c._h || 0;
        g.globalAlpha = shA * (1 - 0.45 * h);
        var ho = tiltNow ? 0 : h; g.save(); g.translate(c._p.x + 0.55 * sh + ho * 3.4, c._p.y + 0.85 * sh + ho * 5.2); g.rotate(c._ang); g.scale(k * (1 + 0.15 * h), k * (1 + 0.15 * h));
        g.drawImage(shd, -shd.width / 2, -shd.height / 2);
        g.restore();
      });
      g.globalAlpha = 1;
      // Under-glow (neon/space themes and hovercraft) + player rings.
      g.globalCompositeOperation = 'lighter';
      vis.forEach(function (c) {
        if (c.status === 'dnf') return;
        var spr = sprite(c);
        if (glowTheme || hover) {
          var gl = glowSprite(c.e.color), pulse = 0.75 + Math.sin(race.time * 6 + c.id) * 0.15;
          g.save(); g.translate(c._p.x, c._p.y); g.rotate(c._ang); g.globalAlpha = pulse * (hover ? 0.9 : 0.7);
          g.drawImage(gl, -spr.len * 0.85, -spr.wid * 1.25, spr.len * 1.7, spr.wid * 2.5);
          g.restore();
        }
        if (c.e.isPlayer) {
          g.globalAlpha = c === focus ? 0.65 : 0.35;
          var gl2 = glowSprite('#ffffff'), rad = spr.len * 0.85;
          g.drawImage(gl2, c._p.x - rad, c._p.y - rad, rad * 2, rad * 2);
        }
        if (c === drive) {
          // Driven car: pulsing ring and glow in the team colour on the ground.
          var pu = 0.5 + Math.sin(race.time * 5) * 0.5, gl3 = glowSprite(c.e.color), rr = spr.len * (0.8 + pu * 0.06);
          g.globalAlpha = 0.75; g.drawImage(gl3, c._p.x - rr * 1.5, c._p.y - rr * 1.5, rr * 3, rr * 3);
          g.globalAlpha = 0.6 + pu * 0.3; g.strokeStyle = c.e.color; g.lineWidth = 0.7;
          g.beginPath(); g.arc(c._p.x, c._p.y, rr, 0, Math.PI * 2); g.stroke();
          g.strokeStyle = '#ffffff'; g.lineWidth = 0.22; g.beginPath(); g.arc(c._p.x, c._p.y, rr * 1.02, 0, Math.PI * 2); g.stroke();
        }
      });
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
      // Ground-level particles (rain rings, smoke, dust).
      drawParticles(dt, false);

      // Speed lines + flames behind boosting cars.
      vis.forEach(function (c) {
        if (c.status === 'run' && c.draft > 0.3 && !(c.turboT > 0 || c.boostT > 0 || c.slingT > 0)) {
          // Slipstream: thin air streaks flowing over the towed car.
          var sp0 = sprite(c), da = (c.draft - 0.3) / 0.7 * (c === drive ? 0.75 : 0.4);
          g.save(); g.translate(c._p.x, c._p.y); g.rotate(c._ang);
          g.globalCompositeOperation = 'lighter';
          g.strokeStyle = 'rgba(84,185,255,' + da.toFixed(2) + ')'; g.lineWidth = 0.28; g.lineCap = 'round';
          g.beginPath();
          for (var di = 0; di < 6; di++) {
            var dy0 = (di % 2 ? -1 : 1) * sp0.wid * (0.45 + Math.floor(di / 2) * 0.23);
            var d0 = sp0.len * (1.3 + 0.17 * Math.sin(race.time * 4 + di));
            g.moveTo(d0, dy0 * 0.45); g.quadraticCurveTo(sp0.len * 0.4, dy0, -sp0.len * 0.5, dy0);
          }
          g.stroke(); g.restore();
          return;
        }
        if (c.status !== 'run' || !(c.turboT > 0 || c.boostT > 0 || c.slingT > 0)) return;
        var spr = sprite(c);
        g.save(); g.translate(c._p.x, c._p.y); g.rotate(c._ang);
        g.globalCompositeOperation = 'lighter';
        g.strokeStyle = c.boostT > 0 && rules.energy !== 'none' ? 'rgba(120,230,255,0.5)' : 'rgba(255,255,255,0.45)';
        g.lineWidth = hover ? 0.18 : 0.35; g.lineCap = 'round';
        g.beginPath();
        for (var li = 0; li < 5; li++) {
          var oyy = (li - 2) * spr.wid * 0.28, l0 = -spr.len * 0.55 - Math.random() * 2, l1 = l0 - (hover ? 27 + 6 * Math.sin(race.time * 11 + li) : 8 + Math.random() * 16);
          g.moveTo(l0, oyy); g.lineTo(l1, oyy);
        }
        g.stroke();
        var fl = (c.turboT > 0 ? 1.25 : 1) * (0.75 + Math.random() * 0.5) * spr.len * 0.6;
        var fimg = hover || rules.energy === 'battery' ? blueFlameCv : flameCv;
        g.globalAlpha = 0.95;
        g.translate(-spr.len * 0.48, 0); g.rotate(Math.PI);
        if (spr.wid > spr.len * 0.4 && !rules.bike) {
          g.drawImage(fimg, -1, -spr.wid * 0.38 - fl * 0.12, fl, fl * 0.24);
          g.drawImage(fimg, -1, spr.wid * 0.38 - fl * 0.12, fl, fl * 0.24);
        } else g.drawImage(fimg, -1, -fl * 0.14, fl, fl * 0.28);
        g.restore();
      });

      // Cars.
      vis.sort(function (a, b) { return (a.status === 'dnf' ? 0 : 1) - (b.status === 'dnf' ? 0 : 1); });
      cars3d = tiltNow && proj ? vis.slice() : null;
      // Ghost of the best lap: a translucent car replaying the recorded line.
      var gh = ghostOn ? ghostCar : null;
      if (gh) {
        carPos(gh, gh._p || (gh._p = {})); gh._ang = gh._p.a;
        if (!inView(gh._p.x, gh._p.y)) gh = null;
      }
      if (cars3d && gh) cars3d.unshift(gh);
      else if (gh) {
        var gsp = sprite(gh);
        g.save(); g.translate(gh._p.x, gh._p.y); g.rotate(gh._ang); g.globalAlpha = 0.42;
        g.drawImage(gsp.img, -gsp.len / 2, -gsp.wid / 2, gsp.len, gsp.wid);
        g.restore(); g.globalAlpha = 1;
      }
      if (!cars3d) vis.forEach(function (c) {
        var spr = sprite(c);
        g.save(); g.translate(c._p.x, c._p.y);
        if (hover) g.translate(0, -0.6 - Math.sin(race.time * 5 + c.id) * 0.25);
        g.rotate(c._ang);
        if (c._h) g.scale(1 + 0.32 * c._h, 1 + 0.32 * c._h);
        g.globalAlpha = c.status === 'dnf' ? 0.6 : 1;
        g.imageSmoothingEnabled = spr.hd;
        g.drawImage(spr.img, -spr.len / 2, -spr.wid / 2, spr.len, spr.wid);
        g.imageSmoothingEnabled = true;
        g.restore();
      });
      g.globalAlpha = 1;

      // Safety car / drone.
      if (race.sc > 0 && phase === 'race') drawSafety();

      // Upper particles (sparks).
      drawParticles(dt, true);

      // Start gantry (above the cars).
      if (!(tiltNow && SP.uprightImg('gantry'))) world.drawGantry(g, phase === 'countdown' ? lights : (race.time < 2.5 ? 6 : 0));
      // Tunnel roofs over the cars (top-down; the tilted view draws them on the HUD).
      tunIn = focusInTunnel();
      if (!tiltNow) drawTunnels2D(inView);

      // Night lighting.
      var darkA = 0;
      if (night) darkA = U.clamp((race.time / race.seconds - 0.15) * 1.6, 0, 0.8);
      else if (theme.dark) darkA = 0.55;
      if (darkA > 0.02) drawNight(darkA, vis, cr, sr, e, f, inView);
      nightA = darkA;

      // (Tilted view: the sky and the horizon fog are drawn on the HUD layer, see drawSky.)

      renderHud(wet);
      var tr = performance.now() - t0;
      stats.render += tr; stats.n++;
    }

    function drawParticles(dt, upper) {
      for (var i = particles.length - 1; i >= 0; i--) {
        var pt = particles[i];
        var isUpper = pt.t === 'spark';
        if (isUpper !== upper) continue;
        if (dt > 0) {
          pt.life -= dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt;
          pt.vx *= 1 - Math.min(1, dt * 1.5); pt.vy *= 1 - Math.min(1, dt * 1.5);
          if (pt.life <= 0) { particles.splice(i, 1); continue; }
        }
        var k = pt.life / pt.max;
        if (tiltNow && pt.t === 'spray') continue; // drawn as rising puffs in the 3D scene
        if (pt.t === 'spark') {
          g.globalCompositeOperation = 'lighter';
          g.strokeStyle = k > 0.5 ? '#fff6c0' : '#ffa030'; g.globalAlpha = Math.min(1, k * 1.5); g.lineWidth = 0.35;
          g.beginPath(); g.moveTo(pt.x, pt.y); g.lineTo(pt.x - pt.vx * 0.05, pt.y - pt.vy * 0.05); g.stroke();
          g.globalCompositeOperation = 'source-over';
        } else if (pt.t === 'ring') {
          var rad = pt.s + (1 - k) * pt.g;
          g.strokeStyle = 'rgba(210,225,255,' + (k * 0.5) + ')'; g.lineWidth = 0.2; g.globalAlpha = 1;
          g.beginPath(); g.arc(pt.x, pt.y, rad, 0, Math.PI * 2); g.stroke();
        } else {
          var img = PUFF[pt.t] || PUFF.smoke, s = pt.s + (1 - k) * pt.g;
          g.globalAlpha = k * (pt.t === 'dark' ? 0.35 : pt.t === 'spray' ? 0.4 : 0.55);
          g.drawImage(img, pt.x - s / 2, pt.y - s / 2, s, s);
        }
      }
      g.globalAlpha = 1;
    }

    function drawSafety() {
      var lead = null;
      for (var i = 0; i < race.order.length; i++) if (race.order[i].status === 'run') { lead = race.order[i]; break; }
      if (!lead) return;
      var p = carPos({ d: lead.d + RCM.Sim.CAR_GAP * 1.8, lat: 0 }, {});
      var a = Math.min(1, race.sc);
      var blink = Math.floor(race.time * 6) % 2;
      g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.globalAlpha = a;
      if (rules.shield) {
        // Marshal drone.
        g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.arc(2, 3, 4, 0, 7); g.fill();
        g.translate(0, -2);
        g.strokeStyle = '#d0d4e0'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(-3, -3); g.lineTo(3, 3); g.moveTo(-3, 3); g.lineTo(3, -3); g.stroke();
        g.fillStyle = '#f2c94c'; g.beginPath(); g.arc(0, 0, 1.6, 0, 7); g.fill();
        g.fillStyle = 'rgba(200,220,255,0.5)';
        [[-3, -3], [3, 3], [-3, 3], [3, -3]].forEach(function (q) { g.beginPath(); g.arc(q[0], q[1], 1.6, 0, 7); g.fill(); });
      } else {
        var spr = SP.carSprite('gt', '#f4f4f4', '#f2c94c', '#ffffff');
        g.globalAlpha = 0.45 * a; g.drawImage(spr.shadow, -spr.len / 2 + 0.5, -spr.wid / 2 + 0.8, spr.len * spr.shadow.width / spr.img.width, spr.wid * spr.shadow.height / spr.img.height);
        g.globalAlpha = a; g.imageSmoothingEnabled = spr.hd;
        g.drawImage(spr.img, -spr.len / 2, -spr.wid / 2, spr.len, spr.wid);
        g.imageSmoothingEnabled = true;
        g.fillStyle = blink ? '#ff9a20' : '#3f8de0'; g.fillRect(-0.6, -spr.wid * 0.35, 1.2, spr.wid * 0.7);
      }
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.8 * a;
      var gl = glowSprite(blink ? '#ffa020' : '#3f8de0');
      g.drawImage(gl, -6, -6, 12, 12);
      g.restore();
    }

    function drawNight(darkA, vis, cr, sr, e, f, inView) {
      var lw = lightCv.width, lh = lightCv.height;
      lg.setTransform(1, 0, 0, 1, 0, 0);
      lg.globalCompositeOperation = 'source-over';
      lg.clearRect(0, 0, lw, lh);
      lg.fillStyle = 'rgba(4,7,22,' + darkA + ')'; lg.fillRect(0, 0, lw, lh);
      lg.setTransform(cr / 2, sr / 2, -sr / 2, cr / 2, e / 2, f / 2);
      lg.globalCompositeOperation = 'destination-out';
      world.lights.forEach(function (l) {
        if (!inView(l.x, l.y)) return;
        lg.globalAlpha = 0.75; lg.drawImage(coneGlowCircle, l.x - l.r, l.y - l.r, l.r * 2, l.r * 2);
      });
      lg.globalAlpha = 1;
      vis.forEach(function (c) {
        if (c.status === 'dnf') return;
        var spr = sprite(c);
        lg.save(); lg.translate(c._p.x, c._p.y); lg.rotate(c._ang);
        lg.drawImage(coneCut, spr.len * 0.4, -20, 42, 40);
        lg.globalAlpha = 0.7; lg.drawImage(coneGlowCircle, -spr.len, -spr.len, spr.len * 2, spr.len * 2);
        lg.restore();
      });
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(lightCv, 0, 0, canvas.width, canvas.height);
      g.restore();
      // Light glow and tail lights.
      g.globalCompositeOperation = 'lighter';
      vis.forEach(function (c) {
        if (c.status === 'dnf') return;
        var spr = sprite(c);
        g.save(); g.translate(c._p.x, c._p.y); g.rotate(c._ang);
        g.globalAlpha = 0.22 * darkA / 0.8; g.drawImage(coneGlow, spr.len * 0.4, -16, 34, 32);
        g.globalAlpha = Math.min(1, darkA * 1.4);
        var tl = glowSprite('#ff2020');
        g.drawImage(tl, -spr.len * 0.5 - 1.5, -spr.wid * 0.35 - 1.5, 3, 3);
        g.drawImage(tl, -spr.len * 0.5 - 1.5, spr.wid * 0.35 - 1.5, 3, 3);
        g.restore();
      });
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    }
    var coneGlowCircle = (function () {
      var cv = SP.makeCanvas(64, 64), cg = cv.getContext('2d');
      var gr = cg.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      cg.fillStyle = gr; cg.fillRect(0, 0, 64, 64);
      return cv;
    })();

    // ---------- tunnels ----------
    var tunIn = false, tunA = 0;
    function focusInTunnel() {
      if (!feat.tunnels.length) return false;
      var i = Math.floor((((focus.d % L) + L) % L) / track.spacing);
      return feat.tunnels.some(function (tn) { return i >= tn.a && i <= tn.b; });
    }
    function tunnelVisible(tn, inView) {
      for (var q = 0; q < tn.L.length; q += 8) if (inView(tn.L[q], tn.L[q + 1])) return true;
      return false;
    }
    function drawTunnels2D(inView) {
      var th = world.theme, hwT = TW / 2 + 3.2;
      world.tunnels.forEach(function (tn) {
        if (!tunnelVisible(tn, inView)) return;
        var Lp = tn.L, Rp = tn.R, n = Lp.length / 2, q;
        var slab = function () {
          g.beginPath(); g.moveTo(Lp[0], Lp[1]);
          for (q = 1; q < n; q++) g.lineTo(Lp[q * 2], Lp[q * 2 + 1]);
          for (q = n - 1; q >= 0; q--) g.lineTo(Rp[q * 2], Rp[q * 2 + 1]);
          g.closePath();
        };
        g.save();
        // Shaded road at both entries (darker towards the portal).
        [[tn.a, -1], [tn.b, 1]].forEach(function (en) {
          for (var s2 = 0; s2 < 6; s2++) {
            var f0 = en[0] + en[1] * s2, f1 = f0 + en[1];
            var p0 = trackPt(f0, -hwT), p1 = trackPt(f0, hwT), p2 = trackPt(f1, hwT), p3 = trackPt(f1, -hwT);
            g.fillStyle = 'rgba(6,4,18,' + (0.42 * (1 - s2 / 6)).toFixed(3) + ')';
            g.beginPath(); g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]); g.lineTo(p2[0], p2[1]); g.lineTo(p3[0], p3[1]); g.closePath(); g.fill();
          }
        });
        // Drop shadow, then the roof slab with panel seams.
        g.globalAlpha = tunIn ? 0.25 : 0.4;
        g.save(); g.translate(1.6, 2.4); g.fillStyle = '#000000'; slab(); g.fill(); g.restore();
        g.globalAlpha = tunIn ? 0.5 : 0.94;
        var c0 = trackPt((tn.a + tn.b) / 2, -hwT), c1 = trackPt((tn.a + tn.b) / 2, hwT);
        var gr = g.createLinearGradient(c0[0], c0[1], c1[0], c1[1]);
        gr.addColorStop(0, '#3a3058'); gr.addColorStop(0.5, '#2a2244'); gr.addColorStop(1, '#1c1632');
        g.fillStyle = gr; slab(); g.fill();
        g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 0.35; g.beginPath();
        for (q = 3; q < n - 1; q += 3) { g.moveTo(Lp[q * 2], Lp[q * 2 + 1]); g.lineTo(Rp[q * 2], Rp[q * 2 + 1]); }
        g.stroke();
        // Portal faces at both ends and glowing roof edges.
        g.globalAlpha = tunIn ? 0.6 : 1;
        g.strokeStyle = '#6c6a7c'; g.lineWidth = 2.2; g.lineCap = 'butt'; g.beginPath();
        [0, n - 1].forEach(function (k2) { g.moveTo(Lp[k2 * 2], Lp[k2 * 2 + 1]); g.lineTo(Rp[k2 * 2], Rp[k2 * 2 + 1]); });
        g.stroke();
        g.globalCompositeOperation = 'lighter';
        g.strokeStyle = th.edge2 || '#4ff0ff'; g.lineWidth = 0.5;
        [Lp, Rp].forEach(function (E) { g.beginPath(); for (var k2 = 0; k2 < n; k2++) { if (k2) g.lineTo(E[k2 * 2], E[k2 * 2 + 1]); else g.moveTo(E[0], E[1]); } g.stroke(); });
        g.strokeStyle = th.edge || '#ff4fd8'; g.lineWidth = 0.6; g.beginPath();
        [0, n - 1].forEach(function (k2) { g.moveTo(Lp[k2 * 2], Lp[k2 * 2 + 1]); g.lineTo(Rp[k2 * 2], Rp[k2 * 2 + 1]); });
        g.stroke();
        g.restore();
      });
    }
    function renderHud(wet) {
      var hw2 = hud.width, hh = hud.height, d = dpr;
      if (tiltNow && proj && camM) drawScene3D(cars3d || [], wet);
      // Inside a tunnel: darker, with the ceiling lights sweeping past.
      tunA += ((tunIn ? 1 : 0) - tunA) * 0.12;
      if (tunA > 0.02) {
        hg.fillStyle = 'rgba(8,4,26,' + (0.32 * tunA).toFixed(3) + ')'; hg.fillRect(0, 0, hw2, hh);
        var ph = (focus.d / 9) % 1;
        hg.globalCompositeOperation = 'lighter';
        hg.fillStyle = 'rgba(255,79,216,' + (0.10 * tunA).toFixed(3) + ')';
        for (var tl = 0; tl < 3; tl++) { var ty = ((tl + ph) / 3) * hh; hg.fillRect(0, ty, hw2, hh * 0.05); }
        hg.globalCompositeOperation = 'source-over';
      }
      if (!photo) hg.drawImage(vignette, 0, 0);
      // Drive mode: own-car marker (arrow + name tag) above the car.
      if (drive && drive.status !== 'dnf' && drive._p && proj && camM && tiltNow) drawMarker(d);
      else SCN.tag = null;
      if (drive && !photo) driveFeedback();
      // Drive mode: speed lines at the screen edge. None at low speed, subtle when fast for the class,
      // stronger with a slipstream, strong only for slingshot / turbo / boost.
      if (!photo && drive && drive.status === 'run') drawSpeedLines(hw2, hh, d);
      // Rain.
      var raining = wet > 0.05 || (race.weather && race.weather.type === 'rain' && race.time > race.weather.at * race.seconds);
      if (raining) {
        var w = Math.max(wet, 0.15);
        var n = Math.round((lowFx ? 45 : 90) * w), tt = race.time;
        hg.strokeStyle = 'rgba(200,215,255,0.5)'; hg.lineWidth = 1 * d;
        hg.beginPath();
        for (var i = 0; i < n; i++) {
          var sp = 0.9 + (i % 7) * 0.08;
          var rx = ((i * 97.3 + tt * 120 * sp) % (cssW + 40)) - 20;
          var ry = ((i * 53.1 + tt * 520 * sp) % (cssH + 40)) - 20;
          hg.moveTo(rx * d, ry * d); hg.lineTo((rx - 3) * d, (ry + 13) * d);
        }
        hg.stroke();
      }
      if (race.flare > 0) {
        hg.fillStyle = 'rgba(255,200,80,' + (0.25 * Math.abs(Math.sin(race.time * 12))) + ')';
        hg.fillRect(0, 0, hw2, hh);
      }
      if (photo) return;
      // Mini map.
      var ms = miniSize, mx = hw2 - ms - 4 * d, my = prompt && prompt.slim ? (drive ? 128 * d : hh - ms - 6 * d) : 4 * d;
      hg.globalAlpha = 0.9;
      hg.fillStyle = 'rgba(0,0,0,0.45)';
      hg.beginPath();
      if (hg.roundRect) hg.roundRect(mx, my, ms, ms, 6 * d); else hg.rect(mx, my, ms, ms);
      hg.fill();
      hg.drawImage(mini.canvas, mx, my);
      var ownX, ownY;
      mapOrder.forEach(function (c) {
        if (c.status === 'dnf') return;
        var p = c._p || carPos(c);
        var x = mx + mini.ox + p.x * mini.scale, y = my + mini.oy + p.y * mini.scale;
        if (c.e.isPlayer) {
          if (Math.hypot(x - ownX, y - ownY) < 10 * d) x = ownX + (ownX > mx + ms / 2 ? -10 : 10) * d;
          ownX = x; ownY = y;
          markCar(hg, c, x, y, d);
        } else {
          hg.fillStyle = c.e.color;
          hg.beginPath(); hg.arc(x, y, 1.8 * d, 0, Math.PI * 2); hg.fill();
        }
        if (c === focus) { hg.strokeStyle = '#ffffff'; hg.lineWidth = d; hg.beginPath(); hg.arc(x, y, (c.e.isPlayer ? 8 : 4) * d, 0, Math.PI * 2); hg.stroke(); }
      });
      if (ghostOn && ghostCar && ghostCar._p) {
        hg.fillStyle = 'rgba(190,225,255,0.6)';
        hg.beginPath(); hg.arc(mx + mini.ox + ghostCar._p.x * mini.scale, my + mini.oy + ghostCar._p.y * mini.scale, 1.8 * d, 0, Math.PI * 2); hg.fill();
      }
      hg.globalAlpha = 1;
    }

    // Reason tags for the driven car (sim sets car.why / car.whyT): why it slid
    // or lost speed. Colour: red = own driving, orange = car/tyres, blue = track.
    var WHY = {
      fast: ['Too fast', '#e8443a'], turbo: ['Too fast: turbo', '#e8443a'], tow: ['Too fast: slipstream', '#e8443a'],
      worn: ['Worn tyres', '#e07a1f'], wetTyres: ['Rain tyres in the dry', '#e07a1f'], wet: ['Wet surface', '#2f78c8'], fastWet: ['Too fast for the wet', '#2f78c8'],
      contact: ['Car contact', '#e07a1f'], grass: ['Off the track', '#2f8a4a'], landing: ['Bad landing', '#2f78c8']
    };
    var WHY_T = 1.5, whySeen = 0, squealT = -9;
    function drawMarker(d) {
      var c = drive, spr = sprite(c), pp = c._p, ang = c._ang || 0;
      project(pp.x, pp.y, pA);
      project(pp.x + Math.cos(ang) * spr.len, pp.y + Math.sin(ang) * spr.len, pB);
      var sz = Math.sqrt((pB.x - pA.x) * (pB.x - pA.x) + (pB.y - pA.y) * (pB.y - pA.y));
      var up = Math.max(18, Math.min(56, sz * 0.6 + 8)) + (c._h || 0) * sz;
      var bob = Math.sin(race.time * 6) * 2.5;
      var age = c.why ? race.time - c.whyT : 99, why = age < WHY_T && c.status === 'run' ? WHY[c.why] : null;
      if (why) bob = 0;
      var x = pA.x, y = pA.y - up + bob;
      var label = why ? t(why[0]) : t('YOU');
      SCN.marker = 1;
      // Driven car's screen box (test hook: cues must never cover it).
      SCN.car = { x: pA.x - sz * 0.6, y: pA.y - sz * 0.6, w: sz * 1.2, h: sz * 1.2 };
      hg.save();
      hg.setTransform(d, 0, 0, d, 0, 0);
      hg.font = 'bold 12px system-ui, -apple-system, Roboto, Arial, sans-serif';
      var tw = hg.measureText(label).width + 14, th2 = 18;
      var tx = U.clamp(x, tw / 2 + 4, cssW - tw / 2 - 4);
      x = U.clamp(x, 26, cssW - 26);
      if (why) hg.globalAlpha = U.clamp((WHY_T - age) / 0.4, 0, 1);
      // Arrow pointing down at the car.
      hg.fillStyle = why ? why[1] : c.e.color; hg.strokeStyle = '#ffffff'; hg.lineWidth = 2; hg.lineJoin = 'round';
      hg.beginPath(); hg.moveTo(x, y); hg.lineTo(x - 8, y - 10); hg.lineTo(x + 8, y - 10); hg.closePath(); hg.stroke(); hg.fill();
      // Name tag, or the reason tag for a moment.
      hg.beginPath();
      if (hg.roundRect) hg.roundRect(tx - tw / 2, y - 10 - th2, tw, th2, 6); else hg.rect(tx - tw / 2, y - 10 - th2, tw, th2);
      hg.fill(); hg.stroke();
      hg.fillStyle = '#ffffff'; hg.textAlign = 'center'; hg.textBaseline = 'middle';
      hg.shadowColor = 'rgba(0,0,0,0.85)'; hg.shadowBlur = 3;
      hg.fillText(label, tx, y - 10 - th2 / 2 + 1);
      hg.restore();
      SCN.tag = why ? { why: c.why, text: label, x: tx - tw / 2, y: y - 10 - th2, w: tw, h: th2 } : null;
    }
    // Driven car: sound and a short buzz when a new reason tag appears, tyre
    // squeal when it gets to the grip limit.
    function driveFeedback() {
      var c = drive;
      if (!c || c.status !== 'run') return;
      if ((c.whyN || 0) > whySeen) {
        whySeen = c.whyN;
        if (c.why !== 'contact') A.sfx('spin'); // contact plays its own sound from the ticker
        try { navigator.vibrate && navigator.vibrate(c.why === 'grass' || c.why === 'contact' ? 35 : 15); } catch (e) { /* ignore */ }
        squealT = race.time;
      } else if (c.limR > (race.MAN ? race.MAN.sq : 1) && race.time - squealT > 1.2) {
        squealT = race.time; A.sfx('spin');
      }
    }
    function drawSpeedLines(hw2, hh, d) {
      var vr = U.clamp(drive.v / race.K, 0, 1.3);

      var top = cls.kmh ? cls.kmh[1] : 100;
      var clsF = 0.3 + 0.7 * Math.min(1, top / 260);          // slow classes (soapbox ...) get hardly any
      var base = U.clamp((vr - 0.72) / 0.35, 0, 1) * clsF * 0.3;
      // HUD dimensions already include devicePixelRatio. Keep the centre clear.
      if (drive.slingT > 0 && drive.slingMax) {
        var pulse = U.clamp(1 - (drive.slingMax - drive.slingT) / 0.48, 0, 1);
        if (pulse > 0) {
          var flash = hg.createLinearGradient(0, 0, hw2, 0);
          var gold = 'rgba(255,199,62,' + pulse * 0.65 + ')';
          flash.addColorStop(0, gold); flash.addColorStop(0.26, 'transparent');
          flash.addColorStop(0.74, 'transparent'); flash.addColorStop(1, gold);
          hg.fillStyle = flash; hg.fillRect(0, 0, hw2, hh);
        }
        return;
      }
      var strong = drive.turboT > 0 || drive.boostT > 0;
      if (!strong && drive.draft > 0.25) return;
      var a = strong ? 0.5 : base;
      if (a < 0.04) return;
      var n = strong ? 22 : Math.round(6 + a * 20), wt = race.time;
      var cx = hw2 / 2, cy = hh * 0.42, rx = hw2 * 0.62, ry = hh * 0.55;
      hg.save();
      hg.strokeStyle = drive.boostT > 0 ? 'rgba(99,223,255,' + a + ')' : 'rgba(255,255,255,' + a + ')';
      hg.lineWidth = (hover ? 0.85 : strong ? 2 : 1.4) * d; hg.lineCap = 'round';
      hg.beginPath();
      for (var wi = 0; wi < n; wi++) {
        // Radial streaks around the screen edge (keep the centre and the car clear).
        var side = wi % 2 ? 1 : -1, ang = side > 0 ? -0.9 + ((wi * 0.618) % 1) * 1.8 : Math.PI - 0.9 + ((wi * 0.618) % 1) * 1.8;
        var fr = (wi * 0.37 + wt * (1.1 + (wi % 5) * 0.2)) % 1;
        var r0 = 0.62 + fr * 0.5, r1 = r0 + (hover ? 0.23 : 0.05) + a * 0.14;
        hg.moveTo(cx + Math.cos(ang) * rx * r0, cy + Math.sin(ang) * ry * r0);
        hg.lineTo(cx + Math.cos(ang) * rx * r1, cy + Math.sin(ang) * ry * r1);
      }
      hg.stroke();
      hg.restore();
    }

    function renderOverview(W, Hh) {
      var sc = Math.min(W / track.w, Hh / track.h) * 0.96;
      var ox = (W - track.w * sc) / 2, oy = (Hh - track.h * sc) / 2;
      // Background: the world itself, drawn over the whole canvas, so there are no empty bands around the map.
      var okey = W + 'x' + Hh + ':' + sc.toFixed(3) + ':' + world.version();
      if (!ovBg || ovBg.key !== okey) {
        ovBg = SP.makeCanvas(W, Hh); ovBg.key = okey;
        world.draw(ovBg.getContext('2d'), sc, -ox / sc, -oy / sc, W, Hh);
        var vg2 = ovBg.getContext('2d'); vg2.setTransform(1, 0, 0, 1, 0, 0);
        var og = vg2.createRadialGradient(W / 2, Hh / 2, Math.min(W, Hh) * 0.35, W / 2, Hh / 2, Math.max(W, Hh) * 0.75);
        og.addColorStop(0, 'rgba(0,0,0,0)'); og.addColorStop(1, 'rgba(0,0,0,0.4)');
        vg2.fillStyle = og; vg2.fillRect(0, 0, W, Hh);
      }
      g.drawImage(ovBg, 0, 0);
      var order = mapOrder.slice().sort(function (a, b) { return (a.status === 'dnf' ? 0 : 1) - (b.status === 'dnf' ? 0 : 1); });
      order.forEach(function (c) {
        var p = carPos(c, c._p || (c._p = {}));
        var x = ox + p.x * sc, y = oy + p.y * sc, rad = (c.e.isPlayer ? 5 : 4) * rdpr;
        if (c.e.isPlayer) { markCar(g, c, x, y, rdpr * 1.35); return; }
        g.fillStyle = '#000000';
        g.beginPath(); g.arc(x, y, rad + rdpr, 0, Math.PI * 2); g.fill();
        g.fillStyle = c.status === 'dnf' ? '#555' : c.e.color;
        g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
      });
    }

    function updateBoard() {
      var leader = race.order[0];
      var lapT = race.seconds / race.laps;
      // Short board: the top 3 plus every own car with the car directly ahead of it.
      var shown = null;
      if (boardMode === 0) {
        shown = {};
        race.order.forEach(function (c, i) {
          if (i < 3 || c.e.isPlayer || (race.order[i + 1] && race.order[i + 1].e.isPlayer)) shown[c.id] = true;
        });
      }
      race.order.forEach(function (c, i) {
        var r = rows[c.id];
        r.el.style.order = i;
        r.el.style.display = shown && !shown[c.id] ? 'none' : '';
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
      // Keep both own cars visible when the board has to scroll.
      if (performance.now() > scrollUntil && board.scrollHeight > board.clientHeight + 1) {
        var lo = 1e9, hi = 0;
        mine.forEach(function (c) { var e2 = rows[c.id].el; lo = Math.min(lo, e2.offsetTop); hi = Math.max(hi, e2.offsetTop + e2.offsetHeight); });
        var bt = board.scrollTop, bh = board.clientHeight, st2 = bt;
        if (hi - lo <= bh) { if (hi > bt + bh) st2 = hi - bh; if (lo < st2) st2 = lo; } else st2 = lo;
        if (st2 !== bt) board.scrollTop = st2;
      }
      var lapShown = Math.min(race.laps, Math.max(1, leader.lap + 1));
      lapEl.textContent = race.finished ? t('FINISH') : t('LAP {0}/{1}', lapShown, race.laps);
      var info = '';
      if (rules.weather) info += race.wetness > 0.5 ? RCM.UI.weatherGlyph('wet') + '<span class="wtx"> ' + t('WET') + '</span> ' : race.wetness > 0.1 ? RCM.UI.weatherGlyph('rain') + '<span class="wtx"> ' + t('DAMP') + '</span> ' : RCM.UI.weatherGlyph('sun') + '<span class="wtx"> ' + t('DRY') + '</span> ';
      if (race.sc > 0) info += '<b class="sc">' + (rules.shield ? t('DRONES') : t('SC')) + '</b>';
      if (race.flare > 0) info += '<b class="sc">' + t('FLARE') + '</b>';
      if (infoEl.dataset.h !== info) {
        infoEl.dataset.h = info;
        infoEl.innerHTML = info;
        // Not enough room next to the speed buttons: show the weather icon only (the word returns when space is free again).
        infoEl.classList.remove('icon-only');
        if (infoEl.scrollWidth > infoEl.clientWidth + 1) infoEl.classList.add('icon-only');
      }
      updateRadar();
      var fsp = Math.round(focus.v / race.K * cls.kmh[1] * 0.92);
      focusEl.innerHTML = '<span style="color:' + focus.e.color + '">&#9632;</span> ' + focus.e.name + ' P' + focus.pos + ' &middot; ' + fsp + ' km/h';
      updatePanels();
    }

    // ---------- loop ----------
    function frame(ts) {
      if (!alive) return;
      var rawDt = last ? (ts - last) / 1000 : 0.016;
      var dt = Math.min(0.05, rawDt);
      last = ts;
      // Frame time watch: drop to the reduced-effects path on slow devices.
      if (forceFx != null && lowFx !== !forceFx) { lowFx = !forceFx; layout(); }
      if (rawDt < 0.5 && !document.hidden) { stats.dt += rawDt; stats.frames++; fpsAcc += rawDt; fpsN++; }
      if (fpsN >= 90) {
        if (!lowFx && forceFx == null && fpsAcc / fpsN > 0.025) { lowFx = true; layout(); }
        fpsAcc = 0; fpsN = 0;
      }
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
      } else if (phase === 'race' && !paused && !race._hold) { // race._hold: test hook, the test steps the sim itself
        acc += dt * speed;
        var steps = 0;
        while (acc >= 1 / 60 && steps < 12) { race.step(1 / 60); acc -= 1 / 60; steps++; if (rec) recordStep(); if (recR) recR.tick(); }
        if (steps >= 12) acc = 0;
        autoRadio();
        processEvents(false);
        checkPrompts(false);
        tickPrompt();
        if (race.done) {
          phase = 'done';
          finishUI();
        }
      }
      if (rec) { updateGhost(); race._ghostOn = ghostOn; }
      var replaySpeed = HL_SPEED * (1 - 0.32 * passWeight());
      if (phase === 'replay' && hl && !paused) tickHighlights(dt * replaySpeed);
      render(paused || (phase !== 'race' && phase !== 'replay') ? 0 : dt * (phase === 'replay' ? replaySpeed : speed), dt);
      boardT -= dt;
      if (boardT <= 0) { updateBoard(); boardT = 0.2; }
      if (opts._driveHud) opts._driveHud();
      if (A.ready) A.engineUpdate(focus.v / race.K, phase === 'race' && !paused && focus.status !== 'dnf');
      raf = requestAnimationFrame(frame);
    }

    // ---------- photo mode ----------
    // Pauses the race, hides the HUD, pan (drag) / zoom (pinch, buttons),
    // 2D/3D and a colour filter; SAVE PHOTO composes the view onto one canvas.
    var photoBtn = el('button', 'btn-mini race-photo-btn', '&#128247;');
    photoBtn.setAttribute('aria-label', t('PHOTO MODE'));
    photoBtn.onclick = function () { if (phase === 'countdown') return; A.sfx('click'); enterPhoto(); };
    cwrap.appendChild(photoBtn);
    var photoBar = el('div', 'photo-bar', '');
    wrap.appendChild(photoBar);
    var ptrs = {}, pinch0 = 0, z0 = 1;
    function photoBarHtml() {
      photoBar.innerHTML = '<div class="pb-row"><button class="btn-mini pb-zout" aria-label="zoom out">&minus;</button><button class="btn-mini pb-zin" aria-label="zoom in">+</button>' +
        '<button class="btn-mini pb-cam">' + (tiltOn ? t('CAM 2D') : t('CAM 3D')) + '</button><button class="btn-mini pb-filter">' + t('FILTER') + ': ' + t(FILTER_NAMES[photo.filter]) + '</button></div>' +
        '<div class="pb-row"><button class="btn big pb-save">&#128247; ' + t('SAVE PHOTO') + '</button><button class="btn big alt pb-close">' + t('CLOSE') + '</button></div>' +
        '<div class="pb-hint muted xs">' + t('Drag to move, pinch or +/- to zoom.') + '</div>';
      photoBar.querySelector('.pb-zout').onclick = function () { setPhotoZoom(photo.z / 1.25); };
      photoBar.querySelector('.pb-zin').onclick = function () { setPhotoZoom(photo.z * 1.25); };
      photoBar.querySelector('.pb-cam').onclick = function () { A.sfx('click'); tiltOn = !tiltOn; layout(); photoBarHtml(); };
      photoBar.querySelector('.pb-filter').onclick = function () {
        A.sfx('click');
        var F = LIFE.FILTERS; photo.filter = F[(F.indexOf(photo.filter) + 1) % F.length];
        canvas.style.filter = hud.style.filter = LIFE.FILTER_CSS[photo.filter];
        photoBarHtml();
      };
      photoBar.querySelector('.pb-save').onclick = function () { A.sfx('click'); savePhoto(); };
      photoBar.querySelector('.pb-close').onclick = function () { A.sfx('click'); exitPhoto(); };
    }
    var FILTER_NAMES = { none: 'NONE', vivid: 'VIVID', bw: 'B&W', sunset: 'SUNSET' };
    function setPhotoZoom(z) { if (!photo) return; photo.z = U.clamp(z, 0.5, 3); setTileScale(); }
    function enterPhoto() {
      if (photo) return;
      photo = { x: cam.x, y: cam.y, z: 1, filter: 'none', wasPaused: paused, tilt0: tiltOn };
      if (!cam.init) { var fp0 = carPos(focus); photo.x = fp0.x; photo.y = fp0.y; }
      paused = true; refreshSpeed();
      if (overview) { overview = false; viewBtn.textContent = t('MAP'); }
      wrap.classList.add('photo-mode');
      photoBarHtml();
      layout();
    }
    function exitPhoto() {
      if (!photo) return;
      paused = photo.wasPaused; tiltOn = photo.tilt0; photo = null;
      canvas.style.filter = hud.style.filter = '';
      wrap.classList.remove('photo-mode'); photoBar.innerHTML = '';
      ptrs = {};
      refreshSpeed(); camLabel(); layout();
    }
    function photoPan(dx, dy) {
      var s2 = zoom * photo.z, rot = tiltNow ? -cam.rot - Math.PI / 2 : 0, c0 = Math.cos(rot), s0 = Math.sin(rot);
      if (tiltNow) dy *= 1.7; // the tilted plane is foreshortened vertically
      photo.x -= (c0 * dx + s0 * dy) / s2; photo.y -= (-s0 * dx + c0 * dy) / s2;
    }
    function ptrDist() { var k = Object.keys(ptrs); if (k.length < 2) return 0; var a = ptrs[k[0]], b = ptrs[k[1]]; return Math.hypot(a.x - b.x, a.y - b.y); }
    cwrap.addEventListener('pointerdown', function (e) {
      if (!photo || e.target.closest('button')) return;
      ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
      try { cwrap.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
      if (Object.keys(ptrs).length === 2) { pinch0 = ptrDist(); z0 = photo.z; }
      e.preventDefault();
    });
    cwrap.addEventListener('pointermove', function (e) {
      if (!photo || !ptrs[e.pointerId]) return;
      var p0 = ptrs[e.pointerId], n = Object.keys(ptrs).length;
      if (n === 1) photoPan(e.clientX - p0.x, e.clientY - p0.y);
      p0.x = e.clientX; p0.y = e.clientY;
      if (n === 2 && pinch0 > 0) setPhotoZoom(z0 * ptrDist() / pinch0);
      e.preventDefault();
    });
    ['pointerup', 'pointercancel'].forEach(function (ev) { cwrap.addEventListener(ev, function (e) { delete ptrs[e.pointerId]; pinch0 = 0; }); });
    cwrap.addEventListener('wheel', function (e) { if (!photo) return; e.preventDefault(); setPhotoZoom(photo.z * (e.deltaY < 0 ? 1.1 : 0.9)); }, { passive: false });
    // The view as one image: the world canvas (through the same perspective as
    // the CSS tilt, strip by strip, over the sky) plus the HUD layer.
    function composePhoto() {
      var outW = Math.min(1080, Math.round(cssW * dpr)), sc = outW / cssW, outH = Math.round(cssH * sc);
      var cv = SP.makeCanvas(outW, outH), o = cv.getContext('2d');
      if (!tiltNow || !proj) o.drawImage(canvas, 0, 0, outW, outH);
      else {
        var sky = o.createLinearGradient(0, 0, 0, outH);
        sky.addColorStop(0, world.sky[0]); sky.addColorStop(0.3, world.sky[1]); sky.addColorStop(0.7, world.theme.ground); sky.addColorStop(1, world.theme.ground);
        o.fillStyle = sky; o.fillRect(0, 0, outW, outH);
        var pr = proj, srcH = canvas.height, rows = Math.min(srcH, 420), step = srcH / rows;
        var yOf = function (v) { var Y = v - pr.ch; return pr.top + pr.ch + Y * pr.cs * pr.P / (pr.P - Y * pr.sn); };
        for (var r = 0; r < rows; r++) {
          var v0 = r * step / rdpr, v1 = (r + 1) * step / rdpr, Ym = (v0 + v1) / 2 - pr.ch, k = pr.P / (pr.P - Ym * pr.sn);
          var y0 = yOf(v0), y1 = yOf(v1), w = pr.cw * k, x = pr.left + pr.cw / 2 - w / 2;
          o.drawImage(canvas, 0, r * step, canvas.width, step, x * sc, y0 * sc, w * sc, (y1 - y0) * sc + 0.75);
        }
      }
      o.drawImage(hud, 0, 0, outW, outH);
      LIFE.applyFilter(o, outW, outH, photo.filter);
      return cv;
    }
    var photoRes = el('div', 'photo-result', '');
    wrap.appendChild(photoRes);
    function savePhoto() {
      savePicture(composePhoto());
    }
    function savePicture(cv) {
      var full = cv.toDataURL('image/jpeg', 0.9);
      var tw = Math.min(480, cv.width), th = Math.round(cv.height * tw / cv.width), tc = SP.makeCanvas(tw, th);
      tc.getContext('2d').drawImage(cv, 0, 0, tw, th);
      var st = LIFE.albumAdd({ img: tc.toDataURL('image/jpeg', 0.7), title: track.name });
      race._life.photos++;
      var note = st === 'full' ? t('The photo album is full (storage). Delete photos in the trophy cabinet.') : st === 'trimmed' ? t('Saved to the album. Older photos made room.') : t('Saved to the photo album (trophy cabinet).');
      var canShare = false;
      try { canShare = !!(navigator.share && navigator.canShare && window.File); } catch (e) { canShare = false; }
      photoRes.innerHTML = '<div class="pr-box"><img class="pr-img" alt="" src="' + full + '"><div class="pr-hint">' + t('Press and hold the picture to save it (right-click on a computer).') + '</div>' +
        '<div class="muted xs pr-note">' + note + '</div><div class="pr-btns">' + (canShare ? '<button class="btn alt pr-share">' + t('SHARE') + '</button>' : '') +
        '<button class="btn pr-close">' + t('OK') + '</button></div></div>';
      photoRes.classList.add('show');
      photoRes.querySelector('.pr-close').onclick = function () { A.sfx('click'); photoRes.classList.remove('show'); photoRes.innerHTML = ''; };
      var sb = photoRes.querySelector('.pr-share');
      if (sb) sb.onclick = function () {
        cv.toBlob(function (blob) {
          try {
            var f = new File([blob], 'race-photo.jpg', { type: 'image/jpeg' });
            if (navigator.canShare({ files: [f] })) navigator.share({ files: [f], title: track.name }).catch(function () { /* cancelled */ });
          } catch (e) { /* not supported */ }
        }, 'image/jpeg', 0.9);
      };
    }

    function snapshot() {
      var snap = { cars: race.cars.map(function (c) { var o = {}; SNAP_CAR.forEach(function (k) { o[k] = c[k]; }); return o; }), race: {} };
      SNAP_RACE.forEach(function (k) { snap.race[k] = race[k]; });
      return snap;
    }
    function restore(snap) {
      race.cars.forEach(function (c, i) { SNAP_CAR.forEach(function (k) { c[k] = snap.cars[i][k]; }); c._rh = null; });
      SNAP_RACE.forEach(function (k) { race[k] = snap.race[k]; });
    }
    // Render the actual crossing from the buffer. Album writes remain opt-in.
    var finishCard;
    function finishPhoto(driver, pos, headline) {
      var snap = snapshot(), oldFocus = focus, cv;
      try {
        focus = driver;
        recR.apply(Math.max(0, Math.min(driver.finishT - 0.04, recR.length() - 0.1)));
        var p = carPos(driver);
        cam.rot = p.a;
        photo = { x: p.x, y: p.y, z: 1.3, filter: 'none' };
        render(0, 0);
        cv = composePhoto();
      } finally {
        photo = null; restore(snap); focus = oldFocus; cam.init = false;
      }
      var o = cv.getContext('2d'), k = cv.width / 390;
      o.scale(k, k);
      o.fillStyle = '#090e20e8'; o.fillRect(0, 0, 390, 58);
      o.fillStyle = driver.e.color; o.fillRect(0, 58, 390, 5);
      o.fillStyle = driver.e.color2 || '#fff'; o.fillRect(0, 63, 390, 3);
      for (var y = 0; y < 4; y++) for (var x = 0; x < 6; x++) {
        o.fillStyle = (x+y)%2 ? '#f5f6ff' : '#11131f'; o.fillRect(66+x*7, 15+y*7, 7, 7);
      }
      o.fillStyle = '#ffdb69'; o.font = '900 21px system-ui';
      o.fillText('P' + pos + '  ' + headline, 119, 26, 255);
      o.fillStyle = '#fff'; o.font = '700 13px system-ui';
      o.fillText(driver.e.name + ' · ' + track.name, 119, 46, 253);
      cv.setAttribute('aria-label', 'P' + pos + ' ' + headline + ' ' + driver.e.name);
      return cv;
    }
    function finishUI(again) {
      closePrompt();
      updateBoard();
      A.engineUpdate(0, false);
      if (solo) {
        // Solo run: show the best lap of this run instead of a race result.
        var bl = rec.best ? U.time(rec.best.t * race.displayFactor) : '--:--.---';
        bannerEl.innerHTML = '<div class="flag"></div><div>' + t('LAP {0}', bl) + '</div>';
        bannerEl.classList.add('show');
        A.sfx('flag');
        var sb = el('button', 'btn big race-results-btn', t('CONTINUE') + ' &#9654;');
        sb.onclick = function () { A.sfx('click'); stop(); opts.onFinish(race, false); };
        controls.innerHTML = ''; controls.appendChild(sb);
        return;
      }
      var res = race.results();
      var best = res.filter(function (r) { return r.isPlayer && !r.dnf; }).map(function (r) { return r.pos; });
      var b = best.length ? Math.min.apply(null, best) : 99;
      var headline = b === 1 ? t('VICTORY!') : b <= 3 ? t('PODIUM!') : t('FINISHED');
      bannerEl.innerHTML = '<div class="flag"></div><div>' + headline + '</div>';
      bannerEl.classList.add('show');
      if (!again) {
        if (b <= 3) A.sfx('win');
        if (b === 1) A.voice && A.voice('win');
        A.playMusic('results');
      }
      var btn = el('button', 'btn big race-results-btn', t('RESULTS') + ' &#9654;');
      btn.onclick = function () { A.sfx('click'); stop(); opts.onFinish(race); };
      controls.innerHTML = '';
      var row = el('div', 'race-fin-row');
      if (recR && recR.samples() > 30) {
        var hb = el('button', 'btn big alt race-hl-btn', '&#127909; ' + t('HIGHLIGHTS'));
        hb.onclick = function () { A.sfx('click'); startHighlights(); };
        row.appendChild(hb);
      }
      var result = res.find(function (r) { return r.isPlayer && r.pos === b; });
      if (result && recR && recR.samples() > 2) {
        var save = el('button', 'btn alt finish-save', t('SAVE PHOTO'));
        save.onclick = function () { A.sfx('click'); savePicture(finishCard); };
        row.appendChild(save);
      }
      row.appendChild(btn);
      controls.appendChild(row);
      if (save) {
        overview = false; viewBtn.textContent = t('MAP'); layout();
        if (!finishCard) finishCard = finishPhoto(mine.find(function (c) { return c.id === result.id; }), b, headline);
        bannerEl.innerHTML = ''; bannerEl.appendChild(finishCard);
      }
    }

    // ---------- post-race highlights (played back from the replay buffer) ----------
    var HL_SPEED = 0.7;
    var SNAP_CAR = ['d', 'lat', 'v', 'status', 'spinT', 'offT', 'boostT', 'turboT', 'slingT', 'scOn', 'sparks', 'landT', 'airT', 'pos', '_rh'];
    var SNAP_RACE = ['time', 'wetness', 'sc', 'flare', 'order'];
    var hlCap = el('div', 'hl-cap', '');
    cwrap.appendChild(hlCap);
    function startHighlights() {
      var clips = LIFE.highlights(race, recR);
      if (!clips.length) return;
      var snap = snapshot();
      hl = { clips: clips, i: -1, tm: 0, snap: snap, focus0: focus, applied: 0, played: [], done: false };
      race._life.hl = hl;
      if (photo) exitPhoto();
      if (overview) { overview = false; viewBtn.textContent = t('MAP'); layout(); }
      phase = 'replay'; paused = false; refreshSpeed();
      bannerEl.classList.remove('show');
      wrap.classList.add('replay');
      controls.innerHTML = '';
      var row = el('div', 'race-fin-row');
      var nb = el('button', 'btn big alt hl-next', t('NEXT') + ' &#9654;');
      nb.onclick = function () { A.sfx('click'); nextClip(); };
      var eb = el('button', 'btn big hl-end', t('END'));
      eb.onclick = function () { A.sfx('click'); endHighlights(); };
      row.appendChild(nb); row.appendChild(eb); controls.appendChild(row);
      nextClip();
    }
    function nextClip() {
      if (!hl) return;
      hl.i++;
      if (hl.i >= hl.clips.length) { endHighlights(); return; }
      var cl = hl.clips[hl.i];
      hl.tm = cl.t0; hl.played.push(hl.i);
      focus = race.cars[cl.focus] || focus;
      race.cars.forEach(function (c) { c._sk = null; c._plat = null; c._pv = null; });
      particles.length = 0; cam.init = false;
      recR.apply(hl.tm); hl.applied++;
      hlCap.innerHTML = '<div class="hl-top"><b>' + t('REPLAY') + '</b><span class="hl-n">' + (hl.i + 1) + '/' + hl.clips.length + '</span></div>' +
        '<div class="hl-txt"><b>' + escH(cl.head) + '</b> ' + escH(cl.text) + '</div>';
      hlCap.classList.add('show');
      ticker.textContent = cl.head + ': ' + cl.text;
    }
    function tickHighlights(dt) {
      var cl = hl.clips[hl.i];
      hl.tm += dt;
      if (hl.tm >= cl.t1) { nextClip(); return; }
      recR.apply(hl.tm); hl.applied++;
    }
    function endHighlights() {
      if (!hl) return;
      var snap = hl.snap;
      restore(snap);
      focus = hl.focus0; hl.done = true; hl = null;
      hlCap.classList.remove('show'); wrap.classList.remove('replay');
      particles.length = 0; cam.init = false;
      phase = 'done';
      finishUI(true);
    }

    function stop() {
      alive = false;
      closePrompt();
      if (hl) endHighlights();
      if (opts._unkey) opts._unkey();
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(raf);
      A.engineStop();
      A.stopMusic();
    }

    var kind = cls.vehicle === 'soapbox' ? 'soap' : rules.bike ? 'bike' : rules.energy === 'battery' ? 'electric' : rules.shield ? 'future' : 'combustion';
    A.engineStart(kind);
    var clsIdx = Math.max(0, D.CLASSES.indexOf(cls));
    A.playMusic(clsIdx >= 12 ? 'race_future' : clsIdx >= 6 ? 'race' : 'race_early', clsIdx);
    var fpsAcc = 0, fpsN = 0;
    var resizeT = 0;
    function onResize() { clearTimeout(resizeT); resizeT = setTimeout(function () { if (alive) layout(); }, 120); }
    window.addEventListener('resize', onResize);
    camLabel(); boardLabel();
    layout();
    if (window.ResizeObserver) {
      var roT = 0;
      new ResizeObserver(function () {
        if (!alive || (cwrap.clientWidth === lastCssW && cwrap.clientHeight === lastCssH)) return;
        cancelAnimationFrame(roT); roT = requestAnimationFrame(function () { if (alive) layout(); });
      }).observe(cwrap);
    }
    updateBoard();
    raf = requestAnimationFrame(frame);
    // Profiling helper: render n frames synchronously (advancing the race) and
    // return the average cost in ms including a GPU flush.
    function bench(n) {
      n = n || 60;
      if (phase === 'countdown') { phase = 'race'; lightsEl.style.display = 'none'; }
      var t0 = performance.now();
      for (var i = 0; i < n; i++) {
        if (!race.done) race.step(1 / 60);
        render(1 / 60, 1 / 60);
        g.getImageData(0, 0, 1, 1);
      }
      return +((performance.now() - t0) / n).toFixed(2);
    }
    debugBench = bench;
    return { stop: stop, bench: bench };
  }

  // Average frame / render times since the last call (for profiling in the console).
  function perf() {
    var o = { frameMs: stats.frames ? +(stats.dt / stats.frames * 1000).toFixed(2) : 0, renderMs: stats.n ? +(stats.render / stats.n).toFixed(2) : 0, frames: stats.frames,
      tiles: stats.tiles, tileMs: stats.tiles ? +(stats.tileMs / stats.tiles).toFixed(1) : 0 };
    stats.render = 0; stats.n = 0; stats.dt = 0; stats.frames = 0; stats.tiles = 0; stats.tileMs = 0;
    return o;
  }

  function fx(on) { forceFx = on == null ? null : !!on; }
  var debugRace = null, debugBench = null;

  return { start: start, perf: perf, fx: fx, race: function () { return debugRace; }, _bench: function (n) { return debugBench ? debugBench(n) : null; } };
})();
