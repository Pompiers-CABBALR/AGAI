const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

for (const file of ['modules/16-email-js.js', 'app.js']) {
  test(`${file}: un chargement PDF simultané attend la bibliothèque`, () => {
    const source = fs.readFileSync(file, 'utf8');
    const start = source.indexOf('const _scriptLoads = new Map();');
    const end = source.indexOf('function _genPdfHaute(', start);
    assert.ok(start >= 0 && end > start);
    const scripts = [];
    const context = {
      window: {},
      document: {
        createElement: () => ({ remove() { this.removed = true; } }),
        head: { appendChild(script) { scripts.push(script); } }
      }
    };
    vm.runInNewContext(source.slice(start, end) + '\nglobalThis.load = _loadScript;', context);
    const outcomes = [];
    const src = 'https://example.test/html2canvas.js';
    context.load(src, value => outcomes.push(value));
    context.load(src, value => outcomes.push(value));
    assert.equal(scripts.length, 1);
    assert.deepEqual(outcomes, []);
    context.window.html2canvas = () => {};
    scripts[0].onload();
    assert.deepEqual(outcomes, [true, true]);
    context.load(src, value => outcomes.push(value));
    assert.equal(scripts.length, 1);
    assert.deepEqual(outcomes, [true, true, true]);
  });

  test(`${file}: un échec PDF est signalé et peut être retenté`, () => {
    const source = fs.readFileSync(file, 'utf8');
    const start = source.indexOf('const _scriptLoads = new Map();');
    const end = source.indexOf('function _genPdfHaute(', start);
    const scripts = [];
    const context = {
      window: {},
      document: {
        createElement: () => ({ remove() { this.removed = true; } }),
        head: { appendChild(script) { scripts.push(script); } }
      }
    };
    vm.runInNewContext(source.slice(start, end) + '\nglobalThis.load = _loadScript;', context);
    let result;
    const src = 'https://example.test/jspdf.js';
    context.load(src, value => { result = value; });
    scripts[0].onerror();
    assert.equal(result, false);
    assert.equal(scripts[0].removed, true);
    context.load(src, value => { result = value; });
    assert.equal(scripts.length, 2);
    assert.equal(result, false);
    context.window.jspdf = { jsPDF() {} };
    scripts[1].onload();
    assert.equal(result, true);
  });

  test(`${file}: un rappel défaillant ne bloque pas les autres PDF`, () => {
    const source = fs.readFileSync(file, 'utf8');
    const start = source.indexOf('const _scriptLoads = new Map();');
    const end = source.indexOf('function _genPdfHaute(', start);
    const scripts = [];
    const errors = [];
    const context = {
      window: {},
      console: { error(...args) { errors.push(args); } },
      document: {
        createElement: () => ({ remove() {} }),
        head: { appendChild(script) { scripts.push(script); } }
      }
    };
    vm.runInNewContext(source.slice(start, end) + '\nglobalThis.load = _loadScript;', context);
    const src = 'https://example.test/jspdf.js';
    let secondCalled = false;
    context.load(src, () => { throw new Error('premier rappel'); });
    context.load(src, value => { secondCalled = value; });
    context.window.jspdf = { jsPDF() {} };
    scripts[0].onload();
    assert.equal(secondCalled, true);
    assert.equal(errors.length, 1);
  });
}
