// All menu screens. Uses event delegation: elements with data-act="name"
// call ACTIONS[name](element) when clicked. All text goes through T() so the
// game can switch between English and German.
RCM.UI = (function () {
  const G = RCM.Game, D = RCM.D, U = RCM.U, A = RCM.Audio, SP = RCM.Sprites, I = RCM.I18N;
  const T = RCM.t;
  let root, topbar, screenEl, tabsEl, modalEl, toastEl;
  let current = 'title';
  let weekend = null;   // race weekend session data
  let openStaff = null;

  const TIPS = [
    'Welcome, boss! You run a tiny soapbox team with two kids from the neighbourhood. Tap <b>RACE WEEKEND</b> to start your first race.',
    'Prize money and sponsors pay the bills. Visit the <b>OFFICE</b> tab and sign a sponsor deal.',
    'In the <b>CAR</b> tab you can upgrade parts. The size of your Workshop limits how far you can go.',
    'In the <b>TEAM</b> tab you can hire better drivers and staff. Young drivers with high potential get better every race.',
    'Finish in the <b>top 3 of the team championship</b> to get an invitation to the next class. There are 17 classes, from soapbox to space!',
    'During races, use <b>PUSH</b> to attack, <b>SAVE</b> to protect tyres and battery, and <b>PIT</b> to change tyres when it rains.'
  ];

  const TABS = [['hq', 'HQ'], ['team', 'TEAM'], ['car', 'CAR'], ['office', 'OFFICE'], ['season', 'SEASON']];

  // ---------- helpers ----------
  const S = () => G.state;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = U.money;
  const ord = (n) => I.ordinal(n);
  const plural = (n, one, many) => T(n === 1 ? one : many, n);

  function toast(msg, bad) {
    toastEl.textContent = msg;
    toastEl.className = 'toast show' + (bad ? ' bad' : '');
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(() => { toastEl.className = 'toast'; }, 2200);
  }

  function result(err, okMsg) {
    if (err) { A.sfx('error'); toast(err, true); return false; }
    A.sfx('buy'); if (okMsg) toast(T(okMsg));
    render();
    return true;
  }

  function modal(html, cls) {
    modalEl.innerHTML = '<div class="modal-box ' + (cls || '') + '">' + html + '</div>';
    modalEl.classList.add('open');
    postRender(modalEl);
  }

  // In-page confirmation (browser confirm() is unavailable in some app views).
  let pendingAsk = null;
  function ask(text, yesLabel, onYes, onNo) {
    pendingAsk = { yes: onYes, no: onNo };
    modal(`<h2>${T('ARE YOU SURE?')}</h2><p class="center">${text}</p>
      <div class="btn-row"><button class="btn alt" data-act="askNo">${T('CANCEL')}</button><button class="btn" data-act="askYes">${T(yesLabel)}</button></div>`, 'ask');
  }

  function showEvent() {
    const v = RCM.Events.view();
    if (!v) return;
    A.sfx('radio');
    modal(`<h2>${esc(v.title)}</h2><p class="center">${esc(v.text)}</p>
      ${v.choices.map((c, i) => c.hidden ? '' : `<button class="btn ${i ? 'alt' : ''} ${c.disabled ? 'disabled' : ''}" data-act="evChoice" data-i="${i}">${esc(c.label)}${c.hint ? `<span class="ev-hint">${c.hint}</span>` : ''}</button>`).join('')}`, 'event');
  }

  function closeModal() { modalEl.classList.remove('open'); modalEl.innerHTML = ''; }

  function stars(v, max) {
    let s = '';
    for (let i = 0; i < max; i++) s += '<i class="star' + (i < v ? ' on' : '') + '"></i>';
    return '<span class="stars">' + s + '</span>';
  }

  function statBar(label, v, tier) {
    const pct = U.clamp(v, 0, 100);
    const col = v >= tier + 8 ? '#3fbf6a' : v >= tier - 4 ? '#f2c94c' : '#e8443a';
    return `<div class="stat"><span class="sl">${T(label)}</span><span class="st"><span style="width:${pct}%;background:${col}"></span><span class="tier" style="left:${U.clamp(tier, 0, 100)}%"></span></span><span class="sv">${Math.round(v)}</span></div>`;
  }

  function spriteTag(type, c1, c2, scale, extraCls) {
    return `<canvas class="spr ${extraCls || ''}" data-sprite="${type}|${c1}|${c2}|${scale || 3}"></canvas>`;
  }

  function mapTag(ci, ti, size, color) {
    return `<canvas class="mapc" data-map="${ci}|${ti}|${size}|${color || '#fff'}" width="${size}" height="${size}"></canvas>`;
  }

  // Draw a vehicle into a canvas: the painted HD art when it is loaded (sharp on
  // retina screens), else the small pixel sprite scaled up.
  function drawCar(cv, type, c1, c2, helmet, scale) {
    const hd = SP.vehicleSpriteHD && SP.vehicleSpriteHD(type, c1, c2, helmet || '#ffffff');
    const g = cv.getContext('2d');
    if (hd) {
      const w = Math.round(24 * scale), h = Math.round(w * hd.height / hd.width);
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      cv.style.width = w + 'px'; cv.style.height = h + 'px';
      cv.classList.add('hd');
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      g.drawImage(hd, 0, 0, cv.width, cv.height);
      return true;
    }
    const spr = SP.vehicleSprite(type, c1, c2, helmet || '#ffffff', 1);
    cv.width = spr.width * scale; cv.height = spr.height * scale;
    cv.style.width = ''; cv.style.height = ''; cv.classList.remove('hd');
    g.imageSmoothingEnabled = false;
    g.drawImage(spr, 0, 0, cv.width, cv.height);
    return false;
  }

  function postRender(scope) {
    paintChapters(scope || root);
    if (typeof drawLivery === 'function' && (scope || root).querySelector && (scope || root).querySelector('#lvBig')) drawLivery();
    (scope || root).querySelectorAll('canvas[data-sprite]').forEach((cv) => {
      const [type, c1, c2, sc] = cv.dataset.sprite.split('|');
      drawCar(cv, type, c1, c2, '#ffffff', +sc);
    });
    (scope || root).querySelectorAll('canvas[data-map]').forEach((cv) => {
      const [ci, ti, size, color] = cv.dataset.map.split('|');
      const tr = RCM.Track.get(+ci, +ti);
      const m = SP.miniMap(tr, +size, color);
      cv.getContext('2d').drawImage(m.canvas, 0, 0);
    });
  }

  // Two-pixel ink and an upper-left highlight, like the painted menu icons.
  function weatherGlyph(kind) {
    const sun = '<circle cx="9" cy="9" r="6" fill="#ffcd55"/><path d="M5 9Q5 5 9 5" stroke="#fff6b8" fill="none"/>';
    const cloud = '<path fill="#cee7fa" d="M6 17a4 4 0 0 1-1-8 7 7 0 0 1 13 0 4 4 0 0 1 0 8Z"/><path d="M8 9q2-5 7-2" stroke="white" fill="none"/>';
    const drops = '<path d="M8 19l-1 3m7-3-1 3m7-3-1 3" stroke="#64d6ff"/>';
    return `<svg class="inline-art" aria-hidden="true" viewBox="0 0 24 24" stroke="#101c33" stroke-width="2" stroke-linecap="round">${kind === 'night'
      ? '<path fill="#ffe696" d="M14 2A10 10 0 1 0 22 16Q10 17 14 2Z"/>'
      : kind === 'sun' ? '<g transform="translate(1 1) scale(1.2)">' + sun + '</g>'
      : (kind === 'wet' ? '' : sun) + cloud + (kind === 'cloud' ? '' : drops)}</svg>`;
  }
  function weatherIcon(ch) {
    if (ch == null || ch === 0) return weatherGlyph('sun');
    if (ch < 40) return weatherGlyph('cloud');
    if (ch < 75) return weatherGlyph('rain');
    return weatherGlyph('wet');
  }

  function driverFace(m) { return m >= 75 ? '&#128512;' : m >= 50 ? '&#128578;' : m >= 30 ? '&#128528;' : '&#128544;'; }

  // ---------- frame ----------
  function renderTabs() {
    tabsEl.innerHTML = TABS.map(([id, label]) =>
      `<button data-act="tab" data-tab="${id}" class="${current === id ? 'on' : ''}"><span class="ti">${icon(id)}</span>${T(label)}</button>`).join('');
  }

  function renderTop() {
    const s = S();
    if (!s || ['title', 'newgame', 'legacy', 'hall', 'race', 'daily', 'dailyres'].includes(current)) { topbar.style.display = 'none'; tabsEl.style.display = 'none'; return; }
    topbar.style.display = '';
    tabsEl.style.display = ['prerace', 'quali', 'strategy', 'results'].includes(current) ? 'none' : '';
    const c = G.cls();
    topbar.innerHTML = `
      <div class="tb-team"><span class="dot" style="background:${s.team.c1};border-color:${s.team.c2}"></span><span>${esc(s.team.name)}</span></div>
      <div class="tb-class">${c.short} &middot; ${s.year}</div>
      <div class="tb-money ${s.money < 0 ? 'neg' : ''}" data-act="tab" data-tab="office">${money(s.money)}</div>
      <button class="tb-menu" data-act="menu">&#9776;</button>`;
    renderTabs();
  }

  function show(name) {
    current = name;
    render();
    screenEl.scrollTop = 0;
  }

  function render() {
    if (current !== 'race') {
      const ci = ['daily','dailyres'].includes(current) ? DC.today().sc.classIdx :
        current === 'newgame' || !S() ? 0 : S().classIdx;
      document.documentElement.dataset.era = eraOf(ci);
    }
    renderTop();
    const fn = SCREENS[current];
    if (!fn) return;
    if (current === 'race') return; // race screen manages itself
    screenEl.className = 'screen screen-' + current;
    screenEl.innerHTML = fn();
    postRender(screenEl);
    if (current === 'title') titleAnim();
    drainAch();
  }

  // Banner for special events (no points, bigger prizes, trophies).
  function specialIcon(sp) {
    if (sp.id === 'rain' || sp.id === 'night') return weatherGlyph(sp.id === 'rain' ? 'wet' : 'night');
    const art = { reverse: 'car', endurance: 'tyre', elimination: 'warning', allstar: 'star' };
    return icon(art[sp.id] || 'flag', 'inline-art');
  }

  function specialBanner(ev) {
    const sp = G.specialOf(ev);
    if (!sp) return '';
    return `<div class="special-banner"><span class="sp-ico">${specialIcon(sp)}</span><div><b>${T('SPECIAL EVENT')}: ${T(sp.name)}</b>
      <div class="xs">${T(sp.desc)} ${T('No championship points · prize money x{0} · trophy for the podium.', sp.prize)}</div></div></div>`;
  }

  function ruleTags(c) {
    const r = c.rules, t = [];
    if (r.tires) t.push('Tyre wear');
    if (r.pits) t.push(r.shield ? 'Recharge lane' : 'Pit stops');
    if (r.weather) t.push('Weather');
    if (r.night) t.push('Night');
    if (r.energy === 'battery') t.push('Battery');
    if (r.energy === 'boost') t.push('Boost');
    if (r.shield) t.push('Shields');
    if (r.gravel) t.push('Gravel');
    if (r.bike) t.push('Bikes');
    if (r.flares) t.push('Solar flares');
    if (c.contact) t.push('Contact');
    return t.map((x) => T(x)).join(' &middot; ') || T('Pure racing');
  }

  // ---------- screens ----------
  const SCREENS = {};

  // The two flanking landmarks, time of day and tarmac belong to the
  // class, independent of the current calendar or the player's livery.
  const SCENES = [
    ['suburb',0,'house','tree'], ['kartpark',0,'tent','tyres'], ['coast',0,'stand','palm'],
    ['coast',0,'palm','rocks'], ['forest',0,'pine','stand'], ['city',0,'office','lamp'],
    ['desert',0,'cactus','rocks'], ['city',1,'lamp','skyscraper'], ['coast',1,'palm','pits'],
    ['forest',0,'stand','pine'], ['night',1,'pits','lamp'], ['desert',1,'stand','office'],
    ['neon',1,'neoncyan','skyscraper'], ['neon',1,'neonpink','holo'], ['space',2,'radar','beacon'],
    ['space',2,'station','asteroid'], ['space',2,'moon','portal']
  ];
  function chapter(ci, team = LV(), wide = false) {
    return `<div class="era-banner${wide ? ' wide' : ''}"><canvas aria-hidden="true" width="720" height="240" data-chapter="${ci}|${esc(team.c1)}|${esc(team.c2)}"></canvas></div>`;
  }
  function paintChapters(scope) {
    scope.querySelectorAll('canvas[data-chapter]').forEach((cv) => {
      const [ci, a, b] = cv.dataset.chapter.split('|');
      const [theme, sky, left, right] = SCENES[ci], ground = SP.THEMES[theme];
      const type = D.CLASSES[ci].vehicle, g = cv.getContext('2d');
      const skies = SP.skyStrips(theme), car = SP.carViews(type, a, b, '#ffffff');
      g.fillStyle = ground.sky[0]; g.fillRect(0, 0, 720, 240);
      if (skies) {
        const strip = skies[sky], w = strip.height * 4;
        const x = (strip.width - w) * ((+ci * 7) % 17) / 17;
        g.drawImage(strip, x, 0, w, strip.height, 0, 0, 720, 180);
      }
      g.fillStyle = sky ? '#221e40' : ground.ground2; g.fillRect(0, 178, 720, 62);
      [left, right].forEach((name, i) => {
        const im = SP.uprightImg(name);
        if (!im) return;
        const h = Math.min(i ? 121 : 160, 245 * im.height / im.width), w = h * im.width / im.height;
        g.globalAlpha = sky ? 0.62 : 0.84;
        g.drawImage(im, (i ? 630 : 88) - w / 2, (name === 'moon' || name === 'asteroid' ? 164 : 181) - h, w, h);
        g.globalAlpha = 1;
      });
      g.fillStyle = sky ? '#19182f' : +ci === 6 ? '#985f40' : ground.road;
      g.fillRect(0, 188, 720, 52);
      for (let x = 0; x < 720; x += 60) {
        g.fillStyle = ground.kerb[x % 120 ? 1 : 0]; g.fillRect(x, 185, 60, 6);
      }
      g.fillStyle = '#ffffff6b'; g.fillRect(0, 232, 720, 3);
      const sprite = car ? car.side : SP.vehicleSpriteHD(type, a, b, '#ffffff') || SP.raceSprite(type, a, b, '#ffffff');
      const k = Math.min(390 / sprite.width, 167 / sprite.height);
      const w = k * sprite.width, h = k * sprite.height;
      g.fillStyle = '#0a0c20aa'; g.beginPath(); g.ellipse(350, 217, w * 0.55, 9, 0, 0, 2 * Math.PI); g.fill();
      g.drawImage(sprite, 360 - w / 2, (+ci >= 13 ? 195 : 218) - h, w, h);
    });
  }

  // Painted HD menu art (prepared by tools/prep-ui-art.py). Every path is a full
  // literal so the single-file build can inline them.
  const UI_ART = {
    garage: 'art/ui/garage.jpg',
    icon: {
      hq: 'art/ui/icon-hq.png', team: 'art/ui/icon-team.png', car: 'art/ui/icon-car.png', office: 'art/ui/icon-office.png', season: 'art/ui/icon-season.png',
      money: 'art/ui/icon-money.png', upgrade: 'art/ui/icon-upgrade.png', gear: 'art/ui/icon-gear.png', warning: 'art/ui/icon-warning.png',
      tyre: 'art/ui/icon-tyre.png', battery: 'art/ui/icon-battery.png', shield: 'art/ui/icon-shield.png', bolt: 'art/ui/icon-bolt.png',
      flag: 'art/ui/icon-flag.png', star: 'art/ui/icon-star.png', calendar: 'art/ui/icon-calendar.png'
    },
    // bronze, silver, gold, grand, cosmic
    trophy: ['art/ui/trophy-0.png', 'art/ui/trophy-1.png', 'art/ui/trophy-2.png', 'art/ui/trophy-3.png', 'art/ui/trophy-4.png'],
    sponsor: {
      "Auntie Pat's Pies": 'art/ui/sponsor-auntie-pat-s-pies.jpg', 'Fizz Pop Soda': 'art/ui/sponsor-fizz-pop-soda.jpg',
      'Sparkle Car Wash': 'art/ui/sponsor-sparkle-car-wash.jpg', 'Bubble Gum Co.': 'art/ui/sponsor-bubble-gum-co.jpg',
      'TurboCola': 'art/ui/sponsor-turbocola.jpg', 'Gripmaster Tyres': 'art/ui/sponsor-gripmaster-tyres.jpg',
      'Velocity Bank': 'art/ui/sponsor-velocity-bank.jpg', 'Hyperlube Oil': 'art/ui/sponsor-hyperlube-oil.jpg',
      'Krono Watches': 'art/ui/sponsor-krono-watches.jpg', 'Bolt Couriers': 'art/ui/sponsor-bolt-couriers.jpg',
      'Paragon Petrol': 'art/ui/sponsor-paragon-petrol.jpg', 'Nebula Noodles': 'art/ui/sponsor-nebula-noodles.jpg',
      'Quantum Snacks': 'art/ui/sponsor-quantum-snacks.jpg', 'Galactic Bank': 'art/ui/sponsor-galactic-bank.jpg',
      'Plasma Pop': 'art/ui/sponsor-plasma-pop.jpg', 'Meteor Mints': 'art/ui/sponsor-meteor-mints.jpg'
    }
  };
  function eraOf(ci) { return ci <= 0 ? 0 : ci <= 2 ? 1 : ci <= 7 ? 2 : ci <= 11 ? 3 : ci <= 14 ? 4 : 5; }
  function icon(name, cls) { return UI_ART.icon[name] ? `<img class="ico ${cls || ''}" src="${UI_ART.icon[name]}" alt="" draggable="false">` : ''; }
  // trophy for a season result: 3rd bronze, 2nd silver, title gold (grand in the top tier, cosmic in the Ultimate League)
  function trophyFor(pos, ci) {
    if (pos === 1) return ci >= D.CLASSES.length - 1 ? 4 : ci >= 9 ? 3 : 2;
    return pos === 2 ? 1 : pos === 3 ? 0 : -1;
  }
  function trophyImg(k, cls) { return k >= 0 ? `<img class="trophy ${cls || ''}" src="${UI_ART.trophy[k]}" alt="" draggable="false">` : ''; }
  // Painted portrait sheets (tools/prep-portraits.py): 4x4 cells each, index = row*4 + col.
  //  h = the original mixed sheet, f = 16 female faces, m = 16 male faces.
  //  f and m: row 0 kids, row 1 teens, row 2 adults, row 3 older staff.
  //  h: 0-3 kids, 4-7 teens, 8-11 adults, 12-13 older men, 14 sci-fi pilot, 15 older woman.
  // If any sheet fails to load, the old pixel strip (art/portraits.jpg) is drawn instead.
  const SHEET_URL = { h: 'art/ui/portraits-hd.webp', f: 'art/ui/portraits-f.webp', m: 'art/ui/portraits-m.webp' };
  // gender -> age band -> [sheet, index] list (band 0 kids, 1 teens, 2 adults, 3 older)
  const FACES = { f: [[], [], [], []], m: [[], [], [], []] };
  [['f', 'f'], ['m', 'm']].forEach(([sh, g]) => { for (let i = 0; i < 16; i++) FACES[g][i >> 2].push([sh, i]); });
  // tags of the original mixed sheet
  [[0, 'f', 0], [1, 'm', 0], [2, 'f', 0], [3, 'm', 0], [4, 'f', 1], [5, 'm', 1], [6, 'f', 1], [7, 'm', 1], [8, 'm', 2], [9, 'f', 2], [10, 'm', 2], [11, 'f', 2],
    [12, 'm', 3], [13, 'm', 3], [15, 'f', 3]].forEach(([i, g, band]) => FACES[g][band].push(['h', i]));
  const SCIFI = ['h', 14];
  let paintedOK = true;
  (function () {
    Object.keys(SHEET_URL).forEach((k) => {
      const im = new Image();
      im.onerror = () => { const was = paintedOK; paintedOK = false; if (was && screenEl && current && current !== 'race') render(); };
      im.src = SHEET_URL[k];
    });
  })();
  // Pixel strip: 0 kid, 1 old mechanic, 2 engineer, 3 young woman, 4 helmeted driver, 5 sci-fi helmet, 6-15 adults (7/11/15 old).
  function pixelPool(age, staff) {
    let pool;
    if (staff || age == null) pool = [1, 2, 7, 8, 9, 10, 11, 12, 13, 14, 15];
    else if (age < 15) pool = [0, 4];
    else if (age < 18) pool = [0, 4, 3, 12, 13, 6];
    else if (age < 30) pool = [3, 4, 6, 9, 12, 13];
    else if (age < 45) pool = [6, 8, 9, 10, 12, 13, 14];
    else pool = [1, 7, 11, 14, 15];
    if (age != null && age >= 18 && age < 45 && G.state && G.state.classIdx >= 12) pool = pool.concat([5]);
    return pool;
  }
  function faceHash(key) {
    let h = 2166136261; key = String(key);
    for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  const ageBand = (age) => age == null ? 3 : age < 14 ? 0 : age < 18 ? 1 : age < 45 ? 2 : 3;
  // Gender of a first name: 'f', 'm' or 'n' (neutral / unknown).
  function genderOf(first) {
    const g = D.FIRST_GENDER && D.FIRST_GENDER[String(first || '').split(' ')[0]];
    return g || 'n';
  }
  // Candidate faces [sheet, index] for a person. Neutral names may use either gender's faces.
  function facePool(first, age, h) {
    const gd = genderOf(first), band = ageBand(age);
    const g = gd === 'n' ? ((h >>> 9) & 1 ? 'f' : 'm') : gd;
    let pool = FACES[g][band];
    // the sci-fi pilot: adult drivers only, top classes
    if (age != null && band === 2 && G.state && G.state.classIdx >= 13) pool = pool.concat([SCIFI]);
    return pool;
  }
  // Deterministic per person (no saved state): gender from the first name, age band from the age, face from the id hash.
  function faceFor(key, age, first) {
    const h = faceHash(key), pool = facePool(first, age, h);
    return { pool, start: h % pool.length, face: pool[h % pool.length] };
  }
  // Drivers of the player's own team never share a face when avoidable.
  function portrait(key, size, age, staff, first) {
    const sz = size || 48;
    if (!paintedOK) {
      const pool = pixelPool(age, staff), idx = pool[faceHash(key) % pool.length];
      return `<span class="portrait" style="--ps:${sz}px;background-image:url(art/portraits.jpg);background-position:${-idx * sz}px 0"></span>`;
    }
    const f = faceFor(key, staff ? null : age, first);
    let face = f.face;
    const own = G.state && G.state.drivers;
    if (!staff && own && own[1] && own[0] && String(own[1].id || own[1].first + own[1].last) === String(key)) {
      const f0 = faceFor(own[0].id || own[0].first + own[0].last, own[0].age, own[0].first).face;
      for (let i = 0; i < f.pool.length && face[0] === f0[0] && face[1] === f0[1]; i++) face = f.pool[(f.start + 1 + i) % f.pool.length];
    }
    const idx = face[1];
    return `<span class="portrait hd" style="--ps:${sz}px;background-image:url(${SHEET_URL[face[0]]});background-position:${-(idx % 4) * sz}px ${-Math.floor(idx / 4) * sz}px"></span>`;
  }

  // ---------- daily challenge card (title screen and HQ) ----------
  const hms = (sec) => { const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), x = sec % 60; return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m + ':' + (x < 10 ? '0' : '') + x; };
  const DC = RCM.Daily;
  const medalTag = (tier) => `${trophyImg(tier - 1, 'inline-art')} ${DC.medalName(tier)}`;
  function dcCard(compact) {
    const d = DC.today(), sc = d.sc, st = d.st;
    const status = st.ok ? `<b class="pos">${medalTag(st.tier)}</b>` : st.tries ? `<span class="neg">${plural(st.tries, 'Missed ({0} try)', 'Missed ({0} tries)')}</span>` : `<b class="dc-open">${T('OPEN')}</b>`;
    return `<div class="card dc-card ${st.ok ? 'done' : ''} ${compact ? 'compact' : ''}" role="button" data-act="dailyOpen" data-key="${d.key}">
      <div class="card-head"><h3>${icon('calendar', 'inline-art')} ${T('DAILY CHALLENGE')}</h3><span class="dc-status">${status}</span></div>
      <div class="dc-goal">${esc(DC.goalText(sc))}</div>
      <div class="dc-meta"><span>${icon('bolt', 'inline-art')} ${T('Streak: {0}', st.streak)}</span><span>${trophyImg(2, 'inline-art')} ${st.medalCount}</span><span class="dc-count">${T('Next in {0}', hms(DC.secondsToNext()))}</span></div>
      ${S() && st.canClaim ? `<button class="btn small go" data-act="dailyClaim">${T('CLAIM REWARD')}</button>` : ''}
    </div>`;
  }
  function dcTick() {
    const els = document.querySelectorAll('.dc-count');
    if (!els.length) return;
    const card = document.querySelector('.dc-card');
    if (card && card.dataset.key !== DC.dateKey() && (current === 'title' || current === 'hq')) { render(); return; }
    els.forEach((el) => { el.textContent = T('Next in {0}', hms(DC.secondsToNext())); });
  }

  // ---------- difficulty ----------
  const diffName = (id) => { const n = T(id.toUpperCase()); return n.charAt(0) + n.slice(1).toLowerCase(); };
  const pct = (v) => { const n = Math.round((v - 1) * 100); return (n > 0 ? '+' : n < 0 ? '-' : '') + Math.abs(n) + ' %'; };
  const sgn = (n) => (n > 0 ? '+' : n < 0 ? '-' : '') + Math.abs(n);
  const DIFF_SUM = { easy: 'Weaker rivals, more prize money, quicker driver growth and fewer mistakes. Fewer legacy points.', normal: 'The game as it was designed. All values at 100 %.', hard: 'Stronger rivals who improve faster, less prize money, slower driver growth and more mistakes. More legacy points.' };
  function diffRows(row) {
    const r = (k, v) => `<div class="fin"><span>${k}</span><b>${v}</b></div>`;
    if (row.id === 'normal') return '';
    return r(T('Rival cars'), T('{0} car levels', sgn(row.rivalCar))) + r(T('Rival drivers'), T('{0} rating', sgn(row.rivalDrv))) + r(T('Rival progress per season'), pct(row.creep)) +
      r(T('Prize money'), pct(row.prize)) + r(T('Sponsor income'), pct(row.sponsor)) + r(T('Promotion entry fee'), pct(row.entry)) + r(T('Driver development'), pct(row.dev)) + r(T('Repair costs'), pct(row.repair)) +
      r(T('Your driving edge'), pct(row.drive)) + r(T('Slipstream when driving'), pct(row.draft)) + r(T('Mistakes of your cars'), pct(row.mist)) + r(T('Breakdowns of your cars'), pct(row.fail)) +
      r(T('Legacy points for a legend'), pct(row.legacy));
  }
  function diffPanel(sel, act) {
    const row = G.diffRow(sel);
    return `<div class="seg diff-seg">${D.DIFFS.map((x) => `<button class="${x.id === sel ? 'on' : ''}" data-act="${act}" data-id="${x.id}">${diffName(x.id).toUpperCase()}</button>`).join('')}</div>
      <div class="diff-box"><div class="xs diff-sum">${T(DIFF_SUM[sel])}</div>${diffRows(row)}</div>`;
  }

  SCREENS.title = function () {
    const has = G.hasSave();
    const leg = G.loadLegacy();
    const hv = RCM.Goals.hallView();
    return `
      <div class="title">
        <div class="lang-switch">
          <button class="${I.lang === 'en' ? 'on' : ''}" data-act="lang" data-l="en">EN</button>
          <button class="${I.lang === 'de' ? 'on' : ''}" data-act="lang" data-l="de">DE</button>
        </div>
        <div class="title-hero"><img class="title-art" src="art/ui/title-hd.jpg" alt=""><h1 class="logo">RACE CAR<br>MANAGER</h1></div>
        <canvas id="titleAnim" width="200" height="90" hidden></canvas>
        <div class="subtitle">${T('From Soapbox to the Stars')}</div>
        <div class="title-menu">
          ${has ? `<button class="btn big" data-act="continue">${T('CONTINUE')}</button>` : ''}
          <button class="btn big ${has ? 'alt' : ''}" data-act="goNew">${T('NEW CAREER')}</button>
          ${dcCard(true)}
          ${leg.points > 0 || leg.legends > 0 ? `<button class="btn alt" data-act="goLegacy">${T('LEGACY ({0} pts)', leg.points)}</button>` : ''}
          ${hv.careers.length || hv.achAll ? `<button class="btn alt" data-act="goHall">${trophyImg(2, 'inline-art')} ${T('HALL OF FAME')}</button>` : ''}
          <button class="btn alt" data-act="help">${T('HOW TO PLAY')}</button>
          <button class="btn alt" data-act="settings">${T('SETTINGS')}</button>
        </div>
        <div class="title-foot">${T('17 classes · Soapboxes to Galactic Racers')}</div>
      </div>`;
  };

  let newC1 = '#e8443a', newC2 = '#f0f0f0', newName = '', newDiff = 'normal';
  SCREENS.newgame = function () {
    const CNAMES = ['Red', 'Blue', 'Yellow', 'Green', 'Purple', 'Orange', 'Cyan', 'Pink', 'Grey', 'Brown', 'White', 'Indigo'];
    const sw = (sel, attr) => D.TEAM_COLORS.map((c, ci) => { const cn = CNAMES[ci] ? T(CNAMES[ci]) : c; return `<button class="swatch ${sel === c ? 'on' : ''}" style="background:${c}" aria-label="${cn}" title="${cn}" aria-pressed="${sel === c}" data-act="pickColor" data-which="${attr}" data-c="${c}"></button>`; }).join('');
    const leg = G.loadLegacy();
    const perks = Object.keys(leg.perks || {}).filter((k) => leg.perks[k] > 0);
    return `
      <div class="panel">
        <h2>${T('NEW CAREER')}</h2>
        <label class="lbl" for="teamName">${T('Team name')}</label>
        <input id="teamName" class="inp" maxlength="22" value="${esc(newName)}" placeholder="Garage Heroes">
        <label class="lbl">${T('Main colour')}</label><div class="swatches">${sw(newC1, 'c1')}</div>
        <label class="lbl">${T('Accent colour')}</label><div class="swatches">${sw(newC2, 'c2')}</div>
        <div class="preview-row">
          ${spriteTag('soapbox', newC1, newC2, 3.4)}
          ${spriteTag('formula', newC1, newC2, 3.4)}
          ${spriteTag('ultimate', newC1, newC2, 3.4)}
        </div>
        <label class="lbl">${T('Difficulty')}</label>${diffPanel(newDiff, 'newDiff')}
        ${perks.length ? `<div class="note">${T('Legacy perks active: {0}', perks.map((k) => T(D.PERKS.find((p) => p.id === k).name) + ' ' + leg.perks[k]).join(', '))}</div>` : ''}
        <button class="btn big" data-act="startCareer">${T('START CAREER')}</button>
        <button class="btn alt" data-act="goTitle">${T('BACK')}</button>
      </div>`;
  };

  // ---------- sub-tabs (remembered per screen) ----------
  const SUB_DEFAULT = { team: 'drivers', car: 'upgrades', office: 'finances', season: 'standings' };
  const sub = (function () {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem('rcm_ui_sub')); } catch (e) { /* ignore */ }
    return Object.assign({}, SUB_DEFAULT, saved || {});
  })();
  function setSub(screen, key) {
    sub[screen] = key;
    try { localStorage.setItem('rcm_ui_sub', JSON.stringify(sub)); } catch (e) { /* ignore */ }
  }
  // items: [key, translated label, badge?]
  function subBar(screen, items) {
    if (!items.some((it) => it[0] === sub[screen])) sub[screen] = items[0][0];
    return `<div class="subtabs ${items.length > 3 ? 'n4' : ''}" role="tablist">${items.map(([k, label, badge]) =>
      `<button role="tab" aria-selected="${sub[screen] === k}" class="${sub[screen] === k ? 'on' : ''}" data-act="sub" data-s="${screen}" data-k="${k}">${label}${badge ? `<span class="badge">${badge}</span>` : ''}</button>`).join('')}</div>`;
  }
  function seg(act, cur, items, extra) {
    return `<div class="seg">${items.map(([k, label]) => `<button class="${cur === k ? 'on' : ''}" data-act="${act}" data-k="${k}" ${extra || ''}>${label}</button>`).join('')}</div>`;
  }

  let newsOpen = false, openMarket = null, standView = 'teams', lvTarget = 'c1';

  // portrait with the helmet colour as a small badge
  function face(d, size) {
    return `<span class="face">${portrait(d.id || d.first + d.last, size, d.age, false, d.first)}<span class="helmet sm" style="background:${d.helmet}"></span></span>`;
  }
  function potStars(d) { return stars(Math.round(U.clamp((d.potential - G.cls().tier + 20) / 8, 1, 5)), 5); }
  // Personality chips. hot: trait ids that matter right now (highlighted).
  function traitChips(d, hot) {
    const ids = d.traits || [];
    if (!ids.length) return '';
    return `<span class="traits">${ids.map((id) => {
      const x = G.traitDef(id);
      return x ? `<span class="trait ${x.neg ? 'neg' : ''} ${hot && hot.indexOf(id) >= 0 ? 'hot' : ''}" title="${esc(T(x.desc))}">${x.icon} ${T(x.name)}</span>` : '';
    }).join('')}</span>`;
  }
  // Chips with their one-line explanation (driver cards, market details).
  function traitList(d) {
    const ids = d.traits || [];
    if (!ids.length) return '';
    return `<div class="trait-list">${ids.map((id) => {
      const x = G.traitDef(id);
      return x ? `<div class="trait-row"><span class="trait ${x.neg ? 'neg' : ''}">${x.icon} ${T(x.name)}</span><span class="muted xs">${T(x.desc)}</span></div>` : '';
    }).join('')}</div>`;
  }
  // Which traits matter for this race weekend (stage: 'prep' | 'quali' | 'race').
  function hotTraits(stage) {
    const s = S(), c = G.cls(), ev = s.calendar[s.raceIdx];
    const w = weekend && weekend.weather;
    const rain = c.rules.weather && (w ? w.type !== 'dry' : ev.weather.chance >= 40);
    const hot = [];
    if (rain) hot.push('rain');
    if (ev.night) hot.push('night');
    if (stage === 'quali' || stage === 'prep') hot.push('quali');
    if (stage === 'race') { hot.push('rocket'); if (c.rules.tires) hot.push('tyres'); }
    return hot;
  }
  // One line explaining the highlighted traits of a driver.
  function traitHint(d, hot) {
    const tips = { rain: 'Rain expected: an edge in the wet.', night: 'Night race: sharper in the dark.', quali: 'Extra pace on the qualifying lap.', rocket: 'Strong launch off the grid.', tyres: 'Tyres last longer: a longer stint is possible.' };
    const ids = (d.traits || []).filter((id) => hot.indexOf(id) >= 0 && tips[id]);
    return ids.length ? `<div class="xs trait-hint">${ids.map((id) => G.traitDef(id).icon + ' ' + T(tips[id])).join(' ')}</div>` : '';
  }
  // Rival card: this season's head-to-head and the all-time record.
  function rivalCard(compact) {
    const s = S(), nt = G.nemesisTeam();
    if (!nt) return '';
    const h = G.nemesisH2H(), N = s.nemesis;
    const lead = h.me > h.them ? 'pos' : h.me < h.them ? 'neg' : '';
    return `<div class="card rival-card ${compact ? 'compact' : ''}" role="button" data-act="goSub" data-tab="season" data-k="standings">
      <div class="rv-head"><span class="stripe" style="background:${nt.c1}"></span><span class="xs muted">&#9876;&#65039; ${T('NEMESIS')}</span><b class="grow rv-name">${esc(nt.name)}</b></div>
      <div class="rv-body"><div class="rv-score"><span class="xs muted">${T('This season')}</span><b class="${lead}">${h.me} : ${h.them}</b><span class="xs muted">${T('us : them')}</span></div>
        <div class="rv-rec xs"><div>${T('Seasons won/lost: {0}/{1}', N.seasonsWon, N.seasonsLost)}</div><div>${T('Races ahead/behind: {0}/{1}', N.racesWon, N.racesLost)}</div>${N.bet ? `<div class="sp-tag">${T('Bet running: {0}', money(N.bet))}</div>` : ''}</div></div></div>`;
  }
  function statGrid(d) {
    const t = G.cls().tier;
    return `<div class="stats2">${statBar('Pace', d.pace, t)}${statBar('Consist.', d.consistency, t)}${statBar('Racecraft', d.racecraft, t)}${statBar('Tyres', d.tyres, t)}</div>`;
  }

  // ---------- management depth: damage, fans, transfers, team orders, junior team ----------
  const M = RCM.Mgmt;
  const num = (n) => Math.round(n).toLocaleString(I.lang === 'de' ? 'de-DE' : 'en-US');
  const dec = (n) => n.toLocaleString(I.lang === 'de' ? 'de-DE' : 'en-US', { maximumFractionDigits: 1 });
  // Damage per car with repair buttons (results screen, CAR tab). fresh: report.damage of the last race.
  function damageCard(fresh) {
    const s = S();
    if (!M.anyDamage()) return '';
    let h = `<div class="card dmg-card"><h3>${icon('warning', 'h')}${T('CAR DAMAGE')}</h3>`;
    [0, 1].forEach((k) => {
      const v = M.damageOf(k);
      if (!v) return;
      const d = s.drivers[k], fx = M.damageEffect(k), nw = (fresh || []).find((x) => x.k === k);
      const full = M.repairCost(k), part = M.repairCost(k, true), light = v < M.LIGHT;
      h += `<div class="dmg-row"><div class="dmg-top"><b>${T('Car {0}', k + 1)}</b><span class="muted xs grow">${d ? esc(d.name) : ''}</span><b class="${light ? 'warn-c' : 'neg'}">${v}%</b></div>
        <div class="dmg-bar"><i style="width:${v}%" class="${light ? 'light' : ''}"></i></div>
        ${nw ? `<div class="xs">${T(nw.cause === 'Contact' ? '+{0}% from heavy contact this race.' : '+{0}% from this race ({1}).', nw.add, T(nw.cause))}</div>` : ''}
        <div class="xs muted">${T('About {0}% slower, breakdown risk +{1}%.', dec(fx.pace), fx.fail)}${light ? ' ' + T('Light damage: racing on is a gamble.') : ''}</div>
        <div class="btn-row"><button class="btn small ${s.money < full ? 'disabled' : ''}" data-act="repair" data-k="${k}">${T('REPAIR {0}', money(full))}</button>${v > 1 ? `<button class="btn small alt ${s.money < part ? 'disabled' : ''}" data-act="repair" data-k="${k}" data-p="1">${T('PATCH UP {0}', money(part))}</button>` : ''}</div></div>`;
    });
    return h + `<div class="muted xs">${T('Patching up fixes half the damage. Pit Garage and pit crew chief make repairs cheaper.')}</div></div>`;
  }
  // One warning line per damaged car (weekend screens).
  function dmgWarn(k) {
    const v = M.damageOf(k);
    if (!v) return '';
    const fx = M.damageEffect(k), full = M.repairCost(k);
    return `<div class="dmg-warn xs"><span class="grow">${icon('warning', 'inline-art')} ${T('Damage {0}%: about {1}% slower, more breakdowns.', v, dec(fx.pace))}</span><button class="btn-mini ${S().money < full ? 'disabled' : ''}" data-act="repair" data-k="${k}">${T('REPAIR {0}', money(full))}</button></div>`;
  }
  const MERCH_HINT = { low: 'Cheap shirts: less income now, more new fans.', mid: 'Normal prices: a fair balance.', high: 'Premium prices: more income now, but fans grow slowly and drift away faster.' };
  function fansCard() {
    const s = S(), tr = M.fanTrend(5);
    return `<div class="card fans-card"><h3>${icon('star', 'h')}${T('FANS')}</h3>
      <div class="fan-top"><b class="fan-n">${num(s.fans)}</b><span class="${tr >= 0 ? 'pos' : 'neg'}">${tr >= 0 ? '&#9650; +' : '&#9660; &minus;'}${num(Math.abs(tr))}</span><span class="muted xs">${T('last 5 races')}</span></div>
      <div class="fin"><span>${T('Merchandise per race')}</span><span class="pos">+${money(M.merchIncome())}</span></div>
      <div class="lbl xs muted">${T('Merch prices')}</div>${seg('merch', s.merch, [['low', T('LOW')], ['mid', T('NORMAL')], ['high', T('HIGH')]])}
      <div class="xs">${T(MERCH_HINT[s.merch] || MERCH_HINT.mid)}</div>
      <div class="muted xs mt">${T('Fans grow with good results, wins, trophies, beating the rivals, Fan Favourites and the Marketing Office, and slowly drift away after poor races. More fans mean better sponsor offers.')}</div></div>`;
  }
  const ST_CLS = { equal: '', no1: 'pos', no2: 'muted', unhappy2: 'neg' };
  function statusLine(d) {
    const st = M.teamStatus(d), o = d.to || {};
    const tags = [];
    if (d.leaving) { const tm = M.aiTeam(d.leaving); tags.push(`<span class="neg">${T('Leaves for {0} at season end', esc(tm ? tm.name : '?'))}</span>`); }
    if (d.noExtend) tags.push(`<span class="neg">${T('Refuses to extend')}</span>`);
    const n = (o.y || 0) + (o.h || 0);
    return `<div class="ord-line xs">${T('Status in team:')} <b class="${ST_CLS[st]}">${M.statusText(d)}</b>${n ? ` <span class="muted">&middot; ${plural(n, 'gave way {0}x', 'gave way {0}x')}</span>` : ''}${tags.length ? '<div>' + tags.join(' &middot; ') + '</div>' : ''}</div>`;
  }
  // Rival bid on a market signing: one sealed offer.
  function bidModal(d, seat) {
    const bid = d.bid;
    const opt = (ri, label) => `<button class="btn ${ri ? '' : 'alt'}" data-act="bidOffer" data-id="${d.id}" data-seat="${seat}" data-r="${ri}">${T(label, money(M.bidFee(d, ri)))}<span class="bid-ch">${T('chance about {0}%', Math.round(M.bidChance(d, ri) * 100))}</span></button>`;
    modal(`<h2>${T('BIDDING WAR')}</h2><p class="center">${T('{0} want {1} too. You can make one sealed offer:', esc(bid.name), esc(d.first + ' ' + d.last))}</p>
      ${opt(0, 'Fee +15%: {0}')}${opt(1, 'Big offer +40%: {0}')}
      <button class="btn alt" data-act="closeModal">${T('WALK AWAY')}</button>
      <p class="muted xs center">${T('Reputation, a higher class and a better car than theirs improve your chances. If you lose, the driver joins them.')}</p>`, 'event');
  }
  let openRival = null, showRivals = false;
  function rivalMarket() {
    const s = S(), rows = M.rivalDrivers();
    let h = `<div class="card list rival-mk"><div class="card-head"><h3>${icon('team', 'h')}${T('RIVAL DRIVERS')}</h3><button class="link" data-act="rvShow">${showRivals ? T('Hide') + ' &#9650;' : T('Show ({0})', rows.length) + ' &#9660;'}</button></div>
      <div class="muted xs">${T('Buy a driver out of a rival team, at a premium on their value. The rival signs a replacement.')}</div>`;
    if (!showRivals) return h + '</div>';
    h += rows.map(({ d, tm, fee }) => {
      const open = openRival === d.id;
      return `<div class="mk ${open ? 'open' : ''}">
        <div class="mk-row" role="button" aria-expanded="${open}" data-act="rvToggle" data-id="${d.id}">${face(d, 36)}
          <span class="mk-name"><b>${esc(d.first)} ${esc(d.last)}</b><span class="muted xs nowrap-el"><span class="stripe-i" style="background:${tm.c1}"></span>${esc(tm.name)}${tm.nemesis ? ' &#9876;&#65039;' : ''}</span></span>
          <span class="mk-fee">${money(fee)}<span class="muted xs">${T('{0}/race', money(G.driverSalary(d)))}</span></span>
          <span class="dr-rating sm">${G.rating(d)}</span><span class="chev">${open ? '&#9650;' : '&#9660;'}</span></div>
        ${open ? `<div class="mk-detail">${statGrid(d)}${traitList(d)}
          <div class="dr-tags"><span>${T('Age {0}', d.age)}</span><span>${T('Buy-out {0}', money(fee))}</span><span>${T('Salary {0}/race', money(G.driverSalary(d)))}</span></div>
          <div class="btn-row">
            <button class="btn small ${s.money < fee ? 'disabled' : ''}" data-act="buyout" data-id="${d.id}" data-seat="0">${T('BUY → SEAT 1')}</button>
            <button class="btn small ${s.money < fee ? 'disabled' : ''}" data-act="buyout" data-id="${d.id}" data-seat="1">${T('BUY → SEAT 2')}</button>
          </div></div>` : ''}</div>`;
    }).join('');
    return h + '</div>';
  }
  function juniorScreen() {
    const s = S(), j = M.junior();
    if (!M.juniorUnlocked() && !j) return `<div class="card center">${icon('warning', 'big')}<h3>${T('JUNIOR TEAM')}</h3><p class="xs">${T('Unlocks in class {0}.', M.JR_FROM + 1)}</p></div>`;
    if (!j) {
      const fee = M.juniorOpenFee();
      return `<div class="card jr-card"><h3>${icon('team', 'h')}${T('JUNIOR TEAM')}</h3>
        <p class="xs">${T('Run a junior squad in the {0}: two young drivers (age {1} or younger) race there after each of your races. They develop faster and can move up to your race team at any time, for free.', D.CLASSES[M.juniorClass()].name, M.JR_AGE)}</p>
        <div class="fin"><span>${T('Setup fee')}</span><span class="neg">-${money(fee)}</span></div>
        <div class="fin"><span>${T('Running costs')}</span><span class="neg">${T('-{0}/race', money(Math.round(G.econ() * 30)))}</span></div>
        <button class="btn big ${s.money < fee ? 'disabled' : ''}" data-act="jrOpen">${T('OPEN JUNIOR TEAM')}</button></div>`;
    }
    let h = `<div class="card jr-card"><div class="card-head"><h3>${icon('team', 'h')}${T('JUNIOR TEAM')}</h3><span class="muted xs">${D.CLASSES[j.ci].short}</span></div>
      <div class="xs">${j.last ? esc(j.last.line) + (j.last.prize ? ` <span class="pos">+${money(j.last.prize)}</span>` : '') : T('First junior race after your next race.')}</div>
      <div class="muted xs">${T('Running costs {0}/race', money(M.juniorCost()))}${j.titles ? ' &middot; ' + plural(j.titles, '{0} junior title', '{0} junior titles') : ''}</div></div>`;
    [0, 1].forEach((k) => {
      const d = j.drivers[k];
      if (!d) {
        h += `<div class="card empty-seat jr-empty"><h3>${T('JUNIOR SEAT {0}: EMPTY', k + 1)}</h3><p class="muted xs">${T('Sign a driver aged {0} or younger in the market (JUNIOR button), or give a hopeful kid a test.', M.JR_AGE)}</p>
          <button class="btn small" data-act="sub" data-s="team" data-k="market">${T('DRIVER MARKET')} &#9654;</button></div>`;
        return;
      }
      h += `<div class="card driver jr-driver"><div class="dr-head">${face(d, 40)}
          <div class="dr-name"><b>${esc(d.first)} ${esc(d.last)}</b><span class="muted xs">${T('Age {0}', d.age)} &middot; ${T('Potential')} ${potStars(d)}</span></div>
          <div class="dr-rating">${G.rating(d)}</div></div>
        ${traitChips(d)}
        <div class="btn-row">
          <button class="btn small" data-act="jrPromote" data-k="${k}" data-seat="0">${T('UP → SEAT 1')}</button>
          <button class="btn small" data-act="jrPromote" data-k="${k}" data-seat="1">${T('UP → SEAT 2')}</button>
          <button class="btn small danger" data-act="jrRelease" data-k="${k}">${T('RELEASE')}</button></div></div>`;
    });
    const tbl = M.juniorTable();
    h += `<div class="card"><h3>${icon('flag', 'h')}${T('JUNIOR STANDINGS')}</h3><div class="table">${tbl.map((x, i) => `<div class="tr ${x.me ? 'me' : ''}"><span class="p">${i + 1}</span><span class="stripe" style="background:${x.c1}"></span><span class="n">${esc(x.name)}</span><span class="pts">${x.pts}</span></div>`).join('')}</div>
      <div class="muted xs">${T('A junior title brings reputation and a bonus from the board.')}</div></div>
      <button class="btn alt danger-t" data-act="jrClose">${T('CLOSE JUNIOR TEAM')}</button>`;
    return h;
  }

  SCREENS.hq = function () {
    const s = S(), c = G.cls();
    let html = '';
    if (s.tutorial === 1 && s.sponsors.length) { s.tutorial = 2; G.save(); }   // the sponsor tip is done once a deal is signed
    const tip = s.tutorial < TIPS.length ? `<div class="tip"><div class="tip-icon">${icon('flag', 'h')}</div><div class="tip-text">${T(TIPS[s.tutorial])}</div><button class="btn-mini" data-act="tipNext">OK</button></div>` : '';
    if (s.tutorial > 0) html += tip;
    if (s.pending && s.pending.type === 'seasonEnd') {
      html += `<div class="card highlight"><h3>${T('SEASON COMPLETE')}</h3><p>${T('The {0} {1} season is over. Time for the verdict!', s.year, c.name)}</p>
        <button class="btn big" data-act="seasonEnd">${T('SEASON REVIEW')}</button></div>`;
    } else {
      const ev = s.calendar[s.raceIdx];
      const tr = RCM.Track.get(s.classIdx, ev.track);
      const ready = G.seatsFilled();
      const wx = c.rules.weather ? weatherIcon(ev.weather.chance) + ' ' + T('Rain {0}%', ev.weather.chance) : weatherGlyph('sun') + ' ' + T('Dry');
      const ttr = G.ttRecord(G.ttKey(s.classIdx, ev.track));
      html += `<div class="card race-card hero has-bg">${chapter(s.classIdx)}
        <div class="rc-head"><span>${T('ROUND {0}/{1}', s.raceIdx + 1, s.calendar.length)}</span><span>${c.name}</span></div>
        <div class="rc-body">
          ${mapTag(s.classIdx, ev.track, 80, s.team.c1)}
          <div class="rc-info">
            <div class="rc-track">${esc(tr.name)}</div>
            <div>${T(tr.character)} &middot; ${T('{0} laps', G.raceLaps(ev))}</div>
            <div>${wx}${ev.night ? ' &middot; ' + weatherGlyph('night') + ' ' + T('Night') : ''}</div>
            <div class="xs" role="button" data-act="goSub" data-tab="car" data-k="research">${suitLine(ev)}</div>
            <div class="muted xs">${ruleTags(c)}</div>
            ${ttr ? `<div class="xs tt-line">&#9201; ${T('Best lap: {0}', U.time(ttr.best * RCM.Sim.DISPLAY_FACTOR))}</div>` : ''}
          </div>
        </div>
        ${specialBanner(ev)}
        ${M.anyDamage() ? `<div class="dmg-alert" role="button" data-act="goSub" data-tab="car" data-k="upgrades">${icon('warning', 'inline-art')} ${T('Car damage: {0}. Repair in the CAR tab, or race on and gamble.', [0, 1].map((k) => M.damageOf(k) + '%').join(' / '))}</div>` : ''}
        ${ready ? `${s.tutorial === 0 ? `<div class="first-tip">${tip}</div>` : ''}<button class="btn big" data-act="weekend">${T('RACE WEEKEND')} &#9654;</button>
          <button class="btn alt tt-btn" data-act="timeTrial">&#9201; ${T('TIME TRIAL')}</button>` : `<button class="btn big warn" data-act="goSub" data-tab="team" data-k="market">${T('HIRE 2 DRIVERS FIRST')}</button>`}
      </div>`;
    }
    if (s.rd) {
      const pj = s.rd.projects.map((p) => `${T(D.PARTS.find((x) => x.id === p.part).name)} <b>${p.left}</b>`).join(' &middot; ');
      html += `<div class="card dev-strip" role="button" data-act="goSub" data-tab="car" data-k="${s.rd.projects.length ? 'upgrades' : 'research'}">${icon('gear', 'p')}
        <span class="grow">${pj ? T('Projects (races left): {0}', pj) : `<span class="muted">${T('No development project running')}</span>`}</span>
        <span class="rs-chip">${Math.floor(s.rd.rp)} RP</span></div>`;
    }
    html += dcCard(true);
    html += goalsCard(true);
    html += rivalCard(true);
    const teams = G.sortedTeams();
    const myPos = teams.findIndex((t) => t.isPlayer) + 1;
    const myPts = (s.standings.teams.player || { pts: 0 }).pts;
    const net = G.sponsorIncome() + M.merchIncome() - G.costsPerRace().total;
    const slots = G.sponsorSlots();
    html += `<div class="tiles">
      <div class="tile" role="button" data-act="goSub" data-tab="season" data-k="standings">${icon('flag', 'tile-ico')}<span class="k">${T('TEAM STANDING')}</span><span class="v">${ord(myPos)}</span><span class="muted xs">${T('{0} pts · top 3 = promotion', myPts)}</span></div>
      <div class="tile" role="button" data-act="goSub" data-tab="office" data-k="finances">${icon('money', 'tile-ico')}<span class="k">${T('PER RACE')}</span><span class="v ${net < 0 ? 'neg' : 'pos'}">${money(net)}</span><span class="muted xs">${T('before prize money')}</span></div>
      <div class="tile" role="button" data-act="goSub" data-tab="season" data-k="ladder">${icon('upgrade', 'tile-ico')}<span class="k">${T('CAREER LADDER')}</span><span class="v">${s.classIdx + 1}<small>/${D.CLASSES.length}</small></span><span class="pbar"><span style="width:${Math.round((s.classIdx + 1) / D.CLASSES.length * 100)}%"></span></span></div>
      <div class="tile" role="button" data-act="goSub" data-tab="office" data-k="sponsors">${icon('shield', 'tile-ico')}<span class="k">${T('SPONSORS')}</span><span class="v">${s.sponsors.length}<small>/${slots}</small></span><span class="muted xs">${plural(s.sponsorOffers.length, '{0} offer', '{0} offers')}</span></div>
    </div>`;
    const all = s.news.slice(0, 8);
    const shown = newsOpen ? all : all.slice(0, 1);
    html += `<div class="card news-card"><div class="card-head"><h3>${T('NEWS')}</h3>${all.length > 1 ? `<button class="link" data-act="newsToggle">${newsOpen ? T('Less') + ' &#9650;' : T('All ({0})', all.length) + ' &#9660;'}</button>` : ''}</div>
      <ul class="news">${shown.map((n) => `<li>${esc(n.text)}</li>`).join('')}</ul></div>`;
    return html;
  };

  SCREENS.team = function () {
    const s = S();
    const empty = !s.drivers[0] || !s.drivers[1];
    const tabs = [['drivers', T('DRIVERS')], ['staff', T('STAFF')], ['market', T('MARKET'), empty ? '!' : '']];
    if (M.juniorUnlocked() || M.junior()) tabs.push(['junior', T('JUNIORS')]);
    let html = subBar('team', tabs);
    if (sub.team === 'junior') return html + juniorScreen();
    if (sub.team === 'drivers') {
      [0, 1].forEach((seat) => {
        const d = s.drivers[seat];
        if (!d) {
          html += `<div class="card empty-seat">${icon('warning', 'big')}<h3>${T('SEAT {0}: EMPTY', seat + 1)}</h3><button class="btn small" data-act="sub" data-s="team" data-k="market">${T('DRIVER MARKET')} &#9654;</button></div>`;
          return;
        }
        html += `<div class="card driver">
          <div class="dr-head">${face(d, 44)}
            <div class="dr-name"><b>${esc(d.first)} ${esc(d.last)}</b><span class="muted xs">${T('Age {0}', d.age)} &middot; ${T('{0} starts', d.starts)} &middot; ${T('{0} wins', d.wins)}${d.titles ? ' &middot; ' + T('{0} titles', d.titles) : ''}</span></div>
            <div class="dr-rating">${G.rating(d)}</div>
          </div>
          ${statGrid(d)}
          ${traitList(d)}
          ${statusLine(d)}
          <div class="dr-tags"><span>${T('Potential')} ${potStars(d)}</span><span>${T('Mood')} ${driverFace(d.morale)}</span><span>${T('{0}/race', money(G.driverSalary(d)))}</span><span>${plural(d.contract, 'Contract: {0} season', 'Contract: {0} seasons')}</span></div>
          <div class="btn-row">
            <button class="btn small ${M.extendBlock(d) ? 'disabled' : ''}" data-act="extend" data-seat="${seat}">${T('EXTEND +2 ({0})', money(Math.round(G.driverSalary(d) * 4)))}</button>
            <button class="btn small danger" data-act="release" data-seat="${seat}">${T('RELEASE ({0})', money(G.releaseFee(d)))}</button>
          </div>
        </div>`;
      });
      html += `<div class="muted center xs">${T('The marker on each bar shows the class average.')}</div>`;
    } else if (sub.team === 'staff') {
      D.STAFF_ROLES.forEach((role) => {
        const st = s.staff[role.id], open = openStaff === role.id;
        html += `<div class="card staff ${open ? 'open' : ''}">
          <div class="staff-row">${st ? portrait(st.id || st.name, 40, null, true, st.name) : ''}
            <div class="grow"><b>${T(role.name)}</b><div class="xs">${st ? esc(st.name) + ' ' + stars(st.rating, 10) : '-'}</div><div class="muted xs">${T(role.desc)}</div></div>
            <div class="right"><div class="muted xs">${st ? T('{0}/race', money(G.staffSalary(st))) : ''}</div><button class="btn-mini" data-act="staffToggle" data-role="${role.id}">${open ? T('CLOSE') : T('CANDIDATES')}</button></div>
          </div>
          ${open ? (s.staffMarket[role.id] || []).map((x) => `
            <div class="cand">${portrait(x.id || x.name, 36, null, true, x.name)}<span class="grow">${esc(x.name)} ${stars(x.rating, 10)}<br><span class="muted xs">${T('{0}/race', money(G.staffSalary(x)))} &middot; ${T('fee {0}', money(G.staffSalary(x) * 3))}</span></span>
            <button class="btn-mini" data-act="hireStaff" data-role="${role.id}" data-id="${x.id}">${T('HIRE')}</button></div>`).join('') : ''}
        </div>`;
      });
    } else {
      html += `<div class="card list">` + s.market.map((d) => {
        const open = openMarket === d.id;
        return `<div class="mk ${open ? 'open' : ''}">
          <div class="mk-row" role="button" aria-expanded="${open}" data-act="mkToggle" data-id="${d.id}">${face(d, 36)}
            <span class="mk-name"><b>${esc(d.first)} ${esc(d.last)}</b><span class="muted xs">${T('Age {0}', d.age)} &middot; ${T('Pot')} ${potStars(d)}</span>${traitChips(d)}</span>
            <span class="mk-fee">${d.free ? '<b class="free-tag">' + (d.formerTeam ? T('EX-TEAM') : T('FREE')) + '</b>' : money(G.signingFee(d))}<span class="muted xs">${T('{0}/race', money(G.driverSalary(d)))}</span></span>
            <span class="dr-rating sm">${G.rating(d)}</span><span class="chev">${open ? '&#9650;' : '&#9660;'}</span>
          </div>
          ${open ? `<div class="mk-detail">${statGrid(d)}${traitList(d)}
            <div class="dr-tags"><span>${d.free ? T('No transfer fee') : T('Fee {0}', money(G.signingFee(d)))}</span><span>${T('Salary {0}/race', money(G.driverSalary(d)))}</span><span>${plural(d.contract, 'Contract: {0} season', 'Contract: {0} seasons')}</span></div>
            <div class="btn-row">
              <button class="btn small" data-act="hire" data-id="${d.id}" data-seat="0">${T('HIRE → SEAT 1')}</button>
              <button class="btn small" data-act="hire" data-id="${d.id}" data-seat="1">${T('HIRE → SEAT 2')}</button>
              ${M.juniorFree() && M.canJunior(d) ? `<button class="btn small alt" data-act="jrSign" data-id="${d.id}">${T('JUNIOR')}</button>` : ''}
            </div></div>` : ''}
        </div>`;
      }).join('') + `</div><div class="muted center xs">${T('Tap a driver for stats and contract.')}</div>` + rivalMarket();
    }
    return html;
  };

  const PART_ICON = { engine: 'bolt', chassis: 'gear', aero: 'upgrade', reliability: 'shield' };
  function carScore(car) { return car.engine + car.chassis + car.aero + car.reliability * 0.5; }


  // ---------- livery editor ----------
  const PALETTE = ['#e8443a', '#3f8de0', '#f2c94c', '#3fbf6a', '#b04fe0', '#ff8c2a', '#2ad4d4', '#ff5fa2', '#9aa4b0', '#7a4f2a', '#f0f0f0', '#4a4ae0',
    '#8f1d1d', '#1d3f8f', '#1f6b3a', '#c9a227', '#111118', '#4a4f5c', '#a6e22e', '#ffb3c7', '#6fd3ff', '#5a2a8c', '#ff6b4a', '#c8b89a'];
  const STYLES = [['stripes', 'Stripes'], ['solid', 'Solid'], ['inverted', 'Inverted']];
  const PREVIEW_TYPES = ['kart', 'formula', 'gt', 'hover'];
  let lvDraft = null, lvTries = 0, lvTimer = null;
  const LV = () => G.liveryColors(S().team);
  const lvGet = () => lvDraft || (lvDraft = { c1: S().team.c1, c2: S().team.c2, helmet: S().team.helmet || null, style: S().team.style || 'stripes' });
  const lvDirty = () => { const t = S().team, d = lvGet(); return d.c1 !== t.c1 || d.c2 !== t.c2 || (d.helmet || null) !== (t.helmet || null) || d.style !== (t.style || 'stripes'); };
  const hexOk = (c) => /^#[0-9a-f]{6}$/i.test(c || '');

  function liverySwatches(which) {
    const d = lvGet(), cur = d[which];
    let h = PALETTE.map((c) => `<button class="swatch ${cur === c ? 'on' : ''}" style="background:${c}" aria-label="${c}" aria-pressed="${cur === c}" data-act="lvColor" data-which="${which}" data-c="${c}"></button>`).join('');
    const pick = hexOk(cur) ? cur : '#888888';
    h += `<label class="swatch pick ${cur && !PALETTE.includes(cur) ? 'on' : ''}" title="${T('Custom colour')}" style="background:${pick}"><input type="color" value="${pick}" data-act-input="lvPick" data-which="${which}" aria-label="${T('Custom colour')}"></label>`;
    if (which === 'helmet') h = `<button class="swatch own ${cur ? '' : 'on'}" title="${T("Drivers' own helmets")}" data-act="lvColor" data-which="helmet" data-c="">${T('Own')}</button>` + h;
    return `<div class="swatches" data-grp="${which}">${h}</div>`;
  }

  function liveryCard() {
    const d = lvGet();
    const dot = (c) => `<i class="dot-c" style="background:${c || 'transparent'}"></i>`;
    return `<div class="card livery" id="livery">
      <div class="lv-prev" style="background-image:linear-gradient(180deg,rgba(10,10,18,0.15),rgba(10,10,18,0.55)),url(${UI_ART.garage})"><canvas id="lvBig" class="spr"></canvas><div class="lv-strip" id="lvStrip"></div></div>
      ${seg('lvTarget', lvTarget, [['c1', dot(d.c1) + T('Main')], ['c2', dot(d.c2) + T('Accent')], ['helmet', dot(d.helmet) + T('Helmet')]])}
      ${liverySwatches(lvTarget)}
      <div class="lbl">${T('Accent style')}</div>
      ${seg('lvStyle', d.style, STYLES.map(([k, n]) => [k, T(n)]))}
      <div class="btn-row lv-btns">
        <button class="btn small ${lvDirty() ? '' : 'disabled'}" data-act="lvSave">${T('Save')}</button>
        <button class="btn small alt" data-act="lvReset">${T('Reset')}</button>
        <button class="btn small alt" data-act="lvRandom">${T('Random')}</button>
      </div>
      <div class="muted xs center" id="lvNote">${lvDirty() ? T('Unsaved changes') : T('Your colours carry through every class.')}</div>
    </div>`;
  }

  function draftColors() {
    const d = lvGet();
    return d.style === 'solid' ? [d.c1, d.c1] : d.style === 'inverted' ? [d.c2, d.c1] : [d.c1, d.c2];
  }

  function drawLivery() {
    const big = document.getElementById('lvBig'), strip = document.getElementById('lvStrip');
    if (!big || !strip) return;
    const d = lvGet(), [a, b] = draftColors(), hel = d.helmet || '#ffffff';
    const draw = (cv, type, sc) => drawCar(cv, type, a, b, hel, sc);
    // Painted HD car on the garage floor when the race atlas is loaded; pixel sprite until then.
    const hd = SP.vehicleSpriteHD && SP.vehicleSpriteHD(G.cls().vehicle, a, b, hel);
    if (hd) {
      const w = Math.min(280, (big.parentNode.clientWidth || 320) - 30), h = Math.round(w * hd.height / hd.width);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      big.width = Math.round(w * dpr); big.height = Math.round(h * dpr);
      big.style.width = w + 'px'; big.style.height = h + 'px';
      big.classList.add('hd');
      const g = big.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      g.drawImage(hd, 0, 0, big.width, big.height);
    } else {
      big.style.width = ''; big.style.height = ''; big.classList.remove('hd');
      draw(big, G.cls().vehicle, 6);
      if (lvTries++ < 12) { clearTimeout(lvTimer); lvTimer = setTimeout(drawLivery, 500); }
    }
    if (!strip.children.length) strip.innerHTML = PREVIEW_TYPES.map(() => '<canvas class="spr"></canvas>').join('');
    PREVIEW_TYPES.forEach((t, i) => draw(strip.children[i], t, 2));
    const nt = document.getElementById('lvNote');
    if (nt) nt.textContent = lvDirty() ? T('Unsaved changes') : T('Your colours carry through every class.');
    const sv = document.querySelector('#livery [data-act="lvSave"]');
    if (sv) sv.classList.toggle('disabled', !lvDirty());
    document.querySelectorAll('#livery [data-act="lvTarget"] .dot-c').forEach((el, i) => { el.style.background = [d.c1, d.c2, d.helmet][i] || 'transparent'; });
  }

  function lvRefreshCard() {
    const el = document.getElementById('livery'); if (!el) return;
    el.outerHTML = liveryCard();
    drawLivery();
  }

  SCREENS.car = function () {
    const s = S();
    const max = G.maxPartLevel();
    const rd = s.rd || { rp: 0, tree: {}, projects: [] };
    let html = subBar('car', [['livery', T('LIVERY')], ['upgrades', T('UPGRADES'), rd.projects.length ? rd.projects.length : ''], ['research', T('RESEARCH'), canResearch() ? '!' : ''], ['facilities', T('FACILITIES')]]);
    if (sub.car === 'livery') return html + liveryCard();
    if (sub.car === 'research') return html + researchScreen();
    if (sub.car === 'upgrades') {
      const slots = G.projectSlots(), nR = G.projectRaces();
      html += damageCard();
      html += `<div class="muted xs center note-line">${T('Projects {0}/{1}: {2} races, 30% cheaper, +{3} RP.', rd.projects.length, slots, nR, G.PROJ_RP)}</div>`;
      D.PARTS.forEach((p) => {
        const lvl = s.car[p.id];
        const pj = G.projectOf(p.id);
        let segs = '';
        for (let i = 1; i <= 10; i++) segs += `<i class="${i <= lvl ? 'on' : pj && i === lvl + 1 ? 'dev' : i > max ? 'lock' : ''}"></i>`;
        const cost = G.upgradeCost(p.id), pc = G.projectCost(p.id);
        const full = rd.projects.length >= slots;
        let act;
        if (pj) {
          act = `<span class="dev-tag">${T('DEV')} ${plural(pj.left, '{0} race', '{0} races')}</span>
            <button class="btn-mini ${rd.rp < G.RUSH_RP ? 'disabled' : ''}" data-act="rush" data-id="${p.id}" title="${T('Rush: one race sooner')}">&#9889;${G.RUSH_RP} RP</button>`;
        } else if (lvl >= 10) act = `<span class="pos xs">${T('MAXED')}</span>`;
        else if (lvl >= max) act = `<button class="btn-mini" data-act="sub" data-s="car" data-k="facilities">${T('Upgrade Workshop')}</button>`;
        else {
          act = `<button class="btn small ${s.money < cost ? 'disabled' : ''}" data-act="upgrade" data-id="${p.id}">${T('NOW {0}', money(cost))}</button>
            <button class="btn small alt ${s.money < pc || full ? 'disabled' : ''}" data-act="project" data-id="${p.id}">${T('PROJECT {0}', money(pc))}</button>`;
        }
        html += `<div class="card part">
          <div class="part-top">${icon(PART_ICON[p.id], 'p')}<b class="grow">${T(p.name)}</b><span class="muted xs">${T('Level {0}/{1}', lvl, max)}</span></div>
          <div class="muted xs">${T(p.desc)}</div>
          <div class="part-foot"><div class="segs">${segs}</div><div class="part-acts">${act}</div></div>
        </div>`;
      });
      const rows = [{ n: s.team.name, v: carScore(s.car), c: s.team.c1, me: true }].concat(s.ai.map((t) => ({ n: t.name, v: carScore(t.car), c: t.c1 })))
        .sort((a, b) => b.v - a.v);
      const top = Math.max(1, rows[0].v);
      html += `<div class="card"><h3>${icon('gear', 'h')}${T('CAR PERFORMANCE VS FIELD')}</h3>${rows.map((r, i) => `
        <div class="cmp ${r.me ? 'me' : ''}"><span class="cp">${i + 1}</span><span class="cn">${esc(r.n)}</span><span class="cb"><span style="width:${Math.round(r.v / top * 100)}%;background:${r.c}"></span></span></div>`).join('')}
        <div class="muted xs">${T('Estimate from scouting reports. Drivers and setup matter too!')}</div></div>`;
      return html;
    }
    html += `<div class="muted xs center note-line">${T('Facilities stay with you in every class.')}</div>`;
    D.FACILITIES.forEach((f) => {
      const lvl = s.fac[f.id];
      const cost = G.facilityCost(f.id);
      html += `<div class="card part">
        <div class="part-top"><b>${T(f.name)}</b><span class="muted xs">${T('Level {0}/{1}', lvl, D.FACILITY_MAX)}</span></div>
        <div class="fx xs">&#10148; ${facEffect(f.id, lvl)}</div>${facNext(f.id, lvl) ? `<div class="muted xs">${facNext(f.id, lvl)}</div>` : ''}
        <div class="part-foot"><div class="segs fac">${Array.from({ length: D.FACILITY_MAX }, (_, i) => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('')}</div>
        ${lvl >= D.FACILITY_MAX ? `<span class="pos xs">${T('MAXED')}</span>` : `<button class="btn small ${s.money < cost ? 'disabled' : ''}" data-act="facility" data-id="${f.id}">${T('BUILD {0}', money(cost))}</button>`}</div>
      </div>`;
    });
    return html;
  };

  // Effect text for a facility level (null when level is out of range).
  function facEffect(id, l) {
    const F = D.FACILITY_MAX;
    switch (id) {
      case 'workshop': return T('Parts up to {0}', G.wsCap(l));
      case 'rnd': return T('-{0}% upgrade cost, keep {1} lvl', Math.round(G.rndDisc(l) * 100), G.rndKeep(l));
      case 'simulator': return T('+{0}% driver growth', Math.round(G.simGrowth(l) * 36));
      case 'marketing': return T('{0} sponsor slots, deals +{1}%', G.slotsAt(l), Math.round((G.mktDeal(l) - 1) * 9));
      case 'pitlane': return T('-{0}% stop time', (G.pitEff(l) * 3.5).toFixed(1));
    }
    return '';
  }
  function facNext(id, l) {
    if (l >= D.FACILITY_MAX) return '';
    switch (id) {
      case 'workshop': { const c = G.wsCap(l); if (c >= 10) return ''; const n = G.nextChange(G.wsCap, l); return n === l + 1 ? T('Parts up to {0} at next level', G.wsCap(n)) : T('Parts up to {0} at level {1}', G.wsCap(n), n); }
      case 'marketing': { const n = G.nextChange(G.slotsAt, l); const deal = T('deals +{0}% at next level', Math.round((G.mktDeal(l + 1) - 1) * 9)); return n ? T('Slots {0} at level {1}', G.slotsAt(n), n) + ' · ' + deal : deal; }
      case 'rnd': { const n = G.nextChange(G.rndKeep, l); return T('-{0}% cost at next level', Math.round(G.rndDisc(l + 1) * 100)) + (n ? ' · ' + T('keep {0} lvl at level {1}', G.rndKeep(n), n) : ''); }
      case 'simulator': return T('+{0}% growth at next level', Math.round(G.simGrowth(l + 1) * 36));
      case 'pitlane': return T('-{0}% stop time at next level', (G.pitEff(l + 1) * 3.5).toFixed(1));
    }
    return '';
  }

  // ---------- research ----------
  const AREA_NAME = { aero: 'Aerodynamics', engine: 'Engine', chassis: 'Chassis', reliability: 'Reliability' };
  let openArea = 'aero';
  function canResearch() {
    const s = S(); if (!s || !s.rd) return false;
    return D.RESEARCH.some((a) => { const c = G.researchCost(a.area); return c && c <= s.rd.rp; });
  }
  function pips(l) { let h = ''; for (let i = 0; i < D.RES_MAX; i++) h += `<i class="${i < l ? 'on' : ''}"></i>`; return `<span class="pips">${h}</span>`; }
  // "Car suits this track" line (stars + lap-time effect of the research spec).
  function suitLine(ev) {
    const su = G.trackSuit(ev);
    const p = Math.round(su.gain * 1000) / 10;
    const pct = p > 0 ? '+' + p.toFixed(1) : p < 0 ? '&minus;' + (-p).toFixed(1) : '&plusmn;0.0';
    return `<span class="suit">${T('Car suits track:')} ${stars(su.stars, 5)} <span class="muted xs">${pct}%</span></span>`;
  }
  function researchScreen() {
    const s = S(), rd = s.rd;
    const ev = s.calendar[s.raceIdx];
    let html = `<div class="card rs-head"><div class="rs-top"><span>${T('RESEARCH POINTS')}</span><b class="rs-rp">${Math.floor(rd.rp)}</b><span class="muted xs">${T('+{0}/race', G.rpBase().toFixed(1))}</span></div>
      ${ev && !(s.pending && s.pending.type === 'seasonEnd') ? `<div class="xs">${T('Next: {0}', esc(RCM.Track.get(s.classIdx, ev.track).name))}</div><div class="xs">${suitLine(ev)}</div>` : ''}</div>`;
    D.RESEARCH.forEach((a) => {
      const n = rd.tree[a.area], open = openArea === a.area, cost = G.researchCost(a.area);
      const chosen = n ? a.branches.find((b) => b.id === n.b) : null;
      html += `<div class="card rs-area ${open ? 'open' : ''}">
        <div class="rs-row" role="button" aria-expanded="${open}" data-act="rsToggle" data-k="${a.area}">${icon(PART_ICON[a.area], 'p')}
          <b class="grow">${T(AREA_NAME[a.area])}</b>
          <span class="xs ${chosen ? '' : 'muted'}">${chosen ? T(chosen.name) : T('No focus')}</span>${pips(n ? n.l : 0)}<span class="chev">${open ? '&#9650;' : '&#9660;'}</span></div>`;
      if (open) {
        html += `<div class="rs-br">${a.branches.map((b) => {
          const mine = n && n.b === b.id, locked = n && !mine, l = mine ? n.l : 0;
          let btn;
          if (locked) btn = `<span class="muted xs">${T('Locked (respec)')}</span>`;
          else if (l >= D.RES_MAX) btn = `<span class="pos xs">${T('MAXED')}</span>`;
          else btn = `<button class="btn-mini ${rd.rp < cost ? 'disabled' : 'on'}" data-act="research" data-a="${a.area}" data-b="${b.id}">${T('+1 · {0} RP', cost)}</button>`;
          return `<div class="rs-b ${mine ? 'mine' : ''} ${locked ? 'locked' : ''}"><div class="rs-bt"><b>${T(b.name)}</b>${pips(l)}</div><div class="muted xs">${T(b.desc)}</div><div class="rs-bb">${btn}</div></div>`;
        }).join('')}</div>
        ${n ? `<button class="link xs" data-act="respec" data-a="${a.area}">${T('Respec: points back, costs {0}', money(G.respecCost(a.area)))}</button>` : ''}`;
      }
      html += `</div>`;
    });
    html += `<div class="muted xs center">${T('Earn points every race (R&D, engineer, results). Your research stays with you in every class.')}</div>`;
    return html;
  }

  function sponsorCard(sp, active) {
    const goal = active
      ? (sp.goal === 1 ? T('Bonus {0} for a win', money(sp.bonus)) : T('Bonus {0} for top {1}', money(sp.bonus), sp.goal))
      : (sp.goal === 1 ? T('Bonus {0} if a car wins', money(sp.bonus)) : T('Bonus {0} if a car finishes top {1}', money(sp.bonus), sp.goal));
    return `<div class="card sponsor ${active ? 'active' : ''}">
      <div class="sp-top">${sponsorLogo(sp.name)}<div class="sp-name">${esc(sp.name)}</div><span class="pos sp-pay">+${T('{0}/race', money(sp.perRace))}</span></div>
      <div class="xs">${goal}</div>
      ${active
        ? `<div class="sp-foot"><span class="muted xs">${T('{0} races left', sp.racesLeft)}</span><button class="btn-mini danger" data-act="dropSponsor" data-id="${sp.id}">${T('END DEAL')}</button></div>`
        : `<div class="sp-foot"><span class="muted xs">${T('Signing bonus {0}', money(sp.signing))} &middot; ${plural(sp.seasons, '{0} season', '{0} seasons')}</span><button class="btn small" data-act="sign" data-id="${sp.id}">${T('SIGN DEAL')}</button></div>`}
    </div>`;
  }
  function sponsorLogo(name) {
    const f = UI_ART.sponsor[name];
    if (f) return `<img class="sp-logo" src="${f}" alt="" draggable="false">`;
    const ini = String(name).replace(/[^A-Za-z0-9 ]/g, '').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
    return `<span class="sp-logo txt">${esc(ini)}</span>`;
  }

  SCREENS.office = function () {
    const s = S();
    const slots = G.sponsorSlots();
    const canSign = s.sponsors.length < slots && s.sponsorOffers.length;
    let html = subBar('office', [['finances', T('FINANCES')], ['sponsors', T('SPONSORS') + ` <small>${s.sponsors.length}/${slots}</small>`, canSign ? '!' : '']]);
    if (sub.office === 'finances') {
      const costs = G.costsPerRace();
      const inc = G.sponsorIncome(), merch = M.merchIncome();
      html += `<div class="card"><h3>${icon('money', 'h')}${T('FINANCES PER RACE')}</h3>
        <div class="fin"><span>${T('Sponsors')}</span><span class="pos">+${money(inc)}</span></div>
        <div class="fin"><span>${T('Merchandise')}</span><span class="pos">+${money(merch)}</span></div>
        <div class="fin"><span>${T('Prize money (P1 → P12)')}</span><span class="pos">${money(G.prize(1))} &rarr; ${money(G.prize(12))}</span></div>
        <div class="fin"><span>${T('Driver salaries')}</span><span class="neg">-${money(costs.drivers)}</span></div>
        <div class="fin"><span>${T('Staff salaries')}</span><span class="neg">-${money(costs.staff)}</span></div>
        <div class="fin"><span>${T('Upkeep & running costs')}</span><span class="neg">-${money(costs.upkeep)}</span></div>
        ${costs.junior ? `<div class="fin"><span>${T('Junior team')}</span><span class="neg">-${money(costs.junior)}</span></div>` : ''}
        <div class="fin total"><span>${T('Net before prizes')}</span><span class="${inc + merch - costs.total < 0 ? 'neg' : 'pos'}">${money(inc + merch - costs.total)}</span></div>
      </div>
      ${fansCard()}
      <div class="card"><h3>${icon('star', 'h')}${T('REPUTATION')}</h3><div class="rep"><span style="width:${Math.round(s.rep)}%"></span></div>
        <div class="muted xs">${T('{0}/100 · Better results attract richer sponsors.', Math.round(s.rep))}</div></div>`;
      return html;
    }
    html += `<h2 class="sec">${icon('shield', 'h')}${T('SPONSORS ({0}/{1})', s.sponsors.length, slots)}</h2>`;
    if (!s.sponsors.length) html += `<div class="card muted xs">${T('No sponsors yet. Sign one below!')}</div>`;
    s.sponsors.forEach((sp) => { html += sponsorCard(sp, true); });
    html += `<h2 class="sec">${icon('money', 'h')}${T('OFFERS')}</h2>`;
    if (!s.sponsorOffers.length) html += `<div class="card muted xs">${T('No offers right now. New offers arrive every couple of races.')}</div>`;
    s.sponsorOffers.forEach((o) => { html += sponsorCard(o, false); });
    return html;
  };

  SCREENS.season = function () {
    const s = S();
    const tabs = [['standings', T('STANDINGS')], ['calendar', T('CALENDAR')], ['ladder', T('LADDER')], ['history', T('HISTORY')], ['cabinet', T('TROPHIES')]];
    let html = subBar('season', tabs);
    const tab = sub.season;
    if (tab === 'calendar') {
      html += '<div class="card list">' + s.calendar.map((ev, i) => {
        const tr = RCM.Track.get(s.classIdx, ev.track);
        let res = '';
        if (ev.done && ev.result) {
          res = ev.result.filter((r) => r.isPlayer).map((r) => r.dnf ? T('DNF') : 'P' + r.pos).join(' / ');
          res += `<div class="muted xs">${T('Won by {0}', esc(ev.result[0].name))}</div>`;
        } else if (i === s.raceIdx) res = `<b class="pos">${T('NEXT')}</b>`;
        return `<div class="cal ${i === s.raceIdx ? 'next' : ''} ${ev.done ? 'done' : ''}">
          ${mapTag(s.classIdx, ev.track, 40, ev.done ? '#888' : '#fff')}
          <div class="cal-info"><b>R${i + 1} ${ev.special ? '<span class="sp-tag">' + specialIcon(G.specialOf(ev)) + ' ' + T(G.specialOf(ev).name) + '</span> ' : ''}${esc(tr.name)}</b><div class="muted xs">${T(tr.character)}${G.cls().rules.weather ? ' &middot; ' + weatherIcon(ev.weather.chance) + ' ' + ev.weather.chance + '%' : ''}${ev.night ? ' &middot; ' + T('night') : ''}</div></div>
          <div class="cal-res">${res}</div></div>`;
      }).join('') + '</div>';
    } else if (tab === 'standings') {
      html += seg('standView', standView, [['teams', T('TEAMS')], ['drivers', T('DRIVERS')]]);
      if (standView === 'drivers') {
        html += '<div class="card table">' + G.sortedDrivers().map((d, i) => {
          const t = G.teamById(d.teamId);
          return `<div class="tr ${d.teamId === 'player' ? 'me' : ''}"><span class="p">${i + 1}</span><span class="stripe" style="background:${t.c1}"></span><span class="n">${esc(d.name)}<span class="muted xs"> ${esc(t.name)}</span></span><span class="w">${d.wins ? d.wins + 'W' : ''}</span><span class="pts">${d.pts}</span></div>`;
        }).join('') + '</div>';
      } else {
        const nemId = s.nemesis && s.nemesis.id;
        html += rivalCard();
        html += '<div class="card table">' + G.sortedTeams().map((t, i) => `<div class="tr ${t.isPlayer ? 'me' : ''} ${i < 3 ? 'promo' : ''} ${t.id === nemId ? 'nem' : ''}"><span class="p">${i + 1}</span><span class="stripe" style="background:${t.c1}"></span><span class="n">${esc(t.name)}${t.id === nemId ? ' <span class="nem-tag">&#9876;&#65039;</span>' : ''}</span><span class="w">${t.wins ? t.wins + 'W' : ''}</span><span class="pts">${t.pts}</span></div>`).join('') +
          `<div class="muted xs tbl-note">${T('Top 3 teams receive a promotion offer.')}</div></div>`;
      }
    } else if (tab === 'ladder') {
      html += classBanner(s.classIdx);
      html += '<div class="card list ladder-list">' + D.CLASSES.map((k, i) => {
        const st = i < s.classIdx ? 'done' : i === s.classIdx ? 'cur' : 'locked';
        return `<div class="lad ${st}">
          <div class="lad-spr">${spriteTag(k.vehicle, i <= s.classIdx ? LV().c1 : '#333344', i <= s.classIdx ? LV().c2 : '#222233', 2)}</div>
          <div class="lad-info"><b>${i + 1}. ${k.name}</b>${i === s.classIdx + 1 ? `<div class="muted xs">${T(k.desc)}</div>` : ''}${i === s.classIdx + 1 ? `<div class="xs muted">${ruleTags(k)}</div>` : ''}</div>
          <div class="lad-st">${st === 'done' ? '&#10003;' : st === 'cur' ? '&#9654;' : '&#128274;'}</div></div>`;
      }).join('') + '</div>';
    } else if (tab === 'cabinet') {
      html += cabinetHtml();
    } else {
      html += `<div class="card"><h3>${icon('flag', 'h')}${T('CAREER STATS')}</h3><div class="kv5">
        <div><b>${s.stats.races}</b><span>${T('Races')}</span></div><div><b>${s.stats.wins}</b><span>${T('Wins')}</span></div>
        <div><b>${s.stats.podiums}</b><span>${T('Podiums')}</span></div><div><b>${s.stats.titles}</b><span>${T('Team titles')}</span></div>
        <div><b>${s.stats.promotions}</b><span>${T('Promotions')}</span></div></div></div>`;
      if (!s.history.length) html += `<div class="card muted xs">${T('No completed seasons yet.')}</div>`;
      html += s.history.slice().reverse().map((h) => `<div class="card hist"><b>${h.year}</b> ${D.CLASSES[h.classIdx].name}
        <div class="xs">${T('Team: {0} ({1} pts)', ord(h.teamPos), h.pts)}${h.teamPos === 1 ? trophyImg(2, 'inline-art') : ''} &middot; ${T('Driver champion: {0}', esc(h.champName))}${h.driverChamp ? ' &#11088;' : ''}${h.goals ? ' &middot; &#127919; ' + h.goals.met + '/' + h.goals.total : ''}</div></div>`).join('');
    }
    return html;
  };
  function classBanner(ci) {
    const c = D.CLASSES[ci];
    return `<div class="card class-banner">${chapter(ci)}<div class="cb-text"><span class="xs">${T('Class {0} of {1}', ci + 1, D.CLASSES.length)}</span><b>${c.name}</b><span class="xs">${T(c.desc)}</span><span class="xs muted">${ruleTags(c)}</span></div></div>`;
  }
  // ---------- goals, achievements, trophy cabinet, hall of fame ----------
  // Achievement banners queue up (several unlocks never overlap) and wait
  // while a race is running.
  let achQ = [], achBusy = false, achEl = null;
  function drainAch() {
    if (current === 'race' || !RCM.Goals) return;
    RCM.Goals.takeNew().forEach((x) => achQ.push(x));
    if (!achBusy && achQ.length) nextAch();
  }
  function rewardText(r) {
    const out = [];
    if (r.money) out.push('+' + money(r.money));
    if (r.rep) out.push(T('+{0} reputation', r.rep));
    return out.join(' · ');
  }
  function nextAch() {
    const x = achQ.shift();
    if (!x) { achBusy = false; if (achEl) achEl.classList.remove('show'); return; }
    achBusy = true;
    const a = RCM.Goals.achDef(x.id);
    if (!achEl) { achEl = document.createElement('div'); achEl.className = 'ach-banner'; document.body.appendChild(achEl); }
    achEl.innerHTML = `<span class="ab-ic">${a.ic}</span><div class="ab-tx"><span class="xs">${T('ACHIEVEMENT UNLOCKED')}</span><b>${T(a.name)}</b><span class="xs">${T(a.desc)}</span>${x.money || x.rep ? `<span class="xs pos">${rewardText(x)}</span>` : ''}</div>`;
    achEl.classList.add('show');
    A.sfx('coin');
    setTimeout(() => { achEl.classList.remove('show'); setTimeout(nextAch, 400); }, 2800);
  }

  function goalProg(e) {
    if (e.k === 'pos') return ord(e.cur);
    if (e.k === 'rival') return e.cur + ':' + e.them;
    if (e.k === 'budget') return money(e.cur);
    return e.cur + '/' + e.tgt;
  }
  let goalsOpen = false;
  function goalsCard(compact) {
    const s = S();
    if (!s.goals) return '';
    const list = RCM.Goals.evaluate();
    const ach = Object.keys(s.ach || {}).length, tot = RCM.Goals.ACH.length;
    if (compact && !goalsOpen) {
      const met = list.filter((e) => e.ok).length;
      return `<div class="card goals-card compact" role="button" data-act="goalsToggle"><div class="card-head"><h3>${T('BOARD OBJECTIVES')}</h3>
        <span class="xs"><b class="${met ? 'pos' : ''}">${T('{0}/{1} met', met, list.length)}</b> &#9660;</span></div></div>`;
    }
    return `<div class="card goals-card"><div class="card-head"><h3>${T('BOARD OBJECTIVES')}</h3>
      ${compact ? `<button class="link" data-act="goalsToggle">${T('Less')} &#9650;</button>` : ''}<button class="link" data-act="goSub" data-tab="season" data-k="cabinet">${trophyImg(2, 'inline-art')} ${ach}/${tot} &#9654;</button></div>
      <ul class="goals">${list.map((e) => `<li class="${e.ok ? 'ok' : ''} ${e.sure ? 'sure' : ''}"><span class="gi">${e.ic}</span><span class="gt">${e.text}</span><b class="gp">${e.ok ? '&#10003; ' : ''}${goalProg(e)}</b></li>`).join('')}</ul>
      <div class="muted xs">${T('Met objectives pay money, reputation and research points at season end. Missing all of them costs reputation.')}</div></div>`;
  }

  function achCell(a, s) {
    const got = s.ach && s.ach[a.id];
    const hid = a.hidden && !got;
    return `<button class="ach ${got ? 'got' : 'lock'}" data-act="achInfo" data-id="${a.id}"><span class="ai">${hid ? '&#10067;' : a.ic}</span><span class="an">${hid ? '???' : T(a.name)}</span></button>`;
  }
  function hallHtml(extraRaces) {
    const h = RCM.Goals.hallView();
    const cn = (ci) => D.CLASSES[Math.min(ci, D.CLASSES.length - 1)].name;
    const cis = Object.keys(h.climb).map(Number).filter((ci) => ci > 0).sort((a, b) => b - a).slice(0, 3);
    const rec = (k, v) => `<div class="fin"><span>${k}</span><b>${v}</b></div>`;
    let html = `<div class="card hof"><h3>${T('HALL OF FAME')}</h3>
      ${rec(T('Most wins in a career'), h.best.wins ? h.best.wins.v + ' <span class="muted xs">' + esc(h.best.wins.team) + '</span>' : '-')}
      ${rec(T('Most titles in a career'), h.best.titles ? h.best.titles.v + ' <span class="muted xs">' + esc(h.best.titles.team) + '</span>' : '-')}
      ${cis.map((ci) => rec(T('Fastest climb to {0}', cn(ci)), plural(h.climb[ci].s, '{0} season', '{0} seasons') + ' <span class="muted xs">' + esc(h.climb[ci].team) + '</span>')).join('')}
      ${rec(T('Races over all careers'), h.races + (extraRaces || 0))}
      ${rec(T('Achievements unlocked (all careers)'), h.achAll + '/' + h.total)}</div>`;
    if (!h.careers.length) html += `<div class="card muted xs center">${T('No finished careers yet. Become a Legend or start a new career to fill the hall of fame.')}</div>`;
    html += h.careers.map((c) => `<div class="card hof-row ${c.legend ? 'legend' : ''}">
      <div class="hof-top"><span class="hof-name"><b>${esc(c.team)}</b><span class="hof-diff ${c.diff || 'normal'}">${diffName(c.diff || 'normal').toUpperCase()}</span></span><span class="hof-tag">${c.legend ? T('LEGEND') : T('ABANDONED')}</span></div>
      <div class="xs">${plural(c.seasons, '{0} season', '{0} seasons')} &middot; ${T('highest class: {0}', cn(c.cls))}</div>
      <div class="hof-stats"><span>${trophyImg(2, 'inline-art')} ${c.titles}</span><span>&#129351; ${c.wins}</span><span>${icon('flag', 'inline-art')} ${c.races}</span></div>
      ${c.best ? `<div class="xs muted">${T('Best driver: {0} ({1} wins)', esc(c.best.name), c.best.wins)}</div>` : ''}</div>`).join('');
    return html;
  }
  SCREENS.hall = function () {
    return `<div class="panel hall-panel">${hallHtml(0)}<button class="btn alt" data-act="goTitle">${T('BACK')}</button></div>`;
  };

  // ---------- daily challenge screens ----------
  let dailyFrom = 'title', dailyDrive = false, dailyRes = null;
  const WX_TXT = { dry: [weatherGlyph('sun'), 'Dry'], wet: [weatherGlyph('wet'), 'Wet track'], rain: [weatherGlyph('rain'), 'Dry start, rain later'], drying: [weatherGlyph('cloud'), 'Wet start, drying out'] };
  function dcHistory(st) {
    const base = DC.dayNum(st.key);
    let cells = '';
    for (let i = DC.HIST_MAX - 1; i >= 0; i--) {
      const k = DC.keyOfDay(base - i), e = st.hist.find((h) => h.k === k);
      const cls = !e ? 'none' : e.ok ? 'm' + e.tier : 'miss';
      cells += `<i class="dc-cell ${cls} ${i === 0 ? 'today' : ''}" title="${k}"></i>`;
    }
    return `<div class="dc-hist" aria-label="${T('Last 30 days')}">${cells}</div>`;
  }
  let dcCalBusy = false;
  SCREENS.daily = function () {
    const d = DC.today(), sc = d.sc, st = d.st, c = D.CLASSES[sc.classIdx], trk = RCM.Track.get(sc.classIdx, sc.track);
    const sp = sc.special ? D.SPECIALS.find((x) => x.id === sc.special) : null;
    const tp = sc.team, rv = DC.rivalInfo(sc), wx = WX_TXT[sc.special === 'rain' ? 'wet' : sc.weather.type];
    const rules = DC.medalRules(sc);
    // The first visit of a day tries the preset car a few times to set its strength (see daily.js).
    if (!DC.isCalibrated(sc)) {
      if (!dcCalBusy) { dcCalBusy = true; setTimeout(() => DC.calibrateAsync(sc, () => { dcCalBusy = false; if (current === 'daily') render(); }), 60); }
      return `<div class="card center dc-prep"><h3>${icon('calendar', 'inline-art')} ${T('DAILY CHALLENGE')}</h3><div class="dc-goal">${esc(DC.goalText(sc))}</div><div class="muted">${T("Preparing today's car...")}</div></div><button class="btn alt" data-act="dailyBack">${T('BACK')}</button>`;
    }
    let html = `<div class="card race-card hero has-bg">${chapter(sc.classIdx, tp)}
      <div class="rc-head"><span>${icon('calendar', 'inline-art')} ${T('DAILY CHALLENGE')}</span><span>${c.name}</span></div>
      <div class="rc-body">${mapTag(sc.classIdx, sc.track, 80, tp.c1)}
        <div class="rc-info"><div class="rc-track">${esc(trk.name)}</div>
          <div>${T(trk.character)} &middot; ${T('{0} laps', sc.laps)}</div>
          <div>${c.rules.weather || sc.special === 'rain' ? wx[0] + ' ' + T(wx[1]) : weatherGlyph('sun') + ' ' + T('Dry')}${sc.night ? ' &middot; ' + weatherGlyph('night') + ' ' + T('Night') : ''}</div>
          <div class="xs">${T('Start: P{0} of {1}', sc.grid, 12)}</div></div></div>
      ${sp ? `<div class="special-banner"><span class="sp-ico">${specialIcon(sp)}</span><div><b>${T(sp.name)}</b><div class="xs">${T(sp.desc)}</div></div></div>` : ''}
    </div>
    <div class="card dc-goal-card"><h3>${icon('flag', 'inline-art')} ${T('YOUR GOAL')}</h3>
      <div class="dc-goal big">${esc(DC.goalText(sc))}</div>
      ${rv ? `<div class="xs muted">${icon('flag', 'inline-art')} ${T('Rival: {0} ({1}), starts P{2}.', esc(rv.name), esc(rv.team), rv.slot)}</div>` : ''}
      <div class="dc-medals">${[1, 2, 3].map((k) => `<div class="${st.tier >= k ? 'got' : ''}"><span>${trophyImg(k - 1, 'inline-art')}</span><span class="xs">${rules[k - 1]}</span></div>`).join('')}</div>
      <div class="fin"><span>${T('Today')}</span><span>${st.entry ? (st.ok ? `<b class="pos">${medalTag(st.tier)}</b>` : `<span class="neg">${T('Goal missed (best: P{0})', st.entry.pos >= 99 ? '-' : st.entry.pos)}</span>`) : '<b class="dc-open">' + T('OPEN') + '</b>'}</span></div>
      <div class="muted xs">${S() ? T('The first goal reached today pays {0} to {1} into your career (plus research points for silver and gold).', money(DC.rewardPreview(1).money), money(DC.rewardPreview(3).money)) : T('Start a career to earn a small reward as well. The challenge is the same for everybody and never touches your career.')}</div>
    </div>
    <div class="card"><h3>${icon('team', 'h')}${T('YOUR TEAM')}</h3>
      <div class="dc-car">${['engine', 'chassis', 'aero', 'reliability'].map((k) => `<span class="dc-part"><span class="xs muted">${icon(PART_ICON[k], 'inline-art')}</span><b>${tp.car[k]}</b></span>`).join('')}</div>
      ${tp.drivers.map((dr, i) => `<div class="prep-head dc-driver"><span class="helmet sm" style="background:${dr.helmet}"></span><b>${esc(dr.name)}</b><span class="grow"></span><span class="muted xs">${i ? T('Teammate') : T('Your car')}</span></div><div class="prep-traits">${traitChips(dr, [])}</div>`).join('')}</div>
    <div class="card drive-pick"><h3>${icon('car', 'h')}${T('WHO DRIVES?')}</h3>
      <div class="tyre-pick"><button class="tyre-btn ${dailyDrive ? '' : 'on'}" data-act="dailyDrive" data-v="0">${T('WATCH')}</button><button class="tyre-btn ${dailyDrive ? 'on' : ''}" data-act="dailyDrive" data-v="1">${T('YOU in {0}', esc(tp.drivers[0].name))}</button></div>
      <div class="muted xs">${T('Goals count for your first car. Drive yourself: steer with the arrows, brake when the small sign under your speed turns red, and use the slipstream. Or watch and give orders.')}</div></div>
    <button class="btn big go" data-act="dailyStart">${st.tries ? T('TRY AGAIN') : T('START')} ${icon('flag', 'inline-art')}</button>
    <div class="card"><h3>${T('STREAK & MEDALS')}</h3>
      <div class="dc-stats"><div><b>${st.streak}</b><span class="xs muted">${T('Streak')}</span></div><div><b>${st.bestStreak}</b><span class="xs muted">${T('Best streak')}</span></div>
        <div><b>${trophyImg(0, 'inline-art')}${st.medals[1]}</b><span class="xs muted">${T('BRONZE')}</span></div><div><b>${trophyImg(1, 'inline-art')}${st.medals[2]}</b><span class="xs muted">${T('SILVER')}</span></div><div><b>${trophyImg(2, 'inline-art')}${st.medals[3]}</b><span class="xs muted">${T('GOLD')}</span></div></div>
      ${dcHistory(st)}
      <div class="xs muted center">${T('Last 30 days. A new challenge every day at midnight.')} <span class="dc-count">${T('Next in {0}', hms(DC.secondsToNext()))}</span></div></div>
    <button class="btn alt" data-act="dailyBack">${T('BACK')}</button>`;
    return html;
  };
  SCREENS.dailyres = function () {
    const o = dailyRes, sc = o.sc, out = o.out, ev = out.ev, st = DC.status(sc.key), rec = out.rec;
    const DF = RCM.Sim.DISPLAY_FACTOR;
    let html = `<div class="card dc-result ${ev.ok ? 'won' : 'lost'}">
      <div class="dc-medal-big">${ev.ok ? trophyImg(ev.tier - 1, 'inline-art') : icon('warning', 'inline-art')}</div>
      <h3 class="center">${ev.ok ? T('GOAL REACHED: {0}', DC.medalName(ev.tier)) : T('GOAL MISSED')}</h3>
      <div class="center">${esc(DC.goalText(sc))}</div>
      <div class="center xs muted">${esc(out.text)}</div></div>`;
    html += `<div class="card"><h3>${icon('flag', 'h')}${T('RACE RESULT')}</h3><div class="grid-list">${out.res.map((r) => {
      const gap = r.dnf ? '<span class="neg">' + T(r.dnf) + '</span>' : r.pos === 1 ? U.time(r.time * DF) : r.lapped ? T('+{0} LAP', 1) : U.gap(r.gap * DF);
      return `<div class="tr ${r.isPlayer ? 'me' : ''}"><span class="p">${r.dnf ? '-' : r.pos}</span><span class="n">${esc(r.name)}${r.fastest ? ' <b class="purple">&#9201;</b>' : ''}</span><span class="g">${gap}</span></div>`;
    }).join('')}</div></div>`;
    html += `<div class="card"><h3>${T('DAILY CHALLENGE')}</h3>
      <div class="fin"><span>${T('Best of today')}</span><span>${st.ok ? `<b class="pos">${medalTag(st.tier)}</b>` : T('no medal yet')}</span></div>
      ${rec.better && rec.tier ? `<div class="xs pos">${T('New best of the day!')}</div>` : st.ok ? `<div class="xs muted">${T('Your best of today stays.')}</div>` : ''}
      <div class="fin"><span>${T('Streak')}</span><span>${icon('bolt', 'inline-art')} ${st.streak}${rec.first && st.streak > 1 ? ' <b class="pos">+1</b>' : ''}</span></div>
      <div class="fin"><span>${T('Medals in total')}</span><span>${st.medalCount}</span></div>
      ${out.reward ? `<div class="fin"><span>${T('Reward paid into your career')}</span><span class="pos">+${money(out.reward.money)}${out.reward.rp ? ' &middot; +' + out.reward.rp + ' RP' : ''}</span></div>` : ''}
      ${!S() && rec.first ? `<div class="xs muted">${T('No career running: no reward this time.')}</div>` : ''}
      ${!S() ? rec.ach.map((id) => { const a = RCM.Goals.achDef(id); return `<div class="fin"><span>${a.ic} ${T('Achievement unlocked: {0}', T(a.name))}</span></div>`; }).join('') : ''}
      <div class="xs muted center">${T('Next challenge in')} <span class="dc-count">${T('Next in {0}', hms(DC.secondsToNext()))}</span></div></div>
      <button class="btn big go" data-act="dailyStart">${T('TRY AGAIN')} ${icon('flag', 'inline-art')}</button>
      <button class="btn alt" data-act="dailyOpen">${T('CHALLENGE DETAILS')}</button>
      <button class="btn alt" data-act="dailyBack">${T('BACK')}</button>`;
    return html;
  };

  // Photo album (saved from the photo mode in the race view; own storage key).
  function albumHtml() {
    const list = RCM.RaceLife ? RCM.RaceLife.album() : [];
    return `<div class="card album"><h3>&#128247; ${T('PHOTO ALBUM')} <span class="muted xs">${list.length}/${RCM.RaceLife ? RCM.RaceLife.ALBUM_MAX : 6}</span></h3>` +
      (list.length ? `<div class="album-grid">${list.map((p) => `<div class="ph"><button class="ph-img" data-act="photoView" data-id="${esc(p.id)}"><img alt="" src="${p.img}"></button>
        <div class="ph-cap"><span class="xs muted">${esc(p.title || '')}</span><button class="btn-mini ph-del" data-act="photoDel" data-id="${esc(p.id)}" aria-label="${T('DELETE')}">&#128465;</button></div></div>`).join('')}</div>`
        : `<div class="muted xs center">${T('No photos yet. Tap the camera button during a race.')}</div>`) + '</div>';
  }

  const cabOpen = { ach: false, hof: false };
  function cabinetHtml() {
    const s = S();
    const tro = (inner, lab, sub) => `<div class="tro">${inner}<span>${lab}</span><span class="muted">${sub}</span></div>`;
    const row = (items, emptyHtml) => `<div class="cab-row ${items.length ? '' : 'empty'}">${items.length ? items.join('') : emptyHtml}</div>`;
    const plate = (txt, n) => `<div class="plate"><span>${txt}</span>${n != null ? `<b>${n}</b>` : ''}</div>`;
    const top = s.history.filter((h) => h.teamPos <= 3);
    const titles = s.history.filter((h) => h.teamPos === 1).length;
    let html = `<div class="card cabinet vitrine"><h3>${T('TROPHY CABINET')}</h3>`;
    html += plate(T('Championships'), titles) + row(
      top.map((h) => tro(trophyImg(trophyFor(h.teamPos, h.classIdx)), h.year, D.CLASSES[h.classIdx].short)),
      [0, 1, 2].map((k) => trophyImg(k, 'ghost')).join('') + `<div class="muted xs center grow">${T('Finish in the top 3 of a season to win a trophy.')}</div>`);
    const tr = (s.trophies || []).slice().sort((a, b) => a.pos - b.pos || b.year - a.year);
    html += plate(T('Special events'), tr.length) + row(
      tr.map((x) => {
        const sp = D.SPECIALS.find((y) => y.id === x.id) || { name: '' };
        return `<div class="tro" title="${esc(T(sp.name))}"><span class="sp-cup">${specialIcon(sp)}<i class="medal m${x.pos}">${x.pos === 1 ? '&#129351;' : x.pos === 2 ? '&#129352;' : '&#129353;'}</i></span><span>${x.year}</span><span class="muted">${D.CLASSES[x.classIdx] ? D.CLASSES[x.classIdx].short : ''}</span></div>`;
      }),
      `<div class="muted xs center grow">${T('Finish on the podium of a special event.')}</div>`);
    const N = s.nemesis, won = N ? N.seasonsWon : 0;
    const duel = [];
    for (let i = 0; i < Math.min(won, 10); i++) duel.push(`<div class="tro"><span class="sp-cup">&#9876;&#65039;</span></div>`);
    html += plate(T('Rival seasons won'), won) + row(duel, `<div class="muted xs center grow">${N ? T('Beat {0} over a whole season.', esc(N.name)) : '-'}</div>`);
    const recs = Object.keys(s.tt || {}).filter((k) => s.tt[k] && typeof s.tt[k].best === 'number').sort((a, b) => (s.tt[b].at || 0) - (s.tt[a].at || 0)).slice(0, 8);
    html += plate(T('Time trial records'), Object.keys(s.tt || {}).length);
    html += recs.length ? `<div class="cab-tt">${recs.map((k) => {
      const [ci, ti] = k.split(':').map(Number);
      let nm = '';
      try { nm = RCM.Track.get(ci, ti).name; } catch (e) { nm = '#' + ti; }
      return `<div class="tt-rec"><span class="muted xs">${D.CLASSES[ci] ? D.CLASSES[ci].short : ''}</span><span class="n">${esc(nm)}</span><b>${U.time(s.tt[k].best * RCM.Sim.DISPLAY_FACTOR)}</b></div>`;
    }).join('')}</div>` : `<div class="cab-row empty"><div class="muted xs center grow">${T('Set a best lap in a time trial.')}</div></div>`;
    html += '</div>';
    html += albumHtml();

    const A_ = RCM.Goals.ACH, got = A_.filter((a) => s.ach && s.ach[a.id]).length;
    const hv = RCM.Goals.hallView();
    const head = (k, title, info) => `<div class="card-head cab-toggle" role="button" data-act="cabToggle" data-k="${k}"><h3>${title}</h3><span class="xs muted">${info} ${cabOpen[k] ? '&#9650;' : '&#9660;'}</span></div>`;
    html += `<div class="card">${head('ach', T('ACHIEVEMENTS'), `${got}/${A_.length}`)}
      ${cabOpen.ach ? `<div class="xs muted">${T('all careers: {0}', hv.achAll)}</div><div class="ach-grid">${A_.map((a) => achCell(a, s)).join('')}</div>` : ''}</div>`;
    html += `<div class="card">${head('hof', T('HALL OF FAME'), `${hv.careers.length} ${T('careers')}`)}</div>`;
    if (cabOpen.hof) html += hallHtml(s.stats.races);
    return html;
  }

  // ---------- race weekend ----------
  // Setup wording per vehicle: soapbox/kart get simpler words.
  function setupWords(c) {
    const veh = c.vehicle || c.id;
    if (veh === 'soapbox') return { w: ['Ballast', 'LIGHT', 'HEAVY'], g: ['Wheels', 'BIG', 'SMALL'], u: ['Steering', 'SOFT', 'DIRECT'] };
    if (veh === 'kart') return { w: ['Ballast', 'LIGHT', 'HEAVY'], g: ['Gearing', 'LONG', 'SHORT'], u: ['Steering', 'SOFT', 'DIRECT'] };
    return { w: ['Wings', 'LOW DF', 'HIGH DF'], g: ['Gearing', 'LONG', 'SHORT'], u: ['Suspension', 'SOFT', 'STIFF'] };
  }
  const DIMS = ['w', 'g', 'u'];
  // Driver feedback after a practice run (dir: -1 value too low, +1 too high).
  function fbText(dim, f, c) {
    const veh = c.vehicle || c.id, simple = veh === 'soapbox' || veh === 'kart', soap = veh === 'soapbox';
    if (!f.dir) return T('Feels good.');
    const M = {
      w: f.dir < 0 ? (simple ? 'Sliding in the slow corners. More ballast!' : 'Understeer in the slow corners. More wing!')
        : (simple ? 'Sluggish on the straight. Less ballast!' : 'Top speed lacking on the straight. Less wing!'),
      g: f.dir < 0 ? (soap ? 'Slow away from the corners. Smaller wheels!' : 'Sluggish out of the slow corners. Shorter gears!')
        : (soap ? 'Running out of speed on the straight. Bigger wheels!' : 'Hitting the limiter on the straight. Longer gears!'),
      u: f.dir > 0 ? (simple ? 'Too twitchy over the bumps. Softer steering!' : 'Too nervous over the kerbs. Softer!')
        : (simple ? 'Lazy in the quick bends. More direct steering!' : 'Wallows in quick direction changes. Stiffer!')
    };
    return T(M[dim]) + ' <span class="muted">' + T(f.big ? '(a lot)' : '(a bit)') + '</span>';
  }
  const lapTxt = (x) => x == null ? '–' : U.time(x);
  function hasStrategy(c) { return c.rules.tires || c.rules.energy !== 'none'; }

  SCREENS.prerace = function () {
    const s = S(), c = G.cls();
    const ev = s.calendar[s.raceIdx];
    const tr = RCM.Track.get(s.classIdx, ev.track);
    const ps = G.practiceState();
    const hint = G.engineerHint(tr);
    const W = setupWords(c);
    const eng = s.staff.engineer ? esc(s.staff.engineer.name.split(' ')[0]) : T('Engineer');
    let html = `<div class="card race-card hero has-bg">${chapter(s.classIdx)}
      <div class="rc-head"><span>${T('ROUND {0} · PRACTICE', s.raceIdx + 1)}</span><span>${c.short}</span></div>
      ${specialBanner(ev)}
      <div class="rc-body">${mapTag(s.classIdx, ev.track, 96, s.team.c1)}
      <div class="rc-info"><div class="rc-track">${esc(tr.name)}</div><div>${T('{0} track', T(tr.character))} &middot; ${T('{0} laps', G.raceLaps(ev))}</div>
      <div>${c.rules.weather ? weatherIcon(ev.weather.chance) + ' ' + T('Rain chance {0}%', ev.weather.chance) : weatherGlyph('sun') + ' ' + T('Always dry')}</div>${ev.night ? '<div>' + weatherGlyph('night') + ' ' + T('Race into the night') + '</div>' : ''}
      <div class="xs">${suitLine(ev)}</div></div></div>
      <div class="engineer">&#128295; <b>${eng}:</b> ${T('"The green band is my best guess. Every practice run narrows it. Fine-tune by the driver feedback."')}
        <div class="runs">${T('Practice runs left: <b>{0}/{1}</b>', ps.runsLeft, ps.runsMax)} &middot; ${T('Engineer confidence: <b>{0} %</b>', hint.conf)}</div></div>
    </div>`;
    [0, 1].forEach((k) => {
      const d = s.drivers[k];
      const p = ps.prep[k], pr = ps.prac[k];
      html += `<div class="card prep">
        <div class="prep-head"><span class="helmet sm" style="background:${d.helmet}"></span><b>${esc(d.name)}</b><span class="grow"></span><span class="muted xs">${T('Best')}</span><b class="lapv">${lapTxt(pr.best)}</b></div>
        <div class="prep-traits">${traitChips(d, hotTraits('prep'))}</div>${traitHint(d, hotTraits('prep').filter((x) => x !== 'quali'))}${dmgWarn(k)}`;
      DIMS.forEach((dim) => {
        const h = hint[dim], v = p.setup[dim];
        const band = `background-image:linear-gradient(90deg,#45456a ${h.lo}%,#3fbf6a ${h.lo}%,#3fbf6a ${h.hi}%,#45456a ${h.hi}%)`;
        html += `<div class="srow"><span class="sl">${T(W[dim][0])}</span><div class="sbox">
          <input type="range" min="0" max="100" step="1" value="${v}" class="slider band" style="${band}" aria-label="${T(W[dim][0])} ${esc(d.name)}" data-act-input="setup" data-k="${k}" data-dim="${dim}">
          <div class="slider-lbl"><span>${T(W[dim][1])}</span><span>${T(W[dim][2])}</span></div></div>
          <b class="setv" id="setv${k}${dim}">${v}</b></div>`;
      });
      if (pr.fb) {
        html += `<div class="fb"><div class="xs muted">${T('Run {0}: {1}', pr.runs, lapTxt(pr.last))}</div>${DIMS.map((dim) => `<div class="fbl"><b>${T(W[dim][0])}:</b> ${fbText(dim, pr.fb[dim], c)}</div>`).join('')}</div>`;
      }
      html += `<div class="seg-row mt"><button class="btn small alt" data-act="engSetup" data-k="${k}">&#128295; ${T('ENGINEER SETUP')}</button>
        <button class="btn small ${ps.runsLeft > 0 ? '' : 'disabled-soft'}" data-act="pracRun" data-k="${k}">&#9201; ${T('PRACTICE RUN')}</button></div>
      </div>`;
    });
    html += `<button class="btn big" data-act="quali">${T('QUALIFYING')} &#9654;</button><button class="btn alt" data-act="tab" data-tab="hq">${T('BACK TO HQ')}</button>`;
    return html;
  };

  function weatherLine(c, w) {
    if (!c.rules.weather) return weatherGlyph('sun') + ' ' + T('Perfect conditions.');
    return {
      dry: weatherGlyph('sun') + ' ' + T('Dry race expected.'), wet: weatherGlyph('wet') + ' ' + T('WET race! Wet tyres recommended.'),
      rain: weatherGlyph('rain') + ' ' + T('Dry start, but rain is coming...'), drying: weatherGlyph('cloud') + ' ' + T('Wet start, track will dry out.')
    }[w.type];
  }
  function driverHead(d, extra, stage) {
    const hot = stage ? hotTraits(stage) : [];
    return `<div class="prep-head"><span class="helmet sm" style="background:${d.helmet}"></span><b>${esc(d.name)}</b><span class="grow"></span>${extra || ''}</div>` +
      (stage ? `<div class="prep-traits">${traitChips(d, hot)}</div>${traitHint(d, hot)}` : '');
  }
  const gridPos = (id) => weekend.grid.findIndex((e) => e.id === id) + 1;

  // Watch as team boss, or take the wheel of one of the two cars.
  function driveNote() {
    const s = S(), k = weekend.drive;
    return `<div class="card drive-note xs">&#127918; ${k >= 0 && s.drivers[k] ? T('You drive {0} yourself.', esc(s.drivers[k].name)) : T('You watch as team boss.')} <span class="muted">${T('(chosen before qualifying)')}</span></div>`;
  }
  function drivePick() {
    const s = S();
    if (weekend.drive == null) weekend.drive = -1;   // asked once per weekend (qualifying screen), default: watch
    const opt = (k, label) => `<button class="tyre-btn ${weekend.drive === k ? 'on' : ''}" data-act="drivePick" data-k="${k}">${label}</button>`;
    return `<div class="card drive-pick"><h3>${icon('car', 'h')}${T('WHO DRIVES?')}</h3>
      <div class="tyre-pick">${opt(-1, T('WATCH'))}${[0, 1].map((k) => s.drivers[k] ? opt(k, T('YOU in {0}', esc(s.drivers[k].name))) : '').join('')}</div>
      <div class="muted xs">${T('Drive yourself: steer with the arrows. The small sign under your speed turns yellow before a corner and red when you must brake. If the car slides, a short tag above it tells you why. Stay behind a car to charge the slipstream, then pull out for a slingshot. Your car upgrades still count.')}</div></div>`;
  }

  // Solo drive run (time trial, driven qualifying lap) in the race view: one car,
  // dry track, Medium tyres, the practice speed scale. o = { entry, track, laps,
  // ghost, title, exit, night }; done(race, aborted).
  const TT_LAPS = 3;
  function runSolo(o, done) {
    const s = S();
    const e = Object.assign({}, o.entry, { manual: true, tyre: 'M', plan: null });
    const race = RCM.Sim.create({ classIdx: s.classIdx, track: o.track, laps: o.laps, raceSeconds: 60, entries: [e], seed: (Math.random() * 1e9) | 0,
      weather: { type: 'dry' }, solo: true, K: RCM.Sim.practiceK(o.track, s.classIdx) });
    current = 'race';
    renderTop();
    screenEl.className = 'screen screen-race';
    RCM.RaceView.start(screenEl, { race: race, night: !!o.night, drive: e.id, solo: { ghost: o.ghost || null, title: o.title, exit: !!o.exit }, onFinish: done });
  }

  SCREENS.quali = function () {
    const s = S(), c = G.cls();
    let html = `<div class="card"><h3>${icon('flag', 'h')}${T(weekend.grid ? 'QUALIFYING RESULT' : 'QUALIFYING')}</h3><div class="weather-now">${weatherLine(c, weekend.weather)}</div>`;
    if (weekend.grid) {
      html += `<div class="grid-list cols2" style="grid-template-rows:repeat(${Math.ceil(weekend.grid.length / 2)},auto)">${weekend.grid.map((e, i) => `<div class="tr ${e.isPlayer ? 'me' : ''}"><span class="p">${i + 1}</span><span class="stripe" style="background:${e.color}"></span><span class="n">${esc(e.name)}</span></div>`).join('')}</div></div>`;
      [0, 1].forEach((k) => {
        const d = s.drivers[k], e = weekend.grid.find((x) => x.id === d.id);
        let msg = e.qmode === 'push' ? (e.qMistake ? '<span class="neg">' + T('Push lap: mistake! Lost time.') + '</span>' : '<span class="pos">' + T('Push lap: nailed it!') + '</span>') : T('Safe lap, clean and tidy.');
        if (weekend.qTimes && weekend.qDriven === d.id) {
          const DF = RCM.Sim.DISPLAY_FACTOR, my = weekend.qTimes[d.id], pole = weekend.qTimes[weekend.grid[0].id];
          msg = '&#127918; ' + T('Your lap: {0}', isFinite(my) ? U.time(my * DF) : '--:--.---') + (weekend.grid[0].id === d.id ? ' &middot; <span class="pos">' + T('POLE!') + '</span>'
            : ' &middot; ' + T('Pole: {0} ({1})', U.time(pole * DF), isFinite(my) ? U.gap((my - pole) * DF) : '-'));
        }
        html += `<div class="card prep">${driverHead(d, `<b class="pos">P${gridPos(d.id)}</b>`)}<div class="xs">${msg}</div></div>`;
      });
      html += hasStrategy(c) ? `<button class="btn big" data-act="toStrategy">${T('RACE STRATEGY')} &#9654;</button>`
        : driveNote() + `<button class="btn big go" data-act="startRace">${T('START RACE')} ${icon('flag', 'inline-art')}</button>`;
      return html;
    }
    html += `<div class="muted xs">${T('One flying lap each. A push lap is faster on average, but a mistake costs a lot.')}</div></div>`;
    html += drivePick();
    [0, 1].forEach((k) => {
      const d = s.drivers[k], p = weekend.prep[k];
      const risk = Math.round(RCM.Sim.pushRisk(d) * 100);
      const canDrive = weekend.drive === k, driving = canDrive && p.qmode === 'drive';
      html += `<div class="card prep">${driverHead(d, '', 'quali')}
        <div class="seg">${[['safe', 'SAFE LAP'], ['push', 'PUSH LAP']].map(([v, l]) => `<button class="${p.qmode === v || (v === 'safe' && p.qmode === 'drive' && !canDrive) ? 'on' : ''}" data-act="qmode" data-k="${k}" data-v="${v}">${T(l)}</button>`).join('')}</div>
        ${canDrive ? `<button class="btn small q-drive ${driving ? 'on' : 'alt'}" data-act="qmode" data-k="${k}" data-v="drive">&#127918; ${T('DRIVE THE LAP')}</button>` : ''}
        <div class="xs muted">${driving ? T('You drive one flying lap alone. Your time decides your grid slot.') : T('Mistake risk on a push lap: ~{0}%', risk)}</div></div>`;
    });
    html += `<button class="btn big" data-act="doQuali">${T('GO QUALIFYING')} &#9201;</button>`;
    return html;
  };

  // Pre-race weather radar: forecast over the whole race with its uncertainty.
  function radarCard(c) {
    if (!c.rules.weather || !weekend.weather || !RCM.RaceLife) return '';
    const s = S(), ev = s.calendar[s.raceIdx], secs = G.raceSeconds(ev), laps = G.raceLaps(ev);
    const fc = RCM.RaceLife.forecast({ w: weekend.weather, seconds: secs, now: 0, eng: s.staff.engineer ? s.staff.engineer.rating : 1, seed: weekend.seed, chance: ev.weather.chance || 0 });
    return `<div class="radar-pre">${RCM.RaceLife.radarHtml(fc, 0, secs, laps, true)}<div class="xs muted">${T('Radar: the band shows how sure your engineer is. It sharpens as the race goes on.')}</div></div>`;
  }

  SCREENS.strategy = function () {
    const s = S(), c = G.evCls(), r = c.rules;
    let html = `<div class="card"><h3>${icon('tyre', 'h')}${T('RACE STRATEGY')}</h3><div class="weather-now">${weatherLine(c, weekend.weather)}</div>${radarCard(c)}
      <div class="muted xs">${T('Auto settings are fine. Tweak them to gain an edge.')}</div></div>`;
    [0, 1].forEach((k) => {
      const d = s.drivers[k], p = weekend.prep[k], pl = p.plan;
      html += `<div class="card prep">${driverHead(d, `<b class="pos">P${gridPos(d.id)}</b>`, 'race')}${dmgWarn(k)}`;
      if (r.tires) {
        const comps = ['S', 'M', 'H'].concat(r.weather ? ['W'] : []);
        const life = G.tyreLife(d);
        html += `<div class="lbl xs muted">${T('Starting tyre')}</div><div class="tyre-pick">${comps.map((t) => `<button class="tyre-btn ${p.tyre === t ? 'on' : ''}" data-act="tyre" data-k="${k}" data-t="${t}"><i style="background:${D.TYRES[t].color}"></i>${T(D.TYRES[t].name)}</button>`).join('')}</div>
          <div class="xs eng-note">&#128295; ${T('Tyre life: Soft ~{0}, Medium ~{1}, Hard ~{2} of {3} laps.', life.S, life.M, life.H, c.laps)}</div>`;
      }
      if (r.pits && r.tires) {
        html += `<div class="lbl xs muted">${T('Pit plan')}</div><div class="seg">${[['auto', 'AUTO'], [0, 'NO STOP'], [1, '1 STOP'], [2, '2 STOPS']].map(([v, l]) => `<button class="${pl.stops === v ? 'on' : ''}" data-act="plan" data-k="${k}" data-key="stops" data-v="${v}">${T(l)}</button>`).join('')}</div>`;
        const laps = G.planLaps(pl.stops, pl.lap, c.laps);
        if (laps) html += `<div class="stepper"><span class="xs">${T('Box on lap')}</span><button class="btn-mini" data-act="stopLap" data-k="${k}" data-d="-1">&minus;</button><b>${laps.join(' + ')}</b><button class="btn-mini" data-act="stopLap" data-k="${k}" data-d="1">+</button></div>`;
        else if (pl.stops === 'auto') html += `<div class="xs muted">${T('Auto: stay out, box only when the tyres are gone.')}</div>`;
        html += `<div class="lbl xs muted">${T('Fuel load')}</div><div class="seg">${[['full', 'FULL TANK'], ['light', 'LIGHT (FASTER)']].map(([v, l]) => `<button class="${pl.fuel === v ? 'on' : ''}" data-act="plan" data-k="${k}" data-key="fuel" data-v="${v}">${T(l)}</button>`).join('')}</div>`;
        if (pl.fuel === 'light') html += `<div class="xs ${pl.stops === 0 ? 'neg' : 'muted'}">${T('Light tank: must refuel at a stop (about 60% distance).')}</div>`;
      }
      if (r.energy !== 'none') {
        html += `<div class="lbl xs muted">${T(r.energy === 'battery' ? 'Battery plan (auto-assist)' : 'Boost plan (auto-assist)')}</div><div class="seg">${[[0, 'CAREFUL'], [1, 'BALANCED'], [2, 'AGGRESSIVE']].map(([v, l]) => `<button class="${pl.energy === v ? 'on' : ''}" data-act="plan" data-k="${k}" data-key="energy" data-v="${v}">${T(l)}</button>`).join('')}</div>`;
      }
      html += `</div>`;
    });
    html += `<div class="sticky-go">${driveNote()}<button class="btn big go" data-act="startRace">${T('START RACE')} ${icon('flag', 'inline-art')}</button></div>`;
    return html;
  };

  // ---------- strategy debrief ----------
  function setupScore(dev) { return Math.max(0, Math.round(100 - Math.abs(dev) * 2)); }
  function pitVerdict(r, info, c) {
    const st = r.stints || [];
    const out = [];
    if (c.rules.tires && !c.rules.pits) {
      const last = st[st.length - 1];
      out.push(last && last.wear > 1 ? T('Tyres were finished before the flag. A harder compound or SAVE mode would help.') : T('Tyres lasted the distance.'));
    } else if (c.rules.tires) {
      if (info.wetLap) {
        const w = st.find((x, i) => i > 0 && x.tyre === 'W');
        if (!w) out.push(info.wetLap < c.laps ? T('Rain from lap {0}: staying on slicks cost time.', info.wetLap) : T('The rain came too late to matter.'));
        else {
          const lag = (w.from - 1) - info.wetLap;
          out.push(lag <= 0 ? T('Great call: wets on as the rain came (lap {0}).', info.wetLap) : T('Wets {0} lap(s) late (ideal: lap {1}).', lag, info.wetLap));
        }
      } else if (info.dryLap) {
        const sl = st.find((x, i) => i > 0 && x.tyre !== 'W');
        if (!sl) out.push(T('Track dried from lap {0}: slicks would have been faster.', info.dryLap));
        else {
          const lag = (sl.from - 1) - info.dryLap;
          out.push(lag <= 0 ? T('Great call: slicks on as the track dried (lap {0}).', info.dryLap) : T('Slicks {0} lap(s) late (ideal: lap {1}).', lag, info.dryLap));
        }
      } else {
        const cliff = st.find((x) => x.wear > 1);
        const early = st.slice(0, -1).find((x) => x.wear < 0.45);
        if (cliff) out.push(T('Tyres went over the cliff. Box earlier (around lap {0}).', cliff.cliff || cliff.to));
        else if (early) out.push(T('Early stop on lap {0}: tyres still had {1}% left.', early.to, Math.round((1 - early.wear) * 100)));
        else if (!(r.pitLaps || []).length) out.push(T('No stop needed: good tyre management.'));
        else out.push(T('Good stop timing (lap {0}).', r.pitLaps.join(', ')));
      }
    }
    if (r.fuelOut) out.push('<span class="neg">' + T('Ran out of fuel!') + '</span>');
    return out.join(' ');
  }
  function debriefCard() {
    const s = S(), c = G.cls(), W = setupWords(c);
    const info = weekend.raceInfo || {};
    const mine = weekend.results.filter((r) => r.isPlayer);
    if (!mine.length) return '';
    let html = `<div class="card debrief"><h3>${icon('gear', 'h')}${T('STRATEGY DEBRIEF')}</h3>`;
    mine.forEach((r) => {
      const dv = r.setupDev || { w: 0, g: 0, u: 0 };
      html += `<div class="db-drv"><div class="db-head"><b>${esc(r.name)}</b><span class="muted xs">${r.dnf ? T(r.dnf) : 'P' + r.pos} &middot; ${T('grid P{0}', r.grid)}${r.qmode === 'push' ? ' &middot; ' + T('push lap') : r.qmode === 'drive' ? ' &middot; ' + T('driven lap') : ''}</span></div>
        <div class="db-setup">${DIMS.map((dim) => {
          const sc = setupScore(dv[dim]);
          const arrow = sc >= 90 ? '&#10003;' : dv[dim] < 0 ? '&#9650;' : '&#9660;';
          const col = sc >= 90 ? 'var(--good)' : sc >= 65 ? '#f2c94c' : 'var(--bad)';
          return `<div class="dbs" title="${T(W[dim][0])}"><span>${T(W[dim][0])}</span><span class="dbb"><i style="width:${sc}%;background:${col}"></i></span><b style="color:${col}">${sc}% ${arrow}</b></div>`;
        }).join('')}</div>`;
      if (c.rules.tires && r.stints) {
        html += `<div class="xs db-tyres">${r.stints.map((x) => `<span class="nowrap"><i class="tdot" style="background:${D.TYRES[x.tyre].color}"></i>${T('L{0}–{1}', x.from, Math.max(x.from, x.to))} <span class="muted">${Math.round(Math.min(1, x.wear) * 100)}%</span></span>`).join(' &rarr; ')}</div>`;
      }
      const v = pitVerdict(r, info, c);
      if (v) html += `<div class="xs">${v}</div>`;
      html += `</div>`;
    });
    html += `<div class="muted xs">${T('&#9650; = go higher next time, &#9660; = go lower.')}</div></div>`;
    return html;
  }

  SCREENS.results = function () {
    const s = S();
    const rep = s.lastResult;
    const res = weekend.results;
    const net = rep.prize + rep.sponsor + rep.bonus - rep.costs;
    let html = `<div class="card"><h3>${icon('flag', 'h')}${T('RACE RESULT')}</h3><div class="grid-list">${res.map((r) => {
      const t = G.teamById(r.teamId);
      const gap = r.dnf ? '<span class="neg">' + T(r.dnf) + '</span>' : r.pos === 1 ? U.time(r.time * RCM.Sim.DISPLAY_FACTOR) : r.lapped ? T('+{0} LAP', 1) : U.gap(r.gap * RCM.Sim.DISPLAY_FACTOR);
      return `<div class="tr ${r.isPlayer ? 'me' : ''}"><span class="p">${r.dnf ? '-' : r.pos}</span><span class="stripe" style="background:${t.c1}"></span><span class="n">${esc(r.name)}${t.nemesis ? ' <span class="nem-tag">&#9876;&#65039;</span>' : ''}${r.fastest ? ' <b class="purple">&#9201;</b>' : ''}</span><span class="g">${gap}</span><span class="pts">${r.points ? '+' + r.points : ''}</span></div>`;
    }).join('')}</div></div>`;
    if (rep.special) {
      const sp = D.SPECIALS.find((x) => x.id === rep.special);
      html = `<div class="special-banner big">${rep.trophy ? trophyImg(3 - rep.trophy, 'inline-art') : `<span class="sp-ico">${specialIcon(sp)}</span>`}<div><b>${T(sp.name)}</b>
        <div class="xs">${rep.trophy ? T('Trophy won: {0} place!', ord(rep.trophy)) : T('No trophy this time. Prize money x{0} all the same.', sp.prize)}</div></div></div>` + html;
    }
    if (rep.nemesis) {
      const nm = rep.nemesis, pos = (p) => p === 99 ? T('DNF') : 'P' + p;
      html += `<div class="card rival-res ${nm.won ? 'won' : 'lost'}">&#9876;&#65039; <b>${esc(nm.name)}</b>: ${nm.won ? T('beaten! ({0} vs {1})', pos(nm.me), pos(nm.them)) : T('ahead of us ({0} vs {1})', pos(nm.them), pos(nm.me))}${nm.bet ? ' &middot; ' + (nm.won ? T('bet won: +{0}', money(nm.bet * 2)) : T('bet lost')) : ''}</div>`;
    }
    html += debriefCard();
    html += damageCard(rep.damage);
    html += `<div class="card"><h3>${icon('money', 'h')}${T('PAYDAY')}</h3>
      <div class="fin"><span>${T('Prize money')}</span><span class="pos">+${money(rep.prize)}</span></div>
      <div class="fin"><span>${T('Sponsors')}</span><span class="pos">+${money(rep.sponsor)}</span></div>
      ${rep.bonus ? `<div class="fin"><span>${T('Sponsor bonuses')}</span><span class="pos">+${money(rep.bonus)}</span></div>` : ''}
      ${rep.lines.map((l) => `<div class="muted xs">${esc(l)}</div>`).join('')}
      ${rep.merch ? `<div class="fin"><span>${T('Merchandise')}</span><span class="pos">+${money(rep.merch)}</span></div>` : ''}
      ${rep.junior && rep.junior.prize ? `<div class="fin"><span>${T('Junior team prize money')}</span><span class="pos">+${money(rep.junior.prize)}</span></div>` : ''}
      <div class="fin"><span>${T('Salaries & upkeep')}</span><span class="neg">-${money(rep.costs)}</span></div>
      <div class="fin total"><span>${T('Net')}</span><span class="${net < 0 ? 'neg' : 'pos'}">${money(net)}</span></div>
      <div class="fin"><span>${T('Reputation')}</span><span>${rep.repDelta >= 0 ? '+' : ''}${rep.repDelta}</span></div>
      ${rep.fans != null ? `<div class="fin"><span>${T('Fans')}</span><span class="${rep.fans < 0 ? 'neg' : 'pos'}">${rep.fans >= 0 ? '+' : '&minus;'}${num(Math.abs(rep.fans))} <span class="muted xs">(${num(S().fans)})</span></span></div>` : ''}
      ${rep.junior ? `<div class="muted xs jr-line">&#127793; ${esc(rep.junior.line)}</div>` : ''}
      ${rep.rp != null ? `<div class="fin"><span>${T('Research points')}</span><span class="pos">+${rep.rp.toFixed(1)}</span></div>` : ''}
      ${(rep.projectsDone || []).map((p) => `<div class="muted xs">&#128295; ${T('Project finished: {0} +1 level', T(D.PARTS.find((x) => x.id === p).name))}</div>`).join('')}
    </div>
    <button class="btn big" data-act="afterResults">${T('CONTINUE')}</button>`;
    return html;
  };

  SCREENS.legacy = function () {
    const l = G.loadLegacy();
    return `<div class="panel">
      <h2>${T('LEGACY')}</h2>
      <p class="center">${T('Legends completed: <b>{0}</b>', l.legends || 0)}${l.lastTeam ? T(' · last: {0}', esc(l.lastTeam)) : ''}</p>
      <div class="legacy-pts">${T('{0} LEGACY POINTS', l.points)}</div>
      <p class="muted small center">${T('Win the Ultimate League to earn more. Perks apply to every new career.')}</p>
      ${D.PERKS.map((p) => {
        const lvl = l.perks[p.id] || 0;
        const cost = G.perkCost(p.id, lvl);
        return `<div class="card part"><div class="part-head"><b>${T(p.name)}</b><span class="muted">${T(p.desc)}</span></div>
          <div class="segs fac">${Array.from({ length: p.max }, (_, i) => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('')}</div>
          <div class="part-foot"><span>${T('Level {0}/{1}', lvl, p.max)}</span>${lvl >= p.max ? `<span class="pos">${T('MAXED')}</span>` : `<button class="btn small ${l.points < cost ? 'disabled' : ''}" data-act="perk" data-id="${p.id}">${T('BUY {0} pts', cost)}</button>`}</div></div>`;
      }).join('')}
      <button class="btn big" data-act="goNew">${T('NEW CAREER')}</button>
      <button class="btn alt" data-act="goTitle">${T('BACK')}</button>
    </div>`;
  };

  // ---------- season end ----------
  function seasonEndModal() {
    const s = S();
    const sum = G.seasonSummary();
    const c = G.cls();
    let html = `<h2>${T('{0} SEASON REVIEW', s.year)}</h2><div class="se-head">${trophyImg(sum.legend ? 4 : trophyFor(sum.teamPos, s.classIdx), 'se')}<div class="big-pos">${ord(sum.teamPos)}</div></div>
      <div class="center">${T('{0} team championship', c.name)}</div>
      <div class="table mt">${sum.teams.map((t, i) => `<div class="tr ${t.isPlayer ? 'me' : ''}"><span class="p">${i + 1}</span><span class="stripe" style="background:${t.c1}"></span><span class="n">${esc(t.name)}</span><span class="pts">${t.pts}</span></div>`).join('')}</div>
      <div class="fin mt"><span>${T('Driver champion')}</span><span>${esc(sum.champName)}${sum.driverChamp ? ' &#11088;' : ''}</span></div>
      <div class="fin"><span>${T('Championship prize')}</span><span class="pos">+${money(sum.bonus)}</span></div>`;
    if (sum.nemesis) {
      const nm = sum.nemesis;
      html += `<div class="fin"><span>&#9876;&#65039; ${T('vs. {0}', esc(nm.name))} (${nm.me} : ${nm.them})</span>${nm.won ? `<span class="pos">${T('Board bonus +{0}', money(nm.bonus))}</span>` : `<span class="neg">${T('Lost')}</span>`}</div>`;
    }
    if (sum.goals && sum.goals.length) {
      const met = sum.goals.filter((e) => e.ok), pay = { money: 0, rep: 0, rp: 0 };
      met.forEach((e) => { pay.money += e.reward.money; pay.rep += e.reward.rep; pay.rp += e.reward.rp; });
      html += `<div class="se-goals"><div class="xs muted center">${T('BOARD OBJECTIVES')} &middot; ${met.length}/${sum.goals.length}</div>
        ${sum.goals.map((e) => `<div class="gl-row ${e.ok ? 'ok' : 'miss'}"><span class="gi">${e.ok ? '&#9989;' : '&#10060;'}</span><span class="gt">${e.text}</span><b class="gp">${goalProg(e)}</b></div>`).join('')}
        <div class="xs center ${met.length ? 'pos' : 'neg'}">${met.length ? T('Board reward: {0}', rewardText(pay) + (pay.rp ? ' · ' + T('+{0} research points', pay.rp) : '')) : T('No objective met: -{0} reputation.', RCM.Goals.MISS_REP)}</div></div>`;
    }
    if (sum.legend) {
      html += `<div class="legend-box">${trophyImg(2, 'inline-art')} ${T('ULTIMATE CHAMPIONS!')} ${trophyImg(2, 'inline-art')}<br>${T('You took a soapbox team all the way to the top of the galaxy.')}</div>
        <p class="center">${T('Become a <b>Legend</b> to restart with <b>{0} legacy points</b> for permanent bonuses, or keep defending your crown.', sum.legacyPoints)}</p>
        ${G.diffLowId() !== 'normal' ? `<p class="center xs muted">${T('Difficulty {0}: legacy points {1}.', diffName(G.diffLowId()), pct(G.diffRow(G.diffLowId()).legacy))}</p>` : ''}
        <button class="btn big go" data-act="legend">${T('BECOME A LEGEND')}</button>
        <button class="btn alt" data-act="nextSeason" data-choice="stay">${T('KEEP PLAYING')}</button>`;
    } else if (sum.canPromote) {
      const can = s.money + sum.bonus >= sum.nextEntry;
      html += `<div class="promo-box">${chapter(s.classIdx + 1)}<b>${T('PROMOTION OFFER!')}</b><br>${T('The <b>{0}</b> wants you.', sum.nextClass.name)}<br><span class="muted">${T(sum.nextClass.desc)}</span>
        ${T('Entry fee: <b>{0}</b>', money(sum.nextEntry))}<br><span class="muted small">${T('Your car parts reset (R&D keeps some know-how). Sponsors end. Facilities, staff and drivers stay.')}</span></div>
        <button class="btn big go ${can ? '' : 'disabled'}" data-act="nextSeason" data-choice="promote">${can ? T('MOVE UP!') : T('NOT ENOUGH MONEY')}</button>
        <button class="btn alt" data-act="nextSeason" data-choice="stay">${T('STAY ANOTHER SEASON')}</button>`;
    } else {
      html += `<p class="center">${sum.final ? T('Win the title to become a legend.') : T('Finish in the top 3 to earn a promotion.')} ${T('Next year we go again!')}</p>
        <button class="btn big" data-act="nextSeason" data-choice="stay">${T('NEXT SEASON')}</button>`;
    }
    const expiring = s.drivers.filter((d) => d && d.contract <= 1);
    if (expiring.length) html += `<div class="warnbox">${icon('warning', 'h')}${T('Contract ending: {0}. Extend in TEAM before continuing or they leave!', expiring.map((d) => esc(d.name)).join(', '))}</div><button class="btn small alt" data-act="closeToTeam">${T('GO TO TEAM')}</button>`;
    modal(html, 'season-end');
    if (sum.teamPos === 1) A.sfx('win');
  }

  function hired(err) { if (!err) { openMarket = null; setSub('team', 'drivers'); } return result(err, 'Driver signed!'); }

  // ---------- actions ----------
  const ACTIONS = {
    lvColor: (el) => { A.sfx('click'); lvGet()[el.dataset.which] = el.dataset.c || null; lvRefreshCard(); },
    lvStyle: (el) => { A.sfx('click'); lvGet().style = el.dataset.k || el.dataset.style; lvRefreshCard(); },
    lvTarget: (el) => { A.sfx('click'); lvTarget = el.dataset.k; lvRefreshCard(); },
    sub: (el) => { A.sfx('click'); setSub(el.dataset.s, el.dataset.k); render(); screenEl.scrollTop = 0; },
    goSub: (el) => { A.sfx('click'); closeModal(); lvDraft = null; setSub(el.dataset.tab, el.dataset.k); show(el.dataset.tab); },
    cabToggle: (el) => { A.sfx('click'); cabOpen[el.dataset.k] = !cabOpen[el.dataset.k]; render(); },
    goalsToggle: () => { A.sfx('click'); goalsOpen = !goalsOpen; render(); },
    newsToggle: () => { A.sfx('click'); newsOpen = !newsOpen; render(); },
    mkToggle: (el) => { A.sfx('click'); openMarket = openMarket === el.dataset.id ? null : el.dataset.id; render(); },
    standView: (el) => { A.sfx('click'); standView = el.dataset.k; render(); },
    lvSave: () => {
      const d = lvGet(), t = S().team;
      t.c1 = d.c1; t.c2 = d.c2; t.style = d.style; t.helmet = d.helmet || null;
      G.save(); A.sfx('coin'); toast(T('Livery saved.')); render();
    },
    lvReset: () => { A.sfx('click'); lvDraft = null; lvRefreshCard(); },
    lvRandom: () => {
      A.sfx('click');
      const pk = () => PALETTE[Math.floor(Math.random() * PALETTE.length)];
      const d = lvGet(); d.c1 = pk(); do { d.c2 = pk(); } while (d.c2 === d.c1);
      d.style = STYLES[Math.floor(Math.random() * 3)][0];
      d.helmet = Math.random() < 0.5 ? null : pk();
      lvRefreshCard();
    },
    tab: (el) => { A.sfx('click'); closeModal(); lvDraft = null; show(el.dataset.tab); },
    lang: (el) => { A.sfx('click'); I.setLang(el.dataset.l); render(); },
    continue: () => { A.sfx('click'); if (G.load()) { A.playMusic('garage'); show('hq'); } },
    goNew: () => {
      A.sfx('click');
      if (G.hasSave() && current === 'title') { ask(T('Start a new career? Your current save will be overwritten.'), 'NEW CAREER', () => show('newgame')); return; }
      show('newgame');
    },
    goTitle: () => { A.sfx('back'); show('title'); },
    goLegacy: () => { A.sfx('click'); show('legacy'); },
    goHall: () => { A.sfx('click'); show('hall'); },
    achInfo: (el) => {
      A.sfx('click');
      const a = RCM.Goals.achDef(el.dataset.id), s = S(), got = s.ach && s.ach[a.id], hid = a.hidden && !got;
      const rw = RCM.Goals.rewardOfAch(a), rt = rewardText(rw);
      modal(`<h2>${hid ? '???' : T(a.name)}</h2><div class="ach-big ${got ? 'got' : 'lock'}">${hid ? '&#10067;' : a.ic}</div>
        <p class="center">${hid ? T('A hidden achievement. Keep racing to find out!') : T(a.desc)}</p>
        ${got ? `<p class="center pos">${T('Unlocked in {0}, season {1}.', got.y, got.n)}</p>` : `<p class="center muted">${T('Not unlocked yet.')}</p>`}
        ${rt && !hid ? `<p class="center xs muted">${T('Reward: {0}', rt)}</p>` : ''}
        <button class="btn" data-act="closeModal">${T('OK')}</button>`, 'ask');
    },
    pickColor: (el) => {
      A.sfx('click');
      const inp = document.getElementById('teamName'); if (inp) newName = inp.value;
      if (el.dataset.which === 'c1') newC1 = el.dataset.c; else newC2 = el.dataset.c;
      render();
    },
    newDiff: (el) => {
      A.sfx('click');
      const inp = document.getElementById('teamName'); if (inp) newName = inp.value;
      newDiff = el.dataset.id; render();
    },
    startCareer: () => {
      const inp = document.getElementById('teamName');
      const name = (inp && inp.value.trim()) || 'Garage Heroes';
      G.newGame({ name: name, c1: newC1, c2: newC2, difficulty: newDiff });
      A.sfx('coin'); A.playMusic('garage');
      show('hq');
    },
    tipNext: () => { A.sfx('click'); S().tutorial++; G.save(); render(); },
    menu: () => {
      A.sfx('click');
      modal(`<h2>${T('MENU')}</h2>
        <button class="btn" data-act="help">${T('HOW TO PLAY')}</button>
        <button class="btn" data-act="settings">${T('SETTINGS')}</button>
        <button class="btn alt" data-act="saveQuit">${T('SAVE & QUIT TO TITLE')}</button>
        <button class="btn alt" data-act="closeModal">${T('CLOSE')}</button>`);
    },
    closeModal: () => { A.sfx('back'); closeModal(); },
    saveQuit: () => { G.save(); closeModal(); A.playMusic('menu'); show('title'); },
    settings: () => {
      A.sfx('click');
      const st = loadSettings();
      modal(`<h2>${T('SETTINGS')}</h2>
        <button class="btn" data-act="toggleLang">${I.lang === 'de' ? 'SPRACHE: DEUTSCH' : 'LANGUAGE: ENGLISH'}</button>
        <button class="btn ${st.sound ? '' : 'alt'}" data-act="toggleSound">${T(st.sound ? 'SOUND: ON' : 'SOUND: OFF')}</button>
        <button class="btn ${st.music ? '' : 'alt'}" data-act="toggleMusic">${T(st.music ? 'MUSIC: ON' : 'MUSIC: OFF')}</button>
        <button class="btn" data-act="cycleTO">${T('TEAM ORDERS: {0}', T({ ask: 'ASK', auto: 'AUTO PASS', never: 'NEVER' }[st.teamOrders || 'ask']))}</button>
        ${S() ? `<button class="btn" data-act="diffOpen">${T('DIFFICULTY: {0}', diffName(G.diffId()).toUpperCase())}</button>` : ''}
        <button class="btn alt" data-act="exportSave">${T('BACK UP SAVE')}</button>
        <button class="btn alt" data-act="importSave">${T('RESTORE SAVE')}</button>
        <button class="btn danger" data-act="wipe">${T('DELETE SAVE')}</button>
        <p class="muted small center">${T('Your progress is saved automatically on this device.')}</p>
        <button class="btn alt" data-act="closeModal">${T('CLOSE')}</button>`);
    },
    cycleTO: () => {
      const st = loadSettings(), o = ['ask', 'auto', 'never'];
      st.teamOrders = o[(o.indexOf(st.teamOrders || 'ask') + 1) % 3];
      applySettings(st); ACTIONS.settings();
    },
    dailyOpen: () => { A.sfx('click'); if (current !== 'dailyres') dailyFrom = current; show('daily'); },
    dailyClaim: () => {
      const r = DC.claim();
      if (!r) { A.sfx('error'); return; }
      A.sfx('coin'); toast(T('Daily challenge reward: {0}{1}.', money(r.money), r.rp ? ' + ' + T('{0} research points', r.rp) : ''));
      render();
    },
    dailyDrive: (el) => { A.sfx('click'); dailyDrive = el.dataset.v === '1'; render(); },
    dailyBack: () => { A.sfx('back'); A.playMusic(S() && dailyFrom === 'hq' ? 'garage' : 'menu'); show(dailyFrom === 'hq' && S() ? 'hq' : 'title'); },
    dailyStart: () => {
      A.sfx('go');
      const sc = DC.today().sc, st = DC.status(sc.key);
      const cr = DC.createRace(sc, { drive: dailyDrive, attempt: st.tries });
      current = 'race';
      renderTop();
      screenEl.className = 'screen screen-race';
      RCM.RaceView.start(screenEl, {
        race: cr.race, night: sc.night, drive: cr.driveId, eng: 3, seed: cr.seed, chance: cr.chance, onFinish: (r) => {
          const out = DC.finish(sc, r);
          dailyRes = { sc: sc, out: out };
          A.playMusic(out.ev.ok ? 'victory' : 'garage');
          show('dailyres');
        }
      });
    },
    diffOpen: (el) => {
      A.sfx('click');
      const sel = (el && el.dataset && el.dataset.id) || G.diffId();
      modal(`<h2>${T('DIFFICULTY')}</h2>${diffPanel(sel, 'diffOpen')}
        ${sel !== G.diffId() ? `<button class="btn" data-act="diffSet" data-id="${sel}">${T('SWITCH TO {0}', diffName(sel).toUpperCase())}</button>` : `<p class="center xs pos">${T('This is your current level.')}</p>`}
        <p class="muted xs center">${T('The change counts from now on. The legacy bonus follows the easiest level you used in this career.')}</p>
        <button class="btn alt" data-act="settings">${T('BACK')}</button>`, 'ask');
    },
    diffSet: (el) => {
      const id = el.dataset.id;
      ask(T('Switch the difficulty to {0}? Races and rivals follow the new level from now on.', diffName(id)), 'SWITCH', () => {
        G.setDifficulty(id); A.sfx('buy'); toast(T('Difficulty: {0}', diffName(id)));
        ACTIONS.settings();
      }, () => ACTIONS.diffOpen({ dataset: { id } }));
    },
    exportSave: () => {
      A.sfx('click');
      const code = G.exportSave();
      modal(`<h2>${T('BACK UP SAVE')}</h2>
        <p class="small">${T('Copy this code and keep it somewhere safe (notes app, e-mail to yourself). Paste it under RESTORE SAVE on any device to continue.')}</p>
        <textarea id="saveCode" class="inp code" readonly rows="6">${code}</textarea>
        <div class="muted xs center">${T('{0} characters', code.length)}</div>
        <button class="btn" data-act="copySave">${T('COPY CODE')}</button>
        <button class="btn alt" data-act="downloadSave">${T('SAVE AS FILE')}</button>
        <button class="btn alt" data-act="settings">${T('BACK')}</button>`, 'ask');
    },
    copySave: () => {
      const ta = document.getElementById('saveCode');
      const ok = () => { A.sfx('buy'); toast(T('Code copied!')); };
      const fallback = () => { ta.focus(); ta.select(); try { document.execCommand('copy'); ok(); } catch (e) { toast(T('Select the text and copy it by hand.'), true); } };
      try { navigator.clipboard.writeText(ta.value).then(ok, fallback); } catch (e) { fallback(); }
    },
    downloadSave: () => {
      try {
        const blob = new Blob([G.exportSave()], { type: 'text/plain' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'race-car-manager-' + new Date().toISOString().slice(0, 10) + '.txt';
        document.body.appendChild(a); a.click(); a.remove();
        toast(T('File saved (if your browser allows downloads here).'));
      } catch (e) { toast(T('Downloads are blocked here. Use COPY CODE instead.'), true); }
    },
    importSave: () => {
      A.sfx('click');
      modal(`<h2>${T('RESTORE SAVE')}</h2>
        <p class="small">${T('Paste a backup code, or pick a saved file. This replaces your current career.')}</p>
        <textarea id="importCode" class="inp code" rows="6" placeholder="RCM1:..."></textarea>
        <label class="btn alt file-btn">${T('PICK FILE')}<input id="importFile" type="file" accept=".txt,.json,text/plain,application/json" hidden></label>
        <button class="btn" data-act="doImport">${T('RESTORE')}</button>
        <button class="btn alt" data-act="settings">${T('BACK')}</button>`, 'ask');
      const f = document.getElementById('importFile');
      f.addEventListener('change', () => {
        const file = f.files && f.files[0];
        if (!file) return;
        const rd = new FileReader();
        rd.onload = () => { document.getElementById('importCode').value = String(rd.result || ''); };
        rd.readAsText(file);
      });
    },
    doImport: () => {
      const code = document.getElementById('importCode').value;
      if (!code.trim()) { A.sfx('error'); toast(T('Paste a code first.'), true); return; }
      ask(T('Replace your current career with this backup?'), 'RESTORE', () => {
        const err = G.importSave(code);
        if (err) { A.sfx('error'); toast(err, true); return; }
        A.sfx('promote'); toast(T('Save restored!'));
        A.playMusic('garage'); show('hq');
      });
    },
    evChoice: (el) => {
      const r = RCM.Events.choose(+el.dataset.i);
      if (!r) { closeModal(); return; }
      if (r.error) { A.sfx('error'); toast(r.error, true); return; }
      A.sfx('coin');
      const title = modalEl.querySelector('h2') ? modalEl.querySelector('h2').innerHTML : '';
      modal(`<h2>${title}</h2><p class="center">${esc(r.text)}</p><button class="btn" data-act="evDone">OK</button>`, 'event');
    },
    evDone: () => { A.sfx('click'); closeModal(); render(); },
    toggleLang: () => { I.setLang(I.lang === 'de' ? 'en' : 'de'); render(); ACTIONS.settings(); },
    toggleSound: () => { const st = loadSettings(); st.sound = !st.sound; applySettings(st); ACTIONS.settings(); },
    toggleMusic: () => { const st = loadSettings(); st.music = !st.music; applySettings(st); ACTIONS.settings(); },
    wipe: () => {
      ask(T('Delete your career save? Legacy points are kept.'), 'DELETE', () => { G.deleteSave(); show('title'); });
    },
    help: () => {
      A.sfx('click');
      const body = I.lang === 'de' ? T('HELP_HTML') : `
        <p><b>Goal:</b> Take your team from the Soapbox Derby through 17 classes up to the Ultimate League in space.</p>
        <p><b>Promotion:</b> Finish in the top 3 of the team championship to get an offer to move up. Moving up costs an entry fee.</p>
        <p><b>Race weekend:</b> In practice, set three setup sliders (wings, gearing, suspension). Practice runs give a lap time and driver feedback and narrow the engineer's window. In qualifying pick a safe or push lap, then the strategy (tyres, pit plan, fuel, energy) and go. During the race the radio asks for quick calls on rain, safety cars and team orders.</p>
        <p><b>Orders:</b> SAVE protects tyres and battery but is slower. PUSH is faster but wears the tyres and risks mistakes. PIT changes tyres (or recharges shields in future classes). BOOST/ATTACK gives a burst of speed.</p>
        <p><b>Money:</b> Prize money + sponsors &minus; salaries and upkeep. Spend it on car parts, facilities, drivers and staff.</p>
        <p><b>Drivers:</b> Young drivers with high potential improve over time. Older drivers decline. Watch contracts!</p>
        <p><b>Legacy:</b> Win the Ultimate League to become a Legend and restart with permanent bonuses.</p>`;
      modal(`<h2>${T('HOW TO PLAY')}</h2><div class="help">${body}</div><button class="btn" data-act="closeModal">${T('GOT IT')}</button>`);
    },
    upgrade: (el) => result(G.buyUpgrade(el.dataset.id), 'Upgrade installed!'),
    project: (el) => result(G.startProject(el.dataset.id), 'Development project started!'),
    rush: (el) => result(G.rushProject(el.dataset.id), 'Project sped up!'),
    research: (el) => result(G.buyResearch(el.dataset.a, el.dataset.b), 'Research complete!'),
    rsToggle: (el) => { A.sfx('click'); openArea = openArea === el.dataset.k ? null : el.dataset.k; render(); },
    respec: (el) => {
      const a = el.dataset.a;
      ask(T('Reset the {0} research? You get all points back and pay {1}.', T(AREA_NAME[a]), money(G.respecCost(a))), 'RESPEC', () => { closeModal(); result(G.respec(a), 'Research reset.'); });
    },
    facility: (el) => result(G.buyFacility(el.dataset.id), 'Construction complete!'),
    hire: (el) => {
      const s = S();
      const seat = +el.dataset.seat;
      const cur = s.drivers[seat];
      const id = el.dataset.id;
      // A rival may bid for the same driver: then one sealed offer decides.
      const go = () => { const d = s.market.find((m) => m.id === id); if (d && M.bidFor(d)) { A.sfx('radio'); bidModal(d, seat); return; } hired(G.hireDriver(id, seat)); };
      if (cur) { ask(T('Replace {0}? A release fee of {1} will be paid.', esc(cur.name), money(G.releaseFee(cur))), 'REPLACE', go); return; }
      go();
    },
    bidOffer: (el) => {
      const r = M.resolveBid(el.dataset.id, +el.dataset.seat, +el.dataset.r);
      if (r.err) { A.sfx('error'); toast(r.err, true); return; }
      if (r.won) { closeModal(); A.sfx('coin'); openMarket = null; setSub('team', 'drivers'); render(); toast(T('Offer accepted! The driver signs for us.')); return; }
      A.sfx('error'); openMarket = null;
      modal(`<h2>${T('BIDDING WAR')}</h2><p class="center">${T('{0} offered more. The driver signs for them.', esc(r.team))}</p><button class="btn" data-act="evDone">OK</button>`, 'event');
    },
    rvShow: () => { A.sfx('click'); showRivals = !showRivals; render(); },
    rvToggle: (el) => { A.sfx('click'); openRival = openRival === el.dataset.id ? null : el.dataset.id; render(); },
    buyout: (el) => {
      const s = S(), seat = +el.dataset.seat, id = el.dataset.id, cur = s.drivers[seat];
      const row = M.rivalDrivers().find((x) => x.d.id === id);
      if (!row) return;
      const txt = T('Buy {0} out of {1} for {2}?', esc(row.d.name), esc(row.tm.name), money(row.fee)) + (cur ? ' ' + T('{0} will be released ({1}).', esc(cur.name), money(G.releaseFee(cur))) : '');
      ask(txt, 'BUY OUT', () => { if (result(M.buyOut(id, seat), 'Driver signed!')) { openRival = null; setSub('team', 'drivers'); render(); } });
    },
    repair: (el) => result(M.repair(+el.dataset.k, el.dataset.p === '1'), 'Car repaired!'),
    merch: (el) => { A.sfx('click'); M.setMerch(el.dataset.k); render(); },
    jrOpen: () => result(M.openJunior(), 'Junior team founded!'),
    jrClose: () => ask(T('Close the junior team? Its drivers go back to the market.'), 'CLOSE', () => result(M.closeJunior(), 'Junior team closed.')),
    jrSign: (el) => { if (result(M.signJunior(el.dataset.id), 'Welcome to the junior team!')) { openMarket = null; setSub('team', 'junior'); render(); } },
    jrPromote: (el) => { if (result(M.promoteJunior(+el.dataset.k, +el.dataset.seat), 'Promoted to the race team!')) { setSub('team', 'drivers'); render(); } },
    jrRelease: (el) => { const d = M.junior().drivers[+el.dataset.k]; ask(T('Release {0} from the junior team?', esc(d.name)), 'RELEASE', () => result(M.releaseJunior(+el.dataset.k), 'Driver released.')); },
    release: (el) => {
      const seat = +el.dataset.seat;
      const d = S().drivers[seat];
      ask(T('Release {0} for {1}?', esc(d.name), money(G.releaseFee(d))), 'RELEASE', () => result(G.releaseDriver(seat), 'Driver released.'));
    },
    extend: (el) => result(G.extendDriver(+el.dataset.seat), 'Contract extended!'),
    staffToggle: (el) => { A.sfx('click'); openStaff = openStaff === el.dataset.role ? null : el.dataset.role; render(); },
    hireStaff: (el) => { if (result(G.hireStaff(el.dataset.role, el.dataset.id), 'Welcome aboard!')) { openStaff = null; render(); } },
    sign: (el) => result(G.signSponsor(el.dataset.id), 'Deal signed!'),
    dropSponsor: (el) => {
      const id = el.dataset.id;
      ask(T('End this sponsor deal? No more payments from them.'), 'END DEAL', () => { G.dropSponsor(id); A.sfx('back'); render(); });
    },
    askYes: () => { const a = pendingAsk; pendingAsk = null; closeModal(); A.sfx('click'); if (a && a.yes) a.yes(); },
    askNo: () => { const a = pendingAsk; pendingAsk = null; closeModal(); A.sfx('back'); if (a && a.no) a.no(); },
    seasonTab: (el) => { A.sfx('click'); setSub('season', el.dataset.t); render(); },
    weekend: () => {
      A.sfx('click');
      if (S().tutorial === 0) { S().tutorial = 1; G.save(); }
      const ps = G.practiceState();
      weekend = { ps: ps, prep: ps.prep };
      show('prerace');
    },
    pracRun: (el) => {
      const k = +el.dataset.k;
      const res = G.practiceRun(k);
      if (!res) { A.sfx('error'); toast(T('No practice runs left this weekend.'), true); return; }
      A.sfx('go');
      toast(T('{0}: {1}', S().drivers[k].name, U.time(res.lap)));
      render();
    },
    engSetup: (el) => {
      A.sfx('click');
      const s = S(), k = +el.dataset.k;
      const h = G.engineerHint(RCM.Track.get(s.classIdx, s.calendar[s.raceIdx].track));
      weekend.prep[k].setup = { w: h.w.center, g: h.g.center, u: h.u.center };
      G.save(); render();
    },
    quali: () => {
      A.sfx('click');
      const s = S();
      const ev = s.calendar[s.raceIdx];
      // The weather is decided once per weekend (no re-rolls by going back).
      const ps = weekend.ps;
      if (ps.seed == null) ps.seed = (Math.random() * 1e9) | 0;
      const seed = ps.seed;
      const weather = G.rollWeather(ev, seed);
      weekend.seed = seed; weekend.weather = weather; weekend.grid = null;
      const wetStart = weather.type === 'wet' || weather.type === 'drying';
      if (wetStart) weekend.prep.forEach((p) => { p.tyre = 'W'; });
      else weekend.prep.forEach((p) => { if (p.tyre === 'W') p.tyre = 'M'; });
      G.save();
      show('quali');
    },
    qmode: (el) => { A.sfx('click'); weekend.prep[+el.dataset.k].qmode = el.dataset.v; render(); },
    doQuali: () => {
      A.sfx('go');
      const s = S();
      const wetStart = weekend.weather.type === 'wet' || weekend.weather.type === 'drying';
      const b = G.buildEntries({ 0: weekend.prep[0], 1: weekend.prep[1], wetStart: wetStart }, weekend.seed);
      weekend.track = b.track; weekend.qTimes = null; weekend.qDriven = null;
      const reverse = s.calendar[s.raceIdx].special === 'reverse';
      const dk = weekend.drive;
      if (dk != null && dk >= 0 && s.drivers[dk] && weekend.prep[dk].qmode === 'drive') {
        // The player drives this car's flying lap; the lap time sets its grid slot.
        const did = s.drivers[dk].id, entry = b.entries.find((e) => e.id === did);
        runSolo({ entry: entry, track: b.track, laps: 1, ghost: G.ttGhost(G.ttKey()), title: T('QUALIFYING: one flying lap. Go!') }, (r) => {
          const rec = r._soloRec, lap = rec && rec.best ? rec.best.t : Infinity;
          const q = RCM.Sim.qualiGrid(b.entries, b.track, s.classIdx, weekend.seed, did, lap);
          entry.qmode = 'drive';
          weekend.grid = q.grid; weekend.qTimes = q.times; weekend.qDriven = did;
          if (reverse) weekend.grid.reverse();
          A.playMusic('garage');
          show('quali');
        });
        return;
      }
      weekend.grid = RCM.Sim.gridOrder(b.entries, b.track, s.classIdx, weekend.seed);
      if (reverse) weekend.grid.reverse();
      render(); screenEl.scrollTop = 0;
    },
    timeTrial: () => {
      const s = S();
      if (!G.seatsFilled()) return;
      A.sfx('go');
      const ev = s.calendar[s.raceIdx], ps = G.practiceState();
      const k = s.lastDrive != null && s.lastDrive >= 0 && s.drivers[s.lastDrive] ? s.lastDrive : 0;
      const b = G.buildEntries({ 0: ps.prep[0], 1: ps.prep[1] }, 1);
      const entry = b.entries.find((e) => e.id === s.drivers[k].id);
      const key = G.ttKey(s.classIdx, ev.track);
      runSolo({ entry: entry, track: b.track, laps: TT_LAPS, ghost: G.ttGhost(key), night: ev.night, exit: true,
        title: T('TIME TRIAL: {0} laps, beat your best!', TT_LAPS) }, (r) => {
        const rec = r._soloRec, best = rec && rec.best;
        const out = best ? G.ttSubmit(best.t, best, key) : null;
        A.playMusic('garage');
        show('hq');
        const DF = RCM.Sim.DISPLAY_FACTOR, laps = r.cars[0].lapTimes;
        if (!laps.length) return;
        modal(`<h2>&#9201; ${T('TIME TRIAL')}</h2>
          <div class="grid-list">${laps.map((x, i) => `<div class="tr ${best && x === best.t ? 'me' : ''}"><span class="p">${i + 1}</span><span class="n">${T('Lap {0}', i + 1)}</span><span class="g">${U.time(x * DF)}</span></div>`).join('')}</div>
          <p class="center">${out && out.record ? '<b class="pos">' + T('NEW BEST LAP!') + '</b>' + (out.prev ? ' ' + T('{0} faster than before.', U.gap((out.prev - best.t) * DF).slice(1) + 's') : '')
            : T('Best lap stays {0}.', U.time((out && out.prev ? out.prev : best.t) * DF))}</p>
          ${out && out.rp ? `<p class="center pos">${T('The engineers learned something: +{0} research points.', out.rp)}</p>` : ''}
          <button class="btn big" data-act="closeModal">${T('OK')}</button>`);
      });
    },
    toStrategy: () => { A.sfx('click'); show('strategy'); },
    photoView: (el) => {
      const p = RCM.RaceLife.album().find((x) => x.id === el.dataset.id);
      if (!p) return;
      modal(`<img class="album-big" alt="" src="${p.img}"><p class="center xs">${T('Press and hold the picture to save it (right-click on a computer).')}</p><button class="btn big" data-act="closeModal">${T('OK')}</button>`);
    },
    photoDel: (el) => {
      const id = el.dataset.id;
      ask(T('Delete this photo?'), 'DELETE', () => { RCM.RaceLife.albumDel(id); closeModal(); render(); });
    },
    plan: (el) => {
      A.sfx('click');
      const p = weekend.prep[+el.dataset.k].plan, key = el.dataset.key, v = el.dataset.v;
      p[key] = key === 'fuel' ? v : (v === 'auto' ? 'auto' : +v);
      if (key === 'stops') p.lap = null;
      G.save(); render();
    },
    stopLap: (el) => {
      A.sfx('click');
      const c = G.evCls(), p = weekend.prep[+el.dataset.k].plan;
      const cur = (G.planLaps(p.stops, p.lap, c.laps) || [1])[0];
      p.lap = U.clamp(cur + +el.dataset.d, 1, c.laps - (p.stops === 2 ? 2 : 1));
      G.save(); render();
    },
    drivePick: (el) => {
      A.sfx('click'); weekend.drive = +el.dataset.k; S().lastDrive = weekend.drive;
      // Only the car you drive can have its qualifying lap driven by you.
      weekend.prep.forEach((p, i) => { if (p.qmode === 'drive' && i !== weekend.drive) p.qmode = 'safe'; });
      G.save(); render();
    },
    tyre: (el) => { A.sfx('click'); weekend.prep[+el.dataset.k].tyre = el.dataset.t; render(); },
    startRace: () => {
      A.sfx('click');
      const s = S();
      const ev = s.calendar[s.raceIdx];
      weekend.grid.forEach((e) => {
        if (e.isPlayer) {
          const k = s.drivers.findIndex((d) => d && d.id === e.id), p = weekend.prep[k];
          e.tyre = p.tyre; e.setup = RCM.Sim.normSetup(p.setup); e.plan = G.makePlan(p.plan, G.evCls());
        }
      });
      s.lastPrep = weekend.prep.map((p) => ({ tyre: p.tyre }));
      const race = RCM.Sim.create({ classIdx: s.classIdx, track: weekend.track, laps: G.raceLaps(ev), raceSeconds: G.raceSeconds(ev), elimination: ev.special === 'elimination', entries: weekend.grid, seed: weekend.seed, weather: weekend.weather, night: !!ev.night });
      let driveId = null;
      if (weekend.drive != null && weekend.drive >= 0 && s.drivers[weekend.drive]) {
        driveId = s.drivers[weekend.drive].id;
        race.cars.forEach((c) => { if (c.id === driveId) c.e.manual = true; });
      }
      current = 'race';
      renderTop();
      screenEl.className = 'screen screen-race';
      RCM.RaceView.start(screenEl, {
        race: race, night: ev.night, drive: driveId, eng: s.staff.engineer ? s.staff.engineer.rating : 1, seed: weekend.seed, chance: ev.weather ? ev.weather.chance || 0 : 0, onFinish: (r) => {
          const res = r.results();
          weekend.results = res;
          weekend.raceInfo = { wetLap: r.wetLap, dryLap: r.dryLap, weather: r.weather.type };
          G.applyResult(res, r);
          A.playMusic(res.some((x) => x.isPlayer && x.pos === 1 && !x.dnf) ? 'victory' : 'garage');
          show('results');
        }
      });
    },
    afterResults: () => {
      A.sfx('click');
      const s = S();
      if (s.tutorial < 1) s.tutorial = 1;
      A.playMusic('garage');
      show('hq');
      if (s.pending && s.pending.type === 'seasonEnd') seasonEndModal();
      else if (RCM.Events.roll()) showEvent();
    },
    seasonEnd: () => { A.sfx('click'); seasonEndModal(); },
    closeToTeam: () => { closeModal(); show('team'); },
    nextSeason: (el) => {
      const choice = el.dataset.choice;
      const s = S();
      if (choice === 'promote') {
        const sum = G.seasonSummary();
        if (s.money + sum.bonus < sum.nextEntry) { A.sfx('error'); toast(T('Not enough money for the entry fee.'), true); return; }
      }
      const r = G.finishSeason(choice);
      closeModal();
      if (r.promoted) {
        A.sfx('promote');
        modal(`${chapter(S().classIdx, LV(), true)}<h2>${T('Chapter {0}', S().classIdx + 1)}</h2><div class="center big-title">${G.cls().name.toUpperCase()}</div>
          <p class="center">${T(G.cls().desc)}</p><p class="center muted">${ruleTags(G.cls())}</p>
          <p class="center small">${T('Your car starts from scratch. Upgrade it, sign new sponsors and check the driver market!')}</p>
          <button class="btn big" data-act="closeModal">${T('LET\'S GO!')}</button>`);
      } else A.sfx('click');
      show('hq');
    },
    legend: () => {
      ask(T('Become a Legend? This career ends and you start fresh with legacy points.'), 'BECOME LEGEND', () => {
        G.becomeLegend();
        A.sfx('promote');
        show('legacy');
      }, () => seasonEndModal());
    },
    perk: (el) => result(G.buyPerk(el.dataset.id), 'Perk unlocked!')
  };

  // ---------- settings ----------
  function loadSettings() {
    try { return JSON.parse(localStorage.getItem('rcm_settings')) || { sound: true, music: true }; } catch (e) { return { sound: true, music: true }; }
  }
  function applySettings(st) {
    try { localStorage.setItem('rcm_settings', JSON.stringify(st)); } catch (e) { /* ignore */ }
    if (S()) { S().settings = st; G.save(); }
    A.setEnabled(st.sound);
    A.setMusic(st.music);
  }

  // ---------- title animation ----------
  let titleRaf = null;
  function titleAnim() {
    const cv = document.getElementById('titleAnim');
    if (!cv) return;
    const g = cv.getContext('2d');
    g.imageSmoothingEnabled = false;
    const types = D.CLASSES.map((c) => c.vehicle);
    const cars = [];
    for (let i = 0; i < 6; i++) cars.push({ x: -40 - i * 70, lane: i % 3, t: types[(i * 3) % types.length], c: D.TEAM_COLORS[i], sp: 40 + i * 9 });
    let last = 0;
    cancelAnimationFrame(titleRaf);
    function f(ts) {
      if (current !== 'title' || !document.getElementById('titleAnim')) return;
      const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016; last = ts;
      g.fillStyle = '#2a2a38'; g.fillRect(0, 0, 200, 90);
      g.fillStyle = '#3a3a4a'; g.fillRect(0, 18, 200, 60);
      g.fillStyle = '#e8e8e8'; g.fillRect(0, 18, 200, 2); g.fillRect(0, 76, 200, 2);
      g.fillStyle = 'rgba(255,255,255,0.4)';
      const off = (ts / 8) % 20;
      for (let x = -off; x < 200; x += 20) { g.fillRect(x, 37, 8, 1); g.fillRect(x, 57, 8, 1); }
      cars.forEach((c) => {
        c.x += c.sp * dt;
        if (c.x > 230) { c.x = -30 - Math.random() * 60; c.t = types[Math.floor(Math.random() * types.length)]; c.c = D.TEAM_COLORS[Math.floor(Math.random() * D.TEAM_COLORS.length)]; }
        const spr = SP.vehicleSprite(c.t, c.c, U.shade(c.c, -60), '#fff');
        g.drawImage(spr, Math.round(c.x), 26 + c.lane * 19 - Math.floor(spr.height / 2) + 2);
      });
      titleRaf = requestAnimationFrame(f);
    }
    titleRaf = requestAnimationFrame(f);
  }

  // ---------- init ----------
  function init() {
    root = document.getElementById('app');
    topbar = document.getElementById('topbar');
    screenEl = document.getElementById('screen');
    tabsEl = document.getElementById('tabs');
    modalEl = document.getElementById('modal');
    toastEl = document.getElementById('toast');
    I.setLang(I.lang);
    const st = loadSettings();
    A.setEnabled(st.sound); A.setMusic(st.music);

    document.body.addEventListener('click', (e) => {
      A.init();
      if (!A._started && !introActive) { A._started = true; A.playMusic(current === 'title' ? 'menu' : 'garage'); }
      const t = e.target.closest('[data-act]');
      if (!t) {
        if (e.target === modalEl && !modalEl.querySelector('.season-end, .ask, .event')) closeModal();
        return;
      }
      if (t.classList.contains('disabled') && t.dataset.act !== 'nextSeason') { A.sfx('error'); toast(T('Not enough money.'), true); return; }
      const fn = ACTIONS[t.dataset.act];
      if (fn) fn(t);
    });
    document.body.addEventListener('input', (e) => {
      const t = e.target;
      if (t.dataset.actInput === 'lvPick') {
        lvGet()[t.dataset.which] = t.value;
        const lab = t.parentNode; lab.style.background = t.value; lab.classList.add('on');
        lab.parentNode.querySelectorAll('.swatch').forEach((b) => { if (b !== lab) b.classList.remove('on'); });
        drawLivery();
        return;
      }
      if (t.dataset.actInput === 'setup') {
        const k = +t.dataset.k, dim = t.dataset.dim;
        weekend.prep[k].setup[dim] = +t.value;
        const lab = document.getElementById('setv' + k + dim);
        if (lab) lab.textContent = t.value;
        clearTimeout(t._sv); t._sv = setTimeout(() => G.save(), 400);
      }
    });
    setInterval(dcTick, 1000);
    show('title');
    playIntro();
  }

  // Intro video over the title screen: once per app start, muted (mobile
  // autoplay rule), tap to skip. The single-file build blanks INTRO_SRC.
  const INTRO_SRC = 'art/intro.mp4';
  let introActive = false;
  function startMenuMusic() {
    try { A.init(); if (!A._started && !introActive) { A._started = true; A.playMusic(current === 'title' ? 'menu' : 'garage'); } } catch (e) { /* ignore */ }
  }
  function playIntro() {
    let seen = false;
    try { seen = sessionStorage.getItem('rcm_intro') === '1'; sessionStorage.setItem('rcm_intro', '1'); } catch (e) { /* ignore */ }
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!INTRO_SRC || seen || reduce) return;
    // With sound on, a start splash provides the tap (user gesture) that lets the video play unmuted.
    const withSound = loadSettings().sound !== false;
    introActive = true;
    const box = document.createElement('div');
    box.className = 'intro';
    box.innerHTML = `<video src="${INTRO_SRC}" poster="art/intro-poster.jpg" ${withSound ? '' : 'muted autoplay'} playsinline preload="auto"></video>` +
      (withSound ? `<div class="intro-splash"><div class="intro-tap">${T('Tap to start')}</div></div>` : '') +
      `<div class="intro-skip" ${withSound ? 'style="display:none"' : ''}>${T('Tap to skip')} &#9654;&#9654;</div>`;
    document.body.appendChild(box);
    const v = box.querySelector('video');
    let done = false, started = !withSound;
    const finish = () => {
      if (done) return; done = true;
      introActive = false;
      box.classList.add('out');
      setTimeout(() => box.remove(), 600);
      startMenuMusic();
    };
    const begin = () => {
      started = true;
      const sp = box.querySelector('.intro-splash'); if (sp) sp.remove();
      box.querySelector('.intro-skip').style.display = '';
      try { A.init(); } catch (e) { /* ignore */ }
      v.muted = false; v.volume = 0.9;
      const pr = v.play();
      if (pr && pr.catch) pr.catch(() => { v.muted = true; const p2 = v.play(); if (p2 && p2.catch) p2.catch(finish); });
      setTimeout(() => { if (v.currentTime === 0) finish(); }, 4000);
    };
    box.addEventListener('click', (e) => { e.stopPropagation(); if (!started) begin(); else finish(); });
    v.addEventListener('ended', finish);
    v.addEventListener('error', finish);
    v.addEventListener('timeupdate', () => { if (v.duration && v.duration - v.currentTime < 0.7) box.classList.add('fade'); });
    if (!withSound) {
      const p = v.play();
      if (p && p.catch) p.catch(finish);
      setTimeout(() => { if (v.currentTime === 0) finish(); }, 4000);
    }
  }

  return { paintChapters: paintChapters, eraOf: eraOf, weatherGlyph: weatherGlyph, init: init, show: show, render: render, toast: toast, showEvent: showEvent, faceFor: faceFor, faceTables: { FACES: FACES, SCIFI: SCIFI, genderOf: genderOf, ageBand: ageBand } };
})();
