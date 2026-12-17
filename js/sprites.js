// Race graphics: vehicle sprites (HD painted art with pixel/code fallbacks),
// procedural painted textures and the track "world" (static layer drawn in tiles
// by the race view, plus an overview image for the map).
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

  function codeSprite(type, c1, c2, helmet, scale) {
    scale = scale || 1;
    var key = type + c1 + c2 + helmet + scale;
    if (cache[key]) return cache[key];
    var map = MAPS[type === 'superbike' ? 'bike' : type] || MAPS.formula;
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

  // ---------------- colour helpers ----------------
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
  function hexRgb(hex) {
    var m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '');
    if (!m) { m = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(hex || ''); if (!m) return null; return [parseInt(m[1] + m[1], 16), parseInt(m[2] + m[2], 16), parseInt(m[3] + m[3], 16)]; }
    return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
  }
  function hexHsl(hex) { var c = hexRgb(hex); return c ? rgbToHsl(c[0], c[1], c[2]) : null; }
  function rgba(hex, a) { var c = hexRgb(hex) || [128, 128, 128]; return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function shade(hex, amt) { return U.shade(hex.length === 4 ? '#' + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3] : hex, amt); }

  function loadImage(src, done) {
    if (typeof Image === 'undefined') return;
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

  // ---------------- vehicle atlases ----------------
  // The small pixel atlas (art/race/cars.png, 24 px cells) is kept for the menus and
  // as a fallback. The HD painted atlas (art/race/cars-hd.png) is used in races.
  // Both list the vehicles in CAR_ORDER, every vehicle pointing UP, body paint
  // magenta and accents green (recoloured at runtime into the team colours).
  var CAR_ORDER = ['soapbox', 'kart', 'superkart', 'bike', 'formula', 'touring', 'rally', 'gt',
    'proto', 'apex', 'eformula', 'hover', 'antigrav', 'orbital', 'ultimate'];
  var PIX_CARS = { src: 'art/race/cars.png', cw: 24, ch: 24, cols: 5 };
  var HD_CARS = { src: 'art/race/cars-hd.png', cw: 72, ch: 144, cols: 8 };
  // Length of each vehicle in world units (the track is 22-32 units wide).
  var CAR_LEN = {
    soapbox: 9.5, kart: 9, superkart: 10, bike: 9.5, superbike: 10.2, formula: 13, fpro: 13.8, touring: 12, rally: 12, gt: 13,
    proto: 14, apex: 14, eformula: 14, hover: 13, antigrav: 14, orbital: 14, ultimate: 15
  };

  var pixBase = null, hdBase = null;
  var raceCache = {};

  // Cut the vehicle cells out of an atlas, trim them, turn them to face right and
  // remember which pixels are body paint (magenta) or accent (green).
  function prepareCarAtlas(img, spec) {
    var cv = slice(img, 0, 0, img.width, img.height);
    var all = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height); // throws if the canvas is tainted
    var out = {};
    CAR_ORDER.forEach(function (name, n) {
      var cx = (n % spec.cols) * spec.cw, cy = Math.floor(n / spec.cols) * spec.ch;
      if (cy + spec.ch > all.height) return;
      var x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, x, y;
      for (y = 0; y < spec.ch; y++) {
        for (x = 0; x < spec.cw; x++) {
          if (all.data[((cy + y) * all.width + cx + x) * 4 + 3] > 8) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
      }
      if (x1 < 0) return;
      var sw = x1 - x0 + 1, sh = y1 - y0 + 1;
      var view = !!spec.view; // side / rear views: no rotation
      var w = view ? sw : sh, h = view ? sh : sw; // top-down: quarter turn clockwise, up -> right
      var data = new Uint8ClampedArray(w * h * 4), px = [], hp = [];
      for (y = 0; y < sh; y++) {
        for (x = 0; x < sw; x++) {
          var si = ((cy + y0 + y) * all.width + cx + x0 + x) * 4;
          var di = view ? (y * w + x) * 4 : (x * w + (sh - 1 - y)) * 4;
          for (var c = 0; c < 4; c++) data[di + c] = all.data[si + c];
          if (data[di + 3] === 0) continue;
          var hsl = rgbToHsl(data[di], data[di + 1], data[di + 2]);
          var k = 0;
          if (hsl[1] >= 0.3 && hsl[2] >= 0.08 && hsl[2] <= 0.94) {
            if (hsl[0] >= 265 && hsl[0] <= 345) k = 1; else if (hsl[0] >= 85 && hsl[0] <= 160) k = 2;
          }
          // The soapbox is wooden: its dark brown planks take the team colour (skin stays).
          if (!k && name === 'soapbox' && !spec.hd && hsl[1] >= 0.3 && hsl[2] <= 0.5 && hsl[0] >= 15 && hsl[0] <= 45) k = 1;
          if (k) px.push(di, k, hsl[2]);
          // Near-white pixels inside the cockpit area are the helmet.
          else if (hsl[1] < 0.2 && hsl[2] >= 0.82) {
            if (view) { if (y / h < 0.62 && x / w > 0.12 && x / w < 0.88) hp.push(di, hsl[2]); }
            else {
              var rx = (sh - 1 - y) / w, ry = x / h;
              if (rx > 0.25 && rx < 0.7 && ry > 0.25 && ry < 0.75) hp.push(di, hsl[2]);
            }
          }
        }
      }
      out[name] = { w: w, h: h, px: px, hp: hp, data: data };
    });
    // Share paint masks, never the recoloured canvas.
    out.superbike = out.bike;
    out.fpro = out.formula;
    return out;
  }

  function recolor(base, c1, c2, helmet, type, view) {
    var t1 = hexHsl(c1), t2 = hexHsl(c2);
    if (!t1 || !t2) return null;
    var hh = helmet && helmet.toLowerCase() !== '#ffffff' && helmet.toLowerCase() !== '#fff' ? hexHsl(helmet) : null;
    if (hh && hh[2] > 0.93 && hh[1] < 0.1) hh = null;
    var data = new Uint8ClampedArray(base.data), n, px = base.px, hp = base.hp;
    for (n = 0; n < px.length; n += 3) {
      var i = px[n], t = px[n + 1] === 1 ? t1 : t2;
      var rgb = hslToRgb(t[0], t[1], Math.max(0.04, Math.min(0.96, t[2] + (px[n + 2] - 0.5) * 0.9)));
      data[i] = rgb[0]; data[i + 1] = rgb[1]; data[i + 2] = rgb[2];
    }
    if (hh) for (n = 0; n < hp.length; n += 2) {
      var q = hp[n];
      var hr = hslToRgb(hh[0], hh[1], Math.max(0.04, Math.min(0.96, hh[2] + (hp[n + 1] - 0.9) * 0.8)));
      data[q] = hr[0]; data[q + 1] = hr[1]; data[q + 2] = hr[2];
    }
    var cv = makeCanvas(base.w, base.h);
    cv.getContext('2d').putImageData(new ImageData(data, base.w, base.h), 0, 0);
    if (type !== 'superbike' && type !== 'fpro') return cv;
    // Broader contact patch and stepped aero panels. Local coordinates are
    // percentages of the trimmed view, with the nose to the right in plan.
    var bike = type === 'superbike', k = bike ? 1.18 : 1.1;
    var out = makeCanvas(view && view !== 'side' ? cv.width * k : cv.width, view ? cv.height : cv.height * k);
    var g = out.getContext('2d');
    g.drawImage(cv, 0, 0, out.width, out.height);
    g.scale(out.width / 100, out.height / 100);
    function plate(points, color) {
      g.beginPath();
      for (var i = 0; i < points.length; i += 2) g.lineTo(points[i], points[i+1]);
      g.closePath(); g.fillStyle = color; g.fill();
      g.lineJoin = 'round'; g.lineWidth = 1.4; g.strokeStyle = '#141828'; g.stroke();
      // A light rim and a cropped shadow plane keep the new parts in the
      // same upper-left light as the atlas, including white and black paint.
      var ys = points.filter(function (_, i) { return i % 2; });
      var top = Math.min.apply(null, ys), h = Math.max.apply(null, ys) - top;
      g.save(); g.clip();
      g.fillStyle = '#13152d55'; g.fillRect(0, top + h * 0.62, 100, h);
      g.fillStyle = '#fff6db70'; g.fillRect(0, top + 1, 100, h * 0.14);
      g.restore();
    }
    if (view === 'side') {
      if (bike) {
        plate([38,51, 77,39, 93,57, 78,57, 65,86, 45,84, 55,68], shade(c1, -12));
        plate([49,57, 81,48, 62,62], c2);
        plate([52,79, 68,72, 64,83, 48,83], '#303340');
      } else {
        plate([1,4, 22,4, 16,37, 2,42], c1);
        plate([1,5, 23,5, 22,15, 1,18], c2);
        plate([84,78, 99,70, 99,96, 84,96], c2);
      }
    } else if (bike) {
      var x = view ? 50 : 72, y = view ? 54 : 50;
      plate([x-21,y-10, x+21,y-10, x+32,y+4, x,y+12, x-32,y+4], c1);
      plate([x-17,y-5, x+17,y-5, x,y+4], c2);
    } else if (view) {
      var h = view === 'rear' ? 4 : 73;
      plate([1,h, 99,h, 95,h+20, 5,h+20], c1);
      plate([2,h, 98,h, 96,h+6, 4,h+6], c2);
    } else {
      plate([1,1, 15,6, 15,94, 1,99], c1);
      plate([1,1, 6,1, 6,99, 1,99], c2);
      plate([87,2, 95,2, 99,50, 95,98, 87,98, 93,50], c2);
    }
    return out;
  }

  // Menu sprites: the pixel atlas art once loaded (same recolour as before), else the code art.
  function vehicleSprite(type, c1, c2, helmet, scale) {
    if (!scale || scale === 1) return raceSprite(type, c1, c2, helmet);
    return codeSprite(type, c1, c2, helmet, scale);
  }

  // Small (pixel-art sized) sprite facing right.
  function raceSprite(type, c1, c2, helmet) {
    var base = pixBase && pixBase[type];
    if (!base) return codeSprite(type, c1, c2, helmet, 1);
    var key = 'p' + type + c1 + c2 + helmet;
    if (!raceCache[key]) raceCache[key] = recolor(base, c1, c2, helmet, type) || codeSprite(type, c1, c2, helmet, 1);
    return raceCache[key];
  }

  // HD painted sprite facing right (about 140 px long), or null until the HD atlas
  // has loaded. With sizePx the canvas is scaled so its long side is sizePx.
  function vehicleSpriteHD(type, c1, c2, helmet, sizePx) {
    var base = hdBase && hdBase[type];
    if (!base) return null;
    var key = 'h' + type + c1 + c2 + helmet;
    if (!raceCache[key]) raceCache[key] = recolor(base, c1, c2, helmet, type);
    var cv = raceCache[key];
    if (!sizePx || Math.round(sizePx) === cv.width) return cv;
    var sk = key + '@' + Math.round(sizePx);
    if (!raceCache[sk]) {
      var k = sizePx / cv.width, out = makeCanvas(Math.round(cv.width * k), Math.round(cv.height * k)), og = out.getContext('2d');
      og.imageSmoothingEnabled = true; og.imageSmoothingQuality = 'high';
      og.drawImage(cv, 0, 0, out.width, out.height);
      raceCache[sk] = out;
    }
    return raceCache[sk];
  }
  function hdReady() { return !!hdBase; }

  // Side (facing right), rear and front views for the 3D camera, recoloured like the top-down
  // sprite; null until both atlases have loaded.
  var VIEW_ATLAS = { side: { src: 'art/race/cars-side-hd.webp', cw: 200, ch: 96, cols: 8 }, rear: { src: 'art/race/cars-rear-hd.webp', cw: 120, ch: 104, cols: 8 }, front: { src: 'art/race/cars-front-hd.webp', cw: 120, ch: 104, cols: 8 } };
  var viewBase = {};
  function carViews(type, c1, c2, helmet) {
    var sb = viewBase.side && viewBase.side[type], rb = viewBase.rear && viewBase.rear[type];
    if (!sb || !rb) return null;
    // The front view is optional: without it, cars seen from the front keep the fallback body.
    var fb = viewBase.front && viewBase.front[type];
    var key = (fb ? 'vf' : 'v') + type + c1 + c2 + helmet;
    if (!raceCache[key]) {
      var sd = recolor(sb, c1, c2, helmet, type, 'side'), re = recolor(rb, c1, c2, helmet, type, 'rear');
      raceCache[key] = sd && re ? { side: sd, rear: re, front: (fb && recolor(fb, c1, c2, helmet, type, 'front')) || null } : null;
    }
    return raceCache[key];
  }

  // Soft drop shadow for a sprite (shape only: cached per vehicle type).
  var shadowCache = {};
  function shadowOf(img, key) {
    if (shadowCache[key]) return shadowCache[key];
    var pad = Math.ceil(Math.max(img.width, img.height) * 0.18);
    var w = img.width + pad * 2, h = img.height + pad * 2;
    var sil = makeCanvas(w, h), sg = sil.getContext('2d');
    sg.drawImage(img, pad, pad);
    sg.globalCompositeOperation = 'source-in';
    sg.fillStyle = '#000'; sg.fillRect(0, 0, w, h);
    // Cheap blur: shrink then grow with smoothing.
    var k = Math.max(3, Math.round(Math.max(w, h) / 14));
    var sm = makeCanvas(Math.max(2, w / k), Math.max(2, h / k)), mg = sm.getContext('2d');
    mg.imageSmoothingEnabled = true;
    mg.drawImage(sil, 0, 0, sm.width, sm.height);
    var out = makeCanvas(w, h), og = out.getContext('2d');
    og.imageSmoothingEnabled = true;
    og.globalAlpha = 0.7; og.drawImage(sm, 0, 0, w, h);
    og.globalAlpha = 0.5; og.drawImage(sil, 0, 0);
    out.pad = pad;
    shadowCache[key] = out;
    return out;
  }

  // Everything the race view needs to draw one car.
  var carInfoCache = {};
  function carSprite(type, c1, c2, helmet) {
    var key = type + c1 + c2 + helmet;
    var hd = !!(hdBase && hdBase[type]);
    var ci = carInfoCache[key];
    if (ci && ci.hd === hd && (hd || ci.pixReady === !!pixBase)) return ci;
    var img = hd ? vehicleSpriteHD(type, c1, c2, helmet) : raceSprite(type, c1, c2, helmet);
    var len = CAR_LEN[type] || 13;
    ci = { img: img, hd: hd, pixReady: !!pixBase, len: len, wid: len * img.height / img.width };
    ci.shadow = shadowOf(img, (hd ? 'h' : pixBase ? 'p' : 'c') + type);
    carInfoCache[key] = ci;
    return ci;
  }

  // ---------------- HD textures / props / trackside (optional) ----------------
  // Filled by initArt() from art/race/*-hd.* once the painted art exists.
  var hd = { ground: {}, props: {}, side: {} };
  var GROUND_HD = { src: 'art/race/ground-hd.jpg', tile: 256, cols: 4,
    order: ['grass', 'kartgrass', 'sand', 'forest', 'paving', 'desert', 'snow', 'nightgrass', 'neon', 'space', 'asphalt', 'gravel', 'wetasphalt', 'runoff', 'concrete', 'mud'] };
  var HD_GROUND_ALIAS = { dirt: 'mud', snowbank: 'snow' };
  // Orders must match tools/prep-race-art.py (HD_PROPS / HD_SIDE).
  var PROPS_HD = { src: 'art/race/props-hd.webp', cw: 128, ch: 128, cols: 8,
    order: ['tree', 'pine', 'bush', 'house', 'house2', 'tyres', 'palm', 'rock', 'umbrella', 'cactus', 'snowman', 'tent', 'hay', 'flowers', 'water',
      'kerbred', 'gravelpatch', 'satellite', 'medcar', 'fueltanks', 'marshal', 'puddle', 'oil', 'skid'] };
  var SIDE_HD = { src: 'art/race/trackside-hd.webp', cw: 384, ch: 128, cols: 1, order: ['grandstand', 'pitroof', 'tyrewall', 'armco'] };
  // Upright (front elevation) scenery for the 3D camera, ground at the bottom of each image.
  // Cells are 1 or 2 units wide, packed in rows of 8 units: tools/prep-race-art-3d.py SCENERY.
  var SCENERY_HD = { src: 'art/race/scenery-hd.webp', unit: 224, unitH: 256, rowUnits: 8,
    order: [['tree', 1], ['pine', 1], ['bush', 1], ['house', 1], ['house2', 1], ['stand', 2], ['pits', 2], ['gantry', 2], ['tyres', 1], ['hay', 1], ['lamp', 1], ['palm', 1],
      ['cactus', 1], ['snowpine', 1], ['tent', 1], ['board', 1], ['office', 1], ['skyscraper', 1], ['neonpink', 1], ['neoncyan', 1], ['holo', 1], ['station', 1], ['radar', 1], ['rocks', 1],
      ['asteroid', 1], ['moon', 1], ['beacon', 1], ['crowd', 1], ['marshal', 1], ['camera', 1], ['portal', 1], ['ramp', 1]] };
  // Horizon strips (day, dusk/night, space), each SKY_W x SKY_H, stacked.
  var SKY_HD = { src: 'art/race/sky-hd.jpg', h: 256 };
  var upright = {}, skies = null;
  var artVersion = 0;
  var HD_READY = true; // art/race/*-hd.* produced by: python tools/prep-race-art.py hd

  // Crop a sprite cell to its opaque bounding box.
  function trimmed(cv) {
    var d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    for (var y = 0; y < cv.height; y++) for (var x = 0; x < cv.width; x++) {
      if (d[(y * cv.width + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    return x1 < 0 ? cv : slice(cv, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
  }

  function initArt() {
    if (typeof Image === 'undefined' || typeof document === 'undefined') return;
    loadImage(PIX_CARS.src, function (img) {
      try { pixBase = prepareCarAtlas(img, PIX_CARS); } catch (e) { pixBase = null; }
      // Menus drew the old art until now: redraw whatever is showing.
      if (pixBase && RCM.UI && RCM.UI.render) { try { RCM.UI.render(); } catch (e) { /* ignore */ } }
    });
    if (!HD_READY) return;
    loadImage(HD_CARS.src, function (img) {
      try { hdBase = prepareCarAtlas(img, { cw: HD_CARS.cw, ch: HD_CARS.ch, cols: HD_CARS.cols, hd: true }); } catch (e) { hdBase = null; }
      carInfoCache = {};
      artVersion++;
      if (hdBase && RCM.UI && RCM.UI.render) { try { RCM.UI.render(); } catch (e) { /* ignore */ } }
    });
    loadImage(GROUND_HD.src, function (img) {
      GROUND_HD.order.forEach(function (name, i) {
        var x = (i % GROUND_HD.cols) * GROUND_HD.tile, y = Math.floor(i / GROUND_HD.cols) * GROUND_HD.tile;
        if (y + GROUND_HD.tile <= img.height) hd.ground[name] = slice(img, x, y, GROUND_HD.tile, GROUND_HD.tile);
      });
      artVersion++;
    });
    [[PROPS_HD, hd.props], [SIDE_HD, hd.side]].forEach(function (pair) {
      var spec = pair[0], dst = pair[1];
      loadImage(spec.src, function (img) {
        spec.order.forEach(function (name, i) {
          var x = (i % spec.cols) * spec.cw, y = Math.floor(i / spec.cols) * spec.ch;
          if (name && y + spec.ch <= img.height) dst[name] = trimmed(slice(img, x, y, spec.cw, spec.ch));
        });
        propCache = {};
        artVersion++;
      });
    });
    ['side', 'rear', 'front'].forEach(function (k) {
      var spec = VIEW_ATLAS[k];
      loadImage(spec.src, function (img) {
        try { viewBase[k] = prepareCarAtlas(img, { cw: spec.cw, ch: spec.ch, cols: spec.cols, hd: true, view: true }); } catch (e) { viewBase[k] = null; }
        if (RCM.UI && RCM.UI.paintChapters) RCM.UI.paintChapters(document);
      });
    });
    loadImage(SCENERY_HD.src, function (img) {
      var x = 0, y = 0, S = SCENERY_HD;
      S.order.forEach(function (it) {
        if (x + it[1] > S.rowUnits) { x = 0; y++; }
        if ((y + 1) * S.unitH <= img.height) upright[it[0]] = trimmed(slice(img, x * S.unit, y * S.unitH, it[1] * S.unit, S.unitH));
        x += it[1];
      });
      boardCache = {};
      if (RCM.UI && RCM.UI.paintChapters) RCM.UI.paintChapters(document);
      artVersion++;
    });
    loadImage(SKY_HD.src, function (img) {
      var out = [];
      for (var i = 0; i < 3; i++) {
        if ((i + 1) * SKY_HD.h > img.height) return;
        var cv = slice(img, 0, i * SKY_HD.h, img.width, SKY_HD.h);
        // Mean colour of the lowest rows: the fog colour at the horizon.
        var d = cv.getContext('2d').getImageData(0, SKY_HD.h - 6, img.width, 4).data, r = 0, g = 0, b = 0, n = d.length / 4;
        for (var q = 0; q < d.length; q += 4) { r += d[q]; g += d[q + 1]; b += d[q + 2]; }
        cv.fog = [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
        out.push(cv);
      }
      skies = out;
      if (RCM.UI && RCM.UI.paintChapters) RCM.UI.paintChapters(document);
    });
  }
  function uprightImg(name) { return upright[name] || null; }
  // Bake distant landmarks once, then scroll and mirror the same strip as the sky.
  var horizons = {};
  function skyStrips(theme) {
    if (!skies || !['coast','desert','snow','city'].includes(theme)) return skies;
    if (horizons[theme]) return horizons[theme];
    horizons[theme] = skies.map(function (src, i) {
      if (i === 2) return src;
      var cv = makeCanvas(src.width, src.height), g = cv.getContext('2d');
      g.drawImage(src, 0, 0);
      g.scale(cv.width / 1600, cv.height / 256);
      var fog = { coast: [110,173,198], desert: [227,167,119], snow: [183,208,226], city: [131,157,184] };
      cv.fog = i ? [66,76,113] : fog[theme];
      var tint = 'rgb(' + cv.fog.join(',') + ')';
      var mist = g.createLinearGradient(0, 110, 0, 225);
      mist.addColorStop(0, 'rgba(' + cv.fog.join(',') + ',0)'); mist.addColorStop(1, tint);
      g.fillStyle = mist; g.fillRect(0, 110, 1600, 146);
      function shape(col, xy) {
        g.fillStyle = col; g.beginPath();
        for (var n = 0; n < xy.length; n += 2) g.lineTo(xy[n], xy[n+1]);
        g.closePath(); g.fill();
      }
      var ink = i ? '#222545' : '#405578';
      for (var x = -100, j = 0; x < 1660; x += 200, j++) {
        var top = 108 + (j * 47 % 80);
        g.globalAlpha = 0.46;
        if (theme === 'snow') {
          shape(ink, [x-60,256, x+90,top, x+260,256]);
          shape('#ffffff', [x+29,top+(256-top)*0.41, x+90,top, x+158,top+(256-top)*0.4, x+97,top+24, x+80,top+43, x+73,top+28]);
        } else if (theme === 'desert') {
          shape(i ? ink : '#ab5d48', [x-50,256, x+40,207, x+62,top, x+136,top+3, x+150,204, x+255,256]);
          shape('#ffdfaa', [x+40,207, x+62,top, x+78,top, x+64,197]);
        } else if (theme === 'city') {
          g.fillStyle = ink;
          g.fillRect(x,top,48,256-top); g.fillRect(x+17,top-23,3,23);
          g.fillRect(x+50,190,92,66); g.fillRect(x+146,top+25,51,231-top);
          g.fillStyle = '#ffe4ab';
          for (var y = top+10; y < 230; y += 14) g.fillRect(x+5,y,30,3);
        } else {
          g.fillStyle = i ? ink : '#3785ae'; g.fillRect(x,196,200,60);
          shape('#ffffff', [x+54,189, x+80,top+31, x+80,189]);
          shape(ink, [x+48,192, x+98,192, x+89,199, x+58,199]);
          g.fillStyle = '#d7faff'; g.fillRect(x+20,214,56,2); g.fillRect(x+115,230,75,3);
        }
      }
      return cv;
    });
    return horizons[theme];
  }
  // Sponsor board for the 3D view: the blank board with a brand panel painted in.
  var boardCache = {};
  function boardImg(brand, holo) {
    var base = upright[holo ? 'holo' : 'board'];
    if (!base) return null;
    var key = brand[0] + (holo ? 'h' : '');
    if (boardCache[key]) return boardCache[key];
    var cv = makeCanvas(base.width, base.height), g = cv.getContext('2d');
    g.drawImage(base, 0, 0);
    var px = base.width * 0.07, py = base.height * (holo ? 0.07 : 0.11), pw = base.width * 0.86, ph = base.height * (holo ? 0.52 : 0.5);
    g.globalAlpha = holo ? 0.75 : 1;
    g.fillStyle = brand[1]; g.fillRect(px, py, pw, ph);
    g.globalAlpha = 1;
    g.fillStyle = brand[2]; g.font = 'bold ' + Math.round(ph * 0.5) + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(brand[0], px + pw / 2, py + ph / 2 + 2, pw * 0.9);
    boardCache[key] = cv;
    return cv;
  }

  // ---------------- track themes ----------------
  // kerb: stripe colours, runoff: surface outside fast corners, glow: neon edges,
  // sky: [top, horizon] for the tilted camera.
  var THEMES = {
    suburb: { tex: 'kartgrass', ground: '#4f9a3f', ground2: '#438a35', road: '#5a5a63', edge: '#e8e8e8', kerb: ['#d8342c', '#f4f4f4'], runoff: 'gravel', verge: 'rgba(120,96,50,0.22)', sky: ['#7fb7ef', '#d9ecff'], density: 0.5,
      props: { tree: [5, 9, 14], bush: [3, 4, 6], house: [1.2, 16, 22], flowers: [1, 6, 9], water: [0.15, 20, 30] } },
    kartpark: { tex: 'grass', ground: '#58a447', ground2: '#4c933c', road: '#4a4a52', edge: '#f0f0f0', kerb: ['#d8342c', '#f4f4f4'], runoff: 'gravel', verge: 'rgba(120,96,50,0.2)', sky: ['#7fb7ef', '#d9ecff'], density: 0.42,
      props: { tree: [3, 9, 13], bush: [3, 4, 6], tyres: [1.6, 5, 7], hay: [1.4, 4, 5], flag: [0.5, 4, 5], tent: [0.6, 8, 11] } },
    coast: { tex: 'sand', ground: '#e3cf8a', ground2: '#d8c27a', road: '#55555f', edge: '#ffffff', kerb: ['#2f6fd8', '#f4f4f4'], runoff: 'sand', verge: 'rgba(150,120,60,0.2)', sky: ['#5fb0f0', '#e0f4ff'], density: 0.4,
      props: { palm: [4, 9, 13], rock: [1.5, 4, 8], umbrella: [1.6, 6, 7], bush: [1, 4, 6], water: [0.35, 22, 34] } },
    forest: { tex: 'forest', ground: '#3d7d34', ground2: '#336e2c', road: '#50505a', edge: '#e8e8e8', kerb: ['#d8342c', '#f4f4f4'], runoff: 'gravel', verge: 'rgba(90,70,40,0.25)', sky: ['#7aaedc', '#d2e6f4'], density: 0.75,
      props: { pine: [6, 8, 12], tree: [3, 9, 13], rock: [1, 4, 7], bush: [2, 4, 6] } },
    city: { tex: 'paving', ground: '#6a6a72', ground2: '#62626a', road: '#3e3e46', edge: '#f2d24c', kerb: ['#d8342c', '#f4f4f4'], runoff: 'asphalt', verge: 'rgba(0,0,0,0.15)', sky: ['#8aa6c8', '#e2e8f0'], density: 0.55,
      props: { building: [3.5, 18, 30], tree: [2, 8, 11], house: [0.6, 16, 20] } },
    desert: { tex: 'desert', ground: '#d99a52', ground2: '#cc8d47', road: '#6b5a48', edge: '#f4e2c2', kerb: ['#d8342c', '#f4f4f4'], runoff: 'dirt', verge: 'rgba(120,70,30,0.2)', sky: ['#5aa0e0', '#f6e6c8'], density: 0.3,
      props: { cactus: [3, 4, 7], rock: [3, 4, 10], skull: [0.25, 3, 4], scrub: [2, 3, 5] } },
    snow: { tex: 'snow', ground: '#e8eef4', ground2: '#dbe3ec', road: '#7f848e', edge: '#4a90d9', kerb: ['#2f6fd8', '#f4f4f4'], runoff: 'snow', verge: 'rgba(110,130,160,0.18)', sky: ['#9cbfe4', '#f2f6fa'], density: 0.55,
      props: { pine: [6, 8, 12], rock: [1.5, 4, 8], snowman: [0.35, 4, 5] } },
    night: { tex: 'nightgrass', ground: '#22402a', ground2: '#1d3824', road: '#3a3a44', edge: '#cfcfcf', kerb: ['#d8342c', '#f4f4f4'], runoff: 'gravel', verge: 'rgba(0,0,0,0.2)', sky: ['#05060f', '#1c2440'], density: 0.6, dark: true,
      props: { pine: [4, 8, 12], tree: [3, 9, 13], tent: [0.6, 8, 11], bush: [2, 4, 6] } },
    neon: { tex: 'neon', ground: '#1a0f2e', ground2: '#21143a', road: '#241a40', edge: '#ff4fd8', edge2: '#4ff0ff', kerb: ['#ff4fd8', '#4ff0ff'], runoff: 'none', glow: true, verge: 'rgba(255,79,216,0.06)', sky: ['#0a0418', '#4a1a6a'], density: 0.35,
      props: { tower: [3, 14, 24], pylon: [2, 3, 4], grid: [1.5, 12, 18] } },
    space: { tex: 'space', ground: '#06060f', ground2: '#0b0b1c', road: '#1a2550', edge: '#6fb8ff', edge2: '#c46fff', kerb: ['#6fb8ff', '#f4f4f4'], runoff: 'none', glow: true, verge: 'rgba(111,184,255,0.05)', sky: ['#000003', '#120a30'], density: 0.18,
      props: { asteroid: [3, 4, 12], planet: [0.15, 30, 60], station: [0.12, 30, 40] } }
  };
  var D_COLORS = ['#e8443a', '#3f8de0', '#f2c94c', '#3fbf6a', '#b04fe0', '#ff8c2a', '#26c6da', '#f06292'];
  var SUN = { x: 0.55, y: 0.85 }; // shadow direction (light from the top left)
  var blobShadow = (function () {
    if (typeof document === 'undefined') return null;
    var cv = makeCanvas(64, 64), g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,0.75)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.4)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return cv;
  })();

  // ---------------- procedural painted textures ----------------
  function wrapDraw(n, x, y, rad, fn) {
    for (var ox = -1; ox <= 1; ox++) {
      for (var oy = -1; oy <= 1; oy++) {
        var cx = x + ox * n, cy = y + oy * n;
        if (cx + rad < 0 || cx - rad > n || cy + rad < 0 || cy - rad > n) continue;
        fn(cx, cy);
      }
    }
  }
  function blob(g, n, x, y, rad, hex, a) {
    wrapDraw(n, x, y, rad, function (cx, cy) {
      var gr = g.createRadialGradient(cx, cy, 0, cx, cy, rad);
      gr.addColorStop(0, rgba(hex, a)); gr.addColorStop(1, rgba(hex, 0));
      g.fillStyle = gr; g.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    });
  }
  function strokes(g, n, r, count, len, cols, alpha, width, angJitter) {
    g.lineWidth = width; g.lineCap = 'round';
    for (var i = 0; i < count; i++) {
      var x = r.range(0, n), y = r.range(0, n), a = -Math.PI / 2 + r.range(-angJitter, angJitter), l = r.range(len * 0.6, len);
      g.strokeStyle = rgba(r.pick(cols), alpha * r.range(0.5, 1));
      wrapDraw(n, x, y, l, function (cx, cy) {
        g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * l, cy + Math.sin(a) * l); g.stroke();
      });
    }
  }
  function dots(g, n, r, count, rad, cols, alpha) {
    for (var i = 0; i < count; i++) {
      var x = r.range(0, n), y = r.range(0, n), s = r.range(rad * 0.4, rad);
      g.fillStyle = rgba(r.pick(cols), alpha * r.range(0.4, 1));
      wrapDraw(n, x, y, s, function (cx, cy) { g.beginPath(); g.arc(cx, cy, s, 0, Math.PI * 2); g.fill(); });
    }
  }

  var texCache = {};
  // Tileable ground texture: 256 px covering GROUND_UNITS world units.
  var GROUND_UNITS = 64, ROAD_UNITS = 24;
  function groundTex(name) {
    var hn = HD_GROUND_ALIAS[name] || name;
    if (hd.ground[hn]) return hd.ground[hn];
    if (texCache[name]) return texCache[name];
    var n = 256, cv = makeCanvas(n, n), g = cv.getContext('2d'), r = U.rng(U.hashStr(name) + 7);
    var th = null;
    for (var k in THEMES) if (THEMES[k].tex === name) th = THEMES[k];
    var base = th ? th.ground : name === 'gravel' ? '#a8865a' : name === 'dirt' ? '#b07a48' : name === 'snowbank' ? '#f4f8fc' : '#5a5a62';
    g.fillStyle = base; g.fillRect(0, 0, n, n);
    var i;
    for (i = 0; i < 46; i++) blob(g, n, r.range(0, n), r.range(0, n), r.range(16, 70), r.chance(0.5) ? shade(base, 22) : shade(base, -22), 0.35);
    switch (name) {
      case 'grass': case 'kartgrass': case 'nightgrass':
        strokes(g, n, r, 1600, 5, [shade(base, 30), shade(base, -30), shade(base, 12), '#6fbf4f'], name === 'nightgrass' ? 0.25 : 0.45, 1, 0.6);
        dots(g, n, r, 90, 1.4, ['#ffffff', '#f2e05a'], name === 'nightgrass' ? 0 : 0.35);
        break;
      case 'forest':
        strokes(g, n, r, 1400, 4, ['#6a4a2a', shade(base, 25), shade(base, -25), '#4a3a20'], 0.5, 1, 3);
        dots(g, n, r, 160, 2.5, ['#5a3a1f', '#2a4a22'], 0.35);
        break;
      case 'sand': case 'desert':
        g.lineWidth = 1.2;
        for (i = 0; i < 18; i++) {
          var yy = r.range(0, n), amp = r.range(2, 6), ph = r.range(0, 6);
          g.strokeStyle = rgba(shade(base, i % 2 ? 26 : -26), 0.25);
          g.beginPath();
          for (var x = 0; x <= n; x += 8) { var y2 = yy + Math.sin(x / n * Math.PI * 4 + ph) * amp; if (x) g.lineTo(x, y2); else g.moveTo(x, y2); }
          g.stroke();
        }
        dots(g, n, r, 1600, 1.1, [shade(base, 40), shade(base, -40)], 0.4);
        break;
      case 'paving':
        for (var ty = 0; ty < 8; ty++) for (var tx = 0; tx < 8; tx++) { g.fillStyle = rgba(r.chance(0.5) ? '#ffffff' : '#000000', r.range(0, 0.07)); g.fillRect(tx * 32, ty * 32, 32, 32); }
        g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 1.5;
        for (i = 0; i <= n; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, n); g.moveTo(0, i); g.lineTo(n, i); g.stroke(); }
        dots(g, n, r, 900, 1, ['#ffffff', '#000000'], 0.18);
        break;
      case 'snow':
        for (i = 0; i < 30; i++) blob(g, n, r.range(0, n), r.range(0, n), r.range(12, 50), '#a8bcd8', 0.25);
        dots(g, n, r, 260, 1, ['#ffffff'], 0.9);
        break;
      case 'neon':
        g.strokeStyle = 'rgba(79,240,255,0.22)'; g.lineWidth = 2;
        g.shadowColor = '#4ff0ff'; g.shadowBlur = 6;
        for (i = 0; i <= n; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, n); g.moveTo(0, i); g.lineTo(n, i); g.stroke(); }
        g.shadowBlur = 0;
        dots(g, n, r, 60, 1.5, ['#ff4fd8', '#4ff0ff'], 0.5);
        break;
      case 'space':
        for (i = 0; i < 10; i++) blob(g, n, r.range(0, n), r.range(0, n), r.range(40, 110), r.pick(['#5a3aa0', '#2a4aa0', '#a03a8a']), 0.18);
        dots(g, n, r, 220, 1, ['#ffffff', '#ffe8a0', '#a0c8ff'], 0.9);
        dots(g, n, r, 14, 2, ['#ffffff'], 1);
        break;
      case 'gravel': case 'dirt':
        dots(g, n, r, 2400, 2.2, [shade(base, 40), shade(base, -40), '#8a8a80', shade(base, 15)], 0.55);
        break;
      case 'snowbank':
        for (i = 0; i < 26; i++) blob(g, n, r.range(0, n), r.range(0, n), r.range(10, 40), '#b8cce4', 0.35);
        break;
      default:
        dots(g, n, r, 2000, 1, ['#ffffff', '#000000'], 0.2);
    }
    texCache[name] = cv;
    return cv;
  }

  // Road surface: fine asphalt / gravel grain (128 px = ROAD_UNITS world units).
  function roadTex(kind) {
    var hdName = kind === 'gravel' ? 'gravel' : 'asphalt';
    if (hd.ground[hdName]) return hd.ground[hdName];
    var key = 'road_' + kind;
    if (texCache[key]) return texCache[key];
    var n = 128, cv = makeCanvas(n, n), g = cv.getContext('2d'), r = U.rng(99 + kind.length);
    g.fillStyle = '#808080'; g.fillRect(0, 0, n, n);
    for (var i = 0; i < 18; i++) blob(g, n, r.range(0, n), r.range(0, n), r.range(10, 40), r.chance(0.5) ? '#9a9a9a' : '#666666', 0.35);
    if (kind === 'gravel') dots(g, n, r, 1500, 1.8, ['#c0b090', '#605040', '#a09070', '#ffffff'], 0.5);
    else dots(g, n, r, 2600, 0.9, ['#b0b0b0', '#404040', '#d8d8d8'], 0.45);
    texCache[key] = cv;
    return cv;
  }

  function patternFor(g, img, units) {
    var p = g.createPattern(img, 'repeat');
    var k = units / img.width;
    if (p && p.setTransform && typeof DOMMatrix !== 'undefined') p.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0]));
    return p;
  }

  // ---------------- painted props (code drawn) ----------------
  // Each painter draws centred at 0,0 in world units for a prop of diameter s.
  function leafBlob(g, x, y, rad, col) {
    var gr = g.createRadialGradient(x - rad * 0.35, y - rad * 0.4, rad * 0.1, x, y, rad);
    gr.addColorStop(0, shade(col, 45)); gr.addColorStop(0.55, col); gr.addColorStop(1, shade(col, -40));
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
  }
  function poly(g, pts) { g.beginPath(); g.moveTo(pts[0], pts[1]); for (var i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.closePath(); }
  function blobPoly(r, rad, n, jit) {
    var pts = [];
    for (var i = 0; i < n; i++) { var a = i / n * Math.PI * 2, rr = rad * (1 - jit + r.next() * jit); pts.push(Math.cos(a) * rr, Math.sin(a) * rr); }
    return pts;
  }

  var PAINT = {
    tree: function (g, s, r, o) {
      var R = s / 2, col = r.pick(['#3f8a34', '#4a9a3a', '#2f7a2e', '#5aa33f', '#3a8040']);
      if (o.snow) col = '#3a6a4a';
      leafBlob(g, 0, 0, R * 0.8, shade(col, -20));
      var n = 6 + r.int(0, 2);
      for (var i = 0; i < n; i++) {
        var a = i / n * Math.PI * 2 + r.range(-0.3, 0.3), d = R * r.range(0.35, 0.5);
        leafBlob(g, Math.cos(a) * d, Math.sin(a) * d, R * r.range(0.42, 0.55), col);
      }
      leafBlob(g, -R * 0.12, -R * 0.12, R * 0.45, shade(col, 10));
    },
    bush: function (g, s, r) {
      var R = s / 2, col = r.pick(['#4a9a3a', '#5aaa48', '#3f8a34', '#6a9a3a']);
      for (var i = 0; i < 4; i++) leafBlob(g, r.range(-R * 0.4, R * 0.4), r.range(-R * 0.4, R * 0.4), R * r.range(0.5, 0.65), col);
      if (r.chance(0.4)) { g.fillStyle = r.pick(['#ff6a8a', '#ffe060', '#ffffff']); for (var k = 0; k < 5; k++) { g.beginPath(); g.arc(r.range(-R * 0.6, R * 0.6), r.range(-R * 0.6, R * 0.6), R * 0.08, 0, 7); g.fill(); } }
    },
    scrub: function (g, s, r) {
      var R = s / 2;
      for (var i = 0; i < 5; i++) leafBlob(g, r.range(-R * 0.5, R * 0.5), r.range(-R * 0.5, R * 0.5), R * r.range(0.3, 0.45), r.pick(['#7a8a40', '#8a7a40', '#6a7a3a']));
    },
    pine: function (g, s, r, o) {
      var R = s / 2, col = o.snow ? '#2a5a3a' : r.pick(['#1f5a2a', '#24662f', '#1a4f28']);
      var layers = [[1, shade(col, -15)], [0.72, col], [0.45, shade(col, 22)], [0.2, shade(col, 40)]];
      layers.forEach(function (L, li) {
        var rr = R * L[0], pts = [], n = 9, rot = li * 0.3;
        for (var i = 0; i < n * 2; i++) { var a = rot + i / (n * 2) * Math.PI * 2, d = i % 2 ? rr * 0.68 : rr; pts.push(Math.cos(a) * d, Math.sin(a) * d); }
        var gr = g.createRadialGradient(-rr * 0.3, -rr * 0.3, 0, 0, 0, rr);
        gr.addColorStop(0, shade(L[1], 25)); gr.addColorStop(1, shade(L[1], -25));
        g.fillStyle = gr; poly(g, pts); g.fill();
        if (o.snow && li < 3) {
          g.fillStyle = 'rgba(245,250,255,0.85)';
          for (var k = 0; k < n; k += 2) { var a2 = rot + k / n * Math.PI * 2 + 3.6; g.beginPath(); g.arc(Math.cos(a2) * rr * 0.75, Math.sin(a2) * rr * 0.75, rr * 0.16, 0, 7); g.fill(); }
        }
      });
    },
    palm: function (g, s, r) {
      var R = s / 2, n = 7 + r.int(0, 2), off = r.range(0, 6);
      for (var i = 0; i < n; i++) {
        var a = off + i / n * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
        g.save(); g.rotate(a);
        var gr = g.createLinearGradient(0, 0, R, 0); gr.addColorStop(0, '#2f7a2a'); gr.addColorStop(1, '#5ab84a');
        g.fillStyle = gr;
        g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(R * 0.5, -R * 0.28, R, R * 0.05); g.quadraticCurveTo(R * 0.5, R * 0.18, 0, 0); g.fill();
        g.strokeStyle = 'rgba(20,60,20,0.6)'; g.lineWidth = R * 0.04;
        g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(R * 0.5, -R * 0.06, R, R * 0.05); g.stroke();
        g.restore();
        void c; void sn;
      }
      g.fillStyle = '#7a5a30'; g.beginPath(); g.arc(0, 0, R * 0.14, 0, 7); g.fill();
    },
    house: function (g, s, r) {
      var w = s, h = s * 0.72, roof = r.pick(['#b5523b', '#8a4a3a', '#5a6a8a', '#7a5a4a', '#a0603a', '#4a5a6a']);
      g.fillStyle = shade(roof, -45); g.fillRect(-w / 2 - 0.3, -h / 2 - 0.3, w + 0.6, h + 0.6);
      var g1 = g.createLinearGradient(0, -h / 2, 0, 0); g1.addColorStop(0, shade(roof, 25)); g1.addColorStop(1, shade(roof, 5));
      g.fillStyle = g1; g.fillRect(-w / 2, -h / 2, w, h / 2);
      var g2 = g.createLinearGradient(0, 0, 0, h / 2); g2.addColorStop(0, shade(roof, -25)); g2.addColorStop(1, shade(roof, -40));
      g.fillStyle = g2; g.fillRect(-w / 2, 0, w, h / 2);
      g.strokeStyle = rgba(shade(roof, -60), 0.35); g.lineWidth = 0.18;
      for (var x = -w / 2 + 1.2; x < w / 2; x += 1.2) { g.beginPath(); g.moveTo(x, -h / 2); g.lineTo(x, h / 2); g.stroke(); }
      g.fillStyle = shade(roof, 40); g.fillRect(-w / 2, -0.15, w, 0.3);
      g.fillStyle = '#7a6a60'; g.fillRect(w * 0.18, -h * 0.38, w * 0.1, h * 0.18);
    },
    building: function (g, s, r) {
      var w = s, h = s * r.range(0.55, 0.95), c = r.pick(['#9aa0aa', '#a8a49a', '#8a909a', '#b0b4ba', '#7a8088']);
      g.fillStyle = shade(c, -50); g.fillRect(-w / 2, -h / 2, w, h);
      var gr = g.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2); gr.addColorStop(0, shade(c, 18)); gr.addColorStop(1, shade(c, -18));
      g.fillStyle = gr; g.fillRect(-w / 2 + 0.6, -h / 2 + 0.6, w - 1.2, h - 1.2);
      g.strokeStyle = rgba(shade(c, 40), 0.8); g.lineWidth = 0.25; g.strokeRect(-w / 2 + 0.6, -h / 2 + 0.6, w - 1.2, h - 1.2);
      var n = r.int(2, 5);
      for (var i = 0; i < n; i++) {
        var uw = r.range(1.5, 3.2), uh = r.range(1.2, 2.6), ux = r.range(-w / 2 + 1.5, w / 2 - 1.5 - uw), uy = r.range(-h / 2 + 1.5, h / 2 - 1.5 - uh);
        g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(ux + 0.3, uy + 0.4, uw, uh);
        g.fillStyle = r.pick(['#d0d4d8', '#c0c4c8', '#e0e0e0']); g.fillRect(ux, uy, uw, uh);
        g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.arc(ux + uw / 2, uy + uh / 2, Math.min(uw, uh) * 0.3, 0, 7); g.fill();
      }
      if (r.chance(0.5)) { g.fillStyle = 'rgba(120,180,220,0.7)'; g.fillRect(-w * 0.2, -h * 0.08, w * 0.4, h * 0.16); }
    },
    rock: function (g, s, r) {
      var R = s / 2, pts = blobPoly(r, R, 8, 0.35);
      var gr = g.createRadialGradient(-R * 0.4, -R * 0.4, 0, 0, 0, R * 1.1);
      var c = r.pick(['#9a9a9a', '#8a8580', '#a09890', '#7a7a80']);
      gr.addColorStop(0, shade(c, 40)); gr.addColorStop(0.6, c); gr.addColorStop(1, shade(c, -45));
      g.fillStyle = gr; poly(g, pts); g.fill();
      g.strokeStyle = rgba(shade(c, -60), 0.5); g.lineWidth = R * 0.06;
      g.beginPath(); g.moveTo(-R * 0.3, -R * 0.1); g.lineTo(R * 0.1, R * 0.2); g.lineTo(R * 0.4, R * 0.1); g.stroke();
    },
    cactus: function (g, s, r) {
      var R = s / 2, col = '#4a8a3a';
      function arm(x1, y1, x2, y2, w) {
        g.strokeStyle = shade(col, -30); g.lineWidth = w + 0.3; g.lineCap = 'round';
        g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
        g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
        g.strokeStyle = shade(col, 35); g.lineWidth = w * 0.3; g.beginPath(); g.moveTo(x1 - w * 0.15, y1 - w * 0.15); g.lineTo(x2 - w * 0.15, y2 - w * 0.15); g.stroke();
      }
      arm(-R * 0.7, 0, R * 0.7, 0, R * 0.32);
      arm(-R * 0.5, 0, -R * 0.5, -R * 0.6, R * 0.24);
      arm(R * 0.4, 0, R * 0.4, R * 0.55, R * 0.24);
      leafBlob(g, 0, 0, R * 0.36, col);
    },
    tyres: function (g, s, r) {
      var n = r.int(3, 5), rr = s / (n * 2) * 1.0, col = r.pick(['#e8443a', '#f0f0f0', '#3f8de0', '#f2c94c']);
      for (var i = 0; i < n; i++) {
        var x = -s / 2 + rr + i * rr * 2;
        g.fillStyle = '#1b1b1e'; g.beginPath(); g.arc(x, 0, rr, 0, 7); g.fill();
        g.strokeStyle = col; g.lineWidth = rr * 0.35; g.beginPath(); g.arc(x, 0, rr * 0.62, 0, 7); g.stroke();
        g.fillStyle = '#0a0a0a'; g.beginPath(); g.arc(x, 0, rr * 0.35, 0, 7); g.fill();
      }
    },
    umbrella: function (g, s, r) {
      var R = s / 2 * 0.75, c = r.pick(['#e8443a', '#3f8de0', '#f2c94c', '#3fbf6a']);
      g.fillStyle = r.pick(['#ffffff', '#f2c94c', '#ff8aa0']); g.fillRect(R * 0.4, R * 0.1, R * 0.9, R * 1.6);
      for (var i = 0; i < 8; i++) {
        g.fillStyle = i % 2 ? '#ffffff' : c;
        g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, i / 8 * Math.PI * 2, (i + 1) / 8 * Math.PI * 2); g.closePath(); g.fill();
      }
      var gr = g.createRadialGradient(-R * 0.3, -R * 0.3, 0, 0, 0, R); gr.addColorStop(0, 'rgba(255,255,255,0.3)'); gr.addColorStop(1, 'rgba(0,0,0,0.25)');
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill();
    },
    snowman: function (g, s) {
      var R = s / 2;
      leafBlob(g, 0, R * 0.2, R * 0.6, '#f4f8ff');
      leafBlob(g, 0, -R * 0.45, R * 0.38, '#ffffff');
      g.fillStyle = '#ff8a20'; poly(g, [0, -R * 0.45, R * 0.4, -R * 0.4, 0, -R * 0.35]); g.fill();
    },
    tent: function (g, s, r) {
      var w = s, h = s * 0.7, c = r.pick(['#d9a066', '#4a8ad9', '#d94a4a', '#5ab05a', '#e0e0e0']);
      g.fillStyle = shade(c, 20); g.fillRect(-w / 2, -h / 2, w, h / 2);
      g.fillStyle = shade(c, -30); g.fillRect(-w / 2, 0, w, h / 2);
      g.strokeStyle = shade(c, -60); g.lineWidth = 0.2; g.strokeRect(-w / 2, -h / 2, w, h);
    },
    hay: function (g, s) {
      var R = s / 2;
      leafBlob(g, 0, 0, R, '#d8b860');
      g.strokeStyle = 'rgba(120,90,30,0.5)'; g.lineWidth = R * 0.07;
      g.beginPath(); for (var a = 0; a < 14; a += 0.3) { var rr = R * a / 14; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } g.stroke();
    },
    flowers: function (g, s, r) {
      var R = s / 2;
      g.fillStyle = '#5a3a24'; g.beginPath(); g.ellipse(0, 0, R, R * 0.6, 0, 0, 7); g.fill();
      var cols = [r.pick(['#ff4f7a', '#ffd84f', '#ffffff', '#b04fe0']), r.pick(['#ff8a2a', '#ff4fd8', '#4fa0ff'])];
      for (var i = 0; i < 40; i++) {
        var a = r.range(0, 7), d = Math.sqrt(r.next()) * 0.9;
        g.fillStyle = i % 5 ? cols[i % 2] : '#3f8a34';
        g.beginPath(); g.arc(Math.cos(a) * R * d, Math.sin(a) * R * 0.6 * d, R * 0.09, 0, 7); g.fill();
      }
    },
    water: function (g, s, r) {
      var R = s / 2, pts = blobPoly(r, R, 14, 0.25);
      g.save(); g.scale(1, 0.7);
      g.fillStyle = '#d8c890'; poly(g, pts); g.fill();
      g.scale(0.88, 0.88);
      var gr = g.createRadialGradient(-R * 0.3, -R * 0.3, 0, 0, 0, R); gr.addColorStop(0, '#5aa0e0'); gr.addColorStop(1, '#2a5a9a');
      g.fillStyle = gr; poly(g, pts); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = R * 0.04;
      for (var i = 0; i < 4; i++) { g.beginPath(); g.arc(r.range(-R * 0.4, R * 0.4), r.range(-R * 0.4, R * 0.4), R * r.range(0.1, 0.2), 3.6, 5.6); g.stroke(); }
      g.restore();
    },
    skull: function (g, s) {
      var R = s / 2;
      g.fillStyle = '#efe8d8'; g.beginPath(); g.ellipse(0, 0, R * 0.6, R * 0.45, 0, 0, 7); g.fill();
      g.strokeStyle = '#efe8d8'; g.lineWidth = R * 0.18; g.beginPath(); g.moveTo(-R * 0.4, -R * 0.2); g.quadraticCurveTo(-R, -R * 0.6, -R * 0.9, -R); g.moveTo(R * 0.4, -R * 0.2); g.quadraticCurveTo(R, -R * 0.6, R * 0.9, -R); g.stroke();
      g.fillStyle = '#3a2a20'; g.beginPath(); g.arc(-R * 0.22, 0, R * 0.1, 0, 7); g.arc(R * 0.22, 0, R * 0.1, 0, 7); g.fill();
    },
    flag: function (g, s, r) {
      var R = s / 2, c = r.pick(['#e8443a', '#f2c94c', '#3f8de0', '#3fbf6a']);
      g.fillStyle = c; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(R * 0.5, -R * 0.3, R, 0); g.lineTo(R, R * 0.6); g.quadraticCurveTo(R * 0.5, R * 0.3, 0, R * 0.6); g.fill();
      g.fillStyle = '#d0d0d0'; g.beginPath(); g.arc(0, 0, R * 0.12, 0, 7); g.fill();
    },
    lamp: function (g, s) {
      var R = s / 2;
      g.strokeStyle = '#8a8a90'; g.lineWidth = R * 0.18; g.beginPath(); g.moveTo(0, 0); g.lineTo(R * 0.9, 0); g.stroke();
      g.fillStyle = '#5a5a60'; g.beginPath(); g.arc(0, 0, R * 0.22, 0, 7); g.fill();
      g.fillStyle = '#fff4c0'; g.beginPath(); g.arc(R * 0.9, 0, R * 0.2, 0, 7); g.fill();
    },
    pylon: function (g, s, r) {
      var R = s / 2, c = r.pick(['#ff4fd8', '#4ff0ff']);
      g.shadowColor = c; g.shadowBlur = 12;
      g.fillStyle = c; g.beginPath(); g.arc(0, 0, R * 0.45, 0, 7); g.fill();
      g.shadowBlur = 0;
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(0, 0, R * 0.2, 0, 7); g.fill();
    },
    tower: function (g, s, r) {
      var w = s * 0.7, h = s * r.range(0.6, 1);
      g.fillStyle = '#140c28'; g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#21163e'; g.fillRect(-w / 2 + 0.8, -h / 2 + 0.8, w - 1.6, h - 1.6);
      for (var y = -h / 2 + 2; y < h / 2 - 1.5; y += 1.6) for (var x = -w / 2 + 2; x < w / 2 - 1.5; x += 1.6) if (r.chance(0.35)) { g.fillStyle = r.chance(0.5) ? 'rgba(79,240,255,0.8)' : 'rgba(255,79,216,0.8)'; g.fillRect(x, y, 0.7, 0.5); }
      g.shadowColor = r.chance(0.5) ? '#4ff0ff' : '#ff4fd8'; g.shadowBlur = 10;
      g.strokeStyle = g.shadowColor; g.lineWidth = 0.45; g.strokeRect(-w / 2 + 0.3, -h / 2 + 0.3, w - 0.6, h - 0.6);
      g.shadowBlur = 0;
    },
    grid: function (g, s) {
      g.shadowColor = '#4ff0ff'; g.shadowBlur = 8;
      g.strokeStyle = 'rgba(79,240,255,0.55)'; g.lineWidth = 0.35;
      g.strokeRect(-s / 2, -s / 2, s, s);
      g.beginPath(); g.moveTo(0, -s / 2); g.lineTo(0, s / 2); g.moveTo(-s / 2, 0); g.lineTo(s / 2, 0); g.stroke();
      g.shadowBlur = 0;
    },
    asteroid: function (g, s, r) {
      var R = s / 2, pts = blobPoly(r, R, 9, 0.4);
      var c = r.pick(['#6a6058', '#5a5048', '#7a7068', '#585460']);
      var gr = g.createRadialGradient(-R * 0.4, -R * 0.4, 0, 0, 0, R * 1.1); gr.addColorStop(0, shade(c, 45)); gr.addColorStop(1, shade(c, -40));
      g.fillStyle = gr; poly(g, pts); g.fill();
      for (var i = 0; i < 3; i++) {
        var cx = r.range(-R * 0.4, R * 0.4), cy = r.range(-R * 0.4, R * 0.4), cr = R * r.range(0.12, 0.25);
        g.fillStyle = rgba(shade(c, -45), 0.7); g.beginPath(); g.arc(cx, cy, cr, 0, 7); g.fill();
        g.strokeStyle = rgba(shade(c, 50), 0.5); g.lineWidth = cr * 0.25; g.beginPath(); g.arc(cx, cy, cr, 0.2, 2.2); g.stroke();
      }
    },
    planet: function (g, s, r) {
      var R = s / 2 * 0.6, c = r.pick(['#c46f3f', '#6f8fc4', '#c4b06f', '#8f6fc4', '#5ab0a0']);
      var gr = g.createRadialGradient(-R * 0.4, -R * 0.4, R * 0.1, 0, 0, R);
      gr.addColorStop(0, shade(c, 50)); gr.addColorStop(0.7, c); gr.addColorStop(1, shade(c, -70));
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill();
      g.strokeStyle = rgba(shade(c, 30), 0.35); g.lineWidth = R * 0.08;
      for (var i = -2; i <= 2; i++) { g.beginPath(); g.ellipse(0, i * R * 0.3, R * Math.sqrt(1 - (i * 0.3) * (i * 0.3)), R * 0.06, 0, 0, 7); g.stroke(); }
      if (r.chance(0.6)) { g.strokeStyle = 'rgba(232,216,168,0.75)'; g.lineWidth = R * 0.12; g.beginPath(); g.ellipse(0, 0, R * 1.6, R * 0.38, -0.35, 0, 7); g.stroke(); }
    },
    station: function (g, s) {
      var R = s / 2 * 0.8;
      g.strokeStyle = '#8a90a0'; g.lineWidth = R * 0.18; g.beginPath(); g.arc(0, 0, R * 0.8, 0, 7); g.stroke();
      g.strokeStyle = '#c0c8d8'; g.lineWidth = R * 0.06; g.beginPath(); g.arc(0, 0, R * 0.8, 0, 7); g.stroke();
      g.strokeStyle = '#6a7080'; g.lineWidth = R * 0.08;
      for (var i = 0; i < 4; i++) { var a = i * Math.PI / 2 + 0.4; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * R * 0.8, Math.sin(a) * R * 0.8); g.stroke(); }
      g.fillStyle = '#2a4a9a'; g.fillRect(-R * 1.25, -R * 0.12, R * 0.4, R * 0.24); g.fillRect(R * 0.85, -R * 0.12, R * 0.4, R * 0.24);
      leafBlob(g, 0, 0, R * 0.25, '#b0b8c8');
      g.fillStyle = '#ffe680'; for (i = 0; i < 8; i++) { var b = i / 8 * Math.PI * 2; g.beginPath(); g.arc(Math.cos(b) * R * 0.8, Math.sin(b) * R * 0.8, R * 0.04, 0, 7); g.fill(); }
    }
  };
  // Height of a prop in world units (drives the shadow offset).
  var PROP_H = { medcar: 1.5, fueltanks: 2, marshal: 1.5, tree: 3, bush: 0.8, scrub: 0.5, pine: 4, palm: 4, house: 2.6, building: 6, rock: 0.8, cactus: 1.8, tyres: 0.5, umbrella: 1.6,
    snowman: 1, tent: 1, hay: 0.7, flowers: 0, water: 0, skull: 0, flag: 2.5, lamp: 4, pylon: 2.5, tower: 9, grid: 0, asteroid: 0, planet: 0, station: 0 };
  var PROP_FOOT = { house: 0.62, building: 0.62, tent: 0.6, tyres: 0.55, umbrella: 0.75, palm: 0.85, water: 0.75, lamp: 0.5 }; // footprint radius / (s/2)
  var PS = 8; // prop sprite resolution, px per world unit
  // HD props painted with their own shadow, and those that must stay upright (side-lit / side views).
  var HD_BAKED_SHADOW = { house: 1, house2: 1, tent: 1, marshal: 1, satellite: 1, medcar: 1, fueltanks: 1, snowman: 1 };
  var HD_UPRIGHT = { palm: 1, cactus: 1, snowman: 1, tent: 1, hay: 1, flowers: 1, water: 1, tyres: 1, marshal: 1, fueltanks: 1, medcar: 1, rock: 1, satellite: 1 };
  var propCache = {};

  // Sprite + shadow for one prop variant, drawn at reference size `ref`.
  function propSprite(type, variant, ref, opt) {
    var key = type + '|' + variant + '|' + ref + '|' + (opt.snow ? 1 : 0) + (opt.dark ? 1 : 0);
    if (propCache[key]) return propCache[key];
    var img = hd.props[type + (variant % 2 ? '2' : '')] || hd.props[type];
    var sz = Math.ceil(ref * PS * 1.25) + 4, cv, g;
    cv = makeCanvas(sz, sz); g = cv.getContext('2d');
    g.translate(sz / 2, sz / 2); g.scale(PS, PS);
    if (img) {
      var k = ref / Math.max(img.width, img.height);
      g.drawImage(img, -img.width * k / 2, -img.height * k / 2, img.width * k, img.height * k);
    } else {
      var painter = PAINT[type];
      if (painter) painter(g, ref, U.rng(U.hashStr(type) + variant * 977), opt);
    }
    if (opt.dark) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = 'rgba(6,10,30,0.45)'; g.fillRect(0, 0, sz, sz);
      g.globalCompositeOperation = 'source-over';
    }
    var sh = (PROP_H[type] || 0) > 0 && !(img && HD_BAKED_SHADOW[type]) ? shadowOf(cv, 'prop' + key) : null;
    propCache[key] = { img: cv, shadow: sh, ref: ref, hd: !!img };
    return propCache[key];
  }

  // ---------------- the track world ----------------
  function hash2(ix, iy, seed) {
    var h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + seed) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function vnoise(x, y, seed) {
    var ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    var a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed), c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }
  function smooth01(v) { v = Math.max(0, Math.min(1, v)); return v * v * (3 - 2 * v); }

  var BRANDS = [['TURBO', '#e8443a', '#ffffff'], ['NITRO', '#14141f', '#f2c94c'], ['APEX', '#3f8de0', '#ffffff'], ['RCM', '#f2c94c', '#14141f'],
    ['GRIP', '#3fbf6a', '#ffffff'], ['VOLT', '#b04fe0', '#ffffff'], ['PIXEL', '#ffffff', '#e8443a'], ['FUEL+', '#ff8c2a', '#14141f']];

  function buildWorld(track, cls, opts) {
    opts = opts || {};
    var th = THEMES[track.theme] || THEMES.suburb;
    var N = track.n, tw = track.width, hw = tw / 2;
    var X = track.x, Y = track.y, HX = track.hx, HY = track.hy, C = track.curv;
    var W = Math.ceil(track.w), H = Math.ceil(track.h);
    var r = U.rng(track.seed * 7 + 13);
    var rules = cls.rules || {};
    var hasPits = !!rules.pits;
    var gravelRoad = !!track.gravel;
    var dark = !!th.dark;
    var popt = { snow: track.theme === 'snow', dark: dark };
    var lights = [];   // night light pools {x, y, r}

    function idx(i) { return ((i % N) + N) % N; }
    // Point at fractional sample f, lateral offset off (positive = right of the driving direction).
    function P(f, off) {
      var i0 = Math.floor(f), u = f - i0, a = idx(i0), b = idx(i0 + 1);
      var x = X[a] + (X[b] - X[a]) * u, y = Y[a] + (Y[b] - Y[a]) * u;
      var hx = HX[a] + (HX[b] - HX[a]) * u, hy = HY[a] + (HY[b] - HY[a]) * u;
      var l = Math.sqrt(hx * hx + hy * hy) || 1;
      return [x - hy / l * off, y + hx / l * off];
    }
    function inRange(k, a, b) { return idx(k - a) <= b - a; }
    function nearTrack(x, y, rad, a, b) {
      var r2 = rad * rad;
      for (var k = 0; k < N; k += 2) {
        if (a != null && inRange(k, a, b)) continue;
        var dx = X[k] - x, dy = Y[k] - y;
        if (dx * dx + dy * dy < r2) return true;
      }
      return false;
    }

    var cx = 0, cy = 0, k, i;
    for (k = 0; k < N; k++) { cx += X[k]; cy += Y[k]; }
    cx /= N; cy /= N;
    var inside = ((cx - X[0]) * -HY[0] + (cy - Y[0]) * HX[0]) > 0 ? 1 : -1;

    // Occupancy grid (4 unit cells) so nothing is placed on the road or on other features.
    var CELL = 4, GW = Math.ceil(W / CELL) + 1, GH = Math.ceil(H / CELL) + 1, occ = new Uint8Array(GW * GH);
    function mark(x, y, rad) {
      var x0 = Math.max(0, Math.floor((x - rad) / CELL)), x1 = Math.min(GW - 1, Math.floor((x + rad) / CELL));
      var y0 = Math.max(0, Math.floor((y - rad) / CELL)), y1 = Math.min(GH - 1, Math.floor((y + rad) / CELL));
      for (var yy = y0; yy <= y1; yy++) for (var xx = x0; xx <= x1; xx++) {
        var ddx = (xx + 0.5) * CELL - x, ddy = (yy + 0.5) * CELL - y;
        if (ddx * ddx + ddy * ddy <= (rad + CELL * 0.7) * (rad + CELL * 0.7)) occ[yy * GW + xx] = 1;
      }
    }
    function free(x, y, rad) {
      if (x - rad < 2 || y - rad < 2 || x + rad > W - 2 || y + rad > H - 2) return false;
      var x0 = Math.floor((x - rad) / CELL), x1 = Math.floor((x + rad) / CELL);
      var y0 = Math.floor((y - rad) / CELL), y1 = Math.floor((y + rad) / CELL);
      for (var yy = y0; yy <= y1; yy++) for (var xx = x0; xx <= x1; xx++) {
        var ddx = (xx + 0.5) * CELL - x, ddy = (yy + 0.5) * CELL - y;
        if (ddx * ddx + ddy * ddy <= (rad + CELL * 0.7) * (rad + CELL * 0.7) && occ[yy * GW + xx]) return false;
      }
      return true;
    }
    for (k = 0; k < N; k++) mark(X[k], Y[k], hw + 5);

    // Paths reused for every tile.
    function linePath(from, to, offFn, closed) {
      var p = new Path2D(), first = true;
      for (var q = from; q <= to; q++) {
        var pt = P(q, offFn(q));
        if (first) { p.moveTo(pt[0], pt[1]); first = false; } else p.lineTo(pt[0], pt[1]);
      }
      if (closed) p.closePath();
      return p;
    }
    function bandPath(from, to, off1, off2, step) {
      var p = new Path2D(), q, pt;
      step = step || 1;
      for (q = from; q <= to; q += step) { pt = P(q, off1(q)); if (q === from) p.moveTo(pt[0], pt[1]); else p.lineTo(pt[0], pt[1]); }
      pt = P(to, off1(to)); p.lineTo(pt[0], pt[1]);
      for (q = to; q >= from; q -= step) { pt = P(q, off2(q)); p.lineTo(pt[0], pt[1]); }
      pt = P(from, off2(from)); p.lineTo(pt[0], pt[1]);
      p.closePath();
      return p;
    }
    function cst(v) { return function () { return v; }; }
    var center = linePath(0, N - 1, cst(0), true);
    var edgeR = linePath(0, N, cst(hw - 1.1), false), edgeL = linePath(0, N, cst(-(hw - 1.1)), false);
    var rutA = gravelRoad ? linePath(0, N, cst(-tw * 0.12), true) : null, rutB = gravelRoad ? linePath(0, N, cst(tw * 0.12), true) : null;

    // ---- corners: kerbs and run-off ----
    var TH = 0.0085, runs = [];
    var s0 = 0;
    while (s0 < N && Math.abs(C[s0]) >= TH) s0++;
    var inRun = false, rs = 0, peak = 0, sgn = 0;
    for (var q = 0; q <= N; q++) {
      i = idx(s0 + q);
      var av = Math.abs(C[i]), on = q < N && av >= TH && (!inRun || (C[i] > 0 ? 1 : -1) === sgn);
      if (inRun && !on) {
        runs.push({ s: rs, e: s0 + q, sgn: sgn, peak: peak });
        inRun = false;
      }
      if (on && !inRun) { inRun = true; rs = s0 + q; peak = 0; sgn = C[i] > 0 ? 1 : -1; }
      if (on) peak = Math.max(peak, av);
    }
    var pitA = track.pitIn - N, pitB = track.pitOut;
    var kerbA = new Path2D(), kerbBase = new Path2D(), kerbLine = new Path2D();
    function addKerb(a, b, side, exit) {
      if (b - a < 3) return;
      var o1 = side * (hw - 0.9), o2 = side * (hw + (exit ? 2.5 : 1.5));
      kerbBase.addPath(bandPath(a, b, cst(o1), cst(o2)));
      var lp = linePath(a, b, cst(o2), false);
      kerbLine.addPath(lp);
      for (var q2 = a; q2 < b; q2++) {
        if (idx(q2) % 2) continue;
        var p1 = P(q2, o1), p2 = P(q2 + 1, o1), p3 = P(q2 + 1, o2), p4 = P(q2, o2);
        kerbA.moveTo(p1[0], p1[1]); kerbA.lineTo(p2[0], p2[1]); kerbA.lineTo(p3[0], p3[1]); kerbA.lineTo(p4[0], p4[1]); kerbA.closePath();
      }
    }
    var traps = [];
    runs.forEach(function (run) {
      var len = run.e - run.s;
      if (len < 4) return;
      var ins = run.sgn > 0 ? 1 : -1;
      addKerb(run.s + Math.round(len * 0.2), run.e - Math.round(len * 0.2), ins);
      addKerb(run.e - Math.round(len * 0.35), run.e + 5, -ins, true);
      if (run.peak > 0.013) addKerb(run.s - 3, run.s + Math.round(len * 0.25), -ins);
      // Run-off area outside the faster corners.
      if (th.runoff === 'none' || run.peak < 0.0095 || len < 5) return;
      var side = -ins, a = run.s - 4, b = run.e + 12;
      if (hasPits && side === inside && (inRange(a, pitA - 8, pitB + 8) || inRange(b, pitA - 8, pitB + 8))) return;
      var wmax = Math.max(9, Math.min(22, 8 + run.peak * 700)), base = hw + 2.2;
      function wAt(qq) { var tt = (qq - a) / (b - a); return wmax * Math.pow(Math.max(0, Math.sin(Math.PI * tt)), 0.55); }
      var scale = 1;
      for (var tries = 0; tries < 3; tries++) {
        var ok = true;
        for (var q3 = a; q3 <= b && ok; q3 += 2) {
          var pt = P(q3, side * (base + wAt(q3) * scale + 2));
          if (nearTrack(pt[0], pt[1], hw + 2, q3 - 40, q3 + 40)) ok = false;
        }
        if (ok) break;
        scale *= 0.55;
      }
      if (scale < 0.25) return;
      var wf = function (qq) { return side * (base + Math.max(0.6, wAt(qq) * scale)); };
      var tp = { band: bandPath(a, b, cst(side * (base - 0.6)), wf), edge: linePath(a, b, wf, false), tyres: [] };
      for (var q4 = a + 2; q4 <= b - 2; q4 += 1.1) {
        if (wAt(q4) * scale < 3) continue;
        var tpt = P(q4, wf(q4) + side * 1);
        tp.tyres.push(tpt[0], tpt[1]);
      }
      for (q4 = a; q4 <= b; q4 += 2) { var mp = P(q4, side * (base + wAt(q4) * scale / 2)); mark(mp[0], mp[1], wAt(q4) * scale / 2 + 3); }
      traps.push(tp);
    });

    // ---- pit lane and pit building ----
    var pit = null;
    if (hasPits) {
      var laneW = tw * 0.38, RL = 12;
      var ramp = function (qq) { return smooth01((qq - pitA) / RL) * smooth01((pitB - qq) / RL); };
      var outer = function (qq) { return inside * (hw + laneW * ramp(qq)); };
      pit = {
        lane: bandPath(pitA, pitB, cst(inside * (hw - 0.5)), outer),
        line: linePath(pitA + 3, pitB - 3, function (qq) { return inside * (hw + laneW * ramp(qq) - 0.7); }, false),
        wall: bandPath(pitA + RL, pitB - RL, cst(inside * (hw - 0.2)), cst(inside * (hw + 0.9))),
        wallTop: linePath(pitA + RL, pitB - RL, cst(inside * (hw + 0.35)), false),
        speed: null, boxes: [], building: null, garages: []
      };
      var sl = new Path2D();
      [pitA + RL + 1, pitB - RL - 1].forEach(function (qq) {
        var p1 = P(qq, inside * (hw + 1)), p2 = P(qq, inside * (hw + laneW - 0.7));
        sl.moveTo(p1[0], p1[1]); sl.lineTo(p2[0], p2[1]);
      });
      pit.speed = sl;
      for (var bq = pitA + RL + 4, bn = 0; bq + 4 < pitB - RL - 2; bq += 6, bn++) {
        pit.boxes.push({ path: bandPath(bq, bq + 4, cst(inside * (hw + laneW * 0.52)), cst(inside * (hw + laneW - 1.0))), col: D_COLORS[bn % D_COLORS.length] });
      }
      var ba = pitA + RL + 2, bb = pitB - RL - 2, bo = hw + laneW + 1.4, depth = 13;
      for (var tries2 = 0; tries2 < 3; tries2++) {
        var ok2 = true;
        for (var q5 = ba; q5 <= bb && ok2; q5 += 2) { var bp = P(q5, inside * (bo + depth + 1)); if (nearTrack(bp[0], bp[1], hw + 2, pitA - 30, pitB + 30)) ok2 = false; }
        if (ok2) break;
        depth *= 0.6;
      }
      if (depth >= 6) {
        pit.building = { body: bandPath(ba, bb, cst(inside * bo), cst(inside * (bo + depth))), shadow: null, depth: depth, segs: [] };
        var segLen = depth * 3.2 / track.spacing, nSeg = Math.max(1, Math.round((bb - ba) / segLen));
        segLen = (bb - ba) / nSeg;
        for (var sgi = 0; sgi < nSeg; sgi++) {
          var sq = ba + (sgi + 0.5) * segLen, spt = P(sq, inside * (bo + depth / 2));
          pit.building.segs.push({ x: spt[0], y: spt[1], a: Math.atan2(HY[idx(Math.round(sq))], HX[idx(Math.round(sq))]) + (inside > 0 ? Math.PI : 0), len: segLen * track.spacing, dep: depth });
        }
        var sp = new Path2D();
        sp.addPath(bandPath(ba, bb, cst(inside * bo), cst(inside * (bo + depth))), typeof DOMMatrix !== 'undefined' ? new DOMMatrix([1, 0, 0, 1, SUN.x * 2.5, SUN.y * 2.5]) : undefined);
        pit.building.shadow = sp;
        pit.building.roofLines = new Path2D();
        for (var q6 = ba + 3; q6 < bb; q6 += 3) { var r1 = P(q6, inside * (bo + 0.8)), r2 = P(q6, inside * (bo + depth - 0.8)); pit.building.roofLines.moveTo(r1[0], r1[1]); pit.building.roofLines.lineTo(r2[0], r2[1]); }
        for (var gq = ba + 1, gn = 0; gq + 2 < bb; gq += 3, gn++) pit.garages.push({ path: bandPath(gq + 0.3, gq + 2.4, cst(inside * (bo - 0.2)), cst(inside * (bo + 1.2))), col: D_COLORS[Math.floor(gn / 2) % D_COLORS.length] });
        for (q6 = ba; q6 <= bb; q6 += 2) { var mp2 = P(q6, inside * (bo + depth / 2)); mark(mp2[0], mp2[1], depth / 2 + 3); }
        if (dark || opts.night) for (q6 = ba + 6; q6 < bb; q6 += 14) { var lp2 = P(q6, inside * (hw + laneW * 0.5)); lights.push({ x: lp2[0], y: lp2[1], r: 18 }); }
      }
      for (q6 = pitA; q6 <= pitB; q6 += 2) { var mp3 = P(q6, inside * (hw + laneW / 2)); mark(mp3[0], mp3[1], laneW / 2 + 3); }
    }

    // ---- grandstands along the main straight ----
    var sA = 0, sB = 0;
    while (sA > -110 && Math.abs(C[idx(sA - 1)]) < 0.005) sA--;
    while (sB < 110 && Math.abs(C[idx(sB + 1)]) < 0.005) sB++;
    var stands = [];
    function addStands(side, off) {
      for (var a2 = sA + 4; a2 + 12 <= sB - 3; a2 += 16) {
        var b2 = a2 + 14, depth2 = 12;
        var okS = true;
        for (var q7 = a2; q7 <= b2 && okS; q7 += 2) {
          var o = P(q7, side * (off + depth2 + 1)), m = P(q7, side * (off + depth2 / 2));
          if (nearTrack(o[0], o[1], hw + 2, sA - 30, sB + 30) || !free(m[0], m[1], 2)) okS = false;
        }
        if (!okS) continue;
        var st = { body: bandPath(a2, b2, cst(side * off), cst(side * (off + depth2))), roof: bandPath(a2, b2, cst(side * (off + depth2 * 0.62)), cst(side * (off + depth2))), rows: new Path2D(), crowd: [] };
        var shp = new Path2D();
        shp.addPath(st.body, typeof DOMMatrix !== 'undefined' ? new DOMMatrix([1, 0, 0, 1, SUN.x * 3, SUN.y * 3]) : undefined);
        st.shadow = shp;
        var ci2;
        for (ci2 = 0; ci2 < 6; ci2++) st.crowd.push([]);
        for (var row = 0; row < 6; row++) {
          var ro = off + 1.2 + row * 1.25;
          var l1 = P(a2, side * ro), l2 = P(b2, side * ro);
          st.rows.moveTo(l1[0], l1[1]); st.rows.lineTo(l2[0], l2[1]);
          for (var u = a2 + 0.3; u < b2; u += 0.42) {
            if (r.next() > 0.82) continue;
            var cp = P(u, side * (ro + 0.55 + r.range(-0.15, 0.15)));
            st.crowd[r.int(0, 5)].push(cp[0], cp[1]);
          }
        }
        var smid = (a2 + b2) / 2, sc0 = P(smid, side * (off + depth2 / 2));
        st.geo = { x: sc0[0], y: sc0[1], a: Math.atan2(HY[idx(Math.round(smid))], HX[idx(Math.round(smid))]) + (side > 0 ? Math.PI : 0), len: (b2 - a2) * track.spacing, dep: depth2 };
        stands.push(st);
        for (q7 = a2; q7 <= b2; q7 += 2) { var mp4 = P(q7, side * (off + depth2 / 2)); mark(mp4[0], mp4[1], depth2 / 2 + 2); }
        if (dark || opts.night) { var lp3 = P((a2 + b2) / 2, side * (hw + 2)); lights.push({ x: lp3[0], y: lp3[1], r: 26 }); }
      }
    }
    addStands(-inside, hw + 7);
    if (!hasPits) addStands(inside, hw + 7);

    // ---- start/finish gantry, grid boxes ----
    var gantry = { x: X[0], y: Y[0], a: Math.atan2(HY[0], HX[0]), half: hw + 5 };
    var gp1 = P(0, gantry.half), gp2 = P(0, -gantry.half);
    mark(gp1[0], gp1[1], 3); mark(gp2[0], gp2[1], 3);
    var start = new Path2D(), startW = new Path2D();
    var sq = tw / 14;
    for (var aa = 0; aa < 14; aa++) {
      for (var bb2 = 0; bb2 < 2; bb2++) {
        var o1 = -hw + aa * sq, o2 = o1 + sq, f1 = bb2 * sq / track.spacing, f2 = (bb2 + 1) * sq / track.spacing;
        var c1 = P(f1, o1), c2 = P(f1, o2), c3 = P(f2, o2), c4 = P(f2, o1);
        var pth = (aa + bb2) % 2 ? start : startW;
        pth.moveTo(c1[0], c1[1]); pth.lineTo(c2[0], c2[1]); pth.lineTo(c3[0], c3[1]); pth.lineTo(c4[0], c4[1]); pth.closePath();
      }
    }
    var gridBoxes = new Path2D();
    var GAP = (RCM.Sim && RCM.Sim.CAR_GAP) || 13;
    for (var gs = 0; gs < 12; gs++) {
      var gd = (8 + gs * GAP * 1.15) / track.spacing;
      var lat = (gs % 2 ? 0.45 : -0.45) * tw * 0.35, bw = tw * 0.17;
      var fpt = -gd + 3.5 / track.spacing;
      var e1 = P(fpt, lat - bw), e2 = P(fpt, lat + bw), e3 = P(fpt - 3, lat + bw), e4 = P(fpt - 3, lat - bw);
      gridBoxes.moveTo(e4[0], e4[1]); gridBoxes.lineTo(e1[0], e1[1]); gridBoxes.lineTo(e2[0], e2[1]); gridBoxes.lineTo(e3[0], e3[1]);
    }

    // ---- sponsor boards along the other straights ----
    var banners = [];
    var sr = 0;
    for (q = 0; q <= N; q++) {
      var straight = q < N && Math.abs(C[q]) < 0.003;
      if (straight) { sr++; continue; }
      if (sr >= 18) {
        var a3 = q - sr, b3 = q - 1, sideB = r.chance(0.5) ? 1 : -1;
        for (var q8 = a3 + 4; q8 + 6 <= b3 - 2; q8 += 20) {
          if (inRange(q8, sA - 4, sB + 4) || (hasPits && inRange(q8, pitA - 6, pitB + 6))) continue;
          var o3 = sideB * (hw + 4.2), o4 = sideB * (hw + 6.2);
          var mpB = P(q8 + 3, sideB * (hw + 5.2));
          if (nearTrack(mpB[0], mpB[1], hw + 3, q8 - 20, q8 + 26)) { sideB = -sideB; continue; }
          var brand = r.pick(BRANDS);
          var ang = Math.atan2(HY[idx(q8 + 3)], HX[idx(q8 + 3)]);
          var bnr = { body: bandPath(q8, q8 + 6, cst(o3), cst(o4)), x: mpB[0], y: mpB[1], a: ang, len: 12, b: brand };
          var shb = new Path2D();
          shb.addPath(bnr.body, typeof DOMMatrix !== 'undefined' ? new DOMMatrix([1, 0, 0, 1, SUN.x * 1.2, SUN.y * 1.2]) : undefined);
          bnr.shadow = shb;
          banners.push(bnr);
          for (var q9 = q8; q9 <= q8 + 6; q9 += 2) { var mp5 = P(q9, sideB * (hw + 5.2)); mark(mp5[0], mp5[1], 2.5); }
          sideB = -sideB;
        }
      }
      sr = 0;
    }

    // ---- track lamps (night) ----
    var lamps = [];
    if (dark || opts.night) {
      for (q = 10; q < N; q += 34) {
        var sideL = (q / 34) % 2 ? 1 : -1, lp = P(q, sideL * (hw + 5));
        if (nearTrack(lp[0], lp[1], hw + 3, q - 20, q + 20)) { sideL = -sideL; lp = P(q, sideL * (hw + 5)); if (nearTrack(lp[0], lp[1], hw + 3, q - 20, q + 20)) continue; }
        lamps.push({ t: 'lamp', v: 0, x: lp[0], y: lp[1], s: 5, rot: Math.atan2(HY[q], HX[q]) + (sideL > 0 ? -Math.PI / 2 : Math.PI / 2) });
        mark(lp[0], lp[1], 2);
        var lc = P(q, sideL * (hw * 0.4));
        lights.push({ x: lc[0], y: lc[1], r: 20 });
      }
    }

    // ---- track features: shortcut, jumps, tunnels ----
    var FT = track.features || { jumps: [], tunnels: [], shortcut: null };
    var scut = null;
    if (FT.shortcut) {
      var sa = FT.shortcut.a, sb2 = FT.shortcut.b;
      var A0 = [X[sa], Y[sa]], B0 = [X[sb2], Y[sb2]], cdx = B0[0] - A0[0], cdy = B0[1] - A0[1], cl = Math.sqrt(cdx * cdx + cdy * cdy) || 1;
      var ux = cdx / cl, uy = cdy / cl, nx = -uy, ny = ux, shw = tw * 0.24;
      var band = new Path2D(), e1 = new Path2D(), e2 = new Path2D();
      band.moveTo(A0[0] + nx * shw * 1.6, A0[1] + ny * shw * 1.6); band.lineTo(B0[0] + nx * shw * 1.6, B0[1] + ny * shw * 1.6);
      band.lineTo(B0[0] - nx * shw * 1.6, B0[1] - ny * shw * 1.6); band.lineTo(A0[0] - nx * shw * 1.6, A0[1] - ny * shw * 1.6); band.closePath();
      var inner = new Path2D();
      inner.moveTo(A0[0] + nx * shw, A0[1] + ny * shw); inner.lineTo(B0[0] + nx * shw, B0[1] + ny * shw);
      inner.lineTo(B0[0] - nx * shw, B0[1] - ny * shw); inner.lineTo(A0[0] - nx * shw, A0[1] - ny * shw); inner.closePath();
      var t0 = hw / cl, t1 = 1 - hw / cl;
      e1.moveTo(A0[0] + ux * cl * t0 + nx * shw, A0[1] + uy * cl * t0 + ny * shw); e1.lineTo(A0[0] + ux * cl * t1 + nx * shw, A0[1] + uy * cl * t1 + ny * shw);
      e2.moveTo(A0[0] + ux * cl * t0 - nx * shw, A0[1] + uy * cl * t0 - ny * shw); e2.lineTo(A0[0] + ux * cl * t1 - nx * shw, A0[1] + uy * cl * t1 - ny * shw);
      var chev = new Path2D(), side = FT.shortcut.side;
      for (var cq = 0; cq < 3; cq++) {
        var cf = sa - 14 + cq * 3.2, co = side * hw * 0.62;
        var c1 = P(cf, co - side * 2.2), c2 = P(cf + 1.6, co + side * 0.4), c3 = P(cf, co + side * 3), c4 = P(cf + 0.9, co + side * 3), c5 = P(cf + 2.5, co + side * 0.4), c6 = P(cf + 0.9, co - side * 2.2);
        chev.moveTo(c1[0], c1[1]); chev.lineTo(c2[0], c2[1]); chev.lineTo(c3[0], c3[1]); chev.lineTo(c4[0], c4[1]); chev.lineTo(c5[0], c5[1]); chev.lineTo(c6[0], c6[1]); chev.closePath();
      }
      for (var mq = 0; mq <= 1; mq += 0.05) mark(A0[0] + cdx * mq, A0[1] + cdy * mq, shw * 1.6 + 2);
      scut = { band: band, inner: inner, e1: e1, e2: e2, chev: chev, ax: A0[0], ay: A0[1], bx: B0[0], by: B0[1] };
    }
    var jumps = FT.jumps.map(function (j) {
      var up = bandPath(j.i - 6, j.i, cst(-hw - 2.5), cst(hw + 2.5)), down = bandPath(j.i, j.i + 3, cst(-hw - 2.5), cst(hw + 2.5));
      var crest = linePath(j.i, j.i, cst(0), false);
      var cA = P(j.i, -hw - 2.5), cB = P(j.i, hw + 2.5), crestL = new Path2D();
      crestL.moveTo(cA[0], cA[1]); crestL.lineTo(cB[0], cB[1]);
      var boards = [P(j.i - 9, -hw - 5), P(j.i - 9, hw + 5)];
      boards.forEach(function (bp) { mark(bp[0], bp[1], 3); });
      void crest;
      // Landing zone (chevrons across the road) and the ramp's side rails.
      var land = new Path2D();
      for (var lq = 0; lq < 4; lq++) {
        var lf = j.i + 7 + lq * 1.6;
        for (var ls = -1; ls <= 1; ls += 2) {
          var l1 = P(lf, ls * hw * 0.85), l2 = P(lf + 0.6, ls * hw * 0.85), l3 = P(lf + 1.1, 0), l4 = P(lf + 0.5, 0);
          land.moveTo(l1[0], l1[1]); land.lineTo(l2[0], l2[1]); land.lineTo(l3[0], l3[1]); land.lineTo(l4[0], l4[1]); land.closePath();
        }
      }
      var rails = new Path2D();
      [-1, 1].forEach(function (sd) { var r0 = P(j.i - 6, sd * (hw + 2.5)), r1 = P(j.i, sd * (hw + 2.5)); rails.moveTo(r0[0], r0[1]); rails.lineTo(r1[0], r1[1]); });
      return { up: up, down: down, crest: crestL, boards: boards, a: Math.atan2(HY[idx(j.i)], HX[idx(j.i)]), i: j.i, g0: P(j.i - 6, 0), g1: P(j.i, 0), g2: P(j.i + 3, 0), land: land, rails: rails };
    });
    var tunnels = FT.tunnels.map(function (tn) {
      var L1 = [], R1 = [], arches = [];
      for (var q2 = tn.a; q2 <= tn.b; q2 += 1) {
        var lp = P(q2, -(hw + 3.2)), rp = P(q2, hw + 3.2);
        L1.push(lp[0], lp[1]); R1.push(rp[0], rp[1]);
        if ((q2 - tn.a) % 5 === 0) arches.push(lp[0], lp[1], rp[0], rp[1]);
        mark(lp[0], lp[1], 5); mark(rp[0], rp[1], 5);
      }
      return { a: tn.a, b: tn.b, L: L1, R: R1, arches: arches,
        wallL: bandPath(tn.a, tn.b, cst(-(hw + 1)), cst(-(hw + 4))), wallR: bandPath(tn.a, tn.b, cst(hw + 1), cst(hw + 4)) };
    });

    // ---- scenery ----
    // ---- trackside extras (drawn only once the HD art exists) and road decals ----
    var extras = [], decals = [];
    function addExtra(t, x, y, s, rot) { if (!free(x, y, s * 0.45)) return false; extras.push({ t: t, v: 0, x: x, y: y, s: s, rot: rot }); mark(x, y, s * 0.45); return true; }
    if (pit && pit.building) {
      var mc = P(pitB - RL + 4, inside * (hw + tw * 0.38 + 6));
      addExtra('medcar', mc[0], mc[1], 7, Math.atan2(HY[idx(pitB)], HX[idx(pitB)]) + Math.PI / 2);
      var ft = P(pitA + RL - 6, inside * (hw + tw * 0.38 + 8));
      addExtra('fueltanks', ft[0], ft[1], 8, 0);
    }
    runs.forEach(function (run, ri) {
      var len = run.e - run.s, ins = run.sgn > 0 ? 1 : -1;
      if (len >= 6) {
        var mp6 = P(run.s - 5, -ins * (hw + 8));
        addExtra('marshal', mp6[0], mp6[1], 3.5, 0);
      }
      if (run.peak > 0.011) {
        var apex = (run.s + run.e) / 2, dp = P(apex, ins * hw * 0.35);
        decals.push({ t: 'skid', x: dp[0], y: dp[1], s: 11, a: 0.35, rot: Math.atan2(HY[idx(Math.round(apex))], HX[idx(Math.round(apex))]) + Math.PI / 2 });
      }
      if (ri % 3 === 1) {
        var op = P(run.s - 8, r.range(-0.3, 0.3) * tw);
        decals.push({ t: 'oil', x: op[0], y: op[1], s: r.range(3.5, 5.5), a: 0.5, rot: r.range(0, 6.28) });
      }
    });
    var puddles = [];
    for (i = 0; i < 14; i++) {
      var pq = r.int(0, N - 1), pp = P(pq, r.range(-0.4, 0.4) * tw);
      puddles.push({ x: pp[0], y: pp[1], s: r.range(4, 8), rot: r.range(0, 6.28) });
    }

    var props = [], types = [], wsum = 0;
    for (var tk in th.props) { types.push(tk); wsum += th.props[tk][0]; }
    var seed = track.seed | 0;
    for (var gy = 0; gy < H; gy += 9) {
      for (var gx = 0; gx < W; gx += 9) {
        var px = gx + r.range(0, 9), py = gy + r.range(0, 9);
        var nz = vnoise(px / 75, py / 75, seed) * 0.75 + vnoise(px / 23, py / 23, seed + 5) * 0.25;
        var p = th.density * smooth01((nz - 0.25) * 1.9);
        if (r.next() > p) continue;
        var pick = r.next() * wsum, ty = types[0];
        for (var ti = 0; ti < types.length; ti++) { pick -= th.props[types[ti]][0]; if (pick <= 0) { ty = types[ti]; break; } }
        var spec = th.props[ty], s = r.range(spec[1], spec[2]);
        var rad = s / 2 * (PROP_FOOT[ty] || 0.8);
        if (!free(px, py, rad)) continue;
        var rot = ty === 'building' || ty === 'house' ? Math.atan2(HY[0], HX[0]) + r.int(0, 3) * Math.PI / 2 + r.range(-0.12, 0.12) : r.range(0, Math.PI * 2);
        if (ty === 'planet' || ty === 'water') rot = 0;
        props.push({ t: ty, v: r.int(0, 3), x: px, y: py, s: s, rot: rot });
        mark(px, py, rad);
      }
    }
    props = lamps.concat(extras, props);

    // ---- upright scenery for the 3D camera ----
    // bills: camera-facing billboards {n, x, y, w, lift}; quads: upright panels along a
    // ground line {n, ax, ay, bx, by, brand}. Props that get a billboard are skipped by
    // draw(..., flat3d) once the upright art has loaded (else the flat art stays).
    var snowy = track.theme === 'snow';
    var UP = { tree: ['tree', 1.05], pine: [snowy ? 'snowpine' : 'pine', 0.8], bush: ['bush', 1.1], house: ['house', 1], tyres: ['tyres', 0.9],
      palm: ['palm', 0.95], cactus: ['cactus', 0.6], tent: ['tent', 1], hay: ['hay', 1.1], lamp: ['lamp', 0.55], building: ['office', 1],
      tower: ['neonpink', 0.5], asteroid: ['asteroid', 1], station: ['station', 0.5], planet: ['moon', 0.5], marshal: ['marshal', 0.95] };
    var bills = [], quads = [];
    props.forEach(function (pr) {
      var u = UP[pr.t];
      if (!u) return;
      var n = u[0], w = pr.s * u[1], lift = 0;
      if (pr.t === 'house' && pr.v % 2) n = 'house2';
      if (pr.t === 'building' && pr.s > 24) { n = 'skyscraper'; w = pr.s * 0.55; }
      if (pr.t === 'tower' && pr.v % 2) n = 'neoncyan';
      if (pr.t === 'asteroid') lift = 2 + pr.s * 0.5;
      if (pr.t === 'planet') lift = 14 + pr.s * 0.4;
      pr.up = n;
      bills.push({ n: n, x: pr.x, y: pr.y, w: w, lift: lift, sh: lift ? 0 : 1 });
    });
    stands.forEach(function (st) {
      var g = st.geo, ca = Math.cos(g.a) * g.len / 2, sa = Math.sin(g.a) * g.len / 2;
      quads.push({ n: 'stand', ax: g.x - ca, ay: g.y - sa, bx: g.x + ca, by: g.y + sa });
    });
    if (pit && pit.building) pit.building.segs.forEach(function (sg) {
      var ca = Math.cos(sg.a) * sg.len / 2, sa = Math.sin(sg.a) * sg.len / 2;
      quads.push({ n: 'pits', ax: sg.x - ca, ay: sg.y - sa, bx: sg.x + ca, by: sg.y + sa });
    });
    quads.push({ n: 'gantry', ax: gp2[0], ay: gp2[1], bx: gp1[0], by: gp1[1], gantry: 1 });
    banners.forEach(function (bn) {
      var ca = Math.cos(bn.a) * 5, sa = Math.sin(bn.a) * 5;
      quads.push({ n: th.glow ? 'holo' : 'board', ax: bn.x - ca, ay: bn.y - sa, bx: bn.x + ca, by: bn.y + sa, brand: bn.b });
    });
    // 3D-only extras in free spots: spectators at corners, a TV crane, space hardware.
    var r3 = U.rng(track.seed * 11 + 5);
    function add3d(n, x, y, w, lift) { if (!free(x, y, w * 0.4)) return; bills.push({ n: n, x: x, y: y, w: w, lift: lift || 0, sh: lift ? 0 : 1, only3d: 1 }); mark(x, y, w * 0.4); }
    runs.forEach(function (run, ri) {
      if (run.e - run.s < 8 || ri % 2) return;
      var c3 = P((run.s + run.e) / 2, -(run.sgn > 0 ? 1 : -1) * (hw + 13 + r3.range(0, 6)));
      add3d('crowd', c3[0], c3[1], 8);
    });
    var cam3 = P(sA + 3, -inside * (hw + 6));
    add3d('camera', cam3[0], cam3[1], 6);
    var extra3 = track.theme === 'space' ? [['radar', 9], ['rocks', 10], ['beacon', 4, 6], ['station', 9]] : track.theme === 'neon' ? [['neoncyan', 8], ['neonpink', 8]] : [];
    if (extra3.length) for (q = 8; q < N; q += 26) {
      var ex = extra3[r3.int(0, extra3.length - 1)], ep = P(q, (r3.chance(0.5) ? 1 : -1) * (hw + 10 + r3.range(0, 18)));
      add3d(ex[0], ep[0], ep[1], ex[1], ex[2]);
    }
    // Big soft colour patches for a painted, less repetitive ground.
    var patches = [];
    for (i = 0; i < Math.round(W * H / 18000); i++) patches.push({ x: r.range(0, W), y: r.range(0, H), r: r.range(40, 130), c: r.chance(0.5) ? shade(th.ground, 26) : shade(th.ground, -26), a: r.range(0.12, 0.22) });

    // Boost pads.
    var padA = new Path2D(), padB = new Path2D();
    track.pads.forEach(function (pd) {
      for (var s2 = 0; s2 < 3; s2++) {
        var qq = pd.i + s2 * 1.6, ox = pd.side * tw * 0.3, pth2 = s2 % 2 ? padB : padA;
        var tip = P(qq + 1.2, ox), l1 = P(qq, ox - 4.5), l2 = P(qq + 0.6, ox - 4.5), m1 = P(qq + 1.8, ox), r1 = P(qq, ox + 4.5), r2 = P(qq + 0.6, ox + 4.5);
        pth2.moveTo(l1[0], l1[1]); pth2.lineTo(tip[0], tip[1]); pth2.lineTo(r1[0], r1[1]); pth2.lineTo(r2[0], r2[1]); pth2.lineTo(m1[0], m1[1]); pth2.lineTo(l2[0], l2[1]); pth2.closePath();
      }
    });

    var roadCol = gravelRoad ? '#8a7254' : th.road;
    var runoffTex = { gravel: 'gravel', sand: 'gravel', dirt: 'dirt', snow: 'snowbank', asphalt: null }[th.runoff];
    var runoffCol = { gravel: '#b49468', sand: '#e8d8a0', dirt: '#b07a48', snow: '#eef4fa', asphalt: '#5a5a62' }[th.runoff] || '#a08060';

    // Draw the static layer for the world rectangle starting at (x0, y0) into a
    // pw x ph pixel area of g at S pixels per world unit.
    function draw(g, S, x0, y0, pw, ph, flat3d) {
      var up3 = !!flat3d && !!upright.tree;
      var x1 = x0 + pw / S, y1 = y0 + ph / S;
      g.setTransform(S, 0, 0, S, -x0 * S, -y0 * S);
      g.imageSmoothingEnabled = true;
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      g.fillStyle = th.ground; g.fillRect(x0 - 1, y0 - 1, x1 - x0 + 2, y1 - y0 + 2);
      g.fillStyle = patternFor(g, groundTex(th.tex), GROUND_UNITS); g.fillRect(x0 - 1, y0 - 1, x1 - x0 + 2, y1 - y0 + 2);
      patches.forEach(function (pa) {
        if (pa.x + pa.r < x0 || pa.x - pa.r > x1 || pa.y + pa.r < y0 || pa.y - pa.r > y1) return;
        var gr = g.createRadialGradient(pa.x, pa.y, 0, pa.x, pa.y, pa.r);
        gr.addColorStop(0, rgba(pa.c, pa.a)); gr.addColorStop(1, rgba(pa.c, 0));
        g.fillStyle = gr; g.fillRect(pa.x - pa.r, pa.y - pa.r, pa.r * 2, pa.r * 2);
      });
      g.lineJoin = 'round'; g.lineCap = 'round';
      // Worn verge next to the track.
      g.strokeStyle = th.verge; g.lineWidth = tw + 10; g.stroke(center);
      g.lineWidth = tw + 5; g.stroke(center);
      // Run-off areas.
      traps.forEach(function (tp) {
        g.fillStyle = runoffCol; g.fill(tp.band);
        if (runoffTex) { g.globalAlpha = 0.85; g.fillStyle = patternFor(g, groundTex(runoffTex), hd.ground.gravel ? 28 : 40); g.fill(tp.band); g.globalAlpha = 1; }
        else { g.fillStyle = patternFor(g, roadTex('asphalt'), ROAD_UNITS); g.globalAlpha = 0.3; g.fill(tp.band); g.globalAlpha = 1; }
        g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 0.8; g.stroke(tp.edge);
      });
      // Shortcut: a rough cut across the inside of a corner.
      if (scut) {
        g.fillStyle = th.glow ? '#2a1f44' : runoffCol; g.fill(scut.band);
        g.fillStyle = th.glow ? 'rgba(255,200,60,0.10)' : gravelRoad ? '#9c7a52' : '#a88a62'; g.fill(scut.inner);
        g.globalAlpha = 0.7; g.fillStyle = patternFor(g, groundTex(th.glow ? 'dirt' : 'gravel'), 28); g.fill(scut.inner); g.globalAlpha = 1;
      }
      // Pit lane surface.
      if (pit) {
        g.fillStyle = th.road; g.fill(pit.lane);
        g.globalAlpha = 0.35; g.fillStyle = patternFor(g, roadTex('asphalt'), ROAD_UNITS); g.fill(pit.lane); g.globalAlpha = 1;
      }
      // Road.
      if (th.glow) {
        g.save(); g.shadowColor = th.edge2; g.shadowBlur = 4 * S; g.strokeStyle = rgba(th.edge2, 0.35); g.lineWidth = tw + 3; g.stroke(center); g.restore();
      }
      g.strokeStyle = gravelRoad ? 'rgba(80,60,35,0.6)' : 'rgba(20,20,26,0.55)'; g.lineWidth = tw + 1.4; g.stroke(center);
      g.strokeStyle = roadCol; g.lineWidth = tw; g.stroke(center);
      var rtex = roadTex(gravelRoad ? 'gravel' : 'asphalt'), rhd = !!hd.ground[gravelRoad ? 'gravel' : 'asphalt'];
      if (rhd) {
        // Painted asphalt/gravel, tinted towards the theme's road colour.
        g.globalAlpha = th.glow ? 0.35 : 1;
        g.strokeStyle = patternFor(g, rtex, gravelRoad ? 28 : 40); g.stroke(center);
        g.globalAlpha = gravelRoad ? 0.25 : th.glow ? 0.45 : 0.3; g.strokeStyle = roadCol; g.stroke(center);
      } else {
        g.globalAlpha = gravelRoad ? 0.75 : th.glow ? 0.18 : 0.42;
        g.strokeStyle = patternFor(g, rtex, gravelRoad ? 32 : ROAD_UNITS);
        g.globalCompositeOperation = gravelRoad ? 'source-over' : 'overlay';
        g.stroke(center);
      }
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
      // Oil stains and old skid marks.
      decals.forEach(function (dc) {
        var im = hd.props[dc.t];
        if (!im || dc.x + 12 < x0 || dc.x - 12 > x1 || dc.y + 12 < y0 || dc.y - 12 > y1) return;
        var k3 = dc.s / Math.max(im.width, im.height);
        g.save(); g.translate(dc.x, dc.y); g.rotate(dc.rot); g.globalAlpha = dc.a;
        g.drawImage(im, -im.width * k3 / 2, -im.height * k3 / 2, im.width * k3, im.height * k3);
        g.restore();
      });
      // Rubbered-in racing line / wheel ruts.
      if (gravelRoad) { g.strokeStyle = 'rgba(70,50,30,0.2)'; g.lineWidth = tw * 0.16; g.stroke(rutA); g.stroke(rutB); }
      else { g.strokeStyle = th.glow ? 'rgba(0,0,0,0.12)' : 'rgba(0,0,0,0.07)'; g.lineWidth = tw * 0.32; g.stroke(center); }
      // Edge lines.
      if (!gravelRoad) {
        if (th.glow) {
          g.save(); g.lineWidth = 0.7;
          g.shadowBlur = 3 * S;
          g.shadowColor = th.edge; g.strokeStyle = th.edge; g.stroke(edgeL);
          g.shadowColor = th.edge2; g.strokeStyle = th.edge2; g.stroke(edgeR);
          g.restore();
        } else {
          g.strokeStyle = 'rgba(245,245,245,0.9)'; g.lineWidth = 0.55; g.stroke(edgeL); g.stroke(edgeR);
        }
      }
      // Kerbs.
      g.fillStyle = th.kerb[1]; g.fill(kerbBase);
      g.fillStyle = th.kerb[0]; g.fill(kerbA);
      g.strokeStyle = 'rgba(8,12,24,0.55)'; g.lineWidth = 0.5; g.stroke(kerbLine);
      if (th.glow) { g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.25; g.shadowColor = th.kerb[0]; g.shadowBlur = 3 * S; g.fill(kerbA); g.restore(); }
      // Shortcut edges and chevrons, jump crests, tunnel walls.
      if (scut) {
        g.save(); g.lineCap = 'butt'; g.lineWidth = 0.9;
        g.strokeStyle = '#141414'; g.stroke(scut.e1); g.stroke(scut.e2);
        g.setLineDash([2, 2]); g.strokeStyle = '#ffcc22'; g.stroke(scut.e1); g.stroke(scut.e2); g.setLineDash([]);
        g.fillStyle = 'rgba(255,204,34,0.85)'; g.fill(scut.chev);
        g.restore();
      }
      jumps.forEach(function (jp) {
        // Ramp: a lit face rising to the crest, a shadow dropping behind it, landing chevrons.
        var gu = g.createLinearGradient(jp.g0[0], jp.g0[1], jp.g1[0], jp.g1[1]);
        gu.addColorStop(0, 'rgba(120,90,60,0.2)'); gu.addColorStop(1, 'rgba(255,236,200,0.62)');
        g.fillStyle = gu; g.fill(jp.up);
        var gd = g.createLinearGradient(jp.g1[0], jp.g1[1], jp.g2[0], jp.g2[1]);
        gd.addColorStop(0, 'rgba(20,12,4,0.62)'); gd.addColorStop(1, 'rgba(20,12,4,0)');
        g.fillStyle = gd; g.fill(jp.down);
        g.strokeStyle = 'rgba(30,22,14,0.85)'; g.lineWidth = 1.1; g.stroke(jp.rails);
        g.strokeStyle = 'rgba(255,204,34,0.9)'; g.lineWidth = 0.45; g.stroke(jp.rails);
        g.fillStyle = 'rgba(255,255,255,0.55)'; g.fill(jp.land);
        g.strokeStyle = 'rgba(255,250,235,0.9)'; g.lineWidth = 0.7; g.stroke(jp.crest);
        jp.boards.forEach(function (bp) {
          g.save(); g.translate(bp[0], bp[1]); g.rotate(jp.a);
          g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(-1.2, -1.6, 3, 3.6);
          g.fillStyle = '#ffcc22'; g.fillRect(-1.5, -1.8, 3, 3.6);
          g.strokeStyle = '#141414'; g.lineWidth = 0.45; g.beginPath(); g.moveTo(-0.8, -1.1); g.lineTo(0.6, 0); g.lineTo(-0.8, 1.1); g.stroke();
          g.restore();
        });
      });
      tunnels.forEach(function (tn) {
        g.fillStyle = '#0c0818'; g.fill(tn.wallL); g.fill(tn.wallR);
        g.save(); g.shadowColor = th.edge2 || '#4ff0ff'; g.shadowBlur = 2 * S; g.strokeStyle = th.edge2 || '#4ff0ff'; g.lineWidth = 0.4; g.stroke(tn.wallL); g.stroke(tn.wallR); g.restore();
      });
      // Pit markings.
      if (pit) {
        g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 0.4; g.stroke(pit.line);
        g.setLineDash([0.8, 0.8]); g.lineWidth = 0.5; g.stroke(pit.speed); g.setLineDash([]);
        pit.boxes.forEach(function (bx) { g.fillStyle = rgba(bx.col, 0.28); g.fill(bx.path); g.strokeStyle = rgba(bx.col, 0.9); g.lineWidth = 0.3; g.stroke(bx.path); });
        g.fillStyle = 'rgba(0,0,0,0.3)'; g.save(); g.translate(SUN.x * 0.6, SUN.y * 0.6); g.fill(pit.wall); g.restore();
        g.fillStyle = '#c8c8cc'; g.fill(pit.wall);
        g.strokeStyle = '#eeeeee'; g.lineWidth = 0.3; g.stroke(pit.wallTop);
      }
      // Start line + grid.
      g.fillStyle = '#ffffff'; g.fill(startW);
      g.fillStyle = '#16161a'; g.fill(start);
      g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 0.35; g.lineCap = 'butt'; g.stroke(gridBoxes); g.lineCap = 'round';
      // Gantry shadow.
      g.save(); g.translate(gantry.x + SUN.x * 3, gantry.y + SUN.y * 3); g.rotate(gantry.a);
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(-1, -gantry.half, 2, gantry.half * 2);
      g.restore();
      // Boost pads.
      if (track.pads.length) {
        g.save(); g.shadowColor = '#ffb020'; g.shadowBlur = 3 * S;
        g.fillStyle = '#ff9a20'; g.fill(padA); g.fillStyle = '#ffe640'; g.fill(padB);
        g.restore();
      }
      // Run-off tyre walls.
      traps.forEach(function (tp) {
        var tt = tp.tyres;
        for (var n = 0; n < tt.length; n += 2) {
          if (tt[n] < x0 - 2 || tt[n] > x1 + 2 || tt[n + 1] < y0 - 2 || tt[n + 1] > y1 + 2) continue;
          g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.arc(tt[n] + 0.25, tt[n + 1] + 0.4, 0.62, 0, 7); g.fill();
          g.fillStyle = '#1c1c20'; g.beginPath(); g.arc(tt[n], tt[n + 1], 0.58, 0, 7); g.fill();
          g.strokeStyle = (n / 2) % 2 ? '#e8443a' : '#f0f0f0'; g.lineWidth = 0.18; g.beginPath(); g.arc(tt[n], tt[n + 1], 0.36, 0, 7); g.stroke();
        }
      });
      // Props: shadows first, then the props.
      var vis = [];
      for (var n2 = 0; n2 < props.length; n2++) {
        var pr = props[n2], m = pr.s * 0.9 + 6;
        if (pr.x + m < x0 || pr.x - m > x1 || pr.y + m < y0 || pr.y - m > y1) continue;
        if (up3 && pr.up && upright[pr.up]) continue;
        vis.push(pr);
      }
      // 3D: soft contact shadows under the upright billboards and panels.
      if (up3) {
        bills.forEach(function (b) {
          if (!b.sh || b.x + b.w < x0 || b.x - b.w > x1 || b.y + b.w < y0 || b.y - b.w > y1) return;
          var rr = b.w * 0.42;
          g.save(); g.translate(b.x + SUN.x * 0.8, b.y + SUN.y * 0.8); g.scale(1, 0.7); g.globalAlpha = 0.5;
          g.drawImage(blobShadow, -rr, -rr, rr * 2, rr * 2); g.restore();
        });
        g.globalAlpha = 1;
      }
      vis.forEach(function (pr) {
        var sp2 = propSprite(pr.t, pr.v, Math.ceil(th.props[pr.t] ? th.props[pr.t][2] : pr.s), popt);
        if (!sp2.shadow) return;
        var k2 = pr.s / sp2.ref / PS, hh = (PROP_H[pr.t] || 1) * (pr.t === 'building' || pr.t === 'tower' ? pr.s / 20 : 1);
        g.save(); g.translate(pr.x + SUN.x * hh, pr.y + SUN.y * hh); g.rotate(sp2.hd && HD_UPRIGHT[pr.t] ? 0 : pr.rot); g.scale(k2, k2);
        g.globalAlpha = 0.45;
        g.drawImage(sp2.shadow, -sp2.shadow.width / 2, -sp2.shadow.height / 2);
        g.restore();
      });
      g.globalAlpha = 1;
      vis.forEach(function (pr) {
        var sp2 = propSprite(pr.t, pr.v, Math.ceil(th.props[pr.t] ? th.props[pr.t][2] : pr.s), popt);
        var k2 = pr.s / sp2.ref / PS;
        g.save(); g.translate(pr.x, pr.y); g.rotate(sp2.hd && HD_UPRIGHT[pr.t] ? 0 : pr.rot); g.scale(k2, k2);
        g.drawImage(sp2.img, -sp2.img.width / 2, -sp2.img.height / 2);
        g.restore();
      });
      // Pit building.
      if (pit && pit.building && up3 && upright.pits) { g.fillStyle = 'rgba(0,0,0,0.22)'; g.fill(pit.building.shadow); }
      else if (pit && pit.building) {
        var pb = pit.building;
        g.fillStyle = 'rgba(0,0,0,0.3)'; g.fill(pb.shadow);
        g.fillStyle = '#d4d6dc'; g.fill(pb.body);
        if (hd.side.pitroof) pb.segs.forEach(function (sg) { sideImage(g, hd.side.pitroof, sg); });
        else { g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = 0.3; g.stroke(pb.roofLines); }
        g.strokeStyle = '#8a8c94'; g.lineWidth = 0.5; g.stroke(pb.body);
        pit.garages.forEach(function (ga) { g.fillStyle = ga.col; g.fill(ga.path); });
      }
      // Grandstands.
      var CROWD = ['#e8443a', '#3f8de0', '#f2c94c', '#ffffff', '#3fbf6a', '#ff8c2a'];
      stands.forEach(function (st) {
        g.fillStyle = 'rgba(0,0,0,0.3)'; g.fill(st.shadow);
        if (up3 && upright.stand) return;
        if (hd.side.grandstand) { sideImage(g, hd.side.grandstand, st.geo); return; }
        g.fillStyle = '#8c8f98'; g.fill(st.body);
        g.strokeStyle = 'rgba(40,40,50,0.5)'; g.lineWidth = 0.35; g.lineCap = 'butt'; g.stroke(st.rows); g.lineCap = 'round';
        st.crowd.forEach(function (arr, ci3) {
          g.fillStyle = dark ? shade(CROWD[ci3], -70) : CROWD[ci3];
          g.beginPath();
          for (var n3 = 0; n3 < arr.length; n3 += 2) {
            if (arr[n3] < x0 - 1 || arr[n3] > x1 + 1 || arr[n3 + 1] < y0 - 1 || arr[n3 + 1] > y1 + 1) continue;
            g.moveTo(arr[n3] + 0.32, arr[n3 + 1]); g.arc(arr[n3], arr[n3 + 1], 0.32, 0, 7);
          }
          g.fill();
        });
        g.fillStyle = dark ? 'rgba(90,96,110,0.95)' : 'rgba(236,238,242,0.95)'; g.fill(st.roof);
        g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 0.3; g.stroke(st.roof);
        g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 0.4; g.stroke(st.body);
      });
      // Sponsor boards.
      banners.forEach(function (bn) {
        if (bn.x + 10 < x0 || bn.x - 10 > x1 || bn.y + 10 < y0 || bn.y - 10 > y1) return;
        if (up3 && upright.board) { g.fillStyle = 'rgba(0,0,0,0.25)'; g.fill(bn.shadow); return; }
        g.fillStyle = 'rgba(0,0,0,0.35)'; g.fill(bn.shadow);
        g.fillStyle = bn.b[1]; g.fill(bn.body);
        g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 0.15; g.stroke(bn.body);
        g.save(); g.translate(bn.x, bn.y); g.rotate(bn.a); g.scale(0.1, 0.1);
        g.fillStyle = bn.b[2]; g.font = 'bold 15px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(bn.b[0], 0, 1);
        g.restore();
      });
    }

    // Long trackside image (grandstand, pit roof) stretched over a rotated rectangle.
    function sideImage(g, im, geo) {
      g.save(); g.translate(geo.x, geo.y); g.rotate(geo.a);
      g.drawImage(im, -geo.len / 2, -geo.dep / 2, geo.len, geo.dep);
      if (dark) { g.fillStyle = 'rgba(6,10,30,0.45)'; g.fillRect(-geo.len / 2, -geo.dep / 2, geo.len, geo.dep); }
      g.restore();
    }
    // Rain puddles on the racing surface (drawn per frame by the race view, alpha = wetness).
    function drawPuddles(g, a, inView) {
      var im = hd.props.puddle;
      if (!im || a <= 0.02) return;
      g.globalAlpha = a;
      puddles.forEach(function (pd) {
        if (!inView(pd.x, pd.y)) return;
        var k = pd.s / Math.max(im.width, im.height);
        g.save(); g.translate(pd.x, pd.y); g.rotate(pd.rot);
        g.drawImage(im, -im.width * k / 2, -im.height * k / 2, im.width * k, im.height * k);
        g.restore();
      });
      g.globalAlpha = 1;
    }

    // Overview image (map mode) at up to ~1400 px.
    var ovS = Math.min(1.4, 1400 / Math.max(W, H)), overview = null;
    function getOverview() {
      if (overview && overview.ver === artVersion) return overview;
      var cv = makeCanvas(W * ovS, H * ovS);
      draw(cv.getContext('2d'), ovS, 0, 0, cv.width, cv.height);
      cv.ver = artVersion; cv.scale = ovS;
      overview = cv;
      return cv;
    }

    // Gantry over the start line (drawn above the cars). lights: 0..5 red, 6 = green.
    function drawGantry(g, lightsOn) {
      g.save(); g.translate(gantry.x, gantry.y); g.rotate(gantry.a);
      var hl = gantry.half;
      g.fillStyle = '#3a3c44'; g.fillRect(-1.6, -hl - 1.2, 3.2, 2.4); g.fillRect(-1.6, hl - 1.2, 3.2, 2.4);
      var gr = g.createLinearGradient(-1.1, 0, 1.1, 0); gr.addColorStop(0, '#5a5e6a'); gr.addColorStop(0.5, '#8a8e9a'); gr.addColorStop(1, '#3a3e4a');
      g.fillStyle = gr; g.fillRect(-1.1, -hl, 2.2, hl * 2);
      g.fillStyle = '#1a1a20'; g.fillRect(-0.6, -hw * 0.5, 1.2, hw);
      for (var l = 0; l < 5; l++) {
        var y = -hw * 0.4 + l * hw * 0.2;
        var on = lightsOn === 6 ? '#3aff6a' : l < lightsOn ? '#ff2a2a' : '#401010';
        g.fillStyle = on; g.beginPath(); g.arc(0, y, 0.45, 0, 7); g.fill();
        if (lightsOn === 6 || l < lightsOn) { g.globalAlpha = 0.35; g.beginPath(); g.arc(0, y, 1.1, 0, 7); g.fill(); g.globalAlpha = 1; }
      }
      g.save(); g.scale(0.1, 0.1); g.fillStyle = '#ffffff'; g.font = 'bold 9px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.rotate(Math.PI / 2); g.fillText('START  ·  FINISH', 0, 0); g.restore();
      g.restore();
    }

    return {
      W: W, H: H, theme: th, inside: inside, draw: draw, overview: getOverview, drawGantry: drawGantry, drawPuddles: drawPuddles,
      lights: lights, sky: th.sky, gravel: gravelRoad, bills: bills, quads: quads, jumps: jumps, hw: hw, version: function () { return artVersion; }, shortcut: scut, tunnels: tunnels
    };
  }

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

  initArt();

  return {
    vehicleSprite: vehicleSprite, vehicleSpriteHD: vehicleSpriteHD, hdReady: hdReady, carViews: carViews, uprightImg: uprightImg, skyStrips: skyStrips, boardImg: boardImg, raceSprite: raceSprite, carSprite: carSprite,
    buildWorld: buildWorld, miniMap: miniMap, makeCanvas: makeCanvas, rgba: rgba, THEMES: THEMES, MAPS: MAPS, CAR_LEN: CAR_LEN,
    artVersion: function () { return artVersion; }
  };
})();
