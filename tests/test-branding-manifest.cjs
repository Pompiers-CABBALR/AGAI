const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
const brandCss = fs.readFileSync(path.join(root, 'assets', 'branding', 'agai-brand-v1.css'), 'utf8');

test('AGAI utilise le même logo sur la page, dans le navigateur et pour iPhone', () => {
  assert.match(html, /<link rel="icon" type="image\/png" href="assets\/branding\/agai-favicon-v1\.png"\/>/);
  assert.match(html, /<link rel="apple-touch-icon" href="assets\/branding\/agai-logo-v1\.png"\/>/);
  assert.match(html, /<link rel="manifest" href="manifest\.webmanifest"\/>/);
  assert.match(html, /<div class="tl"><img src="assets\/branding\/agai-logo-v1\.png" alt="Logo AGAI"\/>/);
  assert.match(html, /<img class="gv-logo" src="assets\/branding\/agai-logo-v1\.png" alt="Logo AGAI"\/>/);
  for (const name of ['agai-favicon-v1.png', 'agai-logo-v1.png']) {
    assert.ok(fs.existsSync(path.join(root, 'assets', 'branding', name)));
  }
});

test('le logo et l’horloge restent sur la même ligne que les boutons sur mobile', () => {
  assert.match(brandCss, /\.llogo\{width:120px;height:120px;/);
  assert.match(brandCss, /@media\(max-width:600px\)[^\n]*\.tb \.tl\{width:50px;height:50px;\}/);
  assert.match(brandCss, /@media\(orientation:landscape\) and \(max-width:1024px\) and \(max-height:600px\)[^\n]*\.tb \.tl\{width:50px;height:50px;\}/);
  assert.doesNotMatch(brandCss, /\.tb\{[^}]*flex-wrap:wrap/);
  assert.doesNotMatch(brandCss, /\.tb \.ttime\{[^}]*order:/);
  assert.match(html, /agai-brand-v1\.css\?v=V202612_0014/);
});

test('le manifeste reste dans le sous-chemin GitHub Pages d’AGAI', () => {
  assert.equal(manifest.id, '/AGAI/');
  assert.equal(manifest.name, 'AGAI');
  assert.equal(manifest.start_url, '/AGAI/');
  assert.equal(manifest.scope, '/AGAI/');
  assert.equal(manifest.display, 'standalone');
});

test('les icônes Android 192 et 512 px sont valides et versionnées', () => {
  for (const size of [192, 512]) {
    const icon = manifest.icons.find(entry => entry.sizes === `${size}x${size}`);
    assert.ok(icon, `icône ${size} manquante`);
    assert.equal(icon.type, 'image/png');
    assert.match(icon.purpose, /\bmaskable\b/);
    assert.ok(!icon.src.startsWith('/'), 'chemin relatif attendu sous /AGAI/');
    const png = fs.readFileSync(path.join(root, icon.src));
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16), size);
    assert.equal(png.readUInt32BE(20), size);
  }
});
