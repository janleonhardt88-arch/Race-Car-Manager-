// Procedural sound: UI blips, race effects, engine and 16-bit chiptune music.
// Everything is synthesized with the Web Audio API (no audio files).
// Chain: sfx/music buses -> master -> compressor/limiter -> output.
RCM.Audio = (function () {
  var ctx = null, master = null, comp = null, sfxGain = null, musicGain = null;
  var echoIn = null, mDelay = null, noiseBuf = null, pulseW = {};
  var enabled = true, musicOn = true;
  var engine = null, engineLast = 0;
  var run = null, musicTimer = null, currentSong = null, lastSfx = {};
  var LOOK = 0.22, TICK = 50;

  // ------------------------------------------------------------ setup
  function wake() {
    if (ctx && ctx.state !== 'running' && !document.hidden) {
      try { var p = ctx.resume(); if (p && p.catch) p.catch(function () {}); } catch (e) { /* ignore */ }
    }
  }

  function makePulse(duty) {
    var n = 32, re = new Float32Array(n + 1), im = new Float32Array(n + 1);
    for (var k = 1; k <= n; k++) re[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty);
    return ctx.createPeriodicWave(re, im);
  }

  function init() {
    if (ctx) { wake(); return; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) {
      try { ctx = new AC(); } catch (e2) { ctx = null; return; }
    }
    comp = ctx.createDynamicsCompressor();
    try {
      comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 8;
      comp.attack.value = 0.003; comp.release.value = 0.2;
    } catch (e) { /* ignore */ }
    comp.connect(ctx.destination);
    master = ctx.createGain(); master.gain.value = 0.8; master.connect(comp);
    sfxGain = ctx.createGain(); sfxGain.gain.value = 0.55; sfxGain.connect(master);
    musicGain = ctx.createGain(); musicGain.gain.value = 0.2; musicGain.connect(master);

    // short shared echo for sfx
    var d = ctx.createDelay(0.5), fb = ctx.createGain(), lp = ctx.createBiquadFilter();
    echoIn = ctx.createGain();
    d.delayTime.value = 0.12; fb.gain.value = 0.3; lp.type = 'lowpass'; lp.frequency.value = 2600;
    echoIn.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(sfxGain);

    // shared echo for music lead
    mDelay = ctx.createDelay(1.0);
    var mfb = ctx.createGain(), mlp = ctx.createBiquadFilter();
    mDelay.delayTime.value = 0.34; mfb.gain.value = 0.32; mlp.type = 'lowpass'; mlp.frequency.value = 3200;
    mDelay.connect(mlp); mlp.connect(mfb); mfb.connect(mDelay); mlp.connect(musicGain);

    // 1.5 s of white noise shared by every noise-based sound
    var len = Math.floor(ctx.sampleRate * 1.5);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    var nd = noiseBuf.getChannelData(0);
    for (var i = 0; i < len; i++) nd[i] = Math.random() * 2 - 1;

    pulseW[12] = makePulse(0.125); pulseW[25] = makePulse(0.25);

    // iOS unlock: play one silent sample inside the gesture
    try {
      var sb = ctx.createBuffer(1, 1, 22050), ss = ctx.createBufferSource();
      ss.buffer = sb; ss.connect(ctx.destination); ss.start(0);
    } catch (e) { /* ignore */ }
    wake();

    if (currentSong && musicOn && !run) { var s = currentSong; currentSong = null; playMusic(s, currentLevel); }
  }

  document.addEventListener('visibilitychange', function () {
    if (!ctx) return;
    try {
      if (document.hidden) { var p = ctx.suspend(); if (p && p.catch) p.catch(function () {}); } else wake();
    } catch (e) { /* ignore */ }
  });
  window.addEventListener('pageshow', wake);
  ['pointerdown', 'touchend', 'keydown'].forEach(function (ev) {
    document.addEventListener(ev, function () { if (ctx && ctx.state !== 'running') wake(); }, { passive: true });
  });

  // ------------------------------------------------------------ primitives
  function setWave(o, type) {
    if (type === 'pulse' || type === 'pulse25') o.setPeriodicWave(pulseW[25]);
    else if (type === 'pulse12') o.setPeriodicWave(pulseW[12]);
    else o.type = type || 'square';
  }
  function cleanup(src, nodes) {
    src.onended = function () {
      for (var i = 0; i < nodes.length; i++) { try { nodes[i].disconnect(); } catch (e) { /* ignore */ } }
    };
  }

  // x: {echo, att, det, slideT, to}
  function tone(freq, dur, type, vol, when, slide, x) {
    if (!ctx || !enabled) return;
    x = x || {};
    var t = when || ctx.currentTime;
    var o = ctx.createOscillator(), g = ctx.createGain(), v = vol || 0.3, a = x.att || 0.004;
    setWave(o, type);
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + dur * (x.slideT || 1));
    if (x.det) o.detune.value = x.det;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + a);
    g.gain.exponentialRampToValueAtTime(0.001, t + Math.max(dur, a + 0.01));
    o.connect(g); g.connect(x.to || sfxGain);
    var nodes = [o, g];
    if (x.echo) { var s = ctx.createGain(); s.gain.value = x.echo; g.connect(s); s.connect(echoIn); nodes.push(s); }
    o.start(t); o.stop(t + dur + 0.03);
    cleanup(o, nodes);
  }

  // filtered noise burst with filter sweep f0 -> f1. x: {echo, att, to}
  function nz(dur, vol, ftype, f0, f1, when, q, x) {
    if (!ctx || !enabled) return;
    x = x || {};
    var t = when || ctx.currentTime, a = x.att || 0.003;
    dur = Math.min(dur, 1.3);
    var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf;
    f.type = ftype; f.Q.value = q || 0.7;
    f.frequency.setValueAtTime(f0, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + a);
    g.gain.exponentialRampToValueAtTime(0.001, t + Math.max(dur, a + 0.01));
    s.connect(f); f.connect(g); g.connect(x.to || sfxGain);
    var nodes = [s, f, g];
    if (x.echo) { var e = ctx.createGain(); e.gain.value = x.echo; g.connect(e); e.connect(echoIn); nodes.push(e); }
    s.start(t, Math.random() * (noiseBuf.duration - dur - 0.1), dur + 0.02);
    cleanup(s, nodes);
  }

  // air-gun / ratchet rattle
  function rattle(n, gap, t, f, vol) {
    for (var i = 0; i < n; i++) {
      nz(0.035, vol, 'bandpass', f, f * 0.7, t + i * gap, 3);
      tone(150 + (i % 2) * 35, 0.035, 'square', vol * 0.3, t + i * gap);
    }
  }

  // ------------------------------------------------------------ sfx
  var SFX = {
    click: function (t) { tone(900, 0.045, 'pulse', 0.12, t, 1400); nz(0.015, 0.05, 'highpass', 4500, null, t); },
    back: function (t) { tone(700, 0.075, 'pulse', 0.11, t, 420); },
    buy: function (t) {
      tone(784, 0.07, 'pulse', 0.13, t); tone(1047, 0.07, 'pulse', 0.13, t + 0.07);
      tone(1568, 0.22, 'pulse', 0.13, t + 0.14, null, { echo: 0.3 }); tone(392, 0.3, 'triangle', 0.14, t);
    },
    coin: function (t) {
      tone(988, 0.06, 'square', 0.12, t); tone(1319, 0.3, 'square', 0.12, t + 0.055, null, { echo: 0.3 });
      tone(2637, 0.14, 'triangle', 0.05, t + 0.055);
    },
    error: function (t) {
      tone(196, 0.12, 'sawtooth', 0.15, t, 150); tone(147, 0.2, 'sawtooth', 0.15, t + 0.11, 98);
      tone(98, 0.25, 'square', 0.08, t + 0.11);
    },
    light: function (t) { tone(440, 0.24, 'square', 0.15, t); tone(880, 0.22, 'triangle', 0.1, t); nz(0.03, 0.04, 'highpass', 5000, null, t); },
    countdown: function (t) { SFX.light(t); },
    go: function (t) {
      tone(880, 0.55, 'square', 0.14, t, null, { echo: 0.25 });
      tone(1109, 0.55, 'pulse', 0.09, t); tone(1319, 0.55, 'pulse', 0.09, t);
      tone(220, 0.5, 'sawtooth', 0.07, t, 440);
      nz(0.4, 0.12, 'bandpass', 500, 3500, t, 1, { att: 0.05 });
    },
    pass: function (t) { tone(600, 0.1, 'pulse', 0.12, t, 1300, { echo: 0.2 }); tone(1500, 0.07, 'pulse', 0.08, t + 0.08); },
    overtake: function (t) {
      [523, 659, 784, 1047].forEach(function (f, i) {
        tone(f, i === 3 ? 0.28 : 0.07, 'pulse', 0.12, t + i * 0.055, null, { echo: i === 3 ? 0.3 : 0 });
      });
      tone(262, 0.3, 'triangle', 0.14, t);
    },
    lost: function (t) { tone(480, 0.18, 'triangle', 0.14, t, 240); tone(360, 0.2, 'pulse', 0.06, t + 0.06, 180); },
    contact: function (t) {
      nz(0.09, 0.32, 'bandpass', 1400, 500, t, 1.2, { echo: 0.12 });
      tone(130, 0.14, 'sine', 0.32, t, 55);
      tone(310, 0.09, 'square', 0.06, t); tone(467, 0.07, 'square', 0.05, t + 0.005);
    },
    crash: function (t) {
      nz(0.95, 0.42, 'lowpass', 4000, 150, t, 0.8, { echo: 0.2 });
      nz(0.28, 0.3, 'bandpass', 900, 300, t + 0.02, 1.5);
      tone(150, 0.55, 'sine', 0.4, t, 32); tone(95, 0.45, 'sawtooth', 0.13, t, 40);
      [0.05, 0.14, 0.26, 0.4].forEach(function (d) { nz(0.07, 0.12, 'highpass', 5000, 3000, t + d, 1); });
    },
    spin: function (t) {
      nz(0.55, 0.2, 'bandpass', 1500, 3200, t, 6);
      nz(0.4, 0.1, 'highpass', 4500, null, t + 0.05);
      tone(1100, 0.45, 'sawtooth', 0.035, t, 650);
    },
    pit: function (t) {
      tone(1200, 0.05, 'pulse', 0.09, t); tone(1600, 0.05, 'pulse', 0.09, t + 0.09);
      rattle(4, 0.045, t + 0.2, 2600, 0.15);
    },
    pitstop: function (t) {
      tone(1000, 0.06, 'pulse', 0.09, t);
      tone(110, 0.9, 'sawtooth', 0.05, t + 0.1, 130);
      rattle(6, 0.05, t + 0.12, 2800, 0.2);
      rattle(6, 0.05, t + 0.5, 3000, 0.2);
      nz(0.14, 0.2, 'highpass', 6000, 2000, t + 0.88);
      tone(880, 0.16, 'pulse', 0.1, t + 1.0, null, { echo: 0.2 });
    },
    boost: function (t) {
      tone(200, 0.5, 'sawtooth', 0.11, t, 900);
      nz(0.45, 0.15, 'bandpass', 500, 3200, t, 1.2, { att: 0.05 });
    },
    turbo: function (t) {
      nz(0.6, 0.28, 'bandpass', 300, 4500, t, 1.5, { att: 0.18 });
      tone(80, 0.85, 'sawtooth', 0.12, t, 320, { att: 0.1 });
      tone(160, 0.7, 'triangle', 0.09, t, 640, { att: 0.08, echo: 0.15 });
      nz(0.3, 0.15, 'highpass', 3000, 6000, t + 0.5, 0.8);
    },
    flag: function (t) {
      [[523, 0, 0.1], [523, 0.12, 0.1], [523, 0.24, 0.1], [659, 0.36, 0.14], [784, 0.52, 0.5]].forEach(function (n) {
        tone(n[0], n[2], 'square', 0.13, t + n[1], null, { echo: 0.25 });
        tone(n[0] * 1.5, n[2], 'pulse', 0.07, t + n[1]);
      });
      tone(392, 0.5, 'triangle', 0.14, t + 0.52);
      nz(0.6, 0.12, 'highpass', 6500, 4500, t + 0.52, 0.8);
    },
    win: function (t) {
      [523, 523, 523, 659, 784, 659, 784, 1047].forEach(function (f, i) {
        var d = i === 7 ? 0.55 : 0.13, tt = t + i * 0.13;
        tone(f, d, 'square', 0.14, tt, null, { echo: i === 7 ? 0.3 : 0.1 });
        tone(f / 2, d, 'triangle', 0.14, tt);
        if (i > 2) tone(f * 1.25, d, 'pulse', 0.05, tt);
      });
      nz(0.7, 0.12, 'highpass', 6500, 4000, t + 0.91, 0.8);
    },
    promote: function (t) {
      [392, 523, 659, 784, 1047, 1319].forEach(function (f, i) {
        tone(f, 0.22, 'square', 0.13, t + i * 0.1, null, { echo: 0.2 });
        tone(f / 2, 0.22, 'triangle', 0.15, t + i * 0.1);
      });
      [1047, 1319, 1568].forEach(function (f) { tone(f, 0.6, 'pulse', 0.07, t + 0.6, null, { echo: 0.3 }); });
    },
    radio: function (t) {
      nz(0.07, 0.11, 'bandpass', 1800, 2500, t, 2);
      tone(1500, 0.04, 'square', 0.06, t + 0.07); tone(1000, 0.05, 'square', 0.05, t + 0.12);
    }
  };

  var radioActive = false, speaking = false;
  function duck(seconds) {
    if (!musicGain) return;
    var g = musicGain.gain, t = ctx.currentTime;
    g.cancelScheduledValues(t);
    if (radioActive || speaking || seconds) {
      g.setTargetAtTime(0.065, t, 0.045);
      if (radioActive || speaking) return;
    }
    g.setTargetAtTime(0.2, t + (seconds || 0), 0.22);
  }
  function radioOpen(open) { radioActive = open; duck(); }

  function passBy(side, kmh) {
    if (!ctx || !enabled) return;
    var t = ctx.currentTime;
    if (t - (lastSfx.flyby || -1) < 0.38) return;
    lastSfx.flyby = t;
    var pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null, dir = side < 0 ? -1 : 1;
    if (pan) {
      pan.pan.setValueAtTime(-0.74 * dir, t);
      pan.pan.linearRampToValueAtTime(0.74 * dir, t + 0.48);
      pan.connect(sfxGain);
      setTimeout(function () { pan.disconnect(); }, 750);
    }
    var pitch = 110 + Math.min(kmh, 750) * 0.38;
    var opt = { att: 0.19, to: pan || sfxGain };
    nz(0.55, 0.16, 'bandpass', 2050, 430, t, 0.8, opt);
    if (kmh > 50) tone(pitch * 1.35, 0.54, 'triangle', 0.12, t, pitch * 0.73, opt);
  }

  function sfx(name) {
    if (!ctx || !enabled || !SFX[name]) return;
    var now = ctx.currentTime;
    if (lastSfx[name] && now - lastSfx[name] < 0.035) return;
    lastSfx[name] = now;
    if (name === 'radio') duck(0.9);
    try { SFX[name](now + 0.005); } catch (e) { /* ignore */ }
  }

  // ------------------------------------------------------------ engine
  // Layered: detuned saw + square + sub triangle + filtered noise through a lowpass.
  var ENG = {
    car:      { a: 'sawtooth', b: 'square',   base: 70,  range: 260, lp: 600,  lpr: 1400, det: 9,  sub: 0.5, noise: 0.5, vol: 1,   ratio: 0.5 },
    bike:     { a: 'sawtooth', b: 'sawtooth', base: 140, range: 380, lp: 1100, lpr: 2200, det: 14, sub: 0.2, noise: 0.4, vol: 0.85, ratio: 1.005 },
    future:   { a: 'sine',     b: 'triangle', base: 120, range: 520, lp: 1800, lpr: 2400, det: 6,  sub: 0.3, noise: 0.15, vol: 1,  ratio: 1.5 },
    electric: { a: 'triangle', b: 'sine',     base: 300, range: 900, lp: 2200, lpr: 2600, det: 4,  sub: 0,   noise: 0.1, vol: 0.9, ratio: 2 },
    soap:     { a: 'sine',     b: 'sine',     base: 40,  range: 40,  lp: 400,  lpr: 400,  det: 0,  sub: 0,   noise: 1,   vol: 0.35, ratio: 1, silent: true }
  };

  function engineStart(kind) {
    if (!ctx || !enabled) return;
    engineStop();
    var P = ENG[kind] || ENG.car;
    var o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), o3 = ctx.createOscillator();
    var lfo = ctx.createOscillator(), lfoG = ctx.createGain();
    var mix = ctx.createGain(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    var ns = ctx.createBufferSource(), nf = ctx.createBiquadFilter(), ng = ctx.createGain();
    var g1 = ctx.createGain(), g2 = ctx.createGain(), g3 = ctx.createGain();
    o1.type = P.a; o2.type = P.b; o3.type = 'triangle';
    o1.detune.value = -P.det; o2.detune.value = P.det;
    lfo.type = 'sine'; lfo.frequency.value = 9; lfoG.gain.value = P.det * 1.5;
    lfo.connect(lfoG); lfoG.connect(o1.detune); lfoG.connect(o2.detune);
    g1.gain.value = P.silent ? 0 : 0.5; g2.gain.value = P.silent ? 0 : 0.35; g3.gain.value = P.sub;
    ns.buffer = noiseBuf; ns.loop = true;
    nf.type = 'bandpass'; nf.frequency.value = 500; nf.Q.value = 0.8; ng.gain.value = P.noise * 0.25;
    f.type = 'lowpass'; f.frequency.value = P.lp; f.Q.value = 1.2;
    g.gain.value = 0;
    o1.connect(g1); o2.connect(g2); o3.connect(g3);
    g1.connect(mix); g2.connect(mix); g3.connect(mix);
    ns.connect(nf); nf.connect(ng); ng.connect(mix);
    mix.connect(f); f.connect(g); g.connect(sfxGain);
    o1.start(); o2.start(); o3.start(); lfo.start(); ns.start();
    engine = {
      kind: kind, P: P, o1: o1, o2: o2, o3: o3, lfo: lfo, f: f, g: g, nf: nf, ns: ns,
      nodes: [o1, o2, o3, lfo, lfoG, mix, f, g, ns, nf, ng, g1, g2, g3]
    };
  }
  function engineUpdate(speedRatio, active) {
    if (!engine || !ctx) return;
    var t = ctx.currentTime;
    if (t - engineLast < 0.04) return;
    engineLast = t;
    var P = engine.P, s = Math.max(0, Math.min(1.3, speedRatio || 0));
    var fr = P.base + P.range * s;
    engine.o1.frequency.setTargetAtTime(fr, t, 0.06);
    engine.o2.frequency.setTargetAtTime(fr * P.ratio + 2, t, 0.06);
    engine.o3.frequency.setTargetAtTime(fr * 0.5, t, 0.06);
    engine.lfo.frequency.setTargetAtTime(7 + s * 22, t, 0.1);
    engine.f.frequency.setTargetAtTime(P.lp + (P.lpr - P.lp) * Math.min(1, s), t, 0.08);
    engine.nf.frequency.setTargetAtTime(300 + 2200 * s, t, 0.08);
    var vol = active ? (0.06 + 0.05 * Math.min(1, s)) * 1.2 * P.vol * (P.silent ? 0.3 + s : 1) : 0;
    engine.g.gain.setTargetAtTime(vol, t, 0.1);
  }
  function engineStop() {
    if (!engine) return;
    var e = engine; engine = null;
    try {
      var t = ctx.currentTime;
      e.g.gain.cancelScheduledValues(t); e.g.gain.setTargetAtTime(0, t, 0.03);
      [e.o1, e.o2, e.o3, e.lfo, e.ns].forEach(function (n) { n.stop(t + 0.15); });
      e.o1.onended = function () {
        for (var i = 0; i < e.nodes.length; i++) { try { e.nodes[i].disconnect(); } catch (x) { /* ignore */ } }
      };
    } catch (x) { /* ignore */ }
  }

  // ------------------------------------------------------------ music data
  var NOTE_IDX = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
  var N = function (n) { return 440 * Math.pow(2, (n - 69) / 12); };
  function nn(s) {
    var m = /^([a-g])([#b]?)(-?\d)$/.exec(s);
    if (!m) return 0;
    return 12 * (+m[3] + 1) + NOTE_IDX[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  }
  var CH = { '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], sus: [0, 5, 7] };
  function chordOf(sym) {
    var m = /^([A-G])([#b]?)(maj7|m7|m|7|sus)?$/.exec(sym);
    if (!m) return { root: 0, iv: CH[''] };
    return { root: (NOTE_IDX[m[1].toLowerCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12, iv: CH[m[3] || ''] };
  }
  function leadOf(str) {
    var tk = str.split(/\s+/), out = [];
    for (var i = 0; i < 16; i++) {
      var t = tk[i];
      out.push(!t || t === '.' ? 0 : t === '-' ? -1 : nn(t));
    }
    return out;
  }

  // sections: {chords:[sym per bar], lead:[16-token string per bar]}
  var SONGS = {
    menu: {
      tempo: 132, swing: 0, leadWave: 'pulse25', leadVol: 0.2, bassStyle: 'oct', bassWave: 'triangle',
      arp: { style: 'up', vol: 0.055 }, echo: 0.22,
      drums: { k: 'x...x...x...x...', s: '....x.......x...', h: '..x...x...x...x.' },
      order: ['A', 'A', 'B', 'A'],
      sections: {
        A: { chords: ['C', 'G', 'Am', 'F'], lead: [
          'e5 - g5 - c6 - g5 - e5 - g5 - e5 d5 c5 .',
          'd5 - g5 - b5 - g5 - d5 - g5 - b5 a5 g5 .',
          'c5 - e5 - a5 - e5 - c5 e5 a5 - c6 b5 a5 g5',
          'f5 - a5 - c6 - a5 - f5 - a5 g5 f5 e5 d5 c5'] },
        B: { chords: ['F', 'G', 'C', 'G'], lead: [
          'a5 - - a5 g5 - f5 - a5 - c6 - a5 - f5 .',
          'b5 - - b5 a5 - g5 - b5 - d6 - b5 - g5 .',
          'c6 - - c6 b5 - a5 - g5 - e5 - g5 - c6 .',
          'd6 - b5 - g5 - d5 - g5 a5 b5 c6 d6 - - .'] }
      }
    },
    garage: {
      tempo: 104, swing: 0.18, leadWave: 'triangle', leadVol: 0.3, bassStyle: 'walk', bassWave: 'triangle',
      arp: { style: 'gate', vol: 0.045 }, echo: 0.3,
      drums: { k: 'x.....x...x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', hv: 0.6 },
      order: ['A', 'B'],
      sections: {
        A: { chords: ['Am', 'F', 'C', 'G'], lead: [
          'e5 - - - c5 - e5 - a5 - - - g5 - e5 .',
          'f5 - - - a5 - c6 - a5 - - - f5 - e5 .',
          'e5 - - - g5 - e5 - c5 - d5 - e5 - - .',
          'd5 - - - g5 - b5 - a5 - g5 - d5 - - .'] },
        B: { chords: ['F', 'G', 'Am', 'E'], lead: [
          'c6 - - b5 a5 - - - c6 - a5 - f5 - - .',
          'b5 - - a5 g5 - - - b5 - g5 - d5 - - .',
          'c6 - - b5 a5 - - - e5 - a5 - c6 - - .',
          'b5 - - g#5 e5 - - - g#5 - b5 - e6 - - .'] }
      }
    },
    victory: {
      tempo: 150, swing: 0, leadWave: 'pulse25', leadVol: 0.2, bassStyle: 'pump', bassWave: 'triangle',
      arp: { style: 'ud', vol: 0.05 }, echo: 0.2,
      drums: { k: 'x..x..x...x.x...', s: '....x.......x.x.', h: 'x.x.x.x.x.x.x.x.' },
      order: ['A', 'B'],
      sections: {
        A: { chords: ['C', 'F', 'G', 'C'], lead: [
          'g5 - c6 - e6 - g6 - - - e6 - c6 - g5 .',
          'a5 - c6 - f6 - a6 - - - f6 - c6 - a5 .',
          'b5 - d6 - g6 - d6 - b5 - d6 - g6 - - -',
          'c6 - e6 - g6 - c7 - - - - - g6 e6 c6 .'] },
        B: { chords: ['Am', 'F', 'G', 'C'], lead: [
          'e6 - a6 - e6 - c6 - e6 - a6 - g6 - e6 .',
          'f6 - a6 - f6 - c6 - f6 - a6 - g6 f6 e6 .',
          'd6 - g6 - b6 - g6 - d6 - g6 - a6 b6 - - -',
          'c7 - - - g6 - e6 - c6 - e6 - g6 - c7 - -'] }
      }
    },
    results: {
      tempo: 100, swing: 0.12, leadWave: 'triangle', leadVol: 0.3, bassStyle: 'half', bassWave: 'triangle',
      arp: { style: 'gate', vol: 0.04 }, echo: 0.28,
      drums: { k: 'x.......x.......', s: '........x.......', h: 'x...x...x...x...', hv: 0.5 },
      order: ['A', 'B'],
      sections: {
        A: { chords: ['Dm', 'Bb', 'F', 'C'], lead: [
          'a5 - - - d6 - - - f6 - e6 - d6 - - .',
          'bb5 - d6 - f6 - d6 - bb5 - - - - - - .',
          'c6 - - - f6 - a6 - g6 - f6 - c6 - - .',
          'e6 - - - d6 - c6 - g5 - - - c6 - - .'] },
        B: { chords: ['Gm', 'A', 'Bb', 'C'], lead: [
          'g5 - bb5 - d6 - bb5 - g5 - - - - - - .',
          'a5 - c#6 - e6 - c#6 - a5 - - - - - - .',
          'bb5 - d6 - f6 - d6 - bb5 - - - - - - .',
          'c6 - e6 - g6 - - - e6 - - - c6 - - .'] }
      }
    },
    race: {
      tempo: 148, swing: 0, leadWave: 'pulse25', leadVol: 0.18, bassStyle: 'run', bassWave: 'triangle',
      arp: { style: 'up', vol: 0.05 }, echo: 0.2,
      drums: { k: 'x...x...x...x...', s: '....x.......x...', h: 'x.x.x.x.x.x.x.xx' },
      order: ['A', 'A', 'B', 'A'],
      sections: {
        A: { chords: ['Am', 'F', 'C', 'G'], lead: [
          'a5 . a5 c6 e6 - c6 a5 e6 - e6 c6 e6 - a5 .',
          'f5 . f5 a5 c6 - a5 f5 c6 - c6 a5 c6 - f5 .',
          'e5 . e5 g5 c6 - g5 e5 c6 - c6 g5 c6 - e6 .',
          'd5 . d5 g5 b5 - g5 d5 b5 - b5 g5 b5 - d6 .'] },
        B: { chords: ['F', 'G', 'Am', 'E'], lead: [
          'c6 - - a5 c6 - f6 - e6 - c6 - a5 - c6 .',
          'd6 - - b5 d6 - g6 - f6 - d6 - b5 - d6 .',
          'e6 - - c6 e6 - a6 - g6 - e6 - c6 - e6 .',
          'e6 - d6 - b5 - g#5 - b5 - d6 - e6 - - .'] }
      }
    },
    race_early: {
      tempo: 138, swing: 0.1, leadWave: 'pulse25', leadVol: 0.2, bassStyle: 'oompah', bassWave: 'triangle',
      arp: { style: 'gate', vol: 0.04 }, echo: 0.15,
      drums: { k: 'x...x...x...x...', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', hv: 0.7 },
      order: ['A', 'B'],
      sections: {
        A: { chords: ['C', 'F', 'G', 'C'], lead: [
          'e5 - g5 - e5 - c5 - e5 g5 c6 - g5 - e5 .',
          'f5 - a5 - f5 - c5 - f5 a5 c6 - a5 - f5 .',
          'g5 - b5 - g5 - d5 - g5 b5 d6 - b5 - g5 .',
          'e5 - g5 - c6 - g5 - e5 - d5 - c5 - - .'] },
        B: { chords: ['F', 'C', 'G', 'C'], lead: [
          'a5 - a5 - c6 - a5 - f5 - a5 - c6 - a5 .',
          'g5 - g5 - e6 - g5 - c5 - e5 - g5 - e5 .',
          'b5 - b5 - d6 - b5 - g5 - b5 - d6 - b5 .',
          'c6 - e6 - g6 - e6 - c6 - - - - - - .'] }
      }
    },
    race_future: {
      tempo: 118, swing: 0, leadWave: 'sawtooth', leadVol: 0.12, bassStyle: 'pump', bassWave: 'sawtooth', bassVol: 0.2,
      arp: { style: 'gate', vol: 0.055 }, echo: 0.38, clap: true,
      drums: { k: 'x...x...x...x...', s: '....x.......x...', h: 'x.o.x.o.x.o.x.o.' },
      order: ['A', 'A', 'B', 'A'],
      sections: {
        A: { chords: ['Dm', 'Bb', 'F', 'C'], lead: [
          'd6 - - - a5 - - d6 - - f6 - e6 - d6 .',
          'bb5 - - - f5 - - bb5 - - d6 - c6 - bb5 .',
          'a5 - - - c6 - - f6 - - e6 - c6 - a5 .',
          'g5 - - - e6 - - d6 - - c6 - d6 - e6 .'] },
        B: { chords: ['Gm', 'Bb', 'C', 'A'], lead: [
          'g5 - bb5 - d6 - g6 - - - f6 - d6 - bb5 .',
          'bb5 - d6 - f6 - d6 - bb5 - d6 - f6 - - .',
          'c6 - e6 - g6 - e6 - c6 - e6 - g6 - - .',
          'c#6 - e6 - a6 - e6 - c#6 - e6 - g6 - a6 - .'] }
      }
    }
  };
  SONGS.title = SONGS.menu;

  function compile(song) {
    if (song.c) return;
    song.c = {};
    for (var k in song.sections) {
      var sec = song.sections[k], bars = [];
      for (var i = 0; i < sec.lead.length; i++) bars.push({ ch: chordOf(sec.chords[i]), lead: leadOf(sec.lead[i]) });
      song.c[k] = { bars: bars };
    }
  }

  // ------------------------------------------------------------ music engine
  function bassAt(style, st, ch) {
    var r = 36 + ch.root;
    switch (style) {
      case 'oct': return st % 2 ? null : [(st / 2) % 2 ? r + 12 : r, 2];
      case 'pump': return st % 2 ? null : [r, 2];
      case 'half': return st === 0 ? [r, 6] : st === 8 ? [r + 7, 5] : st === 12 ? [r + 12, 3] : null;
      case 'walk': return st % 4 ? null : [[r, r + 7, r + 12, r + 7][st / 4], 3];
      case 'oompah': return st % 4 ? null : [st % 8 ? r + 7 : r, 3];
      case 'run': return [(st % 4 === 2) ? r + 12 : r, 1];
    }
    return null;
  }
  var ARPSEQ = [0, 1, 2, 3, 2, 1];
  function arpAt(style, st, ch) {
    var a = ch.iv.slice(0, 3); a.push(ch.iv[0] + 12);
    var base = 60 + ch.root, i;
    if (style === 'up') i = st % 4;
    else if (style === 'ud') i = ARPSEQ[st % 6];
    else if (style === 'gate') { if (st % 2) return 0; i = (st / 2) % 4; }
    else return 0;
    return base + a[i];
  }

  function mnote(f, dur, wv, vol, t, dst, sus) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    setWave(o, wv); o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0003, vol * sus), t + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0002, t + dur);
    o.connect(g); g.connect(dst); o.start(t); o.stop(t + dur + 0.02);
    cleanup(o, [o, g]);
  }
  function mnz(t, dur, ftype, freq, vol, q, dst) {
    var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; f.type = ftype; f.frequency.value = freq; f.Q.value = q || 0.7;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(dst);
    s.start(t, Math.random() * (noiseBuf.duration - dur - 0.1), dur + 0.02);
    cleanup(s, [s, f, g]);
  }
  function kick(t, dst) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.11);
    g.gain.setValueAtTime(0.75, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(g); g.connect(dst); o.start(t); o.stop(t + 0.22); cleanup(o, [o, g]);
  }
  function snare(t, dst, clap, v) {
    if (clap) {
      for (var i = 0; i < 3; i++) mnz(t + i * 0.012, 0.03, 'bandpass', 1600, 0.3 * v, 1.2, dst);
      mnz(t + 0.036, 0.14, 'bandpass', 1500, 0.28 * v, 1, dst);
    } else {
      mnz(t, 0.15, 'highpass', 1500, 0.34 * v, 0.7, dst);
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(200, t); o.frequency.exponentialRampToValueAtTime(120, t + 0.08);
      g.gain.setValueAtTime(0.3 * v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      o.connect(g); g.connect(dst); o.start(t); o.stop(t + 0.12); cleanup(o, [o, g]);
    }
  }

  var FILL_S = '....x...x.x.xxxx';

  function schedStep(r, t0) {
    var s = r.song, sec = s.c[s.order[r.sec]], bar = sec.bars[r.bar], st = r.step, sd = r.sd;
    var t = t0 + ((st & 1) ? s.swing * sd : 0);
    var l = bar.lead[st];
    // One four-note call per section, reharmonised to its opening chord.
    // The short pulse grows into a sustained octave pair as the team rises.
    if (r.level != null && r.bar === 0) {
      var index = [0, 3, 6, 10].indexOf(st);
      if (index >= 0) {
        var u = r.level / 16, ch = bar.ch;
        var f = N(60 + ch.root + [0, ch.iv[2], 12, ch.iv[1]][index]);
        var dur = sd * (index === 3 ? 4.5 : 1.15 + 1.65 * u);
        mnote(f, dur, u < 0.35 ? 'pulse12' : u < 0.73 ? 'pulse25' : 'triangle', 0.155, t, r.lead, 0.55 + 0.3 * u);
        if (u > 0.35) mnote(f * 0.502, dur * 1.3, 'sine', 0.11 * u, t, r.lead, 0.85);
      }
    } else if (l > 0) {
      var n = 1; while (st + n < 16 && bar.lead[st + n] === -1) n++;
      mnote(N(l), n * sd * 0.94, s.leadWave, s.leadVol, t, r.lead, 0.55);
    }
    var b = bassAt(s.bassStyle, st, bar.ch);
    if (b) mnote(N(b[0]), b[1] * sd * 0.9, s.bassWave, s.bassVol || 0.42, t, r.gain, s.bassWave === 'triangle' ? 0.9 : 0.5);
    if (s.arp) {
      var a = arpAt(s.arp.style, st, bar.ch);
      if (a) mnote(N(a), sd * 0.8, 'pulse12', s.arp.vol, t, r.gain, 0.3);
    }
    var d = s.drums, lastBar = r.bar === sec.bars.length - 1 && sec.bars.length >= 4;
    if (d.k.charAt(st) === 'x') kick(t, r.gain);
    var sp = lastBar ? FILL_S : d.s;
    if (sp.charAt(st) === 'x') snare(t, r.gain, s.clap, 1);
    var h = d.h.charAt(st), hv = d.hv || 1;
    if (h === 'x') mnz(t, 0.035, 'highpass', 7500, 0.08 * hv, 0.7, r.gain);
    else if (h === 'o') mnz(t, 0.14, 'highpass', 7000, 0.07 * hv, 0.7, r.gain);
  }

  function tick() {
    if (!run || !ctx) return;
    try {
      var limit = ctx.currentTime + LOOK, r = run, s = r.song;
      // if the context was suspended for a long time, don't burst-schedule
      if (r.next < ctx.currentTime - 0.1) r.next = ctx.currentTime + 0.05;
      while (r.next < limit) {
        schedStep(r, r.next);
        r.next += r.sd;
        if (++r.step >= 16) {
          r.step = 0;
          if (++r.bar >= s.c[s.order[r.sec]].bars.length) { r.bar = 0; r.sec = (r.sec + 1) % s.order.length; }
        }
      }
    } catch (e) { /* ignore */ }
  }

  function fadeOutRun(r, sec) {
    if (!r) return;
    var t = ctx.currentTime;
    try {
      r.gain.gain.cancelScheduledValues(t);
      r.gain.gain.setValueAtTime(r.gain.gain.value, t);
      r.gain.gain.linearRampToValueAtTime(0, t + sec);
    } catch (e) { /* ignore */ }
    setTimeout(function () {
      try { r.lead.disconnect(); r.send.disconnect(); r.gain.disconnect(); } catch (e) { /* ignore */ }
    }, (sec + 1.3) * 1000);
  }

  var currentLevel = null;
  function playMusic(name, level) {
    if (level == null) level = null;
    if (!ctx) { currentLevel = level; currentSong = name; return; }
    if (currentSong === name && currentLevel === level && run) return;
    currentLevel = level;
    currentSong = name;
    var song = SONGS[name];
    fadeOutRun(run, 0.6); run = null;
    if (!musicOn || !song) { if (musicTimer) { clearInterval(musicTimer); musicTimer = null; } return; }
    compile(song);
    var t = ctx.currentTime, r = { song: song, level: level, sec: 0, bar: 0, step: 0, sd: 60 / song.tempo / 4, next: t + 0.08 };
    r.gain = ctx.createGain(); r.lead = ctx.createGain(); r.send = ctx.createGain();
    r.gain.gain.setValueAtTime(0.0001, t); r.gain.gain.linearRampToValueAtTime(1, t + 0.5);
    r.send.gain.value = level == null ? song.echo || 0.2 : 0.08 + 0.024 * level;
    r.lead.connect(r.gain); r.lead.connect(r.send); r.send.connect(mDelay); r.gain.connect(musicGain);
    mDelay.delayTime.setTargetAtTime(60 / song.tempo * 0.75, t, 0.05);
    run = r;
    if (!musicTimer) musicTimer = setInterval(tick, TICK);
    tick();
  }
  function stopMusic() {
    if (ctx && run) fadeOutRun(run, 0.35);
    run = null;
    if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
  }

  function setEnabled(v) { enabled = v; if (!v) engineStop(); }
  function setMusic(v) {
    musicOn = v;
    if (!v) stopMusic();
    else if (currentSong && !run) { var s = currentSong; currentSong = null; playMusic(s, currentLevel); }
  }

  // Spoken radio lines (ElevenLabs clips in art/voice/<name>-<lang>.mp3).
  // Plain <audio> so they work without the Web Audio graph; silent on error.
  var voiceEl = null, voiceLast = {};
  function voice(name) {
    if (!enabled || typeof Audio === 'undefined') return;
    var now = Date.now();
    if (voiceLast[name] && now - voiceLast[name] < 4000) return;
    voiceLast[name] = now;
    var lang = (RCM.I18N && RCM.I18N.lang === 'de') ? 'de' : 'en';
    try {
      if (voiceEl) voiceEl.pause();
      speaking = false; duck();
      voiceEl = new Audio('art/voice/' + name + '-' + lang + '.mp3');
      voiceEl.onplaying = function () { if (this === voiceEl) { speaking = true; duck(); } };
      voiceEl.onended = voiceEl.onerror = voiceEl.onpause = function () {
        if (this === voiceEl) { speaking = false; duck(); }
      };
      voiceEl.volume = 0.9;
      var p = voiceEl.play();
      if (p && p.catch) p.catch(function () { /* autoplay blocked or file missing */ });
    } catch (e) { /* ignore */ }
  }

  return {
    voice: voice, passBy: passBy, radioOpen: radioOpen,
    init: init, sfx: sfx, engineStart: engineStart, engineUpdate: engineUpdate, engineStop: engineStop,
    playMusic: playMusic, stopMusic: stopMusic, setEnabled: setEnabled, setMusic: setMusic,
    get ready() { return !!ctx; }
  };
})();
