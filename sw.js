// Offline cache: network first for app files so updates arrive, cache fallback offline.
var CACHE = 'rcm-v8';
var FILES = ['./', './index.html', './css/style.css', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png',
  './js/util.js', './js/i18n.js', './js/data.js', './js/track.js', './js/sim.js', './js/game.js', './js/sprites.js', './js/audio.js',
  './js/raceview.js', './js/ui.js', './js/main.js',
  './art/title.jpg', './art/bg-grassroots.jpg', './art/bg-circuit.jpg', './art/bg-neon.jpg', './art/bg-space.jpg', './art/portraits.jpg', './art/race/cars.png', './art/race/ground.png', './art/race/props.png', './art/intro.mp4', './art/intro-poster.jpg', './art/voice/start-en.mp3', './art/voice/start-de.mp3', './art/voice/turbo-en.mp3', './art/voice/turbo-de.mp3', './art/voice/lastlap-en.mp3', './art/voice/lastlap-de.mp3', './art/voice/box-en.mp3', './art/voice/box-de.mp3', './art/voice/win-en.mp3', './art/voice/win-de.mp3'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(function (res) {
    var copy = res.clone();
    caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
    return res;
  }).catch(function () { return caches.match(e.request); }));
});
