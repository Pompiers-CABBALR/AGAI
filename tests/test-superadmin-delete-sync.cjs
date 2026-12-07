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
const rejectedSource = extract('async function _rcResolveAtomicRejection(', 'async function _rcSendRowsWithIsolation(');
const purgeGuardSql = fs.readFileSync(path.join(__dirname, '../supabase/migrations/20261207191307_guard_controlled_operational_purge.sql'), 'utf8');
const purgeRpcSql = fs.readFileSync(path.join(__dirname, '../supabase/migrations/20261207192154_guard_purged_operational_rpc.sql'), 'utf8');

async function main() {
  assert.match(purgeGuardSql, /purged_operational_record_ids[\s\S]*enable row level security/i);
  assert.match(purgeGuardSql, /revoke all on agai_private\.purged_operational_record_ids from public, anon, authenticated/i);
  assert.match(purgeGuardSql, /before insert on public\.records/i);
  assert.match(purgeRpcSql, /if exists \(select 1 from agai_private\.purged_operational_record_ids[\s\S]*AGAI_PURGED_RECORD/i);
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

  context._agaiFetchWithTimeout = async () => ({ ok: true, json: async () => [] });
  const physicallyGone = await context.send([{ id, caserne: 'STATION_A', type: 'iv', data: { id: original.id }, deleted: true }], 'superadmin');
  assert.equal(physicallyGone.succeeded.length, 1, 'une suppression douce en file est acquittée après confirmation RPC');
  assert.equal(physicallyGone.failures.length, 0);
  context._rcSendAtomicOperationalRow = async () => ({ ok:false, status:409, detail:'AGAI_DELETE_TARGET_MISMATCH' });
  const hiddenByRls = await context.send([{ id, caserne:'STATION_A', type:'iv', data:{ id:original.id }, deleted:true }], 'superadmin');
  assert.equal(hiddenByRls.succeeded.length, 0, 'une fiche simplement invisible ne doit pas être acquittée');
  assert.match(hiddenByRls.failures[0].detail, /TARGET_MISMATCH/);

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

  const purgedPending = new Set([id]);
  const localStation = { ivs: [{ id: original.id }], pilpIvs: [] };
  const purgedOutbox = [];
  const rejected = {
    CASERNE_DATA: { STATION_A: localStation }, CURRENT_CASERNE_ID: 'STATION_A',
    _rcPendingDirty: purgedPending, _rcOutboxDelete: async ids => purgedOutbox.push(...ids),
    _rcClearDeferred: () => {}, _rcPersistPendingDirty: () => {},
    _rcRequestRealtimePull: () => {}, syncCaserneContext: () => {}, showToast: () => {},
  };
  vm.runInNewContext(rejectedSource + '\nglobalThis.resolve=_rcResolveAtomicRejection;', rejected);
  const handled = await rejected.resolve({ row: { id, caserne:'STATION_A', type:'iv', data:{ id:original.id }, _atomicEligible:true }, detail:'AGAI_PURGED_RECORD' });
  assert.equal(handled, true);
  assert.equal(localStation.ivs.length, 0, 'la vieille fiche est retirée localement');
  assert.equal(purgedPending.has(id), false, 'la file de synchronisation est débloquée');
  assert.deepEqual(purgedOutbox, [id]);
}

main().then(() => console.log('Suppressions SA : file, RPC, reprise et non-résurrection vérifiés.'))
  .catch(error => { console.error(error); process.exitCode = 1; });
