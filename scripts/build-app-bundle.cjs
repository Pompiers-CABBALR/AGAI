const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const bundlePath = path.join(root, 'app.js');

function publishedModules() {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const names = [...html.matchAll(/<script\b[^>]*\bsrc="(modules\/[0-9]{2}-[a-z0-9-]+\.js)(?:\?[^\"]*)?"[^>]*>/g)]
    .map(match => match[1]);
  if (!names.length || new Set(names).size !== names.length) {
    throw new Error('Liste des modules absente ou dupliquée dans index.html');
  }
  names.forEach((name, index) => {
    if (Number(path.basename(name).slice(0, 2)) !== index) {
      throw new Error(`Ordre des modules incohérent à ${name}`);
    }
    if (!fs.existsSync(path.join(root, name))) {
      throw new Error(`Module publié introuvable : ${name}`);
    }
  });
  return names;
}

function buildBundle() {
  return publishedModules()
    .map(name => fs.readFileSync(path.join(root, name), 'utf8')
      .replace(/\r\n?|\n/g, '\r\n').trimEnd())
    .join('\r\n\r\n') + '\r\n';
}

function main() {
  const mode = process.argv[2];
  if (mode !== '--check' && mode !== '--write') {
    throw new Error('Usage : node scripts/build-app-bundle.cjs --check|--write');
  }
  if (mode === '--check' && process.env.GITHUB_ACTIONS === 'true') {
    const { checkRepositoryRelease } = require('./check-release-version.cjs');
    console.log(JSON.stringify(checkRepositoryRelease({ root })));
  }
  const expected = buildBundle();
  if (mode === '--write') {
    fs.writeFileSync(bundlePath, expected, 'utf8');
    console.log(`app.js reconstruit depuis ${publishedModules().length} modules.`);
  } else if (fs.readFileSync(bundlePath, 'utf8') !== expected) {
    throw new Error('app.js diverge des modules publiés. Exécuter --write puis vérifier le diff.');
  } else {
    console.log(`app.js correspond aux ${publishedModules().length} modules publiés.`);
  }
}

if (require.main === module) main();
module.exports = { publishedModules, buildBundle };
