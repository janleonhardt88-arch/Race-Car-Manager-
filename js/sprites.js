// Procedural pixel art: vehicle sprites and pre-rendered track images.
RCM.Sprites = (function () {
  var U = RCM.U;

  // Vehicle pixel maps, facing right (front = right side).
  // 1 body, 2 accent, h helmet, k tyre, g glass, y headlight, r tail light,
  // c glow, w white, m mud, o gold, d dark
  var MAPS = {
    soapbox: [
      '.kk....kk.',
      '.22222222.',
      '211hh11112',
      '211hh11112',
      '.22222222.',
      '.kk....kk.'],
    kart: [
      'kk.....kk.',
      'kk.....kk.',
      '.2111111..',
      '.21hh11122',
      '.21hh11122',
      '.2111111..',
      'kk.....kk.',
      'kk.....kk.'],
    superkart: [
      'kkk.....kkk.',
      'kkk.....kkk.',
      '..21111111..',
      '2221hh111122',
      '2221hh111122',
      '..21111111..',
      'kkk.....kkk.',
      'kkk.....kkk.'],
    bike: [
      '....1111....',
      'kkk11hh112kk',
      'kkk11hh112kk',
      '....1111....'],
    formula: [
      '..kk.....kk....',
      '..kk.....kk...2',
      '...111111.....2',
      '22111hh11111112',
      '22111hh11111112',
      '...111111.....2',
      '..kk.....kk...2',
      '..kk.....kk....'],
    touring: [
      '.kk.......kk..',
      '11111111111111',
      '1111222gg11111',
      'r111222gg1111y',
      'r111222gg1111y',
      '1111222gg11111',
      '11111111111111',
      '.kk.......kk..'],
    rally: [
      '.kk.......kk..',
      '1m11111111111m',
      '11112w2gg11111',
      'r11122wgg111yy',
      'r1112w22g111yy',
      '1111w22gg11111',
      '11m11111111m11',
      '.kk.......kk..'],
    gt: [
      '..kk.......kk..',
      '.1111111111111.',
      '111112ggg111111',
      'r11112ggg11111y',
      'r11112ggg11111y',
      '111112ggg111111',
      '.1111111111111.',
      '..kk.......kk..'],
    proto: [
      '..kk.........kk..',
      '.111111111111111.',
      '22111111gg1111111',
      'rr2222222hg111111',
      'rr2222222hg111111',
      '22111111gg1111111',
      '.111111111111111.',
      '..kk.........kk..'],
    apex: [
      '..kkk......kkk.....',
      '22kkk......kkk...22',
      '22..111111.......22',
      '2211111hh1111111122',
      '2211111hh1111111122',
      '22..111111.......22',
      '22kkk......kkk...22',
      '..kkk......kkk.....'],
    eformula: [
      '..kkk......kkk....',
      'cckkk......kkk..cc',
      'cc..111111......cc',
      'cc11111hh111111ccc',
      'cc11111hh111111ccc',
      'cc..111111......cc',
      'cckkk......kkk..cc',
      '..kkk......kkk....'],
    hover: [
      '..cccccccccc..',
      '.111111111111.',
      '2111111gg11111',
      '2211111gg1111y',
      '2211111gg1111y',
      '2111111gg11111',
      '.111111111111.',
      '..cccccccccc..'],
    antigrav: [
      'cc2.............',
      'cc2211111.......',
      '..2211gg1111....',
      'cc22111gg1111111',
      'cc22111gg1111111',
      '..2211gg1111....',
      'cc2211111.......',
      'cc2.............'],
    orbital: [
      '.22............',
      'c2211.....222..',
      'c22111111111111',
      'cc21111ggg11111',
      'cc21111ggg11111',
      'c22111111111111',
      'c2211.....222..',
      '.22............'],
    ultimate: [
      'oo2.............',
      'cc2211111o......',
      'cc22111gg1111...',
      'cco2111ggg11111o',
      'cco2111ggg11111o',
      'cc22111gg1111...',
      'cc2211111o......',
      'oo2.............']
  };

  var cache = {};

  // Menu sprites: the Gemini atlas art once loaded (same recolour as races), else the code art.
  function vehicleSprite(type, c1, c2, helmet, scale) {
    if (!scale || scale === 1) return raceSprite(type, c1, c2, helmet);
    return codeSprite(type, c1, c2, helmet, scale);
  }

  function codeSprite(type, c1, c2, helmet, scale) {
    scale = scale || 1;
    var key = type + c1 + c2 + helmet + scale;
    if (cache[key]) return cache[key];
    var map = MAPS[type] || MAPS.formula;
    var w = 0;
    map.forEach(function (row) { if (row.length > w) w = row.length; });
    var h = map.length;
    var cv = makeCanvas(w * scale, h * scale);
    var g = cv.getContext('2d');
    var pal = {
      '1': c1, '2': c2, h: helmet || '#ffffff', k: '#1a1a1a', g: '#7fd4ff', y: '#fff6a0', r: '#ff3030',
      c: '#4ff0ff', w: '#ffffff', m: '#7a5a30', o: '#ffd040', d: '#333'
    };
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < map[y].length; x++) {
        var ch = map[y][x];
        if (ch === '.') continue;
        var col = pal[ch];
        // Simple top-light shading on body colour.
        if (ch === '1' && y === 0) col = U.shade(c1, 30);
        if (ch === '1' && y === h - 1) col = U.shade(c1, -40);
        g.fillStyle = col;
        g.fillRect(x * scale, y * scale, scale, scale);
      }
    }
    cache[key] = cv;
    return cv;
  }

  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
    return c;
  }

  // ---------------- Gemini pixel art (art/race/*.png) ----------------
  // Atlases are prepared by tools/prep-race-art.py; the order lists below must match it.
  // Everything here is optional: until an atlas has loaded (or if it fails) the
  // code-drawn sprites, ground and props are used instead.
  var CAR_ORDER = ['soapbox', 'kart', 'superkart', 'bike', 'formula', 'touring', 'rally', 'gt',
    'proto', 'apex', 'eformula', 'hover', 'antigrav', 'orbital', 'ultimate'];
  var CAR_CELL = 24, CAR_COLS = 5;
  var GROUND_ORDER = ['grass', 'kartgrass', 'sand', 'forest', 'paving', 'desert', 'snow', 'nightgrass', 'neon', 'space',
    'asphalt', 'gravel'];
  var GROUND_TILE = 96, GROUND_COLS = 4;
  var PROP_ORDER = ['tree', 'pine', 'bush', 'house', 'house2', 'tyres', 'palm', 'rock', 'umbrella', 'cactus', 'snowman', 'tent',
    'fence', 'lamp', 'hay', 'building', 'pylon', 'tower', 'grid', 'planet', 'planet2', 'asteroid', 'star', 'station', 'skull',
    'flag', 'water', 'flowers'];
  var PROP_CELL = 40, PROP_COLS = 6;
  // Deco name used by the themes -> prop atlas names (several = random variant).
  var PROP_FOR = {
    tree: ['tree'], bush: ['bush'], pine: ['pine'], house: ['house', 'house2'], fence: ['fence'], tyres: ['tyres'],
    flag: ['flag'], palm: ['palm'], rock: ['rock'], umbrella: ['umbrella'], water: ['water'], building: ['building', 'house2'],
    lamp: ['lamp'], cactus: ['cactus'], skull: ['skull'], snowman: ['snowman'], tent: ['tent'], pylon: ['pylon'],
    tower: ['tower'], grid: ['grid'], star: ['star'], planet: ['planet', 'planet2'], asteroid: ['asteroid'],
    hay: ['hay'], flowers: ['flowers'], station: ['station']
  };
  // Props that look fine turned by a quarter turn (variety).
  var PROP_ROT = { tree: 1, pine: 1, bush: 1, house: 1, tent: 1, rock: 1, asteroid: 1, building: 1, pylon: 1, grid: 1, star: 1,
    umbrella: 1, cactus: 1, flowers: 1, hay: 1, fence: 1 };

  var art = { props: false };
  var carBase = null;            // type -> { w, h, px: [{i, k, l}], data } facing right, body/accent pixels listed
  var groundTiles = {}, propSprites = {};
  var raceCache = {};

  function loadImage(src, done) {
    var img = new Image();
    img.onload = function () { try { done(img); } catch (e) { /* keep the fallbacks */ } };
    img.onerror = function () { /* keep the fallbacks */ };
    img.src = src;
  }

  function slice(img, sx, sy, w, h) {
    var cv = makeCanvas(w, h);
    cv.getContext('2d').drawImage(img, sx, sy, w, h, 0, 0, w, h);
    return cv;
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0, d = mx - mn;
    if (d > 0) {
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      if (mx === r) h = (g - b) / d + (g < b ? 6 : 0); else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
      h *= 60;
    }
    return [h, s, l];
  }
  function hslToRgb(h, s, l) {
    h = (((h % 360) + 360) % 360) / 360;
    if (s === 0) { var v = Math.round(l * 255); return [v, v, v]; }
    var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    function f(t) {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    }
    return [Math.round(f(h + 1 / 3) * 255), Math.round(f(h) * 255), Math.round(f(h - 1 / 3) * 255)];
  }
  function hexHsl(hex) {
    var m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '');
    return m ? rgbToHsl(parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)) : null;
  }

  // Cut the vehicle cells out of the atlas, trim them, turn them to face right and
  // remember which pixels are body paint (magenta) or accent (green).
  function prepareCars(img) {
    var cv = slice(img, 0, 0, img.width, img.height);
    var all = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height); // throws if the canvas is tainted
    var out = {};
    CAR_ORDER.forEach(function (name, n) {
      var cx = (n % CAR_COLS) * CAR_CELL, cy = Math.floor(n / CAR_COLS) * CAR_CELL;
      var x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, x, y;
      for (y = 0; y < CAR_CELL; y++) {
        for (x = 0; x < CAR_CELL; x++) {
          if (all.data[((cy + y) * all.width + cx + x) * 4 + 3] > 0) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
      }
      if (x1 < 0) return;
      var sw = x1 - x0 + 1, sh = y1 - y0 + 1;
      var w = sh, h = sw; // quarter turn clockwise: up -> right
      var data = new Uint8ClampedArray(w * h * 4), px = [], hp = [];
      for (y = 0; y < sh; y++) {
        for (x = 0; x < sw; x++) {
          var si = ((cy + y0 + y) * all.width + cx + x0 + x) * 4;
          var di = (x * w + (sh - 1 - y)) * 4;
          for (var c = 0; c < 4; c++) data[di + c] = all.data[si + c];
          if (data[di + 3] === 0) continue;
          var hsl = rgbToHsl(data[di], data[di + 1], data[di + 2]);
          var k = 0;
          if (hsl[1] >= 0.35 && hsl[2] >= 0.1 && hsl[2] <= 0.92) {
            if (hsl[0] >= 265 && hsl[0] <= 345) k = 1; else if (hsl[0] >= 85 && hsl[0] <= 160) k = 2;
          }
          // The soapbox is wooden: its dark brown planks take the team colour (skin stays).
          if (!k && name === 'soapbox' && hsl[1] >= 0.3 && hsl[2] <= 0.5 && hsl[0] >= 15 && hsl[0] <= 45) k = 1;
          if (k) px.push({ i: di, k: k, l: hsl[2] });
          // Near-white pixels inside the cockpit area are the helmet.
          else if (hsl[1] < 0.2 && hsl[2] >= 0.82) {
            var rx = (sh - 1 - y) / w, ry = x / h;
            if (rx > 0.25 && rx < 0.7 && ry > 0.25 && ry < 0.75) hp.push({ i: di, l: hsl[2] });
          }
        }
      }
      out[name] = { w: w, h: h, px: px, hp: hp, data: data };
    });
    carBase = out;
  }

  // Race sprite facing right: body magenta -> c1, accent green -> c2, shading kept.
  // Falls back to the code-drawn vehicle until the art is ready.
  function raceSprite(type, c1, c2, helmet) {
    var base = carBase && carBase[type];
    var t1 = base && hexHsl(c1), t2 = base && hexHsl(c2);
    if (!t1 || !t2) return codeSprite(type, c1, c2, helmet, 1);
    var hh = helmet && helmet.toLowerCase() !== '#ffffff' && helmet.toLowerCase() !== '#fff' ? hexHsl(helmet) : null;
    if (hh && hh[2] > 0.93 && hh[1] < 0.1) hh = null;
    var key = type + c1 + c2 + (hh ? helmet : '');
    if (raceCache[key]) return raceCache[key];
    var data = new Uint8ClampedArray(base.data);
    for (var n = 0; n < base.px.length; n++) {
      var p = base.px[n], t = p.k === 1 ? t1 : t2;
      var rgb = hslToRgb(t[0], t[1], Math.max(0.04, Math.min(0.96, t[2] + (p.l - 0.5) * 0.9)));
      data[p.i] = rgb[0]; data[p.i + 1] = rgb[1]; data[p.i + 2] = rgb[2];
    }
    if (hh) for (n = 0; n < base.hp.length; n++) {
      var q = base.hp[n];
      var hr = hslToRgb(hh[0], hh[1], Math.max(0.04, Math.min(0.96, hh[2] + (q.l - 0.9) * 0.8)));
      data[q.i] = hr[0]; data[q.i + 1] = hr[1]; data[q.i + 2] = hr[2];
    }
    var cv = makeCanvas(base.w, base.h);
    cv.getContext('2d').putImageData(new ImageData(data, base.w, base.h), 0, 0);
    raceCache[key] = cv;
    return cv;
  }

  function initArt() {
    if (typeof Image === 'undefined' || typeof document === 'undefined') return;
    loadImage('art/race/cars.png', function (img) { try { prepareCars(img); } catch (e) { carBase = null; }
      // Menus drew the old art until now: redraw whatever is showing.
      if (carBase && RCM.UI && RCM.UI.render) { try { RCM.UI.render(); } catch (e) { /* ignore */ } }
    });
    loadImage('art/race/ground.png', function (img) {
      GROUND_ORDER.forEach(function (name, i) {
        groundTiles[name] = slice(img, (i % GROUND_COLS) * GROUND_TILE, Math.floor(i / GROUND_COLS) * GROUND_TILE, GROUND_TILE, GROUND_TILE);
      });
    });
    loadImage('art/race/props.png', function (img) {
      PROP_ORDER.forEach(function (name, i) {
        propSprites[name] = slice(img, (i % PROP_COLS) * PROP_CELL, Math.floor(i / PROP_COLS) * PROP_CELL, PROP_CELL, PROP_CELL);
      });
      art.props = true;
    });
  }

  function groundPattern(g, name) {
    return groundTiles[name] ? g.createPattern(groundTiles[name], 'repeat') : null;
  }

  // Draw a prop from the atlas; false if there is none (caller falls back to drawDeco).
  function drawProp(g, type, x, y, r) {
    var names = PROP_FOR[type];
    if (!art.props || !names) return false;
    var spr = propSprites[names[names.length > 1 ? r.int(0, names.length) : 0]];
    if (!spr) return false;
    x = Math.round(x); y = Math.round(y);
    var h = PROP_CELL / 2;
    if (PROP_ROT[type]) {
      g.save(); g.translate(x, y); g.rotate(r.int(0, 4) * Math.PI / 2);
      g.drawImage(spr, -h, -h); g.restore();
    } else g.drawImage(spr, x - h, y - h);
    return true;
  }

  initArt();

  // ---------------- track themes ----------------
  var THEMES = {
    suburb: { tex: 'kartgrass', ground: '#4f9a3f', ground2: '#438a35', road: '#5c5c66', edge: '#e8e8e8', deco: ['tree', 'house', 'bush', 'tree', 'fence', 'flowers'] },
    kartpark: { tex: 'grass', ground: '#58a447', ground2: '#4c933c', road: '#4a4a52', edge: '#f0f0f0', deco: ['tyres', 'tree', 'bush', 'tyres', 'flag', 'hay'] },
    coast: { tex: 'sand', ground: '#e3cf8a', ground2: '#d8c27a', road: '#55555f', edge: '#ffffff', deco: ['palm', 'rock', 'umbrella', 'palm', 'water'] },
    forest: { tex: 'forest', ground: '#3d7d34', ground2: '#336e2c', road: '#50505a', edge: '#e8e8e8', deco: ['pine', 'tree', 'pine', 'rock', 'bush'] },
    city: { tex: 'paving', ground: '#6a6a72', ground2: '#62626a', road: '#3e3e46', edge: '#f2d24c', deco: ['building', 'building', 'tree', 'lamp', 'building'] },
    desert: { tex: 'desert', ground: '#d99a52', ground2: '#cc8d47', road: '#6b5a48', edge: '#f4e2c2', deco: ['cactus', 'rock', 'rock', 'cactus', 'skull'] },
    snow: { tex: 'snow', ground: '#e8eef4', ground2: '#dbe3ec', road: '#8a8f99', edge: '#4a90d9', deco: ['pine', 'pine', 'rock', 'snowman', 'pine'] },
    night: { tex: 'nightgrass', ground: '#22402a', ground2: '#1d3824', road: '#3a3a44', edge: '#cfcfcf', deco: ['pine', 'tree', 'lamp', 'pine', 'tent'] },
    neon: { tex: 'neon', ground: '#1a0f2e', ground2: '#21143a', road: '#2a1f48', edge: '#ff4fd8', edge2: '#4ff0ff', deco: ['pylon', 'tower', 'grid', 'pylon', 'tower'] },
    space: { tex: 'space', ground: '#06060f', ground2: '#0b0b1c', road: '#1e2a5a', edge: '#6fb8ff', edge2: '#c46fff', deco: ['star', 'star', 'planet', 'asteroid', 'star', 'station'] }
  };

  function drawDeco(g, type, x, y, r) {
    x = Math.round(x); y = Math.round(y);
    function px(dx, dy, w, h, c) { g.fillStyle = c; g.fillRect(x + dx, y + dy, w, h); }
    switch (type) {
      case 'tree':
        px(-1, 2, 2, 3, '#6b4423');
        px(-4, -4, 8, 6, '#2f7a2a'); px(-3, -5, 6, 1, '#2f7a2a'); px(-3, 2, 6, 1, '#2f7a2a');
        px(-3, -4, 3, 2, '#4ea443'); break;
      case 'bush':
        px(-3, -2, 6, 4, '#357f2c'); px(-2, -2, 2, 1, '#55a74a'); break;
      case 'pine':
        px(-1, 3, 2, 2, '#5a3a1f');
        px(-1, -6, 2, 2, '#1f5a2a'); px(-2, -4, 4, 2, '#1f5a2a'); px(-3, -2, 6, 2, '#24662f'); px(-4, 0, 8, 3, '#24662f');
        px(-1, -6, 1, 3, '#3a8a46'); break;
      case 'house':
        var hc = r.pick(['#d9a066', '#c46a5a', '#8fb4d9', '#e8d8a8']);
        px(-6, -3, 12, 9, hc); px(-7, -6, 14, 4, '#8a3a2a'); px(-6, -7, 12, 1, '#a04a36');
        px(-4, 0, 3, 3, '#7fd4ff'); px(2, 1, 3, 5, '#5a3a1f'); break;
      case 'fence':
        for (var f = -8; f <= 8; f += 3) px(f, -2, 1, 4, '#d8c8a0');
        px(-8, -1, 17, 1, '#d8c8a0'); break;
      case 'tyres':
        var tc = r.pick(['#e8443a', '#f0f0f0', '#3f8de0']);
        for (var t = 0; t < 3; t++) { px(-6 + t * 4, -2, 4, 4, '#1a1a1a'); px(-5 + t * 4, -1, 2, 2, tc); } break;
      case 'flag':
        px(0, -6, 1, 10, '#ddd'); px(1, -6, 5, 3, r.pick(['#e8443a', '#f2c94c', '#3f8de0'])); break;
      case 'palm':
        px(0, -2, 2, 7, '#8a6a3a');
        px(-4, -4, 10, 2, '#2f9a3a'); px(-2, -6, 6, 2, '#3fb04a'); px(-5, -2, 3, 1, '#2f9a3a'); px(4, -2, 3, 1, '#2f9a3a'); break;
      case 'rock':
        px(-3, -2, 6, 4, '#8a8a8a'); px(-2, -3, 4, 1, '#a0a0a0'); px(-3, 1, 6, 1, '#6a6a6a'); break;
      case 'umbrella':
        var uc = r.pick(['#e8443a', '#3f8de0', '#f2c94c']);
        px(-4, -3, 8, 2, uc); px(-3, -4, 6, 1, uc); px(0, -1, 1, 4, '#ddd'); px(2, 2, 4, 2, '#fff'); break;
      case 'water':
        px(-10, -5, 20, 10, '#3f8de0'); px(-12, -3, 24, 6, '#3f8de0'); px(-8, -2, 4, 1, '#8fc4ff'); px(3, 1, 5, 1, '#8fc4ff'); break;
      case 'building':
        var bh = r.int(10, 18), bw = r.int(10, 16);
        var bc = r.pick(['#8a8a96', '#7a6a6a', '#9a9aaa', '#6a7a8a']);
        px(-bw / 2, -bh / 2, bw, bh, bc); px(-bw / 2, -bh / 2, bw, 1, U.shade(bc, 30));
        for (var wy = -bh / 2 + 2; wy < bh / 2 - 1; wy += 3) for (var wx = -bw / 2 + 2; wx < bw / 2 - 1; wx += 3) px(wx, wy, 1, 1, r.chance(0.6) ? '#ffe680' : '#3a3a4a');
        break;
      case 'lamp':
        px(0, -6, 1, 9, '#aaa'); px(-1, -7, 3, 1, '#ffe680'); break;
      case 'cactus':
        px(-1, -6, 2, 10, '#3f8a3a'); px(-4, -3, 2, 3, '#3f8a3a'); px(-4, -1, 3, 1, '#3f8a3a'); px(2, -4, 2, 3, '#3f8a3a'); px(1, -2, 2, 1, '#3f8a3a'); break;
      case 'skull':
        px(-2, -2, 4, 3, '#f0f0e0'); px(-1, -1, 1, 1, '#222'); px(1, -1, 1, 1, '#222'); break;
      case 'snowman':
        px(-2, 0, 5, 4, '#fff'); px(-1, -3, 3, 3, '#fff'); px(0, -2, 1, 1, '#f80'); break;
      case 'tent':
        px(-4, -1, 8, 4, '#d9a066'); px(-3, -2, 6, 1, '#d9a066'); px(-1, 0, 2, 3, '#5a3a1f'); break;
      case 'pylon':
        px(-1, -6, 2, 10, '#ff4fd8'); px(-2, -7, 4, 1, '#ffb0f0'); break;
      case 'tower':
        var tH = r.int(12, 22);
        px(-4, -tH / 2, 8, tH, '#2a1f48'); px(-4, -tH / 2, 1, tH, '#4ff0ff'); px(3, -tH / 2, 1, tH, '#ff4fd8');
        for (var ty = -tH / 2 + 2; ty < tH / 2; ty += 3) px(-2, ty, 4, 1, r.chance(0.5) ? '#4ff0ff' : '#ff4fd8'); break;
      case 'grid':
        g.strokeStyle = 'rgba(79,240,255,0.25)'; g.lineWidth = 1;
        g.strokeRect(x - 10.5, y - 10.5, 20, 20); break;
      case 'star':
        var sc = r.pick(['#ffffff', '#ffe8a0', '#a0c8ff']);
        px(0, 0, 1, 1, sc); if (r.chance(0.2)) { px(-1, 0, 3, 1, sc); px(0, -1, 1, 3, sc); } break;
      case 'planet':
        var pr = r.int(6, 14), pc = r.pick(['#c46f3f', '#6f8fc4', '#c4b06f', '#8f6fc4']);
        g.fillStyle = pc; g.beginPath(); g.arc(x, y, pr, 0, Math.PI * 2); g.fill();
        g.fillStyle = U.shade(pc, -50); g.beginPath(); g.arc(x + pr * 0.35, y + pr * 0.25, pr * 0.8, 0, Math.PI * 2); g.fill();
        if (r.chance(0.5)) { g.strokeStyle = '#e8d8a8'; g.lineWidth = 1; g.beginPath(); g.ellipse(x, y, pr * 1.7, pr * 0.4, -0.3, 0, Math.PI * 2); g.stroke(); }
        break;
      case 'asteroid':
        px(-3, -2, 6, 5, '#5a5048'); px(-2, -3, 3, 1, '#6a6058'); px(1, 0, 1, 1, '#3a3028'); break;
    }
  }

  // Render a track to an offscreen canvas in world pixels.
  function renderTrack(track, cls) {
    var th = THEMES[track.theme] || THEMES.suburb;
    var W = Math.ceil(track.w), H = Math.ceil(track.h);
    var cv = makeCanvas(W, H);
    var g = cv.getContext('2d');
    var r = U.rng(track.seed);
    var N = track.n, tw = track.width;

    // Ground with pixel noise.
    g.fillStyle = th.ground; g.fillRect(0, 0, W, H);
    var gp = groundPattern(g, th.tex), i;
    if (gp) { g.fillStyle = gp; g.fillRect(0, 0, W, H); } else {
      g.fillStyle = th.ground2;
      for (i = 0; i < W * H / 40; i++) g.fillRect(r.int(0, W), r.int(0, H), r.int(1, 3), 1);
    }
    if (track.theme === 'space') {
      g.fillStyle = 'rgba(80,60,160,0.12)';
      for (i = 0; i < 6; i++) { g.beginPath(); g.arc(r.range(0, W), r.range(0, H), r.range(60, 160), 0, Math.PI * 2); g.fill(); }
    }

    function path() {
      g.beginPath();
      g.moveTo(track.x[0], track.y[0]);
      for (var k = 1; k < N; k++) g.lineTo(track.x[k], track.y[k]);
      g.closePath();
    }

    // Decorations away from the road.
    var decoCount = Math.round(W * H / 2600);
    for (i = 0; i < decoCount; i++) {
      var dx = r.range(8, W - 8), dy = r.range(8, H - 8);
      var minD = 1e9;
      for (var k = 0; k < N; k += 3) {
        var ex = track.x[k] - dx, ey = track.y[k] - dy;
        var dd = ex * ex + ey * ey;
        if (dd < minD) minD = dd;
      }
      var clear = tw / 2 + 22;
      if (minD > clear * clear) {
        var dtype = r.pick(th.deco);
        if (!drawProp(g, dtype, dx, dy, r)) drawDeco(g, dtype, dx, dy, r);
      }
    }

    g.lineJoin = 'round'; g.lineCap = 'round';
    // Run-off / gravel / outer glow.
    if (track.theme === 'neon' || track.theme === 'space') {
      g.strokeStyle = th.edge2; g.globalAlpha = 0.25; g.lineWidth = tw + 14; path(); g.stroke(); g.globalAlpha = 1;
    } else {
      g.strokeStyle = track.gravel ? '#a8865a' : 'rgba(220,200,150,0.55)'; g.lineWidth = tw + 12; path(); g.stroke();
    }
    // Edge then road surface.
    g.strokeStyle = th.edge; g.lineWidth = tw + 3; path(); g.stroke();
    g.strokeStyle = track.gravel ? '#8a7254' : th.road; g.lineWidth = tw; path(); g.stroke();
    // Surface texture on top: gravel for gravel classes, a faint asphalt grain otherwise.
    var rp = groundPattern(g, track.gravel ? 'gravel' : 'asphalt');
    if (rp) {
      g.globalAlpha = track.gravel ? 0.9 : (track.theme === 'neon' || track.theme === 'space' ? 0.12 : 0.3);
      g.strokeStyle = rp; g.lineWidth = tw; path(); g.stroke(); g.globalAlpha = 1;
    }
    // Road texture.
    g.fillStyle = 'rgba(0,0,0,0.08)';
    for (k = 0; k < N; k++) {
      if (r.chance(0.5)) continue;
      var nx = -track.hy[k], ny = track.hx[k], o = r.range(-tw / 2 + 2, tw / 2 - 2);
      g.fillRect(Math.round(track.x[k] + nx * o), Math.round(track.y[k] + ny * o), 1, 1);
    }
    // Dashed centre line (not for gravel).
    if (!track.gravel) {
      g.fillStyle = track.theme === 'neon' || track.theme === 'space' ? th.edge2 : 'rgba(255,255,255,0.35)';
      for (k = 0; k < N; k += 8) g.fillRect(Math.round(track.x[k]), Math.round(track.y[k]), 2, 2);
    }

    // Kerbs on the outside of corners.
    for (k = 0; k < N; k++) {
      var c = track.curv[k];
      if (Math.abs(c) < 0.011) continue;
      var side = c > 0 ? -1 : 1;
      var nnx = -track.hy[k] * side, nny = track.hx[k] * side;
      var off = tw / 2 + 0.5;
      var col = track.theme === 'neon' ? (Math.floor(k / 2) % 2 ? '#ff4fd8' : '#4ff0ff') :
        track.theme === 'space' ? (Math.floor(k / 2) % 2 ? '#6fb8ff' : '#ffffff') : (Math.floor(k / 2) % 2 ? '#e8443a' : '#ffffff');
      g.fillStyle = col;
      g.fillRect(Math.round(track.x[k] + nnx * off - 1.5), Math.round(track.y[k] + nny * off - 1.5), 3, 3);
      // Inside kerb at apex.
      g.fillRect(Math.round(track.x[k] - nnx * off - 1), Math.round(track.y[k] - nny * off - 1), 2, 2);
    }

    // Pit lane on the inside of the start straight.
    var cx = 0, cy = 0;
    for (k = 0; k < N; k++) { cx += track.x[k]; cy += track.y[k]; }
    cx /= N; cy /= N;
    var inside = ((cx - track.x[0]) * -track.hy[0] + (cy - track.y[0]) * track.hx[0]) > 0 ? 1 : -1;
    var po = tw * 0.65 * inside;
    g.strokeStyle = th.road; g.lineWidth = tw * 0.42; g.lineCap = 'butt';
    g.beginPath();
    var started = false;
    var pitIdx = [];
    for (k = track.pitIn; k < N + track.pitOut; k++) pitIdx.push(k % N);
    pitIdx.forEach(function (q) {
      var px2 = track.x[q] - track.hy[q] * po, py2 = track.y[q] + track.hx[q] * po;
      if (!started) { g.moveTo(px2, py2); started = true; } else g.lineTo(px2, py2);
    });
    g.stroke();
    // Pit wall / garages.
    pitIdx.forEach(function (q, n) {
      var ox = -track.hy[q], oy = track.hx[q];
      var wallO = tw * 0.42 * inside;
      g.fillStyle = '#d0d0d0';
      g.fillRect(Math.round(track.x[q] + ox * wallO), Math.round(track.y[q] + oy * wallO), 1, 1);
      if (n > 6 && n < pitIdx.length - 6 && n % 7 === 0) {
        var go = tw * 0.95 * inside;
        g.fillStyle = D_COLORS[(n / 7) % D_COLORS.length | 0];
        g.fillRect(Math.round(track.x[q] + ox * go - 2), Math.round(track.y[q] + oy * go - 2), 5, 5);
        g.fillStyle = '#222';
        g.fillRect(Math.round(track.x[q] + ox * go - 1), Math.round(track.y[q] + oy * go - 1), 3, 3);
      }
    });

    // Start/finish chequered line.
    var hx0 = track.hx[0], hy0 = track.hy[0], nx0 = -hy0, ny0 = hx0;
    for (var a = -tw / 2; a < tw / 2; a += 2) {
      for (var b = 0; b < 2; b++) {
        g.fillStyle = ((Math.floor(a / 2) + b) % 2) ? '#111' : '#fff';
        g.fillRect(Math.round(track.x[0] + nx0 * a + hx0 * b * 2), Math.round(track.y[0] + ny0 * a + hy0 * b * 2), 2, 2);
      }
    }
    // Grid slots.
    g.fillStyle = 'rgba(255,255,255,0.5)';
    for (var gs = 0; gs < 12; gs++) {
      var gd = 8 + gs * RCM.Sim.CAR_GAP * 1.15;
      var gi = ((N - Math.round(gd / track.spacing)) % N + N) % N;
      var lat = (gs % 2 ? 0.45 : -0.45) * tw * 0.35;
      g.fillRect(Math.round(track.x[gi] + -track.hy[gi] * lat - 3), Math.round(track.y[gi] + track.hx[gi] * lat), 6, 1);
    }

    // Boost pads.
    track.pads.forEach(function (p) {
      for (var s = 0; s < 3; s++) {
        var q = (p.i + s * 2) % N;
        var hx = track.hx[q], hy = track.hy[q], nx = -hy, ny = hx;
        var ox2 = p.side * tw * 0.3;
        g.fillStyle = s % 2 ? '#ffe640' : '#ff9a20';
        for (var w2 = -5; w2 <= 5; w2++) {
          var back = Math.abs(w2) * 0.6;
          g.fillRect(Math.round(track.x[q] + nx * (w2 + ox2) - hx * back), Math.round(track.y[q] + ny * (w2 + ox2) - hy * back), 1, 1);
        }
      }
    });

    return { canvas: cv, inside: inside, theme: th };
  }

  var D_COLORS = ['#e8443a', '#3f8de0', '#f2c94c', '#3fbf6a', '#b04fe0', '#ff8c2a'];

  // Mini map path canvas.
  function miniMap(track, size, color) {
    var cv = makeCanvas(size, size);
    var g = cv.getContext('2d');
    var s = (size - 8) / Math.max(track.w, track.h);
    var ox = (size - track.w * s) / 2, oy = (size - track.h * s) / 2;
    g.strokeStyle = color || '#ffffff'; g.lineWidth = Math.max(2, size / 40); g.lineJoin = 'round';
    g.beginPath();
    for (var k = 0; k < track.n; k += 2) {
      var x = ox + track.x[k] * s, y = oy + track.y[k] * s;
      if (k === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.closePath(); g.stroke();
    g.fillStyle = '#ffffff';
    g.fillRect(ox + track.x[0] * s - 2, oy + track.y[0] * s - 2, 4, 4);
    return { canvas: cv, scale: s, ox: ox, oy: oy };
  }

  return { vehicleSprite: vehicleSprite, raceSprite: raceSprite, renderTrack: renderTrack, miniMap: miniMap, makeCanvas: makeCanvas, THEMES: THEMES, MAPS: MAPS };
})();
