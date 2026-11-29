// All menu screens. Uses event delegation: elements with data-act="name"
// call ACTIONS[name](element) when clicked. All text goes through T() so the
// game can switch between English and German.
RCM.UI = (function () {
  const G = RCM.Game, D = RCM.D, U = RCM.U, A = RCM.Audio, SP = RCM.Sprites, I = RCM.I18N;
  const T = RCM.t;
  let root, topbar, screenEl, tabsEl, modalEl, toastEl;
  let current = 'title';
  let seasonTab = 'calendar';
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

  const TABS = [['hq', '&#127968;', 'HQ'], ['team', '&#128101;', 'TEAM'], ['car', '&#128295;', 'CAR'], ['office', '&#128188;', 'OFFICE'], ['season', '&#127942;', 'SEASON']];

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

  function postRender(scope) {
    if (typeof drawLivery === 'function' && (scope || root).querySelector && (scope || root).querySelector('#lvBig')) drawLivery();
    (scope || root).querySelectorAll('canvas[data-sprite]').forEach((cv) => {
      const [type, c1, c2, sc] = cv.dataset.sprite.split('|');
      const spr = SP.vehicleSprite(type, c1, c2, '#ffffff', 1);
      const s = +sc;
      cv.width = spr.width * s; cv.height = spr.height * s;
      const g = cv.getContext('2d');
      g.imageSmoothingEnabled = false;
      g.drawImage(spr, 0, 0, spr.width * s, spr.height * s);
    });
    (scope || root).querySelectorAll('canvas[data-map]').forEach((cv) => {
      const [ci, ti, size, color] = cv.dataset.map.split('|');
      const tr = RCM.Track.get(+ci, +ti);
      const m = SP.miniMap(tr, +size, color);
      cv.getContext('2d').drawImage(m.canvas, 0, 0);
    });
  }

  function weatherIcon(ch) {
    if (ch == null || ch === 0) return '&#9728;&#65039;';
    if (ch < 40) return '&#127780;&#65039;';
    if (ch < 75) return '&#127782;&#65039;';
    return '&#127783;&#65039;';
  }

  function driverFace(m) { return m >= 75 ? '&#128512;' : m >= 50 ? '&#128578;' : m >= 30 ? '&#128528;' : '&#128544;'; }

  // ---------- frame ----------
  function renderTabs() {
    tabsEl.innerHTML = TABS.map(([id, icon, label]) =>
      `<button data-act="tab" data-tab="${id}" class="${current === id ? 'on' : ''}"><span class="ti">${icon}</span>${T(label)}</button>`).join('');
  }

  function renderTop() {
    const s = S();
    if (!s || ['title', 'newgame', 'legacy', 'race'].includes(current)) { topbar.style.display = 'none'; tabsEl.style.display = 'none'; return; }
    topbar.style.display = '';
    tabsEl.style.display = ['prerace', 'quali', 'results'].includes(current) ? 'none' : '';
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
    renderTop();
    const fn = SCREENS[current];
    if (!fn) return;
    if (current === 'race') return; // race screen manages itself
    screenEl.className = 'screen screen-' + current;
    screenEl.innerHTML = fn();
    postRender(screenEl);
    if (current === 'title') titleAnim();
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

  // art helpers: class backdrop and hashed portraits (no saved state needed)
  function bgStyle(ci) {
    const f = ci <= 3 ? 'art/bg-grassroots.jpg' : ci <= 11 ? 'art/bg-circuit.jpg' : ci <= 13 ? 'art/bg-neon.jpg' : 'art/bg-space.jpg';
    return `background-image:linear-gradient(rgba(10,10,18,0.55),rgba(10,10,18,0.82)),url(${f})`;
  }
  // Face strip: 0 kid, 1 old mechanic, 2 engineer, 3 young woman, 4 helmeted driver, 5 sci-fi helmet, 6-15 adults (7/11/15 old).
  // Pick is deterministic per person and age-aware: kids and teens get kid/helmet faces, old faces only for older people.
  function portrait(key, size, age) {
    let h = 2166136261; key = String(key);
    for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
    let pool;
    if (age == null) pool = [1, 2, 7, 8, 9, 10, 11, 12, 13, 14, 15];
    else if (age < 15) pool = [0, 4];
    else if (age < 18) pool = [0, 4, 3, 12, 13, 6];
    else if (age < 30) pool = [3, 4, 6, 9, 12, 13];
    else if (age < 45) pool = [6, 8, 9, 10, 12, 13, 14];
    else pool = [1, 7, 11, 14, 15];
    if (age != null && age >= 18 && age < 45 && G.state && G.state.classIdx >= 12) pool = pool.concat([5]);
    const idx = pool[(h >>> 0) % pool.length];
    return `<span class="portrait" style="--ps:${size || 48}px;background-image:url(art/portraits.jpg);background-position:${-idx * (size || 48)}px 0"></span>`;
  }

  SCREENS.title = function () {
    const has = G.hasSave();
    const leg = G.loadLegacy();
    return `
      <div class="title">
        <div class="lang-switch">
          <button class="${I.lang === 'en' ? 'on' : ''}" data-act="lang" data-l="en">EN</button>
          <button class="${I.lang === 'de' ? 'on' : ''}" data-act="lang" data-l="de">DE</button>
        </div>
        <img class="title-art" src="art/title.jpg" alt="">
        <canvas id="titleAnim" width="200" height="90" hidden></canvas>
        <h1 class="logo">RACE CAR<br>MANAGER</h1>
        <div class="subtitle">${T('From Soapbox to the Stars')}</div>
        <div class="title-menu">
          ${has ? `<button class="btn big" data-act="continue">${T('CONTINUE')}</button>` : ''}
          <button class="btn big ${has ? 'alt' : ''}" data-act="goNew">${T('NEW CAREER')}</button>
          ${leg.points > 0 || leg.legends > 0 ? `<button class="btn alt" data-act="goLegacy">${T('LEGACY ({0} pts)', leg.points)}</button>` : ''}
          <button class="btn alt" data-act="help">${T('HOW TO PLAY')}</button>
          <button class="btn alt" data-act="settings">${T('SETTINGS')}</button>
        </div>
        <div class="title-foot">${T('17 classes · Soapboxes to Galactic Racers')}</div>
      </div>`;
  };

  let newC1 = '#e8443a', newC2 = '#f0f0f0', newName = '';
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
          ${spriteTag('soapbox', newC1, newC2, 5)}
          ${spriteTag('formula', newC1, newC2, 4)}
          ${spriteTag('ultimate', newC1, newC2, 4)}
        </div>
        ${perks.length ? `<div class="note">${T('Legacy perks active: {0}', perks.map((k) => T(D.PERKS.find((p) => p.id === k).name) + ' ' + leg.perks[k]).join(', '))}</div>` : ''}
        <button class="btn big" data-act="startCareer">${T('START CAREER')}</button>
        <button class="btn alt" data-act="goTitle">${T('BACK')}</button>
      </div>`;
  };

  SCREENS.hq = function () {
    const s = S(), c = G.cls();
    let html = '';
    if (s.tutorial < TIPS.length) {
      html += `<div class="tip"><div class="tip-icon">&#128161;</div><div class="tip-text">${T(TIPS[s.tutorial])}</div><button class="btn-mini" data-act="tipNext">OK</button></div>`;
    }
    if (s.pending && s.pending.type === 'seasonEnd') {
      html += `<div class="card highlight"><h3>${T('SEASON COMPLETE')}</h3><p>${T('The {0} {1} season is over. Time for the verdict!', s.year, c.name)}</p>
        <button class="btn big" data-act="seasonEnd">${T('SEASON REVIEW')}</button></div>`;
    } else {
      const ev = s.calendar[s.raceIdx];
      const tr = RCM.Track.get(s.classIdx, ev.track);
      const ready = G.seatsFilled();
      html += `<div class="card race-card has-bg" style="${bgStyle(s.classIdx)}">
        <div class="rc-head"><span>${T('ROUND {0}/{1}', s.raceIdx + 1, s.calendar.length)}</span><span>${c.name}</span></div>
        <div class="rc-body">
          ${mapTag(s.classIdx, ev.track, 96, s.team.c1)}
          <div class="rc-info">
            <div class="rc-track">${esc(tr.name)}</div>
            <div>${T(tr.character)} &middot; ${T('{0} laps', c.laps)}</div>
            <div>${c.rules.weather ? weatherIcon(ev.weather.chance) + ' ' + T('Rain {0}%', ev.weather.chance) : '&#9728;&#65039; ' + T('Dry')}${ev.night ? ' &middot; &#127769; ' + T('Night') : ''}</div>
            <div class="muted">${ruleTags(c)}</div>
          </div>
        </div>
        ${ready ? `<button class="btn big" data-act="weekend">${T('RACE WEEKEND')} &#9654;</button>` : `<button class="btn big warn" data-act="tab" data-tab="team">${T('HIRE 2 DRIVERS FIRST')}</button>`}
      </div>`;
    }
    const teams = G.sortedTeams();
    const myPos = teams.findIndex((t) => t.isPlayer) + 1;
    const myPts = (s.standings.teams.player || { pts: 0 }).pts;
    const costs = G.costsPerRace();
    const inc = G.sponsorIncome();
    html += `<div class="grid2">
      <div class="card mini"><div class="k">${T('TEAM STANDING')}</div><div class="v">${ord(myPos)}</div><div class="muted">${T('{0} pts · top 3 = promotion', myPts)}</div></div>
      <div class="card mini"><div class="k">${T('PER RACE')}</div><div class="v ${inc - costs.total < 0 ? 'neg' : 'pos'}">${money(inc - costs.total)}</div><div class="muted">${T('before prize money')}</div></div>
    </div>`;
    html += `<div class="card"><h3>${T('CAREER LADDER')}</h3><div class="ladder-mini">${D.CLASSES.map((k, i) => `<span class="lm ${i < s.classIdx ? 'done' : i === s.classIdx ? 'cur' : ''}" title="${k.name}">${i + 1}</span>`).join('')}</div>
      <div class="muted">${T('Class {0} of {1}: {2}', s.classIdx + 1, D.CLASSES.length, c.name)}</div></div>`;
    html += `<div class="card"><h3>${T('NEWS')}</h3><ul class="news">${s.news.slice(0, 8).map((n) => `<li>${esc(n.text)}</li>`).join('')}</ul></div>`;
    return html;
  };

  SCREENS.team = function () {
    const s = S(), c = G.cls();
    let html = `<h2 class="sec">${T('DRIVERS')}</h2>`;
    [0, 1].forEach((seat) => {
      const d = s.drivers[seat];
      if (!d) {
        html += `<div class="card empty-seat"><h3>${T('SEAT {0}: EMPTY', seat + 1)}</h3><p>${T('Hire a driver from the market below.')}</p></div>`;
        return;
      }
      const pot = Math.round(U.clamp((d.potential - c.tier + 20) / 8, 1, 5));
      html += `<div class="card driver">
        <div class="dr-head">
          ${portrait(d.id || d.first + d.last, 48, d.age)}<span class="helmet" style="background:${d.helmet}"></span>
          <div class="dr-name"><b>${esc(d.first)} ${esc(d.last)}</b><span class="muted">${T('Age {0}', d.age)} &middot; ${T('{0} starts', d.starts)} &middot; ${T('{0} wins', d.wins)}${d.titles ? ' &middot; ' + T('{0} titles', d.titles) : ''}</span></div>
          <div class="dr-rating">${G.rating(d)}</div>
        </div>
        ${statBar('Pace', d.pace, c.tier)}${statBar('Consist.', d.consistency, c.tier)}${statBar('Racecraft', d.racecraft, c.tier)}${statBar('Tyres', d.tyres, c.tier)}
        <div class="dr-meta">
          <span>${T('Potential')} ${stars(pot, 5)}</span>
          <span>${T('Mood')} ${driverFace(d.morale)}</span>
        </div>
        <div class="dr-meta"><span>${T('Salary {0}/race', money(G.driverSalary(d)))}</span><span>${plural(d.contract, 'Contract: {0} season', 'Contract: {0} seasons')}</span></div>
        <div class="btn-row">
          <button class="btn small" data-act="extend" data-seat="${seat}">${T('EXTEND +2 ({0})', money(Math.round(G.signingFee(d) * 0.6)))}</button>
          <button class="btn small danger" data-act="release" data-seat="${seat}">${T('RELEASE ({0})', money(G.releaseFee(d)))}</button>
        </div>
      </div>`;
    });
    html += `<div class="muted center small">${T('The marker on each bar shows the class average.')}</div>`;

    html += `<h2 class="sec">${T('STAFF')}</h2>`;
    D.STAFF_ROLES.forEach((role) => {
      const st = s.staff[role.id];
      html += `<div class="card staff">
        <div class="staff-row">${st ? portrait(st.id || st.name) : ''}<div style="flex:1"><b>${T(role.name)}</b><div class="muted">${T(role.desc)}</div></div>
        <div class="right">${st ? esc(st.name) : '-'}<br>${st ? stars(st.rating, 10) : ''}</div></div>
        <div class="staff-row"><span class="muted">${st ? T('{0}/race', money(G.staffSalary(st))) : ''}</span>
        <button class="btn-mini" data-act="staffToggle" data-role="${role.id}">${openStaff === role.id ? T('CLOSE') : T('CANDIDATES')}</button></div>
        ${openStaff === role.id ? (s.staffMarket[role.id] || []).map((x) => `
          <div class="cand">${portrait(x.id || x.name)}<span style="flex:1;padding-left:8px">${esc(x.name)} ${stars(x.rating, 10)}<br><span class="muted">${T('{0}/race', money(G.staffSalary(x)))} &middot; ${T('fee {0}', money(G.staffSalary(x) * 3))}</span></span>
          <button class="btn-mini" data-act="hireStaff" data-role="${role.id}" data-id="${x.id}">${T('HIRE')}</button></div>`).join('') : ''}
      </div>`;
    });

    html += `<h2 class="sec">${T('DRIVER MARKET')}</h2>`;
    s.market.forEach((d) => {
      const pot = Math.round(U.clamp((d.potential - c.tier + 20) / 8, 1, 5));
      html += `<div class="card market">
        <div class="dr-head">
          ${portrait(d.id || d.first + d.last, 48, d.age)}<span class="helmet" style="background:${d.helmet}"></span>
          <div class="dr-name"><b>${esc(d.first)} ${esc(d.last)}</b><span class="muted">${T('Age {0}', d.age)} &middot; ${T('Pot')} ${stars(pot, 5)}</span></div>
          <div class="dr-rating">${G.rating(d)}</div>
        </div>
        <div class="mk-stats">${T('PAC')} ${Math.round(d.pace)} &middot; ${T('CON')} ${Math.round(d.consistency)} &middot; ${T('RAC')} ${Math.round(d.racecraft)} &middot; ${T('TYR')} ${Math.round(d.tyres)}</div>
        <div class="dr-meta"><span>${T('{0}/race', money(G.driverSalary(d)))}</span><span>${T('Fee {0}', money(G.signingFee(d)))}</span><span>${T('{0}y', d.contract)}</span></div>
        <div class="btn-row">
          <button class="btn small" data-act="hire" data-id="${d.id}" data-seat="0">${T('HIRE → SEAT 1')}</button>
          <button class="btn small" data-act="hire" data-id="${d.id}" data-seat="1">${T('HIRE → SEAT 2')}</button>
        </div>
      </div>`;
    });
    return html;
  };

  function carScore(car) { return car.engine + car.chassis + car.aero + car.reliability * 0.5; }


  // ---------- livery editor ----------
  const PALETTE = ['#e8443a', '#3f8de0', '#f2c94c', '#3fbf6a', '#b04fe0', '#ff8c2a', '#2ad4d4', '#ff5fa2', '#9aa4b0', '#7a4f2a', '#f0f0f0', '#4a4ae0',
    '#8f1d1d', '#1d3f8f', '#1f6b3a', '#c9a227', '#111118', '#4a4f5c', '#a6e22e', '#ffb3c7', '#6fd3ff', '#5a2a8c', '#ff6b4a', '#c8b89a'];
  const STYLES = [['stripes', 'Stripes'], ['solid', 'Solid'], ['inverted', 'Inverted']];
  const PREVIEW_TYPES = ['kart', 'formula', 'gt', 'hover'];
  let lvDraft = null;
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
    return `<div class="card livery" id="livery">
      <h3>${T('LIVERY')}</h3>
      <div class="lv-prev"><canvas id="lvBig" class="spr"></canvas><div class="lv-strip" id="lvStrip"></div></div>
      <label class="lbl">${T('Main colour')}</label>${liverySwatches('c1')}
      <label class="lbl">${T('Accent colour')}</label>${liverySwatches('c2')}
      <label class="lbl">${T('Accent style')}</label>
      <div class="seg-row">${STYLES.map(([k, n]) => `<button class="btn small ${d.style === k ? '' : 'alt'}" data-act="lvStyle" data-style="${k}">${T(n)}</button>`).join('')}</div>
      <label class="lbl">${T('Helmet colour')}</label>${liverySwatches('helmet')}
      <div class="seg-row lv-btns">
        <button class="btn small ${lvDirty() ? '' : 'disabled'}" data-act="lvSave">${T('Save')}</button>
        <button class="btn small alt" data-act="lvReset">${T('Reset')}</button>
        <button class="btn small alt" data-act="lvRandom">${T('Random')}</button>
      </div>
      <div class="muted small" id="lvNote">${lvDirty() ? T('Unsaved changes') : T('Your colours carry through every class.')}</div>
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
    const draw = (cv, type, sc) => {
      const spr = SP.vehicleSprite(type, a, b, hel, 1);
      cv.width = spr.width * sc; cv.height = spr.height * sc;
      const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
      g.drawImage(spr, 0, 0, cv.width, cv.height);
    };
    draw(big, G.cls().vehicle, 6);
    if (!strip.children.length) strip.innerHTML = PREVIEW_TYPES.map(() => '<canvas class="spr"></canvas>').join('');
    PREVIEW_TYPES.forEach((t, i) => draw(strip.children[i], t, 2));
    const nt = document.getElementById('lvNote');
    if (nt) nt.textContent = lvDirty() ? T('Unsaved changes') : T('Your colours carry through every class.');
    const sv = document.querySelector('#livery [data-act="lvSave"]');
    if (sv) sv.classList.toggle('disabled', !lvDirty());
  }

  function lvRefreshCard() {
    const el = document.getElementById('livery'); if (!el) return;
    el.outerHTML = liveryCard();
    drawLivery();
  }

  SCREENS.car = function () {
    const s = S(), c = G.cls();
    const max = G.maxPartLevel();
    let html = liveryCard();
    html += `<div class="card car-show">
      ${spriteTag(c.vehicle, LV().c1, LV().c2, 7, 'big')}
      <div class="muted">${T('{0} machine', c.name)}</div></div>`;
    html += `<h2 class="sec">${T('UPGRADES')}</h2>`;
    D.PARTS.forEach((p) => {
      const lvl = s.car[p.id];
      let seg = '';
      for (let i = 1; i <= 10; i++) seg += `<i class="${i <= lvl ? 'on' : i > max ? 'lock' : ''}"></i>`;
      const cost = G.upgradeCost(p.id);
      const atMax = lvl >= max;
      html += `<div class="card part">
        <div class="part-head"><b>${T(p.name)}</b><span class="muted">${T(p.desc)}</span></div>
        <div class="segs">${seg}</div>
        <div class="part-foot"><span>${T('Level {0}/{1}', lvl, max)}</span>
        ${lvl >= 10 ? `<span class="pos">${T('MAXED')}</span>` : atMax ? `<span class="muted">${T('Upgrade Workshop')}</span>` :
          `<button class="btn small ${s.money < cost ? 'disabled' : ''}" data-act="upgrade" data-id="${p.id}">${T('UPGRADE {0}', money(cost))}</button>`}</div>
      </div>`;
    });
    const mine = carScore(s.car);
    const rows = [{ n: s.team.name, v: mine, c: s.team.c1, me: true }].concat(s.ai.map((t) => ({ n: t.name, v: carScore(t.car), c: t.c1 })))
      .sort((a, b) => b.v - a.v);
    const top = Math.max(1, rows[0].v);
    html += `<div class="card"><h3>${T('CAR PERFORMANCE VS FIELD')}</h3>${rows.map((r) => `
      <div class="cmp ${r.me ? 'me' : ''}"><span class="cn">${esc(r.n)}</span><span class="cb"><span style="width:${Math.round(r.v / top * 100)}%;background:${r.c}"></span></span></div>`).join('')}
      <div class="muted small">${T('Estimate from scouting reports. Drivers and setup matter too!')}</div></div>`;

    html += `<h2 class="sec">${T('FACILITIES')}</h2><div class="muted small center">${T('Facilities stay with you in every class.')}</div>`;
    D.FACILITIES.forEach((f) => {
      const lvl = s.fac[f.id];
      const cost = G.facilityCost(f.id);
      html += `<div class="card part">
        <div class="part-head"><b>${T(f.name)}</b><span class="muted">${T(f.desc)}</span></div>
        <div class="segs fac">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= lvl ? 'on' : ''}"></i>`).join('')}</div>
        <div class="part-foot"><span>${T('Level {0}/{1}', lvl, D.FACILITY_MAX)}${facEffect(f.id, lvl)}</span>
        ${lvl >= D.FACILITY_MAX ? `<span class="pos">${T('MAXED')}</span>` : `<button class="btn small ${s.money < cost ? 'disabled' : ''}" data-act="facility" data-id="${f.id}">${T('BUILD {0}', money(cost))}</button>`}</div>
      </div>`;
    });
    return html;
  };

  function facEffect(id, lvl) {
    switch (id) {
      case 'workshop': return T(' · parts up to {0}', Math.min(10, 3 + lvl * 2));
      case 'rnd': return T(' · -{0}% cost, keep {1} lvl', lvl * 5, Math.floor(lvl / 2));
      case 'simulator': return T(' · +{0}% growth', Math.round(lvl * 36));
      case 'marketing': return T(' · {0} sponsor slots', 1 + Math.floor(lvl / 2));
      case 'pitlane': return T(' · -{0}% stop time', (lvl * 3.5).toFixed(0));
    }
    return '';
  }

  SCREENS.office = function () {
    const s = S();
    const costs = G.costsPerRace();
    const inc = G.sponsorIncome();
    let html = `<div class="card"><h3>${T('FINANCES PER RACE')}</h3>
      <div class="fin"><span>${T('Sponsors')}</span><span class="pos">+${money(inc)}</span></div>
      <div class="fin"><span>${T('Prize money (P1 → P12)')}</span><span class="pos">${money(G.prize(1))} &rarr; ${money(G.prize(12))}</span></div>
      <div class="fin"><span>${T('Driver salaries')}</span><span class="neg">-${money(costs.drivers)}</span></div>
      <div class="fin"><span>${T('Staff salaries')}</span><span class="neg">-${money(costs.staff)}</span></div>
      <div class="fin"><span>${T('Upkeep & running costs')}</span><span class="neg">-${money(costs.upkeep)}</span></div>
      <div class="fin total"><span>${T('Net before prizes')}</span><span class="${inc - costs.total < 0 ? 'neg' : 'pos'}">${money(inc - costs.total)}</span></div>
    </div>
    <div class="card"><h3>${T('REPUTATION')}</h3><div class="rep"><span style="width:${Math.round(s.rep)}%"></span></div>
      <div class="muted small">${T('{0}/100 · Better results attract richer sponsors.', Math.round(s.rep))}</div></div>`;
    html += `<h2 class="sec">${T('SPONSORS ({0}/{1})', s.sponsors.length, G.sponsorSlots())}</h2>`;
    if (!s.sponsors.length) html += `<div class="card muted">${T('No sponsors yet. Sign one below!')}</div>`;
    s.sponsors.forEach((sp) => {
      html += `<div class="card sponsor active"><div class="sp-name">${esc(sp.name)}</div>
        <div class="dr-meta"><span>+${T('{0}/race', money(sp.perRace))}</span><span>${sp.goal === 1 ? T('Bonus {0} for a win', money(sp.bonus)) : T('Bonus {0} for top {1}', money(sp.bonus), sp.goal)}</span></div>
        <div class="dr-meta"><span class="muted">${T('{0} races left', sp.racesLeft)}</span><button class="btn-mini danger" data-act="dropSponsor" data-id="${sp.id}">${T('END DEAL')}</button></div></div>`;
    });
    html += `<h2 class="sec">${T('OFFERS')}</h2>`;
    if (!s.sponsorOffers.length) html += `<div class="card muted">${T('No offers right now. New offers arrive every couple of races.')}</div>`;
    s.sponsorOffers.forEach((o) => {
      html += `<div class="card sponsor"><div class="sp-name">${esc(o.name)}</div>
        <div class="dr-meta"><span>+${T('{0}/race', money(o.perRace))}</span><span>${o.goal === 1 ? T('Bonus {0} if a car wins', money(o.bonus)) : T('Bonus {0} if a car finishes top {1}', money(o.bonus), o.goal)}</span></div>
        <div class="dr-meta"><span>${T('Signing bonus {0}', money(o.signing))}</span><span>${plural(o.seasons, '{0} season', '{0} seasons')}</span></div>
        <button class="btn small" data-act="sign" data-id="${o.id}">${T('SIGN DEAL')}</button></div>`;
    });
    return html;
  };

  SCREENS.season = function () {
    const s = S();
    const tabs = [['calendar', 'CALENDAR'], ['drivers', 'DRIVERS'], ['teams', 'TEAMS'], ['ladder', 'LADDER'], ['history', 'HISTORY']];
    let html = `<div class="subtabs">${tabs.map(([k, n]) => `<button class="${seasonTab === k ? 'on' : ''}" data-act="seasonTab" data-t="${k}">${T(n)}</button>`).join('')}</div>`;
    if (seasonTab === 'calendar') {
      html += s.calendar.map((ev, i) => {
        const tr = RCM.Track.get(s.classIdx, ev.track);
        let res = '';
        if (ev.done && ev.result) {
          res = ev.result.filter((r) => r.isPlayer).map((r) => r.dnf ? T('DNF') : 'P' + r.pos).join(' / ');
          res += `<div class="muted small">${T('Won by {0}', esc(ev.result[0].name))}</div>`;
        } else if (i === s.raceIdx) res = `<b class="pos">${T('NEXT')}</b>`;
        return `<div class="card cal ${i === s.raceIdx ? 'next' : ''} ${ev.done ? 'done' : ''}">
          ${mapTag(s.classIdx, ev.track, 44, ev.done ? '#888' : '#fff')}
          <div class="cal-info"><b>R${i + 1} ${esc(tr.name)}</b><div class="muted small">${T(tr.character)}${G.cls().rules.weather ? ' &middot; ' + weatherIcon(ev.weather.chance) + ' ' + ev.weather.chance + '%' : ''}${ev.night ? ' &middot; ' + T('night') : ''}</div></div>
          <div class="cal-res">${res}</div></div>`;
      }).join('');
    } else if (seasonTab === 'drivers') {
      const list = G.sortedDrivers();
      html += '<div class="card table">' + list.map((d, i) => {
        const t = G.teamById(d.teamId);
        return `<div class="tr ${d.teamId === 'player' ? 'me' : ''}"><span class="p">${i + 1}</span><span class="stripe" style="background:${t.c1}"></span><span class="n">${esc(d.name)}<span class="muted small"> ${esc(t.name)}</span></span><span class="w">${d.wins ? d.wins + 'W' : ''}</span><span class="pts">${d.pts}</span></div>`;
      }).join('') + '</div>';
    } else if (seasonTab === 'teams') {
      const list = G.sortedTeams();
      html += '<div class="card table">' + list.map((t, i) => `<div class="tr ${t.isPlayer ? 'me' : ''} ${i < 3 ? 'promo' : ''}"><span class="p">${i + 1}</span><span class="stripe" style="background:${t.c1}"></span><span class="n">${esc(t.name)}</span><span class="w">${t.wins ? t.wins + 'W' : ''}</span><span class="pts">${t.pts}</span></div>`).join('') +
        `<div class="muted small">${T('Top 3 teams receive a promotion offer.')}</div></div>`;
    } else if (seasonTab === 'ladder') {
      html += D.CLASSES.map((k, i) => {
        const st = i < s.classIdx ? 'done' : i === s.classIdx ? 'cur' : 'locked';
        return `<div class="card ladder ${st}">
          <div class="lad-spr">${spriteTag(k.vehicle, i <= s.classIdx ? LV().c1 : '#333344', i <= s.classIdx ? LV().c2 : '#222233', 3)}</div>
          <div class="lad-info"><b>${i + 1}. ${k.name}</b><div class="muted small">${i <= s.classIdx + 1 ? T(k.desc) : '???'}</div>
          <div class="small">${ruleTags(k)}</div></div>
          <div class="lad-st">${st === 'done' ? '&#10003;' : st === 'cur' ? '&#9654;' : '&#128274;'}</div></div>`;
      }).join('');
    } else {
      if (!s.history.length) html += `<div class="card muted">${T('No completed seasons yet.')}</div>`;
      html += s.history.slice().reverse().map((h) => `<div class="card hist"><b>${h.year}</b> ${D.CLASSES[h.classIdx].name}
        <div>${T('Team: {0} ({1} pts)', ord(h.teamPos), h.pts)}${h.teamPos === 1 ? ' &#127942;' : ''} &middot; ${T('Driver champion: {0}', esc(h.champName))}${h.driverChamp ? ' &#11088;' : ''}</div></div>`).join('');
      html += `<div class="card"><h3>${T('CAREER STATS')}</h3><div class="fin"><span>${T('Races')}</span><span>${s.stats.races}</span></div>
        <div class="fin"><span>${T('Wins')}</span><span>${s.stats.wins}</span></div><div class="fin"><span>${T('Podiums')}</span><span>${s.stats.podiums}</span></div>
        <div class="fin"><span>${T('Team titles')}</span><span>${s.stats.titles}</span></div><div class="fin"><span>${T('Promotions')}</span><span>${s.stats.promotions}</span></div></div>`;
    }
    return html;
  };

  // ---------- race weekend ----------
  SCREENS.prerace = function () {
    const s = S(), c = G.cls();
    const ev = s.calendar[s.raceIdx];
    const tr = RCM.Track.get(s.classIdx, ev.track);
    const hint = G.engineerHint(tr);
    const veh = c.vehicle || c.id;
    const W = veh === 'soapbox' ? { what: 'ballast and wheel setup', lo: 'LIGHT / LOW DRAG', hi: 'HEAVY / MORE GRIP' }
      : veh === 'kart' ? { what: 'gearing', lo: 'LONG GEARS', hi: 'SHORT GEARS' }
      : { what: 'downforce', lo: 'LOW DF', hi: 'HIGH DF' };
    let html = `<div class="card race-card has-bg" style="${bgStyle(s.classIdx)}">
      <div class="rc-head"><span>${T('ROUND {0} · PRACTICE', s.raceIdx + 1)}</span><span>${c.short}</span></div>
      <div class="rc-body">${mapTag(s.classIdx, ev.track, 120, s.team.c1)}
      <div class="rc-info"><div class="rc-track">${esc(tr.name)}</div><div>${T('{0} track', T(tr.character))}</div><div>${T('{0} laps', c.laps)}</div>
      <div>${c.rules.weather ? weatherIcon(ev.weather.chance) + ' ' + T('Rain chance {0}%', ev.weather.chance) : '&#9728;&#65039; ' + T('Always dry')}</div>${ev.night ? '<div>&#127769; ' + T('Race into the night') + '</div>' : ''}</div></div>
      <div class="engineer">&#128295; <b>${s.staff.engineer ? esc(s.staff.engineer.name.split(' ')[0]) : T('Engineer')}:</b> ${T('"I\'d run the {0} around <b>{1}–{2}</b>."', T(W.what), hint.lo, hint.hi)}</div>
    </div>`;
    [0, 1].forEach((k) => {
      const d = s.drivers[k];
      const p = weekend.prep[k];
      html += `<div class="card prep">
        <h3><span class="helmet sm" style="background:${d.helmet}"></span> ${esc(d.name)}</h3>
        <label class="lbl" for="setup${k}">${T('Setup: ')}<b id="setv${k}">${p.setup}</b> <span class="muted small">${T('(low = faster on straights, high = more grip)')}</span></label>
        <input id="setup${k}" type="range" min="0" max="100" step="1" value="${p.setup}" class="slider" data-act-input="setup" data-k="${k}">
        <div class="slider-lbl"><span>${T(W.lo)}</span><span>${T(W.hi)}</span></div>
      </div>`;
    });
    html += `<button class="btn big" data-act="quali">${T('QUALIFYING')} &#9654;</button><button class="btn alt" data-act="tab" data-tab="hq">${T('BACK TO HQ')}</button>`;
    return html;
  };

  SCREENS.quali = function () {
    const s = S(), c = G.cls();
    const w = weekend.weather;
    const wtxt = {
      dry: '&#9728;&#65039; ' + T('Dry race expected.'), wet: '&#127783;&#65039; ' + T('WET race! Wet tyres recommended.'),
      rain: '&#127782;&#65039; ' + T('Dry start, but rain is coming...'), drying: '&#127780;&#65039; ' + T('Wet start, track will dry out.')
    }[w.type];
    let html = `<div class="card"><h3>${T('QUALIFYING RESULT')}</h3><div class="weather-now">${c.rules.weather ? wtxt : '&#9728;&#65039; ' + T('Perfect conditions.')}</div>
      <div class="grid-list">${weekend.grid.map((e, i) => `<div class="tr ${e.isPlayer ? 'me' : ''}"><span class="p">${i + 1}</span><span class="stripe" style="background:${e.color}"></span><span class="n">${esc(e.name)}<span class="muted small"> ${esc(e.teamName)}</span></span></div>`).join('')}</div></div>`;
    if (c.rules.tires) {
      [0, 1].forEach((k) => {
        const d = s.drivers[k];
        const p = weekend.prep[k];
        const comps = ['S', 'M', 'H'].concat(c.rules.weather ? ['W'] : []);
        html += `<div class="card prep"><h3><span class="helmet sm" style="background:${d.helmet}"></span> ${esc(d.name)} &middot; P${weekend.grid.findIndex((e) => e.id === d.id) + 1}</h3>
          <label class="lbl">${T('Starting tyres')}</label>
          <div class="tyre-pick">${comps.map((t) => `<button class="tyre-btn ${p.tyre === t ? 'on' : ''}" data-act="tyre" data-k="${k}" data-t="${t}"><i style="background:${D.TYRES[t].color}"></i>${T(D.TYRES[t].name)}</button>`).join('')}</div>
          <div class="muted small">${T(c.rules.pits ? 'Soft = fastest, wears quickly. Hard = slow but lasts. Wet = for rain. You can pit during the race.' : 'No pit stops in this class! Soft tyres may not last the race. Use SAVE mode to protect them.')}</div></div>`;
      });
    }
    html += `<button class="btn big go" data-act="startRace">${T('START RACE')} &#127937;</button>`;
    return html;
  };

  SCREENS.results = function () {
    const s = S();
    const rep = s.lastResult;
    const res = weekend.results;
    const net = rep.prize + rep.sponsor + rep.bonus - rep.costs;
    let html = `<div class="card"><h3>${T('RACE RESULT')}</h3><div class="grid-list">${res.map((r) => {
      const t = G.teamById(r.teamId);
      const gap = r.dnf ? '<span class="neg">' + T(r.dnf) + '</span>' : r.pos === 1 ? U.time(r.time * RCM.Sim.DISPLAY_FACTOR) : r.lapped ? T('+{0} LAP', 1) : U.gap(r.gap * RCM.Sim.DISPLAY_FACTOR);
      return `<div class="tr ${r.isPlayer ? 'me' : ''}"><span class="p">${r.dnf ? '-' : r.pos}</span><span class="stripe" style="background:${t.c1}"></span><span class="n">${esc(r.name)}${r.fastest ? ' <b class="purple">&#9201;</b>' : ''}</span><span class="g">${gap}</span><span class="pts">${r.points ? '+' + r.points : ''}</span></div>`;
    }).join('')}</div></div>`;
    html += `<div class="card"><h3>${T('PAYDAY')}</h3>
      <div class="fin"><span>${T('Prize money')}</span><span class="pos">+${money(rep.prize)}</span></div>
      <div class="fin"><span>${T('Sponsors')}</span><span class="pos">+${money(rep.sponsor)}</span></div>
      ${rep.bonus ? `<div class="fin"><span>${T('Sponsor bonuses')}</span><span class="pos">+${money(rep.bonus)}</span></div>` : ''}
      ${rep.lines.map((l) => `<div class="muted small">${esc(l)}</div>`).join('')}
      <div class="fin"><span>${T('Salaries & upkeep')}</span><span class="neg">-${money(rep.costs)}</span></div>
      <div class="fin total"><span>${T('Net')}</span><span class="${net < 0 ? 'neg' : 'pos'}">${money(net)}</span></div>
      <div class="fin"><span>${T('Reputation')}</span><span>${rep.repDelta >= 0 ? '+' : ''}${rep.repDelta}</span></div>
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
    let html = `<h2>${T('{0} SEASON REVIEW', s.year)}</h2><div class="center big-pos">${ord(sum.teamPos)}</div>
      <div class="center">${T('{0} team championship', c.name)}</div>
      <div class="table mt">${sum.teams.map((t, i) => `<div class="tr ${t.isPlayer ? 'me' : ''}"><span class="p">${i + 1}</span><span class="stripe" style="background:${t.c1}"></span><span class="n">${esc(t.name)}</span><span class="pts">${t.pts}</span></div>`).join('')}</div>
      <div class="fin mt"><span>${T('Driver champion')}</span><span>${esc(sum.champName)}${sum.driverChamp ? ' &#11088;' : ''}</span></div>
      <div class="fin"><span>${T('Championship prize')}</span><span class="pos">+${money(sum.bonus)}</span></div>`;
    if (sum.legend) {
      html += `<div class="legend-box">&#127942; ${T('ULTIMATE CHAMPIONS!')} &#127942;<br>${T('You took a soapbox team all the way to the top of the galaxy.')}</div>
        <p class="center">${T('Become a <b>Legend</b> to restart with <b>{0} legacy points</b> for permanent bonuses, or keep defending your crown.', sum.legacyPoints)}</p>
        <button class="btn big go" data-act="legend">${T('BECOME A LEGEND')}</button>
        <button class="btn alt" data-act="nextSeason" data-choice="stay">${T('KEEP PLAYING')}</button>`;
    } else if (sum.canPromote) {
      const can = s.money + sum.bonus >= sum.nextEntry;
      html += `<div class="promo-box"><b>${T('PROMOTION OFFER!')}</b><br>${T('The <b>{0}</b> wants you.', sum.nextClass.name)}<br><span class="muted">${T(sum.nextClass.desc)}</span>
        <div class="promo-spr">${spriteTag(sum.nextClass.vehicle, LV().c1, LV().c2, 5)}</div>
        ${T('Entry fee: <b>{0}</b>', money(sum.nextEntry))}<br><span class="muted small">${T('Your car parts reset (R&D keeps some know-how). Sponsors end. Facilities, staff and drivers stay.')}</span></div>
        <button class="btn big go ${can ? '' : 'disabled'}" data-act="nextSeason" data-choice="promote">${can ? T('MOVE UP!') : T('NOT ENOUGH MONEY')}</button>
        <button class="btn alt" data-act="nextSeason" data-choice="stay">${T('STAY ANOTHER SEASON')}</button>`;
    } else {
      html += `<p class="center">${sum.final ? T('Win the title to become a legend.') : T('Finish in the top 3 to earn a promotion.')} ${T('Next year we go again!')}</p>
        <button class="btn big" data-act="nextSeason" data-choice="stay">${T('NEXT SEASON')}</button>`;
    }
    const expiring = s.drivers.filter((d) => d && d.contract <= 1);
    if (expiring.length) html += `<div class="warnbox">&#9888; ${T('Contract ending: {0}. Extend in TEAM before continuing or they leave!', expiring.map((d) => esc(d.name)).join(', '))}</div><button class="btn small alt" data-act="closeToTeam">${T('GO TO TEAM')}</button>`;
    modal(html, 'season-end');
    if (sum.teamPos === 1) A.sfx('win');
  }

  // ---------- actions ----------
  const ACTIONS = {
    lvColor: (el) => { A.sfx('click'); lvGet()[el.dataset.which] = el.dataset.c || null; lvRefreshCard(); },
    lvStyle: (el) => { A.sfx('click'); lvGet().style = el.dataset.style; lvRefreshCard(); },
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
    pickColor: (el) => {
      A.sfx('click');
      const inp = document.getElementById('teamName'); if (inp) newName = inp.value;
      if (el.dataset.which === 'c1') newC1 = el.dataset.c; else newC2 = el.dataset.c;
      render();
    },
    startCareer: () => {
      const inp = document.getElementById('teamName');
      const name = (inp && inp.value.trim()) || 'Garage Heroes';
      G.newGame({ name: name, c1: newC1, c2: newC2 });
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
        <button class="btn danger" data-act="wipe">${T('DELETE SAVE')}</button>
        <p class="muted small center">${T('Your progress is saved automatically on this device.')}</p>
        <button class="btn alt" data-act="closeModal">${T('CLOSE')}</button>`);
    },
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
        <p><b>Race weekend:</b> Pick a setup (ask your engineer), qualify, choose tyres, then watch the race and give orders.</p>
        <p><b>Orders:</b> SAVE protects tyres and battery but is slower. PUSH is faster but wears the tyres and risks mistakes. PIT changes tyres (or recharges shields in future classes). BOOST/ATTACK gives a burst of speed.</p>
        <p><b>Money:</b> Prize money + sponsors &minus; salaries and upkeep. Spend it on car parts, facilities, drivers and staff.</p>
        <p><b>Drivers:</b> Young drivers with high potential improve over time. Older drivers decline. Watch contracts!</p>
        <p><b>Legacy:</b> Win the Ultimate League to become a Legend and restart with permanent bonuses.</p>`;
      modal(`<h2>${T('HOW TO PLAY')}</h2><div class="help">${body}</div><button class="btn" data-act="closeModal">${T('GOT IT')}</button>`);
    },
    upgrade: (el) => result(G.buyUpgrade(el.dataset.id), 'Upgrade installed!'),
    facility: (el) => result(G.buyFacility(el.dataset.id), 'Construction complete!'),
    hire: (el) => {
      const s = S();
      const seat = +el.dataset.seat;
      const cur = s.drivers[seat];
      const id = el.dataset.id;
      if (cur) { ask(T('Replace {0}? A release fee of {1} will be paid.', esc(cur.name), money(G.releaseFee(cur))), 'REPLACE', () => result(G.hireDriver(id, seat), 'Driver signed!')); return; }
      result(G.hireDriver(id, seat), 'Driver signed!');
    },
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
    seasonTab: (el) => { A.sfx('click'); seasonTab = el.dataset.t; render(); },
    weekend: () => {
      A.sfx('click');
      const s = S();
      const tr = RCM.Track.get(s.classIdx, s.calendar[s.raceIdx].track);
      const hint = G.engineerHint(tr);
      const prev = s.lastPrep || {};
      weekend = { prep: [0, 1].map((k) => ({ setup: 50, tyre: (prev[k] && prev[k].tyre) || 'M' })) };
      show('prerace');
    },
    quali: () => {
      A.sfx('click');
      const s = S();
      const ev = s.calendar[s.raceIdx];
      const seed = (Math.random() * 1e9) | 0;
      const weather = G.rollWeather(ev, seed);
      weekend.seed = seed; weekend.weather = weather;
      const wetStart = weather.type === 'wet' || weather.type === 'drying';
      if (wetStart) weekend.prep.forEach((p) => { p.tyre = 'W'; });
      else weekend.prep.forEach((p) => { if (p.tyre === 'W') p.tyre = 'M'; });
      const b = G.buildEntries({ 0: weekend.prep[0], 1: weekend.prep[1], wetStart: wetStart }, seed);
      weekend.track = b.track;
      weekend.grid = RCM.Sim.gridOrder(b.entries, b.track, s.classIdx, seed);
      show('quali');
    },
    tyre: (el) => { A.sfx('click'); weekend.prep[+el.dataset.k].tyre = el.dataset.t; render(); },
    startRace: () => {
      A.sfx('click');
      const s = S();
      const ev = s.calendar[s.raceIdx];
      weekend.grid.forEach((e) => {
        if (e.isPlayer) { const k = s.drivers.findIndex((d) => d && d.id === e.id); e.tyre = weekend.prep[k].tyre; e.setup = weekend.prep[k].setup; }
      });
      s.lastPrep = weekend.prep.map((p) => ({ tyre: p.tyre }));
      const race = RCM.Sim.create({ classIdx: s.classIdx, track: weekend.track, laps: G.cls().laps, entries: weekend.grid, seed: weekend.seed, weather: weekend.weather });
      current = 'race';
      renderTop();
      screenEl.className = 'screen screen-race';
      RCM.RaceView.start(screenEl, {
        race: race, night: ev.night, onFinish: (r) => {
          const res = r.results();
          weekend.results = res;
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
        modal(`<h2>${T('WELCOME TO THE')}</h2><div class="center big-title">${G.cls().name.toUpperCase()}</div>
          <div class="promo-spr">${spriteTag(G.cls().vehicle, LV().c1, LV().c2, 7)}</div>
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
        if (e.target === modalEl && !modalEl.querySelector('.season-end, .ask')) closeModal();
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
        const k = +t.dataset.k;
        weekend.prep[k].setup = +t.value;
        const lab = document.getElementById('setv' + k);
        if (lab) lab.textContent = t.value;
      }
    });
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

  return { init: init, show: show, render: render, toast: toast };
})();
