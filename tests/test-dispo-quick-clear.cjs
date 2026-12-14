const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'modules', '12-astreintes-js.js'), 'utf8');
const start = source.indexOf('function toggleDispoCell(');
const end = source.indexOf('function setAllDispoFor(', start);
assert.ok(start > 0 && end > start);

const listeners = new Map();
const timers = new Map();
let timerId = 0;
let changed = [];
let validated = false;
let allowed = true;
let clock = 100000;
const context = {
  window: {PointerEvent: true},
  document: {addEventListener: (type, listener) => listeners.set(type, listener)},
  DISPOS: {20261221: {agent: {"0_0": true}}},
  isDispoValidated: () => validated,
  dispoGranularityFor: () => 60,
  personnelDispoSlotAllowed: () => allowed,
  markDispoSlotsChanged: (_wk, _login, keys) => {changed.push(...keys); return true;},
  showToast: () => {throw Error('Unexpected warning');},
  setTimeout: (callback) => {const id = ++timerId; timers.set(id, callback); return id;},
  clearTimeout: id => timers.delete(id),
  Date: {now: () => clock},
  Math,
};
vm.createContext(context);
vm.runInContext(source.slice(start, end), context);

const cell = {
  dataset: {wk: '20261221', login: 'agent', d: '0', s: '0', val: 'true', canEdit: 'true'},
  style: {background: '#22C55E'},
  isConnected: true,
  closest: () => cell,
  setPointerCapture: () => {},
};
function pointer(type, options = {}) {
  const event = {target: cell, pointerType: type, button: 0, pointerId: 1,
    clientX: 2, clientY: 2, ctrlKey: false, preventDefault: () => {}, ...options};
  listeners.get('pointerdown')(event);
  listeners.get('pointerup')(event);
}
function reset(value) {
  context.DISPOS[20261221].agent['0_0'] = value;
  cell.dataset.val = String(value);
  cell.style.background = value ? '#22C55E' : '#EF4444';
  changed = [];
  clock += 1000;
}

pointer('mouse', {ctrlKey: true});
assert.equal(context.DISPOS[20261221].agent['0_0'], undefined);
assert.equal(cell.dataset.val, 'null');
assert.equal(cell.style.background, '#E5E7EB');
assert.deepEqual(changed, ['0_0']);
assert.equal(timers.size, 0);

reset(true);
pointer('touch');
assert.equal(context.DISPOS[20261221].agent['0_0'], true, 'first tap is deferred');
assert.equal(timers.size, 1);
pointer('touch');
assert.equal(context.DISPOS[20261221].agent['0_0'], undefined, 'double tap clears');
assert.equal(timers.size, 0);
assert.deepEqual(changed, ['0_0']);

reset(true);
pointer('touch');
const singleTap = [...timers.values()][0];
singleTap();
assert.equal(context.DISPOS[20261221].agent['0_0'], false, 'single tap still toggles');
assert.equal(cell.dataset.val, 'false');

reset(false);
validated = true;
pointer('mouse', {ctrlKey: true});
assert.equal(context.DISPOS[20261221].agent['0_0'], false, 'validated week cannot be cleared');
validated = false;
allowed = false;
pointer('mouse', {ctrlKey: true});
assert.equal(context.DISPOS[20261221].agent['0_0'], false, 'unavailable slot cannot be cleared');

assert.match(source, /planningEquipeGroups\(wk\).*?tone\|\|'autre'/s);
assert.match(source, /Astreinte forte.*?Astreinte faible.*?Hors astreinte/);
assert.match(source, /double-touchez-le sur smartphone ou faites Ctrl \+ clic gauche/);
console.log('Quick availability clearing and team on-call indicator: OK');
