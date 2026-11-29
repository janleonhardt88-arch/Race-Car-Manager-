// All menu screens. Uses event delegation: elements with data-act="name"
// call ACTIONS[name](element) when clicked.
RCM.UI = (function () {
  const G = RCM.Game, D = RCM.D, U = RCM.U, A = RCM.Audio, SP = RCM.Sprites;
  let root, topbar, screenEl, tabsEl, modalEl, toastEl;
  let current = 'title';
  let seasonTab = 'calendar';
  let weekend = null;   // race weekend session data
  let raceHandle = null;
  let openStaff = null;

  const TIPS = [
    'Welcome, boss! You run a tiny soapbox team with two kids from the neighbourhood. Tap <b>RACE WEEKEND</b> to start your first race.',
    'Prize money and sponsors pay the bills. Visit the <b>OFFICE</b> tab and sign a sponsor deal.',
    'In the <b>CAR</b> tab you can upgrade parts. The size of your Workshop limits how far you can go.',
    'In the <b>TEAM</b> tab you can hire better drivers and staff. Young drivers with high potential get better every race.',
    'Finish in the <b>top 3 of the team championship</b> to get an invitation to the next class. There are 17 classes, from soapbox to space!',
    'During races, use <b>PUSH</b> to attack, <b>SAVE</b> to protect tyres and battery, and <b>PIT</b> to change tyres when it rains.'
  ];

  // ---------- helpers ----------
  const S = () => G.state;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = U.money;

  function toast(msg, bad) {
    toastEl.textContent = msg;
    toastEl.className = 'toast show' + (bad ? ' bad' : '');
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(() => { toastEl.className = 'toast'; }, 2200);
  }

  function result(err, okMsg) {
    if (err) { A.sfx('error'); toast(err, true); return false; }
    A.sfx('buy'); if (okMsg) toast(okMsg);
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
    modal(`<h2>ARE YOU SURE?</h2><p class="center">${text}</p>
      <div class="btn-row"><button class="btn alt" data-act="askNo">CANCEL</button><button class="btn" data-act="askYes">${yesLabel}</button></div>`, 'ask');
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
    return `<div class="stat"><span class="sl">${label}</span><span class="st"><span style="width:${pct}%;background:${col}"></span><span class="tier" style="left:${U.clamp(tier, 0, 100)}%"></span></span><span class="sv">${Math.round(v)}</span></div>`;
  }

  function spriteTag(type, c1, c2, scale, extraCls) {
    return `<canvas class="spr ${extraCls || ''}" data-sprite="${type}|${c1}|${c2}|${scale || 3}"></canvas>`;
  }

  function mapTag(ci, ti, size, color) {
    return `<canvas class="mapc" data-map="${ci}|${ti}|${size}|${color || '#fff'}" width="${size}" height="${size}"></canvas>`;
  }

  function postRender(scope) {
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
    tabsEl.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.tab === current));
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

  // ---------- screens ----------
  const SCREENS = {};

  SCREENS.title = function () {
    const has = G.hasSave();
    const leg = G.loadLegacy();
    return `
      <div class="title">
        <canvas id="titleAnim" width="200" height="90"></canvas>
        <h1 class="logo">RACE CAR<br>MANAGER</h1>
        <div class="subtitle">From Soapbox to the Stars</div>
        <div class="title-menu">
          ${has ? '<button class="btn big" data-act="continue">CONTINUE</button>' : ''}
          <button class="btn big ${has ? 'alt' : ''}" data-act="goNew">NEW CAREER</button>
          ${leg.points > 0 || leg.legends > 0 ? `<button class="btn alt" data-act="goLegacy">LEGACY (${leg.points} pts)</button>` : ''}
          <button class="btn alt" data-act="help">HOW TO PLAY</button>
          <button class="btn alt" data-act="settings">SETTINGS</button>
        </div>
        <div class="title-foot">17 classes &middot; Soapboxes to Galactic Racers</div>
      </div>`;
  };

  let newC1 = '#e8443a', newC2 = '#f0f0f0', newName = '';
  SCREENS.newgame = function () {
    const CNAMES = ['Red', 'Blue', 'Yellow', 'Green', 'Purple', 'Orange', 'Cyan', 'Pink', 'Grey', 'Brown', 'White', 'Indigo'];
    const sw = (sel, attr) => D.TEAM_COLORS.map((c, ci) => `<button class="swatch ${sel === c ? 'on' : ''}" style="background:${c}" aria-label="${CNAMES[ci] || c}" title="${CNAMES[ci] || c}" aria-pressed="${sel === c}" data-act="pickColor" data-which="${attr}" data-c="${c}"></button>`).join('');
    const leg = G.loadLegacy();
    const perks = Object.keys(leg.perks || {}).filter((k) => leg.perks[k] > 0);
    return `
      <div class="panel">
        <h2>NEW CAREER</h2>
        <label class="lbl">Team name</label>
        <input id="teamName" class="inp" maxlength="22" value="${esc(newName)}" placeholder="Garage Heroes">
        <label class="lbl">Main colour</label><div class="swatches">${sw(newC1, 'c1')}</div>
        <label class="lbl">Accent colour</label><div class="swatches">${sw(newC2, 'c2')}</div>
        <div class="preview-row">
          ${spriteTag('soapbox', newC1, newC2, 5)}
          ${spriteTag('formula', newC1, newC2, 4)}
          ${spriteTag('ultimate', newC1, newC2, 4)}
        </div>
        ${perks.length ? `<div class="note">Legacy perks active: ${perks.map((k) => D.PERKS.find((p) => p.id === k).name + ' ' + leg.perks[k]).join(', ')}</div>` : ''}
        <button class="btn big" data-act="startCareer">START CAREER</button>
        <button class="btn alt" data-act="goTitle">BACK</button>
      </div>`;
  };

  SCREENS.hq = function () {
    const s = S(), c = G.cls();
    let html = '';
    if (s.tutorial < TIPS.length) {
      html += `<div class="tip"><div class="tip-icon">&#128161;</div><div class="tip-text">${TIPS[s.tutorial]}</div><button class="btn-mini" data-act="tipNext">OK</button></div>`;
    }
    if (s.pending && s.pending.type === 'seasonEnd') {
      html += `<div class="card highlight"><h3>SEASON COMPLETE</h3><p>The ${s.year} ${c.name} season is over. Time for the verdict!</p>
        <button class="btn big" data-act="seasonEnd">SEASON REVIEW</button></div>`;
    } else {
      const ev = s.calendar[s.raceIdx];
      const tr = RCM.Track.get(s.classIdx, ev.track);
      const ready = G.seatsFilled();
      html += `<div class="card race-card">
        <div class="rc-head"><span>ROUND ${s.raceIdx + 1}/${s.calendar.length}</span><span>${c.name}</span></div>
        <div class="rc-body">
          ${mapTag(s.classIdx, ev.track, 96, s.team.c1)}
          <div class="rc-info">
            <div class="rc-track">${esc(tr.name)}</div>
            <div>${tr.character} &middot; ${c.laps} laps</div>
            <div>${c.rules.weather ? weatherIcon(ev.weather.chance) + ' Rain ' + ev.weather.chance + '%' : '&#9728;&#65039; Dry'}${ev.night ? ' &middot; &#127769; Night' : ''}</div>
            <div class="muted">${ruleTags(c)}</div>
          </div>
        </div>
        ${ready ? '<button class="btn big" data-act="weekend">RACE WEEKEND &#9654;</button>' : '<button class="btn big warn" data-act="tab" data-tab="team">HIRE 2 DRIVERS FIRST</button>'}
      </div>`;
    }
    const teams = G.sortedTeams();
    const myPos = teams.findIndex((t) => t.isPlayer) + 1;
    const myPts = (s.standings.teams.player || { pts: 0 }).pts;
    const costs = G.costsPerRace();
    const inc = G.sponsorIncome();
    html += `<div class="grid2">
      <div class="card mini"><div class="k">TEAM STANDING</div><div class="v">${U.ordinal(myPos)}</div><div class="muted">${myPts} pts &middot; top 3 = promotion</div></div>
      <div class="card mini"><div class="k">PER RACE</div><div class="v ${inc - costs.total < 0 ? 'neg' : 'pos'}">${money(inc - costs.total)}</div><div class="muted">before prize money</div></div>
    </div>`;
    html += `<div class="card"><h3>CAREER LADDER</h3><div class="ladder-mini">${D.CLASSES.map((k, i) => `<span class="lm ${i < s.classIdx ? 'done' : i === s.classIdx ? 'cur' : ''}" title="${k.name}">${i + 1}</span>`).join('')}</div>
      <div class="muted">Class ${s.classIdx + 1} of ${D.CLASSES.length}: ${c.name}</div></div>`;
    html += `<div class="card"><h3>NEWS</h3><ul class="news">${s.news.slice(0, 8).map((n) => `<li>${esc(n.text)}</li>`).join('')}</ul></div>`;
    return html;
  };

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
    return t.join(' &middot; ') || 'Pure racing';
  }

  SCREENS.team = function () {
    const s = S(), c = G.cls();
    let html = '<h2 class="sec">DRIVERS</h2>';
    [0, 1].forEach((seat) => {
      const d = s.drivers[seat];
      if (!d) {
        html += `<div class="card empty-seat"><h3>SEAT ${seat + 1}: EMPTY</h3><p>Hire a driver from the market below.</p></div>`;
        return;
      }
      const pot = Math.round(U.clamp((d.potential - c.tier + 20) / 8, 1, 5));
      html += `<div class="card driver">
        <div class="dr-head">
          <span class="helmet" style="background:${d.helmet}"></span>
          <div class="dr-name"><b>${esc(d.first)} ${esc(d.last)}</b><span class="muted">Age ${d.age} &middot; ${d.starts} starts &middot; ${d.wins} wins${d.titles ? ' &middot; ' + d.titles + ' titles' : ''}</span></div>
          <div class="dr-rating">${G.rating(d)}</div>
        </div>
        ${statBar('Pace', d.pace, c.tier)}${statBar('Consist.', d.consistency, c.tier)}${statBar('Racecraft', d.racecraft, c.tier)}${statBar('Tyres', d.tyres, c.tier)}
        <div class="dr-meta">
          <span>Potential ${stars(pot, 5)}</span>
          <span>Mood ${driverFace(d.morale)}</span>
        </div>
        <div class="dr-meta"><span>Salary ${money(G.driverSalary(d))}/race</span><span>Contract: ${d.contract} season${d.contract === 1 ? '' : 's'}</span></div>
        <div class="btn-row">
          <button class="btn small" data-act="extend" data-seat="${seat}">EXTEND +2 (${money(Math.round(G.signingFee(d) * 0.6))})</button>
          <button class="btn small danger" data-act="release" data-seat="${seat}">RELEASE (${money(G.releaseFee(d))})</button>
        </div>
      </div>`;
    });
    html += '<div class="muted center small">The marker on each bar shows the class average.</div>';

    html += '<h2 class="sec">STAFF</h2>';
    D.STAFF_ROLES.forEach((role) => {
      const st = s.staff[role.id];
      html += `<div class="card staff">
        <div class="staff-row"><div><b>${role.name}</b><div class="muted">${role.desc}</div></div>
        <div class="right">${st ? esc(st.name) : '-'}<br>${st ? stars(st.rating, 10) : ''}</div></div>
        <div class="staff-row"><span class="muted">${st ? money(G.staffSalary(st)) + '/race' : ''}</span>
        <button class="btn-mini" data-act="staffToggle" data-role="${role.id}">${openStaff === role.id ? 'CLOSE' : 'CANDIDATES'}</button></div>
        ${openStaff === role.id ? (s.staffMarket[role.id] || []).map((x) => `
          <div class="cand"><span>${esc(x.name)} ${stars(x.rating, 10)}<br><span class="muted">${money(G.staffSalary(x))}/race &middot; fee ${money(G.staffSalary(x) * 3)}</span></span>
          <button class="btn-mini" data-act="hireStaff" data-role="${role.id}" data-id="${x.id}">HIRE</button></div>`).join('') : ''}
      </div>`;
    });

    html += '<h2 class="sec">DRIVER MARKET</h2>';
    s.market.forEach((d) => {
      const pot = Math.round(U.clamp((d.potential - c.tier + 20) / 8, 1, 5));
      html += `<div class="card market">
        <div class="dr-head">
          <span class="helmet" style="background:${d.helmet}"></span>
          <div class="dr-name"><b>${esc(d.first)} ${esc(d.last)}</b><span class="muted">Age ${d.age} &middot; Pot ${stars(pot, 5)}</span></div>
          <div class="dr-rating">${G.rating(d)}</div>
        </div>
        <div class="mk-stats">PAC ${Math.round(d.pace)} &middot; CON ${Math.round(d.consistency)} &middot; RAC ${Math.round(d.racecraft)} &middot; TYR ${Math.round(d.tyres)}</div>
        <div class="dr-meta"><span>${money(G.driverSalary(d))}/race</span><span>Fee ${money(G.signingFee(d))}</span><span>${d.contract}y</span></div>
        <div class="btn-row">
          <button class="btn small" data-act="hire" data-id="${d.id}" data-seat="0">HIRE &rarr; SEAT 1</button>
          <button class="btn small" data-act="hire" data-id="${d.id}" data-seat="1">HIRE &rarr; SEAT 2</button>
        </div>
      </div>`;
    });
    return html;
  };

  function carScore(car) { return car.engine + car.chassis + car.aero + car.reliability * 0.5; }

  SCREENS.car = function () {
    const s = S(), c = G.cls();
    const max = G.maxPartLevel();
    let html = `<div class="card car-show">
      ${spriteTag(c.vehicle, s.team.c1, s.team.c2, 7, 'big')}
      <div class="muted">${c.name} machine</div></div>`;
    html += '<h2 class="sec">UPGRADES</h2>';
    D.PARTS.forEach((p) => {
      const lvl = s.car[p.id];
      let seg = '';
      for (let i = 1; i <= 10; i++) seg += `<i class="${i <= lvl ? 'on' : i > max ? 'lock' : ''}"></i>`;
      const cost = G.upgradeCost(p.id);
      const atMax = lvl >= max;
      html += `<div class="card part">
        <div class="part-head"><b>${p.name}</b><span class="muted">${p.desc}</span></div>
        <div class="segs">${seg}</div>
        <div class="part-foot"><span>Level ${lvl}/${max}</span>
        ${lvl >= 10 ? '<span class="pos">MAXED</span>' : atMax ? '<span class="muted">Upgrade Workshop</span>' :
          `<button class="btn small ${s.money < cost ? 'disabled' : ''}" data-act="upgrade" data-id="${p.id}">UPGRADE ${money(cost)}</button>`}</div>
      </div>`;
    });
    // Competitiveness chart.
    const mine = carScore(s.car);
    const rows = [{ n: s.team.name, v: mine, c: s.team.c1, me: true }].concat(s.ai.map((t) => ({ n: t.name, v: carScore(t.car), c: t.c1 })))
      .sort((a, b) => b.v - a.v);
    const top = Math.max(1, rows[0].v);
    html += `<div class="card"><h3>CAR PERFORMANCE VS FIELD</h3>${rows.map((r) => `
      <div class="cmp ${r.me ? 'me' : ''}"><span class="cn">${esc(r.n)}</span><span class="cb"><span style="width:${Math.round(r.v / top * 100)}%;background:${r.c}"></span></span></div>`).join('')}
      <div class="muted small">Estimate from scouting reports. Drivers and setup matter too!</div></div>`;

    html += '<h2 class="sec">FACILITIES</h2><div class="muted small center">Facilities stay with you in every class.</div>';
    D.FACILITIES.forEach((f) => {
      const lvl = s.fac[f.id];
      const cost = G.facilityCost(f.id);
      html += `<div class="card part">
        <div class="part-head"><b>${f.name}</b><span class="muted">${f.desc}</span></div>
        <div class="segs fac">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= lvl ? 'on' : ''}"></i>`).join('')}</div>
        <div class="part-foot"><span>Level ${lvl}/${D.FACILITY_MAX}${facEffect(f.id, lvl)}</span>
        ${lvl >= D.FACILITY_MAX ? '<span class="pos">MAXED</span>' : `<button class="btn small ${s.money < cost ? 'disabled' : ''}" data-act="facility" data-id="${f.id}">BUILD ${money(cost)}</button>`}</div>
      </div>`;
    });
    return html;
  };

  function facEffect(id, lvl) {
    switch (id) {
      case 'workshop': return ' &middot; parts up to ' + Math.min(10, 3 + lvl * 2);
      case 'rnd': return ' &middot; -' + lvl * 5 + '% cost, keep ' + Math.floor(lvl / 2) + ' lvl';
      case 'simulator': return ' &middot; +' + Math.round(lvl * 36) + '% growth';
      case 'marketing': return ' &middot; ' + (1 + Math.floor(lvl / 2)) + ' sponsor slots';
      case 'pitlane': return ' &middot; -' + (lvl * 3.5).toFixed(0) + '% stop time';
    }
    return '';
  }

  SCREENS.office = function () {
    const s = S(), c = G.cls();
    const costs = G.costsPerRace();
    const inc = G.sponsorIncome();
    let html = `<div class="card"><h3>FINANCES PER RACE</h3>
      <div class="fin"><span>Sponsors</span><span class="pos">+${money(inc)}</span></div>
      <div class="fin"><span>Prize money (P1 &rarr; P12)</span><span class="pos">${money(G.prize(1))} &rarr; ${money(G.prize(12))}</span></div>
      <div class="fin"><span>Driver salaries</span><span class="neg">-${money(costs.drivers)}</span></div>
      <div class="fin"><span>Staff salaries</span><span class="neg">-${money(costs.staff)}</span></div>
      <div class="fin"><span>Facility upkeep</span><span class="neg">-${money(costs.upkeep)}</span></div>
      <div class="fin total"><span>Net before prizes</span><span class="${inc - costs.total < 0 ? 'neg' : 'pos'}">${money(inc - costs.total)}</span></div>
    </div>
    <div class="card"><h3>REPUTATION</h3><div class="rep"><span style="width:${Math.round(s.rep)}%"></span></div>
      <div class="muted small">${Math.round(s.rep)}/100 &middot; Better results attract richer sponsors.</div></div>`;
    html += `<h2 class="sec">SPONSORS (${s.sponsors.length}/${G.sponsorSlots()})</h2>`;
    if (!s.sponsors.length) html += '<div class="card muted">No sponsors yet. Sign one below!</div>';
    s.sponsors.forEach((sp) => {
      html += `<div class="card sponsor active"><div class="sp-name">${esc(sp.name)}</div>
        <div class="dr-meta"><span>+${money(sp.perRace)}/race</span><span>Bonus ${money(sp.bonus)} for top ${sp.goal}</span></div>
        <div class="dr-meta"><span class="muted">${sp.racesLeft} races left</span><button class="btn-mini danger" data-act="dropSponsor" data-id="${sp.id}">END DEAL</button></div></div>`;
    });
    html += '<h2 class="sec">OFFERS</h2>';
    if (!s.sponsorOffers.length) html += '<div class="card muted">No offers right now. New offers arrive every couple of races.</div>';
    s.sponsorOffers.forEach((o) => {
      html += `<div class="card sponsor"><div class="sp-name">${esc(o.name)}</div>
        <div class="dr-meta"><span>+${money(o.perRace)}/race</span><span>Bonus ${money(o.bonus)} if a car finishes top ${o.goal}</span></div>
        <div class="dr-meta"><span>Signing bonus ${money(o.signing)}</span><span>${o.seasons} season${o.seasons > 1 ? 's' : ''}</span></div>
        <button class="btn small" data-act="sign" data-id="${o.id}">SIGN DEAL</button></div>`;
    });
    return html;
  };

  SCREENS.season = function () {
    const s = S();
    const tabs = [['calendar', 'CALENDAR'], ['drivers', 'DRIVERS'], ['teams', 'TEAMS'], ['ladder', 'LADDER'], ['history', 'HISTORY']];
    let html = `<div class="subtabs">${tabs.map(([k, n]) => `<button class="${seasonTab === k ? 'on' : ''}" data-act="seasonTab" data-t="${k}">${n}</button>`).join('')}</div>`;
    if (seasonTab === 'calendar') {
      html += s.calendar.map((ev, i) => {
        const tr = RCM.Track.get(s.classIdx, ev.track);
        let res = '';
        if (ev.done && ev.result) {
          res = ev.result.filter((r) => r.isPlayer).map((r) => r.dnf ? 'DNF' : 'P' + r.pos).join(' / ');
          const win = ev.result[0];
          res += `<div class="muted small">Won by ${esc(win.name)}</div>`;
        } else if (i === s.raceIdx) res = '<b class="pos">NEXT</b>';
        return `<div class="card cal ${i === s.raceIdx ? 'next' : ''} ${ev.done ? 'done' : ''}">
          ${mapTag(s.classIdx, ev.track, 44, ev.done ? '#888' : '#fff')}
          <div class="cal-info"><b>R${i + 1} ${esc(tr.name)}</b><div class="muted small">${tr.character}${G.cls().rules.weather ? ' &middot; ' + weatherIcon(ev.weather.chance) + ' ' + ev.weather.chance + '%' : ''}${ev.night ? ' &middot; night' : ''}</div></div>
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
        '<div class="muted small">Top 3 teams receive a promotion offer.</div></div>';
    } else if (seasonTab === 'ladder') {
      html += D.CLASSES.map((k, i) => {
        const st = i < s.classIdx ? 'done' : i === s.classIdx ? 'cur' : 'locked';
        return `<div class="card ladder ${st}">
          <div class="lad-spr">${spriteTag(k.vehicle, i <= s.classIdx ? s.team.c1 : '#333344', i <= s.classIdx ? s.team.c2 : '#222233', 3)}</div>
          <div class="lad-info"><b>${i + 1}. ${k.name}</b><div class="muted small">${i <= s.classIdx + 1 ? k.desc : '???'}</div>
          <div class="small">${ruleTags(k)}</div></div>
          <div class="lad-st">${st === 'done' ? '&#10003;' : st === 'cur' ? '&#9654;' : '&#128274;'}</div></div>`;
      }).join('');
    } else {
      if (!s.history.length) html += '<div class="card muted">No completed seasons yet.</div>';
      html += s.history.slice().reverse().map((h) => `<div class="card hist"><b>${h.year}</b> ${D.CLASSES[h.classIdx].name}
        <div>Team: ${U.ordinal(h.teamPos)} (${h.pts} pts)${h.teamPos === 1 ? ' &#127942;' : ''} &middot; Driver champion: ${esc(h.champName)}${h.driverChamp ? ' &#11088;' : ''}</div></div>`).join('');
      html += `<div class="card"><h3>CAREER STATS</h3><div class="fin"><span>Races</span><span>${s.stats.races}</span></div>
        <div class="fin"><span>Wins</span><span>${s.stats.wins}</span></div><div class="fin"><span>Podiums</span><span>${s.stats.podiums}</span></div>
        <div class="fin"><span>Team titles</span><span>${s.stats.titles}</span></div><div class="fin"><span>Promotions</span><span>${s.stats.promotions}</span></div></div>`;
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
    let html = `<div class="card race-card">
      <div class="rc-head"><span>ROUND ${s.raceIdx + 1} &middot; PRACTICE</span><span>${c.short}</span></div>
      <div class="rc-body">${mapTag(s.classIdx, ev.track, 120, s.team.c1)}
      <div class="rc-info"><div class="rc-track">${esc(tr.name)}</div><div>${tr.character} track</div><div>${c.laps} laps</div>
      <div>${c.rules.weather ? weatherIcon(ev.weather.chance) + ' Rain chance ' + ev.weather.chance + '%' : '&#9728;&#65039; Always dry'}</div>${ev.night ? '<div>&#127769; Race into the night</div>' : ''}</div></div>
      <div class="engineer">&#128295; <b>${s.staff.engineer ? esc(s.staff.engineer.name.split(' ')[0]) : 'Engineer'}:</b> "I'd run the ${W.what} around <b>${hint.lo}&ndash;${hint.hi}</b>."</div>
    </div>`;
    [0, 1].forEach((k) => {
      const d = s.drivers[k];
      const p = weekend.prep[k];
      html += `<div class="card prep">
        <h3><span class="helmet sm" style="background:${d.helmet}"></span> ${esc(d.name)}</h3>
        <label class="lbl">Setup: <b id="setv${k}">${p.setup}</b> <span class="muted small">(low = faster on straights, high = more grip)</span></label>
        <input type="range" min="0" max="100" step="1" value="${p.setup}" class="slider" data-act-input="setup" data-k="${k}">
        <div class="slider-lbl"><span>${W.lo}</span><span>${W.hi}</span></div>
      </div>`;
    });
    html += `<button class="btn big" data-act="quali">QUALIFYING &#9654;</button><button class="btn alt" data-act="tab" data-tab="hq">BACK TO HQ</button>`;
    return html;
  };

  SCREENS.quali = function () {
    const s = S(), c = G.cls();
    const w = weekend.weather;
    const wtxt = { dry: '&#9728;&#65039; Dry race expected.', wet: '&#127783;&#65039; WET race! Wet tyres recommended.', rain: '&#127782;&#65039; Dry start, but rain is coming...', drying: '&#127780;&#65039; Wet start, track will dry out.' }[w.type];
    let html = `<div class="card"><h3>QUALIFYING RESULT</h3><div class="weather-now">${c.rules.weather ? wtxt : '&#9728;&#65039; Perfect conditions.'}</div>
      <div class="grid-list">${weekend.grid.map((e, i) => `<div class="tr ${e.isPlayer ? 'me' : ''}"><span class="p">${i + 1}</span><span class="stripe" style="background:${e.color}"></span><span class="n">${esc(e.name)}<span class="muted small"> ${esc(e.teamName)}</span></span></div>`).join('')}</div></div>`;
    if (c.rules.tires) {
      [0, 1].forEach((k) => {
        const d = s.drivers[k];
        const p = weekend.prep[k];
        const comps = ['S', 'M', 'H'].concat(c.rules.weather ? ['W'] : []);
        html += `<div class="card prep"><h3><span class="helmet sm" style="background:${d.helmet}"></span> ${esc(d.name)} &middot; P${weekend.grid.findIndex((e) => e.id === d.id) + 1}</h3>
          <label class="lbl">Starting tyres</label>
          <div class="tyre-pick">${comps.map((t) => `<button class="tyre-btn ${p.tyre === t ? 'on' : ''}" data-act="tyre" data-k="${k}" data-t="${t}"><i style="background:${D.TYRES[t].color}"></i>${D.TYRES[t].name}</button>`).join('')}</div>
          <div class="muted small">${tyreHelp(c)}</div></div>`;
      });
    }
    html += `<button class="btn big go" data-act="startRace">START RACE &#127937;</button>`;
    return html;
  }

  function tyreHelp(c) {
    if (c.rules.pits) return 'Soft = fastest, wears quickly. Hard = slow but lasts. Wet = for rain. You can pit during the race.';
    return 'No pit stops in this class! Soft tyres may not last the race. Use SAVE mode to protect them.';
  }

  SCREENS.results = function () {
    const s = S();
    const rep = s.lastResult;
    const res = weekend.results;
    let html = `<div class="card"><h3>RACE RESULT</h3><div class="grid-list">${res.map((r) => {
      const t = G.teamById(r.teamId);
      const gap = r.dnf ? '<span class="neg">' + r.dnf + '</span>' : r.pos === 1 ? U.time(r.time * RCM.Sim.DISPLAY_FACTOR) : r.lapped ? '+LAP' : U.gap(r.gap * RCM.Sim.DISPLAY_FACTOR);
      return `<div class="tr ${r.isPlayer ? 'me' : ''}"><span class="p">${r.dnf ? '-' : r.pos}</span><span class="stripe" style="background:${t.c1}"></span><span class="n">${esc(r.name)}${r.fastest ? ' <b class="purple">&#9201;</b>' : ''}</span><span class="g">${gap}</span><span class="pts">${r.points ? '+' + r.points : ''}</span></div>`;
    }).join('')}</div></div>`;
    html += `<div class="card"><h3>PAYDAY</h3>
      <div class="fin"><span>Prize money</span><span class="pos">+${money(rep.prize)}</span></div>
      <div class="fin"><span>Sponsors</span><span class="pos">+${money(rep.sponsor)}</span></div>
      ${rep.bonus ? `<div class="fin"><span>Sponsor bonuses</span><span class="pos">+${money(rep.bonus)}</span></div>` : ''}
      ${rep.lines.map((l) => `<div class="muted small">${esc(l)}</div>`).join('')}
      <div class="fin"><span>Salaries &amp; upkeep</span><span class="neg">-${money(rep.costs)}</span></div>
      <div class="fin total"><span>Net</span><span class="${rep.prize + rep.sponsor + rep.bonus - rep.costs < 0 ? 'neg' : 'pos'}">${money(rep.prize + rep.sponsor + rep.bonus - rep.costs)}</span></div>
      <div class="fin"><span>Reputation</span><span>${rep.repDelta >= 0 ? '+' : ''}${rep.repDelta}</span></div>
    </div>
    <button class="btn big" data-act="afterResults">CONTINUE</button>`;
    return html;
  };

  SCREENS.legacy = function () {
    const l = G.loadLegacy();
    return `<div class="panel">
      <h2>LEGACY</h2>
      <p class="center">Legends completed: <b>${l.legends || 0}</b>${l.lastTeam ? ' &middot; last: ' + esc(l.lastTeam) : ''}</p>
      <div class="legacy-pts">${l.points} LEGACY POINTS</div>
      <p class="muted small center">Win the Ultimate League to earn more. Perks apply to every new career.</p>
      ${D.PERKS.map((p) => {
        const lvl = l.perks[p.id] || 0;
        const cost = G.perkCost(p.id, lvl);
        return `<div class="card part"><div class="part-head"><b>${p.name}</b><span class="muted">${p.desc}</span></div>
          <div class="segs fac">${Array.from({ length: p.max }, (_, i) => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('')}</div>
          <div class="part-foot"><span>Level ${lvl}/${p.max}</span>${lvl >= p.max ? '<span class="pos">MAXED</span>' : `<button class="btn small ${l.points < cost ? 'disabled' : ''}" data-act="perk" data-id="${p.id}">BUY ${cost} pts</button>`}</div></div>`;
      }).join('')}
      <button class="btn big" data-act="goNew">NEW CAREER</button>
      <button class="btn alt" data-act="goTitle">BACK</button>
    </div>`;
  };

  // ---------- season end ----------
  function seasonEndModal() {
    const s = S();
    const sum = G.seasonSummary();
    const c = G.cls();
    let html = `<h2>${s.year} SEASON REVIEW</h2><div class="center big-pos">${U.ordinal(sum.teamPos)}</div>
      <div class="center">${c.name} team championship</div>
      <div class="table mt">${sum.teams.map((t, i) => `<div class="tr ${t.isPlayer ? 'me' : ''}"><span class="p">${i + 1}</span><span class="stripe" style="background:${t.c1}"></span><span class="n">${esc(t.name)}</span><span class="pts">${t.pts}</span></div>`).join('')}</div>
      <div class="fin mt"><span>Driver champion</span><span>${esc(sum.champName)}${sum.driverChamp ? ' &#11088;' : ''}</span></div>
      <div class="fin"><span>Championship prize</span><span class="pos">+${money(sum.bonus)}</span></div>`;
    if (sum.legend) {
      html += `<div class="legend-box">&#127942; ULTIMATE CHAMPIONS! &#127942;<br>You took a soapbox team all the way to the top of the galaxy.</div>
        <p class="center">Become a <b>Legend</b> to restart with <b>${sum.legacyPoints} legacy points</b> for permanent bonuses, or keep defending your crown.</p>
        <button class="btn big go" data-act="legend">BECOME A LEGEND</button>
        <button class="btn alt" data-act="nextSeason" data-choice="stay">KEEP PLAYING</button>`;
    } else if (sum.canPromote) {
      const can = s.money + sum.bonus >= sum.nextEntry;
      html += `<div class="promo-box"><b>PROMOTION OFFER!</b><br>The <b>${sum.nextClass.name}</b> wants you.<br><span class="muted">${sum.nextClass.desc}</span>
        <div class="promo-spr">${spriteTag(sum.nextClass.vehicle, s.team.c1, s.team.c2, 5)}</div>
        Entry fee: <b>${money(sum.nextEntry)}</b><br><span class="muted small">Your car parts reset (R&amp;D keeps some know-how). Sponsors end. Facilities, staff and drivers stay.</span></div>
        <button class="btn big go ${can ? '' : 'disabled'}" data-act="nextSeason" data-choice="promote">${can ? 'MOVE UP!' : 'NOT ENOUGH MONEY'}</button>
        <button class="btn alt" data-act="nextSeason" data-choice="stay">STAY ANOTHER SEASON</button>`;
    } else {
      html += `<p class="center">${sum.final ? 'Win the title to become a legend.' : 'Finish in the top 3 to earn a promotion.'} Next year we go again!</p>
        <button class="btn big" data-act="nextSeason" data-choice="stay">NEXT SEASON</button>`;
    }
    const expiring = s.drivers.filter((d) => d && d.contract <= 1);
    if (expiring.length) html += `<div class="warnbox">&#9888; Contract ending: ${expiring.map((d) => esc(d.name)).join(', ')}. Extend in TEAM before continuing or they leave!</div><button class="btn small alt" data-act="closeToTeam">GO TO TEAM</button>`;
    modal(html, 'season-end');
    if (sum.teamPos === 1) A.sfx('win');
  }

  // ---------- actions ----------
  const ACTIONS = {
    tab: (el) => { A.sfx('click'); closeModal(); show(el.dataset.tab); },
    continue: () => { A.sfx('click'); if (G.load()) { A.playMusic('garage'); show('hq'); } },
    goNew: () => {
      A.sfx('click');
      if (G.hasSave() && current === 'title') { ask('Start a new career? Your current save will be overwritten.', 'NEW CAREER', () => show('newgame')); return; }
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
      modal(`<h2>MENU</h2>
        <button class="btn" data-act="help">HOW TO PLAY</button>
        <button class="btn" data-act="settings">SETTINGS</button>
        <button class="btn alt" data-act="saveQuit">SAVE &amp; QUIT TO TITLE</button>
        <button class="btn alt" data-act="closeModal">CLOSE</button>`);
    },
    closeModal: () => { A.sfx('back'); closeModal(); },
    saveQuit: () => { G.save(); closeModal(); A.playMusic('menu'); show('title'); },
    settings: () => {
      A.sfx('click');
      const st = (S() && S().settings) || loadSettings();
      modal(`<h2>SETTINGS</h2>
        <button class="btn ${st.sound ? '' : 'alt'}" data-act="toggleSound">SOUND: ${st.sound ? 'ON' : 'OFF'}</button>
        <button class="btn ${st.music ? '' : 'alt'}" data-act="toggleMusic">MUSIC: ${st.music ? 'ON' : 'OFF'}</button>
        <button class="btn danger" data-act="wipe">DELETE SAVE</button>
        <p class="muted small center">Your progress is saved automatically on this device.</p>
        <button class="btn alt" data-act="closeModal">CLOSE</button>`);
    },
    toggleSound: () => { const st = getSettings(); st.sound = !st.sound; applySettings(st); ACTIONS.settings(); },
    toggleMusic: () => { const st = getSettings(); st.music = !st.music; applySettings(st); ACTIONS.settings(); },
    wipe: () => {
      ask('Delete your career save? Legacy points are kept.', 'DELETE', () => { G.deleteSave(); show('title'); });
    },
    help: () => {
      A.sfx('click');
      modal(`<h2>HOW TO PLAY</h2><div class="help">
        <p><b>Goal:</b> Take your team from the Soapbox Derby through 17 classes up to the Ultimate League in space.</p>
        <p><b>Promotion:</b> Finish in the top 3 of the team championship to get an offer to move up. Moving up costs an entry fee.</p>
        <p><b>Race weekend:</b> Pick a setup (ask your engineer), qualify, choose tyres, then watch the race and give orders.</p>
        <p><b>Orders:</b> SAVE protects tyres and battery but is slower. PUSH is faster but wears the tyres and risks mistakes. PIT changes tyres (or recharges shields in future classes). BOOST/ATTACK gives a burst of speed.</p>
        <p><b>Money:</b> Prize money + sponsors &minus; salaries and upkeep. Spend it on car parts, facilities, drivers and staff.</p>
        <p><b>Drivers:</b> Young drivers with high potential improve over time. Older drivers decline. Watch contracts!</p>
        <p><b>Legacy:</b> Win the Ultimate League to become a Legend and restart with permanent bonuses.</p></div>
        <button class="btn" data-act="closeModal">GOT IT</button>`);
    },
    upgrade: (el) => result(G.buyUpgrade(el.dataset.id), 'Upgrade installed!'),
    facility: (el) => result(G.buyFacility(el.dataset.id), 'Construction complete!'),
    hire: (el) => {
      const s = S();
      const seat = +el.dataset.seat;
      const cur = s.drivers[seat];
      const id = el.dataset.id;
      if (cur) { ask('Replace ' + esc(cur.name) + '? A release fee of ' + money(G.releaseFee(cur)) + ' will be paid.', 'REPLACE', () => result(G.hireDriver(id, seat), 'Driver signed!')); return; }
      result(G.hireDriver(id, seat), 'Driver signed!');
    },
    release: (el) => {
      const d = S().drivers[+el.dataset.seat];
      const seat = +el.dataset.seat;
      ask('Release ' + esc(d.name) + ' for ' + money(G.releaseFee(d)) + '?', 'RELEASE', () => result(G.releaseDriver(seat), 'Driver released.'));
    },
    extend: (el) => result(G.extendDriver(+el.dataset.seat), 'Contract extended!'),
    staffToggle: (el) => { A.sfx('click'); openStaff = openStaff === el.dataset.role ? null : el.dataset.role; render(); },
    hireStaff: (el) => { if (result(G.hireStaff(el.dataset.role, el.dataset.id), 'Welcome aboard!')) { openStaff = null; render(); } },
    sign: (el) => result(G.signSponsor(el.dataset.id), 'Deal signed!'),
    dropSponsor: (el) => { const id = el.dataset.id; ask('End this sponsor deal? No more payments from them.', 'END DEAL', () => { G.dropSponsor(id); A.sfx('back'); render(); }); },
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
      if (weather.type === 'wet' || weather.type === 'drying') weekend.prep.forEach((p) => { p.tyre = 'W'; });
      else if (weekend.prep.some((p) => p.tyre === 'W')) weekend.prep.forEach((p) => { if (p.tyre === 'W') p.tyre = 'M'; });
      const b = G.buildEntries({ 0: weekend.prep[0], 1: weekend.prep[1], wetStart: weather.type === 'wet' || weather.type === 'drying' }, seed);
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
      raceHandle = RCM.RaceView.start(screenEl, {
        race: race, night: ev.night, onFinish: (r) => {
          raceHandle = null;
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
      if (s.tutorial < TIPS.length && s.tutorial < 1) s.tutorial = 1;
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
        if (s.money + sum.bonus < sum.nextEntry) { A.sfx('error'); toast('Not enough money for the entry fee.', true); return; }
      }
      const r = G.finishSeason(choice);
      closeModal();
      if (r.promoted) {
        A.sfx('promote');
        modal(`<h2>WELCOME TO THE</h2><div class="center big-title">${G.cls().name.toUpperCase()}</div>
          <div class="promo-spr">${spriteTag(G.cls().vehicle, s.team.c1, s.team.c2, 7)}</div>
          <p class="center">${G.cls().desc}</p><p class="center muted">${ruleTags(G.cls())}</p>
          <p class="center small">Your car starts from scratch. Upgrade it, sign new sponsors and check the driver market!</p>
          <button class="btn big" data-act="closeModal">LET'S GO!</button>`);
      } else A.sfx('click');
      show('hq');
    },
    legend: () => {
      ask('Become a Legend? This career ends and you start fresh with legacy points.', 'BECOME LEGEND', () => {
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
  function getSettings() { return loadSettings(); }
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
      cars.forEach((c, i) => {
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
    const st = loadSettings();
    A.setEnabled(st.sound); A.setMusic(st.music);

    document.body.addEventListener('click', (e) => {
      A.init();
      if (!A._started) { A._started = true; A.playMusic(current === 'title' ? 'menu' : 'garage'); }
      const t = e.target.closest('[data-act]');
      if (!t) {
        if (e.target === modalEl && !modalEl.querySelector('.season-end, .ask')) closeModal();
        return;
      }
      if (t.classList.contains('disabled') && t.dataset.act !== 'nextSeason') { A.sfx('error'); toast('Not enough money.', true); return; }
      const fn = ACTIONS[t.dataset.act];
      if (fn) fn(t);
    });
    document.body.addEventListener('input', (e) => {
      const t = e.target;
      if (t.dataset.actInput === 'setup') {
        const k = +t.dataset.k;
        weekend.prep[k].setup = +t.value;
        const lab = document.getElementById('setv' + k);
        if (lab) lab.textContent = t.value;
      }
    });
    show('title');
  }

  return { init: init, show: show, render: render, toast: toast };
})();
