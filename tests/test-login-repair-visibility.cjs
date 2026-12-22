const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('diagnostic masqué avant deux échecs techniques consécutifs', () => {
  const html = read('index.html');
  const css = read('style.css');
  const source = read('modules/23-login-repair-js.js');
  const auth = read('modules/04-auth-js-partie-2-2-login-session-droits.js');
  assert.match(html, /id="login-repair-start"[^>]*\bhidden\b[^>]*\bdisabled\b/);
  assert.match(css, /\.login-repair-start\[hidden\]\{display:none;\}/);
  assert.match(auth, /_agaiLoginRepairRecordFailure\(reason\)/);
  assert.match(auth, /_agaiLoginRepairRecordFailure\('service'\)/);

  const button = {hidden: false, disabled: true};
  const panel = {hidden: false};
  const context = {
    document: {getElementById: id => id === 'login-repair-start' ? button : id === 'login-repair-panel' ? panel : null},
    PERSONNEL_ONLINE_GATE: true,
  };
  const start = source.indexOf("const _agaiLoginRepairStart=document.getElementById('login-repair-start');");
  assert.ok(start >= 0);
  vm.runInNewContext(source.slice(start)
    + '\nglobalThis.diagnostic={failure:_agaiLoginRepairRecordFailure,reset:_agaiLoginRepairResetFailures};', context);
  assert.equal(button.hidden, true);
  assert.equal(context.diagnostic.failure('network'), false);
  assert.equal(button.hidden, true);
  assert.equal(context.diagnostic.failure('data'), true);
  assert.equal(button.hidden, false);
  assert.equal(button.disabled, false);
  assert.equal(context.diagnostic.failure('refused'), false);
  assert.equal(button.hidden, true);
  assert.equal(panel.hidden, true);
  assert.equal(context.diagnostic.failure('service'), false);
  assert.equal(context.diagnostic.failure('busy'), false);
  assert.equal(context.diagnostic.failure('storage'), false);
  context.diagnostic.reset();
  assert.equal(button.hidden, true);
});
