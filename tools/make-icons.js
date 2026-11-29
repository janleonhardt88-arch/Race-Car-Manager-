// Generates icons/icon-192.png and icons/icon-512.png from the game's sprite code.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  const root = path.join(__dirname, '..');
  await p.setContent('<html><body></body></html>');
  for (const f of ['util', 'data', 'sprites']) await p.addScriptTag({ path: path.join(root, 'js', f + '.js') });
  for (const size of [192, 512]) {
    const data = await p.evaluate((size) => {
      const c = document.createElement('canvas'); c.width = c.height = size;
      const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
      const u = size / 48;
      g.fillStyle = '#14141f'; g.fillRect(0, 0, size, size);
      g.fillStyle = '#3a3a4a'; g.fillRect(0, 14 * u, size, 22 * u);
      g.fillStyle = '#e8e8e8'; g.fillRect(0, 14 * u, size, u); g.fillRect(0, 35 * u, size, u);
      for (let x = 0; x < 48; x += 4) { g.fillStyle = (x / 4) % 2 ? '#e8443a' : '#fff'; g.fillRect(x * u, 13 * u, 4 * u, u); g.fillRect(x * u, 36 * u, 4 * u, u); }
      g.fillStyle = 'rgba(255,255,255,0.5)'; for (let x = 2; x < 48; x += 8) g.fillRect(x * u, 25 * u, 4 * u, u);
      const spr = RCM.Sprites.vehicleSprite('formula', '#e8443a', '#f2c94c', '#ffffff', 1);
      const s = Math.floor(size / 20);
      g.drawImage(spr, Math.round(size / 2 - spr.width * s / 2), Math.round(size / 2 - spr.height * s / 2 + 1 * u), spr.width * s, spr.height * s);
      // checkered flag corner
      for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) { g.fillStyle = (x + y) % 2 ? '#000' : '#fff'; g.fillRect((38 + x * 2) * u, (3 + y * 2) * u, 2 * u, 2 * u); }
      g.fillStyle = '#aaa'; g.fillRect(37 * u, 3 * u, u, 9 * u);
      return c.toDataURL('image/png');
    }, size);
    fs.writeFileSync(path.join(root, 'icons', 'icon-' + size + '.png'), Buffer.from(data.split(',')[1], 'base64'));
  }
  await b.close();
  console.log('icons written');
})();
