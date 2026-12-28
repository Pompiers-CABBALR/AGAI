const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');

for (const file of ['modules/05-admin-js-partie-1-2-vues-globales-superadmin.js', 'app.js']) {
  test(`statistiques globales : État-Major puis casernes alphabétiques (${file})`, () => {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    const start = source.indexOf('function renderGlobalStats(){');
    const end = source.indexOf('let ccAnnee=', start);
    assert.ok(start >= 0 && end > start);

    const stations = [
      { id: 'CIS05', code: 'LAP', nom: 'UT Lapugnoy', couleur: '#a00' },
      { id: 'CIS04', code: 'ISB', nom: 'UT Isbergues', couleur: '#0a0' },
      { id: 'EMAJ', code: 'ÉTAT-MAJOR', nom: 'État-Major', couleur: '#00a' },
      { id: 'CIS01', code: 'CUI', nom: 'UT Cuinchy', couleur: '#aaa' },
    ];
    const data = {
      CIS05: { ivs: [{}] },
      CIS04: { ivs: [] },
      EMAJ: { ivs: [{}, {}, {}] },
      CIS01: { ivs: [{}, {}] },
    };
    const context = {
      CASERNES: stations,
      CASERNE_DATA: data,
      OP_CASERNES: () => stations.filter(station => station.id !== 'EMAJ'),
      sortedCasernesForDisplay: list => list.slice().sort((a, b) => {
        if (a.id === 'EMAJ') return -1;
        if (b.id === 'EMAJ') return 1;
        return a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' });
      }),
      isInterventionComptabilisee: () => true,
      statsInterventionInPeriod: () => true,
    };
    const helpers=fs.readFileSync(path.join(root,'modules/02-auth-js-partie-1-2-structure-casernes-numerotation.js'),'utf8');
    vm.runInNewContext(helpers.slice(helpers.indexOf('const PILP_STAT_NATURE='),helpers.indexOf('function statsCommunesIntervenuesEnPremier('))+source.slice(start,end),context);
    const html = context.renderGlobalStats();
    const names = ['État-Major', 'UT Cuinchy', 'UT Isbergues', 'UT Lapugnoy'];
    const positions = names.map(name => html.indexOf(name));
    assert.ok(positions.every(position => position >= 0));
    assert.deepEqual(positions, positions.slice().sort((a, b) => a - b));
    assert.match(html, /État-Major[\s\S]*?<td style="padding:8px;text-align:center;font-weight:700;">3<\/td>/);
    assert.deepEqual(stations.map(station => station.id), ['CIS05', 'CIS04', 'EMAJ', 'CIS01']);
  });
}
