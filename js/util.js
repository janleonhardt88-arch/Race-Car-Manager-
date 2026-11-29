// Shared helpers. Everything lives on the global RCM namespace so the game
// works as plain <script> files (no bundler) and can also be loaded in node.
var RCM = (typeof RCM !== 'undefined') ? RCM : {};
if (typeof window !== 'undefined') window.RCM = RCM;
if (typeof globalThis !== 'undefined') globalThis.RCM = RCM;

RCM.U = (function () {
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // A small RNG object with convenience methods.
  function rng(seed) {
    var r = mulberry32(seed == null ? (Math.random() * 1e9) | 0 : seed);
    return {
      next: r,
      range: function (a, b) { return a + (b - a) * r(); },
      int: function (a, b) { return Math.floor(a + (b - a + 1) * r()); },
      pick: function (arr) { return arr[Math.floor(r() * arr.length)]; },
      chance: function (p) { return r() < p; },
      gauss: function () { return (r() + r() + r() + r() - 2) / 2; },
      shuffle: function (arr) {
        for (var i = arr.length - 1; i > 0; i--) {
          var j = Math.floor(r() * (i + 1));
          var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
        }
        return arr;
      }
    };
  }

  var global = rng();

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }

  function money(n) {
    var neg = n < 0; n = Math.abs(n);
    var s;
    if (n >= 1e9) s = (n / 1e9).toFixed(2) + 'B';
    else if (n >= 1e6) s = (n / 1e6).toFixed(n >= 1e7 ? 1 : 2) + 'M';
    else if (n >= 1e4) s = (n / 1e3).toFixed(n >= 1e5 ? 0 : 1) + 'K';
    else s = Math.round(n).toLocaleString('en-US');
    return (neg ? '-$' : '$') + s;
  }

  function time(sec) {
    if (!isFinite(sec)) return '--:--.---';
    var m = Math.floor(sec / 60);
    var s = sec - m * 60;
    return m + ':' + (s < 10 ? '0' : '') + s.toFixed(3);
  }

  function gap(sec) { sec = Math.max(0, sec); return '+' + sec.toFixed(sec < 10 ? 3 : 1); }

  function ordinal(n) {
    var s = ['th', 'st', 'nd', 'rd'], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }

  function hashStr(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function uid() { return Math.random().toString(36).slice(2, 10); }

  // HSL -> hex for procedural colours.
  function hsl(h, s, l) {
    s /= 100; l /= 100;
    var k = function (n) { return (n + h / 30) % 12; };
    var a = s * Math.min(l, 1 - l);
    var f = function (n) { return l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))); };
    var hex = function (x) { var v = Math.round(x * 255).toString(16); return v.length < 2 ? '0' + v : v; };
    return '#' + hex(f(0)) + hex(f(8)) + hex(f(4));
  }

  function shade(hex, amt) {
    var n = parseInt(hex.slice(1), 16);
    var r = clamp(((n >> 16) & 255) + amt, 0, 255);
    var g = clamp(((n >> 8) & 255) + amt, 0, 255);
    var b = clamp((n & 255) + amt, 0, 255);
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  function deepCopy(o) { return JSON.parse(JSON.stringify(o)); }

  return {
    rng: rng, R: global, clamp: clamp, lerp: lerp, money: money, time: time, gap: gap,
    ordinal: ordinal, hashStr: hashStr, uid: uid, hsl: hsl, shade: shade, deepCopy: deepCopy
  };
})();
