// Bundles the game into one self-contained HTML file: node tools/build.js
// Output: dist/race-car-manager.html (open it directly in any browser).
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8');
html = html.replace('<link rel="stylesheet" href="css/style.css">', '<style>\n' + css + '\n</style>');
html = html.replace(/<script src="(js\/[^"]+)"><\/script>/g, (m, f) => '<script>\n' + fs.readFileSync(path.join(root, f), 'utf8').replace(/<\/script/g, '<\\/script') + '\n</script>');
// The intro video stays out of the single-file build to keep it small.
html = html.replace("const INTRO_SRC = 'art/intro.mp4';", "const INTRO_SRC = '';");
const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const inline = (f) => 'data:' + MIME[f.split('.').pop()] + ';base64,' + fs.readFileSync(path.join(root, f)).toString('base64');
html = html.replace(/art\/ui\/[\w-]+\.(jpg|png)/g, inline);
html = html.replace(/art\/race\/[\w-]+\.(jpg|webp)/g, inline);
html = html.replace(/art\/[\w-]+\.jpg/g, (f) => 'data:image/jpeg;base64,' + fs.readFileSync(path.join(root, f)).toString('base64'));
html = html.replace(/art\/race\/[\w-]+\.png/g, (f) => 'data:image/png;base64,' + fs.readFileSync(path.join(root, f)).toString('base64'));
const icon = 'data:image/png;base64,' + fs.readFileSync(path.join(root, 'icons/icon-192.png')).toString('base64');
html = html.replace(/href="icons\/icon-192.png"/g, 'href="' + icon + '"');
html = html.replace('<link rel="manifest" href="manifest.webmanifest">\n', '');
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/race-car-manager.html'), html);
console.log('dist/race-car-manager.html', (html.length / 1024).toFixed(0) + ' KB');

// Artifact variant (claude.ai page): the host adds doctype/html/head/body itself.
let art = html.replace(/<!doctype html>\s*/i, '').replace(/<\/?html[^>]*>\s*/g, '').replace(/<\/?head>\s*/g, '').replace(/<\/?body>\s*/g, '');
art = art.replace(/\s*<title>[^<]*<\/title>/, '');
art = '<title>Race Car Manager</title>\n' + art;
fs.writeFileSync(path.join(root, 'dist/artifact.html'), art);
console.log('dist/artifact.html', (art.length / 1024).toFixed(0) + ' KB');
