// Procedural sound: UI blips, race effects, engine drone and chiptune music.
RCM.Audio = (function () {
  var ctx = null, master = null, sfxGain = null, musicGain = null;
  var enabled = true, musicOn = true;
  var engine = null;
  var musicTimer = null, musicStep = 0, nextNoteTime = 0, currentSong = null;

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.7; master.connect(ctx.destination);
    sfxGain = ctx.createGain(); sfxGain.gain.value = 0.5; sfxGain.connect(master);
    musicGain = ctx.createGain(); musicGain.gain.value = 0.16; musicGain.connect(master);
  }

  function tone(freq, dur, type, vol, when, slide) {
    if (!ctx || !enabled) return;
    var t = (when || ctx.currentTime);
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + dur);
    g.gain.setValueAtTime(vol || 0.3, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(sfxGain);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function noise(dur, vol, filterFreq, when) {
    if (!ctx || !enabled) return;
    var t = when || ctx.currentTime;
    var len = Math.floor(ctx.sampleRate * dur);
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = ctx.createBufferSource(); src.buffer = buf;
    var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filterFreq || 1200;
    var g = ctx.createGain(); g.gain.value = vol || 0.3;
    src.connect(f); f.connect(g); g.connect(sfxGain);
    src.start(t);
  }

  var SFX = {
    click: function () { tone(660, 0.05, 'square', 0.12); },
    back: function () { tone(440, 0.06, 'square', 0.12); },
    buy: function () { tone(880, 0.07, 'square', 0.18); tone(1320, 0.12, 'square', 0.18, ctx.currentTime + 0.07); },
    coin: function () { tone(988, 0.06, 'square', 0.15); tone(1319, 0.2, 'square', 0.15, ctx.currentTime + 0.06); },
    error: function () { tone(180, 0.18, 'sawtooth', 0.2); },
    light: function () { tone(440, 0.25, 'square', 0.22); },
    go: function () { tone(880, 0.6, 'square', 0.25); },
    pass: function () { tone(700, 0.08, 'triangle', 0.15, null, 1100); },
    lost: function () { tone(500, 0.12, 'triangle', 0.12, null, 300); },
    crash: function () { noise(0.6, 0.5, 900); tone(90, 0.4, 'sawtooth', 0.2, null, 40); },
    spin: function () { noise(0.35, 0.25, 2500); },
    pit: function () { tone(1200, 0.05, 'square', 0.1); tone(1200, 0.05, 'square', 0.1, ctx.currentTime + 0.1); noise(0.15, 0.15, 4000, ctx.currentTime + 0.2); },
    boost: function () { tone(200, 0.5, 'sawtooth', 0.15, null, 900); noise(0.4, 0.15, 3000); },
    flag: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0.16, 'square', 0.18, ctx.currentTime + i * 0.12); }); },
    win: function () { [523, 523, 523, 659, 784, 659, 784, 1047].forEach(function (f, i) { tone(f, i === 7 ? 0.5 : 0.13, 'square', 0.2, ctx.currentTime + i * 0.13); }); },
    promote: function () { [392, 523, 659, 784, 1047, 1319].forEach(function (f, i) { tone(f, 0.22, 'square', 0.2, ctx.currentTime + i * 0.1); tone(f / 2, 0.22, 'triangle', 0.2, ctx.currentTime + i * 0.1); }); },
    radio: function () { noise(0.08, 0.12, 3000); tone(1500, 0.04, 'square', 0.06, ctx.currentTime + 0.08); }
  };

  function sfx(name) {
    if (!ctx || !enabled || !SFX[name]) return;
    try { SFX[name](); } catch (e) { /* ignore */ }
  }

  // Engine drone: two detuned oscillators through a lowpass filter.
  function engineStart(kind) {
    if (!ctx || !enabled) return;
    engineStop();
    var o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    var future = kind === 'future', electric = kind === 'electric', soap = kind === 'soap';
    o1.type = future ? 'sine' : electric ? 'triangle' : 'sawtooth';
    o2.type = future ? 'triangle' : 'square';
    f.type = 'lowpass'; f.frequency.value = future ? 1800 : 700;
    g.gain.value = 0;
    o1.connect(f); o2.connect(f); f.connect(g); g.connect(sfxGain);
    o1.start(); o2.start();
    engine = { o1: o1, o2: o2, f: f, g: g, kind: kind, soap: soap };
  }
  function engineUpdate(speedRatio, active) {
    if (!engine || !ctx) return;
    var t = ctx.currentTime;
    var base = engine.kind === 'bike' ? 140 : engine.kind === 'future' ? 120 : engine.kind === 'electric' ? 300 : 70;
    var range = engine.kind === 'electric' ? 900 : engine.kind === 'future' ? 500 : 260;
    var fr = base + range * Math.max(0, Math.min(1.3, speedRatio));
    engine.o1.frequency.setTargetAtTime(fr, t, 0.05);
    engine.o2.frequency.setTargetAtTime(fr * (engine.kind === 'future' ? 1.5 : 0.5) + 3, t, 0.05);
    var vol = engine.soap ? 0 : active ? 0.06 + 0.05 * Math.min(1, speedRatio) : 0;
    engine.g.gain.setTargetAtTime(vol, t, 0.1);
  }
  function engineStop() {
    if (!engine) return;
    try { engine.o1.stop(); engine.o2.stop(); engine.g.disconnect(); } catch (e) { /* ignore */ }
    engine = null;
  }

  // ---- chiptune music ----
  var N = function (n) { return n ? 440 * Math.pow(2, (n - 69) / 12) : 0; };
  var SONGS = {
    menu: {
      tempo: 132,
      lead: [72, 0, 76, 79, 0, 76, 74, 72, 74, 0, 77, 81, 0, 79, 77, 74, 76, 0, 79, 84, 0, 83, 81, 79, 77, 76, 74, 72, 74, 76, 72, 0],
      bass: [48, 48, 55, 55, 50, 50, 57, 57, 52, 52, 59, 59, 53, 53, 55, 55]
    },
    garage: {
      tempo: 110,
      lead: [69, 0, 72, 0, 76, 0, 74, 72, 71, 0, 74, 0, 77, 0, 76, 74, 72, 0, 76, 0, 79, 0, 77, 76, 74, 72, 71, 69, 71, 0, 0, 0],
      bass: [45, 45, 52, 52, 47, 47, 55, 55, 48, 48, 52, 52, 50, 50, 52, 52]
    },
    victory: {
      tempo: 150,
      lead: [72, 76, 79, 84, 0, 79, 84, 0, 74, 77, 81, 86, 0, 81, 86, 0, 76, 79, 84, 88, 0, 84, 88, 0, 86, 0, 84, 0, 88, 0, 0, 0],
      bass: [48, 48, 48, 48, 50, 50, 50, 50, 52, 52, 52, 52, 55, 55, 48, 48]
    }
  };

  function playMusic(name) {
    if (!ctx) return;
    if (currentSong === name && musicTimer) return;
    stopMusic();
    if (!musicOn) { currentSong = name; return; }
    currentSong = name;
    var song = SONGS[name];
    if (!song) return;
    musicStep = 0; nextNoteTime = ctx.currentTime + 0.1;
    musicTimer = setInterval(function () {
      var stepDur = 60 / song.tempo / 2;
      while (nextNoteTime < ctx.currentTime + 0.25) {
        var li = musicStep % song.lead.length;
        var n = song.lead[li];
        if (n) note(N(n), stepDur * 0.9, 'square', 0.25, nextNoteTime);
        if (musicStep % 2 === 0) {
          var b = song.bass[(musicStep / 2) % song.bass.length];
          note(N(b), stepDur * 1.8, 'triangle', 0.5, nextNoteTime);
        }
        if (musicStep % 4 === 2) hat(nextNoteTime);
        nextNoteTime += stepDur;
        musicStep++;
      }
    }, 80);
  }
  function note(freq, dur, type, vol, t) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(musicGain); o.start(t); o.stop(t + dur + 0.02);
  }
  function hat(t) {
    var len = Math.floor(ctx.sampleRate * 0.03);
    var buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var s = ctx.createBufferSource(); s.buffer = buf;
    var f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 6000;
    var g = ctx.createGain(); g.gain.value = 0.15;
    s.connect(f); f.connect(g); g.connect(musicGain); s.start(t);
  }
  function stopMusic() { if (musicTimer) clearInterval(musicTimer); musicTimer = null; }

  function setEnabled(v) { enabled = v; if (!v) engineStop(); }
  function setMusic(v) {
    musicOn = v;
    if (!v) stopMusic(); else if (currentSong) { var s = currentSong; currentSong = null; playMusic(s); }
  }

  return {
    init: init, sfx: sfx, engineStart: engineStart, engineUpdate: engineUpdate, engineStop: engineStop,
    playMusic: playMusic, stopMusic: stopMusic, setEnabled: setEnabled, setMusic: setMusic,
    get ready() { return !!ctx; }
  };
})();
