const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

for (const file of ['modules/17-animal-js.js', 'app.js']) {
  const source = fs.readFileSync(file, 'utf8');
  const guardStart = source.indexOf('function _rcSameOperationalDataExceptServerRevision(');
  const guardEnd = source.indexOf('function _rcDispoSlotKeys(', guardStart);
  const rejectStart = source.indexOf('async function _rcResolveAtomicRejection(');
  const rejectEnd = source.indexOf('async function _rcSendRowsWithIsolation(', rejectStart);
  assert.ok(guardStart >= 0 && guardEnd > guardStart && rejectStart >= 0 && rejectEnd > rejectStart);

  function harness(remoteData) {
    const calls = { deleted: [], replaced: [], toasts: [] };
    const id = 'CIS05__iv__APL-test';
    const pending = new Set([id]);
    const deferred = {};
    const localData = { id: 'APL-test', s: 'en-attente', _statusRevision: 0,
      _serverRevision: 1, _aplReservationKey: 'key', det: 'Ancien détail', obs: 'Note locale' };
    const context = {
      RC_REST: '/records', _sbHeaders: {}, CURRENT_CASERNE_ID: 'CIS05',
      _rcPendingDirty: pending, _rcDeferredDirty: deferred,
      _rcServerReceipts: new Set(), _rcDirtyGeneration: 0,
      _rcCanonicalSyncValue(value) {
        if (Array.isArray(value)) return value.map(context._rcCanonicalSyncValue);
        if (value && typeof value === 'object') return Object.fromEntries(
          Object.keys(value).sort().map(key => [key, context._rcCanonicalSyncValue(value[key])]));
        return value;
      },
      _rcSyncSignature: row => JSON.stringify(row.data),
      _rcSplitAll: () => [{ id, caserne: 'CIS05', type: 'iv', data: localData }],
      _buildDataObject: () => ({}), _rcTransportRow: row => row,
      _agaiFetchWithTimeout: async () => ({ ok: true, json: async () => remoteData ? [{ id, data: remoteData, deleted: false }] : [] }),
      _rcMergeOperationalInterventionVersions: (current, incoming) => ({ value: incoming, keptCurrentStatus: false }),
      _rcReplaceLocalOperationalRecord: (...args) => calls.replaced.push(args),
      _rcOutboxDelete: async ids => { calls.deleted.push(...ids); return true; },
      _rcPersistPendingDirty: () => {}, _rcPersistDeferredDirty: () => {},
      _rcClearDeferred: () => {}, _rcRememberCallReceipt: row => context._rcServerReceipts.add(row.id),
      _rcRowWritableHere: () => true,
      _rcScheduleRetry: () => {},
      agaiDeviceId: () => 'device-a',
      ensureOperationalStatusMetadata: () => {},
      showToast: message => calls.toasts.push(message),
      refreshOperationalInterventionViews: () => {},
      console, Date, Set, JSON, Number, String, encodeURIComponent
    };
    vm.runInNewContext(source.slice(guardStart, guardEnd) + source.slice(rejectStart, rejectEnd)
      + '\nglobalThis.guard=_rcProtectOperationalStatusRows;globalThis.resolve=_rcResolveAtomicRejection;', context);
    return { context, calls, id, localData, pending, deferred };
  }

  test(`${file}: une ancienne copie ne peut pas écraser la modification d'un second appareil`, async () => {
    const remote = { id: 'APL-test', s: 'en-attente', _statusRevision: 0,
      _serverRevision: 2, _aplReservationKey: 'key', det: 'Détail corrigé par B', obs: 'Ancienne note' };
    const h = harness(remote);
    const rows = await h.context.guard([{ id: h.id, caserne: 'CIS05', type: 'iv', data: h.localData, deleted: false }]);
    assert.equal(rows.length, 0, 'la copie périmée ne doit pas être envoyée');
    assert.equal(h.pending.has(h.id), true, 'la saisie locale doit rester récupérable');
    assert.equal(h.deferred[h.id].kind, 'local-conflict');
    assert.equal(h.calls.replaced.length, 0);
  });

  test(`${file}: une réponse perdue est rejouée avec la révision serveur, sans nouvelle fiche`, async () => {
    const h = harness({ ...harness().localData, _serverRevision: 2 });
    const rows = await h.context.guard([{ id: h.id, caserne: 'CIS05', type: 'iv', data: h.localData, deleted: false }]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].id, h.id);
    assert.equal(rows[0]._expectedRecordRevision, 2);
    assert.equal(rows[0].data._serverRevision, 2);
    assert.equal(h.pending.has(h.id), true, 'la file attend encore le reçu du RPC');
    assert.equal(h.context._rcServerReceipts.has(h.id), false);
    assert.deepEqual(h.calls.deleted, []);
  });

  test(`${file}: un rejet de révision conserve la fiche locale`, async () => {
    const h = harness({ id: 'APL-test', s: 'en-attente', _serverRevision: 2 });
    const result = await h.context.resolve({ row: {
      id: h.id, caserne: 'CIS05', type: 'iv', data: h.localData, _atomicEligible: true
    }, status: 409, detail: 'AGAI_RECORD_REVISION_CONFLICT' });
    assert.equal(result, false);
    assert.equal(h.pending.has(h.id), true);
    assert.equal(h.calls.deleted.length, 0);
    assert.equal(h.calls.replaced.length, 0);
  });

  test(`${file}: le reçu RPC ne remplace pas une nouvelle saisie faite pendant son attente`, async () => {
    const sendStart = source.indexOf('async function _rcSendAtomicOperationalRow(');
    assert.ok(sendStart > 0);
    const server = { id: 'APL-test', s: 'en-attente', _serverRevision: 2,
      _statusRevision: 0, obs: 'Note envoyée' };
    const local = { id: 'APL-test', s: 'en-attente', _serverRevision: 1,
      _statusRevision: 0, obs: 'Note envoyée' };
    const id = 'CIS05__iv__APL-test';
    const replacements = [];
    const context = {
      RC_ATOMIC_RPC: '/rpc', RC_REST: '/records', _sbHeaders: {}, APP_VERSION: 'test',
      _rcSyncSignature: row => JSON.stringify(row.data),
      _rcSplitAll: () => [{ id, caserne: 'CIS05', type: 'iv', data: { ...local } }],
      _buildDataObject: () => ({}),
      _rcReplaceLocalOperationalRecord: (...args) => { replacements.push(args); Object.assign(local, args[2]); },
      _agaiFetchWithTimeout: async () => {
        local.obs = 'Note corrigée pendant la réponse';
        return { ok: true, json: async () => ({ data: server }) };
      },
      agaiDeviceId: () => 'device-a', Date, Number, String, JSON
    };
    vm.runInNewContext('let _rcAtomicServerState="active",_rcAtomicServerCheckedAt=0;\n'
      + source.slice(source.indexOf('function _rcReportValidationReceiptComplete('),source.indexOf('function _rcDeferOperationalConflict('))
      + source.slice(sendStart, rejectStart)
      + '\nglobalThis.send=_rcSendAtomicOperationalRow;', context);
    const row = { id, caserne: 'CIS05', type: 'iv', data: { ...local },
      _localSignatureAtSend: JSON.stringify(local), _expectedRecordRevision: 1 };
    const result = await context.send(row, 'alice');
    assert.equal(result.ok, true);
    assert.equal(local.obs, 'Note corrigée pendant la réponse');
    assert.equal(local._serverRevision, 2);
    assert.equal(replacements.length, 1);
  });
}
