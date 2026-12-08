const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('le mode pluie n’est plus proposé, mais la saisie de l’exposition reste disponible', () => {
  const html = read('index.html');
  const admin = read('modules/05-admin-js-partie-1-2-vues-globales-superadmin.js');
  const interventions = read('modules/08-interventions-js.js');

  assert.doesNotMatch(html, /id="rain-mode-zone"/);
  assert.doesNotMatch(admin, /MODE PLUIE|saSetRainModeAllowed/);
  assert.doesNotMatch(interventions, /renderRainModeZone|activateRainMode|deactivateRainMode/);
  assert.match(html, /Exposition du nid aux précipitations/);
  for (const value of ['protege', 'partiel', 'expose', 'inconnu']) {
    assert.match(html, new RegExp('data-rain-value="' + value + '"'));
  }
});

for (const file of ['modules/07-appel-js.js', 'app.js']) {
  test(`l’exposition reste visible dans la fiche avec ${file}`, () => {
    const source = read(file);
    const start = source.indexOf('function rainCompatibilityState(value){');
    const end = source.indexOf('function selectRainCompatibilityEdit(', start);
    assert.ok(start >= 0 && end > start);
    const context = {
      isPilpIntervention: () => false,
      interventionNids: iv => iv.nids,
      escHtml: value => String(value),
      isAdminModeActive: () => false,
      canCurrentUserManageOperationalOptions: () => false,
      rainModeIsActive: () => { throw new Error('Le mode pluie ne doit plus intervenir'); },
    };
    vm.runInNewContext(source.slice(start, end), context);
    const intervention = { id: 'TEST', nids: [{ nature: 'Frelons', pluie: 'expose' }] };
    assert.match(context.interventionRainBadgeHTML(intervention), /Nid exposé/);
    assert.match(context.interventionRainCardHTML(intervention), /Exposition aux précipitations/);
    assert.doesNotMatch(context.interventionRainBadgeHTML(intervention), /vigilance si pluie soutenue/);
  });
}
