const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../modules/17-animal-js.js'), 'utf8');
function extract(from, to) {
  const start = source.indexOf(from), end = source.indexOf(to, start + from.length);
  assert.ok(start >= 0 && end > start, `${from} introuvable`);
  return source.slice(start, end);
}
const sendSource = extract('async function _rcSendRowsWithIsolation(', 'async function _rcPush(');
const reconcileSource = extract('async function _rcReconcileOutboxWithRemote(', 'async function _rcFetchRemoteRowsForPending(');
const atomicSource = extract('async function _rcSendAtomicOperationalRow(', 'async function _rcResolveAtomicRejection(');

async function main() {
  const original = { id: 'test-intervention', s: 'en-attente', _statusRevision: 0, _serverRevision: 1 };
  const id = 'STATION_A__iv__' + original.id;
  const tombstone = { id, caserne: 'STATION_A', type: 'iv', data: { id: original.id, _deleted: true }, deleted: true };
  const sent = [];
  const context = {
    PERSONNEL_ONLINE_GATE: true, RC_REST: '/records', _sbHeaders: {},
    _agaiFetchWithTimeout: async () => ({ ok: true, json: async () => [{ id, caserne: 'STATION_A', type: 'iv', data: original, deleted: false }] }),
    _rcSendAtomicOperationalRow: async row => { sent.push({ deleted: row.deleted, data: row.data, expected: row._expectedRecordRevision }); return { ok: true }; },
  };
  vm.runInNewContext(sendSource + '\nglobalThis.send=_rcSendRowsWithIsolation;', context);
  const result = await context.send([tombstone], 'superadmin');
  assert.equal(result.succeeded.length, 1);
  assert.equal(result.failures.length, 0);
  assert.equal(sent.length, 1, 'suppression transmise au RPC, pas au REST standard');
  assert.equal(sent[0].deleted, true);
  assert.equal(sent[0].data.id, original.id);
  assert.equal(sent[0].expected, 1);

  const alreadyDeleted = { id, caserne: 'STATION_A', type: 'iv', data: original, deleted: true };
  context._agaiFetchWithTimeout = async () => ({ ok: true, json: async () => [alreadyDeleted] });
  const retry = await context.send([{ id, caserne: 'STATION_A', type: 'iv', data: { id: original.id }, deleted: true }], 'superadmin');
  assert.equal(retry.succeeded.length, 1, 'une suppression déjà reçue est acquittée');
  assert.equal(sent.length, 1, 'aucune deuxième écriture');

  context._agaiFetchWithTimeout = async () => ({ ok: true, json: async () => [{
    id, caserne: 'STATION_A', type: 'iv', data: { ...original, s: 'terminee', _numCaserne: 1 }, deleted: false,
  }] });
  const protectedResult = await context.send([{ id, caserne: 'STATION_A', type: 'iv', data: { id: original.id }, deleted: true }], 'superadmin');
  assert.equal(protectedResult.succeeded.length, 0);
  assert.match(protectedResult.failures[0].detail, /NUMBERED_RECORD/);

  const pending = new Set([id]);
  const removed = [];
  const reconciliation = {
    _rcPendingDirty: pending, _rcSyncSignature: () => '', _rcRememberCallReceipt: () => {},
    _rcClearDeferred: () => {}, _rcPersistPendingDirty: () => {},
    _rcOutboxDelete: async ids => removed.push(...ids),
  };
  vm.runInNewContext(reconcileSource + '\nglobalThis.reconcile=_rcReconcileOutboxWithRemote;', reconciliation);
  await reconciliation.reconcile([alreadyDeleted], [{ id, caserne: 'STATION_A', type: 'iv', deleted: true }]);
  assert.equal(pending.has(id), false);
  assert.deepEqual(removed, [id]);

  let restored = false;
  const atomic = {
    _rcAtomicServerState: 'active', _rcAtomicServerCheckedAt: Date.now(),
    PERSONNEL_ONLINE_GATE: true, RC_ATOMIC_RPC: '/rpc', _sbHeaders: {}, APP_VERSION: 'test',
    agaiDeviceId: () => 'device', _agaiFetchWithTimeout: async () => ({ ok: true, json: async () => ({ data: original }) }),
    _rcReplaceLocalOperationalRecord: () => { restored = true; },
  };
  vm.runInNewContext(atomicSource + '\nglobalThis.atomic=_rcSendAtomicOperationalRow;', atomic);
  const receipt = await atomic.atomic({ id, caserne: 'STATION_A', type: 'iv', data: original, deleted: true }, 'superadmin');
  assert.equal(receipt.ok, true);
  assert.equal(restored, false, 'le reçu de suppression ne ressuscite pas la fiche locale');
}

main().then(() => console.log('Suppressions SA : file, RPC, reprise et non-résurrection vérifiés.'))
  .catch(error => { console.error(error); process.exitCode = 1; });
