// Offline cache: network first for app files so updates arrive, cache fallback offline.
var CACHE = 'rcm-v29';
var FILES = ['./', './index.html', './css/style.css', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/favicon-32.png',
  './js/util.js', './js/i18n.js', './js/data.js', './js/track.js', './js/sim.js', './js/game.js', './js/goals.js', './js/mgmt.js', './js/daily.js', './js/events.js', './js/sprites.js', './js/audio.js', './js/racelife.js',
  './js/raceview.js', './js/ui.js', './js/main.js',
  './art/title.jpg', './art/bg-grassroots.jpg', './art/bg-circuit.jpg', './art/bg-neon.jpg', './art/bg-space.jpg', './art/portraits.jpg', './art/race/cars.png', './art/race/cars-hd.png', './art/race/ground-hd.jpg', './art/race/props-hd.webp', './art/race/trackside-hd.webp', './art/race/cars-side-hd.webp', './art/race/cars-rear-hd.webp', './art/race/cars-front-hd.webp', './art/race/scenery-hd.webp', './art/race/sky-hd.jpg', './art/intro.mp4', './art/intro-poster.jpg', './art/voice/start-en.mp3', './art/voice/start-de.mp3', './art/voice/turbo-en.mp3', './art/voice/turbo-de.mp3', './art/voice/lastlap-en.mp3', './art/voice/lastlap-de.mp3', './art/voice/box-en.mp3', './art/voice/box-de.mp3', './art/voice/win-en.mp3', './art/voice/win-de.mp3',
  './art/ui/era-0.jpg', './art/ui/era-1.jpg', './art/ui/era-2.jpg', './art/ui/era-3.jpg', './art/ui/era-4.jpg', './art/ui/era-5.jpg', './art/ui/garage.jpg', './art/ui/icon-battery.png', './art/ui/icon-bolt.png', './art/ui/icon-calendar.png', './art/ui/icon-car.png', './art/ui/icon-flag.png', './art/ui/icon-gear.png', './art/ui/icon-hq.png', './art/ui/icon-money.png', './art/ui/icon-office.png', './art/ui/icon-season.png', './art/ui/icon-shield.png', './art/ui/icon-star.png', './art/ui/icon-team.png', './art/ui/icon-tyre.png', './art/ui/icon-upgrade.png', './art/ui/icon-warning.png', './art/ui/sponsor-auntie-pat-s-pies.jpg', './art/ui/sponsor-bolt-couriers.jpg', './art/ui/sponsor-bubble-gum-co.jpg', './art/ui/sponsor-fizz-pop-soda.jpg', './art/ui/sponsor-galactic-bank.jpg', './art/ui/sponsor-gripmaster-tyres.jpg', './art/ui/sponsor-hyperlube-oil.jpg', './art/ui/sponsor-krono-watches.jpg', './art/ui/sponsor-meteor-mints.jpg', './art/ui/sponsor-nebula-noodles.jpg', './art/ui/sponsor-paragon-petrol.jpg', './art/ui/sponsor-plasma-pop.jpg', './art/ui/sponsor-quantum-snacks.jpg', './art/ui/sponsor-sparkle-car-wash.jpg', './art/ui/sponsor-turbocola.jpg', './art/ui/sponsor-velocity-bank.jpg', './art/ui/trophy-0.png', './art/ui/trophy-1.png', './art/ui/trophy-2.png', './art/ui/trophy-3.png', './art/ui/trophy-4.png', './art/ui/portraits-hd.webp', './art/ui/portraits-f.webp', './art/ui/portraits-m.webp', './art/ui/title-hd.jpg'];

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
