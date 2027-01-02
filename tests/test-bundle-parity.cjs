const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { publishedModules, buildBundle } = require('../scripts/build-app-bundle.cjs');

test('les modules publiés sont ordonnés et uniques', () => {
  const modules = publishedModules();
  assert.equal(modules[0], 'modules/00-preambule.js');
  assert.equal(modules.at(-1), 'modules/37-personnel-stations-transfers-js.js');
  assert.equal(modules.length, 38);
});

test('app.js correspond exactement aux modules publiés', () => {
  const actual = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  assert.ok(actual === buildBundle(), 'app.js doit être reconstruit depuis index.html avec --write');
});
