const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

for (const file of ['modules/07-appel-js.js', 'app.js']) {
  const source = fs.readFileSync(file, 'utf8');
  const start = source.indexOf('async function _appelQueueCreatedRecord(');
  const end = source.indexOf('async function enr(){', start);
  assert.ok(start >= 0 && end > start, `${file}: contrat de prise d'appel absent`);

  function harness(saveRow) {
    let now = 1000;
    const timers = [], persisted = [], toasts = [];
    const context = {
      USE_RECORDS: true,
      _rcId: (station, type, id) => `${station}__${type}__${id}`,
      _rcOutboxPutRows: async rows => { persisted.push(...rows); return saveRow; },
      _rcPendingDirty: new Set(),
      _rcServerReceipts: new Set(),
      _rcDirtyGeneration: 0,
      _rcPersistPendingDirty: () => {},
      _rcQueueOwner: 'CIS05__agent',
      CU: { l: 'agent' },
      Date: { now: () => now },
      setTimeout: (callback, delay) => { timers.push({ callback, delay }); },
      showToast: (message, kind) => { toasts.push({ message, kind }); }
    };
    vm.runInNewContext(source.slice(start, end)
      + '\nglobalThis.queue=_appelQueueCreatedRecord;globalThis.watch=_appelWatchServerReceipt;', context);
    return { context, timers, persisted, toasts, advance: ms => { now += ms; } };
  }

  test(`${file}: la fiche est durable avant d'être annoncée en attente`, async () => {
    const h = harness(true);
    const id = await h.context.queue('iv', { id: 'APL-test', _numApl: 'APL_2026_000001' }, 'CIS05');
    assert.equal(id, 'CIS05__iv__APL-test');
    assert.equal(h.persisted.length, 1);
    assert.equal(h.persisted[0].id, id);
    assert.equal(h.context._rcPendingDirty.has(id), true);
    const banner = { style: {}, dataset: {}, innerHTML: '' };
    h.context.watch(banner, id, 'CONFIRMÉ', 'EN ATTENTE');
    assert.equal(banner.innerHTML, 'EN ATTENTE');
    h.timers.shift().callback();
    assert.equal(banner.innerHTML, 'EN ATTENTE');
    h.context._rcPendingDirty.delete(id);
    h.timers.shift().callback();
    assert.equal(banner.innerHTML, 'EN ATTENTE', 'un marqueur nettoyé sans reçu serveur ne suffit pas');
    h.context._rcServerReceipts.add(id);
    h.timers.shift().callback();
    assert.equal(banner.innerHTML, 'CONFIRMÉ');
    h.timers.shift().callback();
    assert.equal(banner.style.display, 'none');
  });

  test(`${file}: stockage indisponible = aucune création annoncée`, async () => {
    const h = harness(false);
    await assert.rejects(h.context.queue('pilp', { id: 'PILP-test' }, 'CIS05'), /stockage local indisponible/);
    assert.equal(h.context._rcPendingDirty.size, 0);
    assert.match(source, /await _appelQueueCreatedRecord\('pilp',[\s\S]*?PILP_IVS\.unshift/);
    assert.match(source, /await _appelQueueCreatedRecord\('iv',[\s\S]*?IVS\.unshift/);
  });

  test(`${file}: panne ou changement de compte ne devient jamais un succès`, async () => {
    const h = harness(true);
    const id = await h.context.queue('iv', { id: 'appel' }, 'CIS05');
    const banner = { style: {}, dataset: {}, innerHTML: '' };
    h.context.watch(banner, id, 'CONFIRMÉ', 'EN ATTENTE');
    h.advance(11000);
    h.timers.shift().callback();
    assert.match(banner.innerHTML, /non confirmé par le serveur/);
    assert.equal(h.toasts.length, 1);
    h.context._rcQueueOwner = 'CIS06__autre';
    h.context._rcPendingDirty.clear();
    h.timers.shift().callback();
    assert.notEqual(banner.innerHTML, 'CONFIRMÉ');
  });
}

for (const file of ['modules/17-animal-js.js', 'app.js']) {
  const source = fs.readFileSync(file, 'utf8');
  const start = source.indexOf('function saveData(immediate){');
  const end = source.indexOf('// ── PUSH : écrit uniquement la caserne active ──', start);
  assert.ok(start >= 0 && end > start, `${file}: sauvegarde introuvable`);

  function saveHarness() {
    let finishQueue;
    const queued = new Promise(resolve => { finishQueue = resolve; });
    const calls = { push: 0, timer: null };
    const context = {
      CURRENT_CASERNE_ID: null,
      USE_RECORDS: true,
      USE_SUPABASE: false,
      _agaiLastDataSnapshot: {},
      _jbSaveTimer: null,
      _buildDataObject: () => ({}),
      _rcRepairDuplicateLocalRecordIds: () => {},
      _rcTrackChangedRecords: () => queued,
      _writeLocalCache: () => {},
      _rcPush: () => { calls.push++; return Promise.resolve(true); },
      window: { setTimeout: callback => { calls.timer = callback; return 1; } },
      clearTimeout: () => {},
      console
    };
    vm.runInNewContext(source.slice(start, end) + '\nglobalThis.save=saveData;', context);
    return { context, calls, finishQueue };
  }

  test(`${file}: l'envoi immédiat attend la file IndexedDB`, async () => {
    const h = saveHarness();
    const finished = h.context.save(true);
    assert.equal(h.calls.push, 0);
    h.finishQueue(true);
    await finished;
    assert.equal(h.calls.push, 1);
  });

  test(`${file}: l'envoi différé attend aussi la file IndexedDB`, async () => {
    const h = saveHarness();
    h.context.save(false);
    h.calls.timer();
    await Promise.resolve();
    assert.equal(h.calls.push, 0);
    h.finishQueue(true);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(h.calls.push, 1);
  });
}

for (const file of ['modules/17-animal-js.js', 'app.js']) {
  const source = fs.readFileSync(file, 'utf8');
  const start = source.indexOf('async function _rcReconcileOutboxWithRemote(');
  const end = source.indexOf('async function _rcFetchRemoteRowsForPending(', start);
  assert.ok(start >= 0 && end > start);
  const receiptStart = source.indexOf('function _rcRememberCallReceipt(row){');
  const receiptEnd = source.indexOf('let _rcForeignLoginPendingIds=', receiptStart);
  assert.ok(receiptStart >= 0 && receiptEnd > receiptStart);

  test(`${file}: seul un enregistrement retrouvé au serveur produit un reçu`, async () => {
    const receipts = new Set(), pending = new Set(['CIS05__iv__appel']);
    const context = {
      _rcServerReceipts: receipts, _rcPendingDirty: pending,
      _rcSyncSignature: row => JSON.stringify(row.data),
      _rcClearDeferred: () => {}, _rcOutboxDelete: async () => true,
      _rcPersistPendingDirty: () => {}, console, Set
    };
    vm.runInNewContext(source.slice(receiptStart, receiptEnd) + source.slice(start, end)
      + '\nglobalThis.reconcile=_rcReconcileOutboxWithRemote;', context);
    const local = { id: 'CIS05__iv__appel', type: 'iv', data: { _aplReservationKey: 'key', n: 'Feu' } };
    const changed = { ...local, data: { ...local.data, n: 'Autre' } };
    await context.reconcile([changed], [local]);
    assert.equal(receipts.has(local.id), false);
    assert.equal(pending.has(local.id), true);
    await context.reconcile([local], [local]);
    assert.equal(receipts.has(local.id), true);
    assert.equal(pending.has(local.id), false);
  });
}

for (const file of ['modules/07-appel-js.js', 'app.js']) {
  const source = fs.readFileSync(file, 'utf8');
  const start = source.indexOf('function rF(){');
  const end = source.indexOf('function updateH(){', start);
  assert.ok(start >= 0 && end > start);

  function resetHarness(recordId) {
    const banner = { style: { display: 'block' }, dataset: { agaiCallRecordId: recordId } };
    const context = {
      document: {
        getElementById: id => id === 'cm' ? banner : { style: {}, value: '', dataset: {} },
        querySelectorAll: () => []
      },
      renderAdditionalRequesterFields: () => {}, resetAppelPhones: () => {},
      resetReqAvailability: () => {}, resetAppelAnimals: () => {},
      resetAppelNids: () => {}, rc: () => {}, rNatures: () => {},
      NAT: [], toggleErpUrgence: () => {}, toggleAppelPriority: () => {}
    };
    vm.runInNewContext(source.slice(start, end) + '\nglobalThis.reset=rF;', context);
    context.reset();
    return banner;
  }

  test(`${file}: la remise à zéro conserve un appel en attente visible`, () => {
    assert.equal(resetHarness('CIS05__iv__APL-test').style.display, 'block');
    assert.equal(resetHarness('').style.display, 'none');
  });
}

test('le bandeau de confirmation reste visible dans les deux étapes de prise d’appel', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const banner = html.indexOf('id="cm"');
  const firstStep = html.indexOf('id="e1"');
  const secondStep = html.indexOf('id="e2"');
  assert.ok(banner >= 0 && banner < firstStep && firstStep < secondStep);
});

for (const file of ['modules/07-appel-js.js', 'app.js']) {
  const source = fs.readFileSync(file, 'utf8');
  const start = source.indexOf('let _appelEnrInFlight=false;');
  const end = source.indexOf('function annulerAppel(', start);
  assert.ok(start >= 0 && end > start);

  function callHarness({ pilp = false, durable = true, switchDuringQueue = false, priority = false } = {}) {
    const calls = { reset: 0, save: 0, clearKey: 0, rows: [], toasts: [] };
    const timers = [];
    const banner = { style: {}, dataset: {}, innerHTML: '' };
    const fields = {
      fa: { value: '1 rue du test' }, fa2: { value: '' },
      fo: { value: 'Prise d’appel' }, fr: { value: 'Requérant' },
      'chk-pilp-direct': { checked: pilp }, 'chk-sdis': { checked: false },
      'chk-erp': { checked: false },
      'chk-prioritaire': { checked: priority },
      'appel-priorite-motif': { value: priority ? 'Personne vulnérable exposée' : '' },
      cm: banner
    };
    const station = { ivs: [], pilpIvs: [] };
    const context = {
      document: { getElementById: id => fields[id] || null, querySelectorAll: () => [] },
      selNat: 'Épuisement', selC2: 'Commune', appelResumeAvisId: null,
      getAppelNids: () => pilp ? [{ hauteur: '3' }] : [], getAppelAnimals: () => [],
      vF: () => true, readInterventionGpsFields: () => ({ valid: true, coordinates: null }),
      hoA: null, getH: () => '2026-11-30T12:00:00.000Z', N: () => new Date(),
      formatInterventionStreetAddress: value => value,
      appelNaturePrioritaire: () => pilp ? 'Nid de frelons asiatiques' : 'Épuisement',
      pilpHeightNumber: Number, findActiveDuplicateIntervention: () => null,
      findMatchingPendingAvisPassages: () => [], IVS: station.ivs, PILP_IVS: station.pilpIvs,
      CURRENT_CASERNE_ID: 'CIS05', CU: { l: 'agent' },
      USE_RECORDS: true,
      allocateNewApl: async () => ({ apl: 'APL_2026_000001', actionKey: 'key' }),
      _captureAppelDetails: () => ({}), getAppelPhones: () => [],
      getReqAvailability: () => null, readAdditionalRequesterFields: () => [],
      incCallCounter: () => {}, nextPilpId: () => 'PILP-2026-001',
      makeInterventionRecordId: () => 'APL-test', mkTL: () => ({}),
      finaliserAvisRappeles: () => {}, CD: () => station,
      _jbEditLock: 0, addrSelectedCoords: null,
      _rcId: (cid, type, id) => `${cid}__${type}__${id}`,
      _rcOutboxPutRows: async rows => {
        calls.rows.push(...rows);
        if (switchDuringQueue) context.CU = { l: 'autre-agent' };
        return durable;
      },
      _rcPendingDirty: new Set(), _rcDirtyGeneration: 0,
      _rcServerReceipts: new Set(),
      _rcPersistPendingDirty: () => {}, _rcQueueOwner: 'CIS05__agent',
      showToast: (message, kind) => calls.toasts.push({ message, kind }),
      escHtml: value => value, saveData: () => { calls.save++; },
      clearAplCreationActionKey: () => { calls.clearKey++; },
      rF: () => { calls.reset++; }, rI: () => {}, rAccueil: () => {}, gS: () => {},
      setTimeout: (callback, delay) => timers.push({ callback, delay })
    };
    vm.runInNewContext(source.slice(start, end) + '\nglobalThis.createCall=enr;', context);
    return { context, calls, timers, banner, station };
  }

  for (const pilp of [false, true]) {
    test(`${file}: ${pilp ? 'PILP' : 'appel'} transmet la priorité et son motif`, async () => {
      const h = callHarness({ pilp, priority: true });
      await h.context.createCall();
      const row = pilp ? h.station.pilpIvs[0] : h.station.ivs[0];
      assert.equal(row._prioritaire, true);
      assert.equal(row._urgence, true);
      assert.equal(row._prioriteMotif, 'Personne vulnérable exposée');
    });

    test(`${file}: ${pilp ? 'PILP' : 'appel'} reste en attente avant acquittement serveur`, async () => {
      const h = callHarness({ pilp });
      await h.context.createCall();
      assert.equal(h.calls.rows.length, 1);
      assert.equal(h.calls.reset, 1);
      assert.equal(h.calls.save, 1);
      assert.equal(h.calls.clearKey, 1);
      assert.match(h.banner.innerHTML, /confirmation serveur en cours/);
      assert.doesNotMatch(h.banner.innerHTML, /Appel enregistré|PILP enregistrée/);
      assert.equal(pilp ? h.station.pilpIvs.length : h.station.ivs.length, 1);
      h.context._rcPendingDirty.delete(h.calls.rows[0].id);
      h.timers.shift().callback();
      assert.match(h.banner.innerHTML, /confirmation serveur en cours/);
      h.context._rcServerReceipts.add(h.calls.rows[0].id);
      h.timers.shift().callback();
      assert.match(h.banner.innerHTML, pilp ? /PILP enregistrée/ : /Appel enregistré/);
    });

    test(`${file}: ${pilp ? 'PILP' : 'appel'} conserve le formulaire si la file durable échoue`, async () => {
      const h = callHarness({ pilp, durable: false });
      await h.context.createCall();
      assert.equal(h.calls.reset, 0);
      assert.equal(h.calls.save, 0);
      assert.equal(h.calls.clearKey, 0);
      assert.equal(h.station.ivs.length + h.station.pilpIvs.length, 0);
      assert.match(h.calls.toasts[0].message, /stockage local indisponible/);
    });

    test(`${file}: ${pilp ? 'PILP' : 'appel'} ne passe pas dans un autre compte pendant l'écriture`, async () => {
      const h = callHarness({ pilp, switchDuringQueue: true });
      await h.context.createCall();
      assert.equal(h.calls.rows.length, 1);
      assert.equal(h.station.ivs.length + h.station.pilpIvs.length, 0);
      assert.equal(h.calls.reset, 0);
      assert.match(h.calls.toasts[0].message, /conservé dans la file/);
    });
  }
}
