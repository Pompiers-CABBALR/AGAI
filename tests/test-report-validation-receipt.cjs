const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

for (const file of ['modules/17-animal-js.js', 'app.js']) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const start = source.indexOf('async function _rcSendAtomicOperationalRow(');
  const end = source.indexOf('async function _rcResolveAtomicRejection(', start);
  assert.ok(start >= 0 && end > start, `${file}: fonction RPC introuvable`);
  const metadataStart=source.indexOf('function _rcReportValidationReceiptComplete(');
  const metadataEnd=source.indexOf('function _rcDeferOperationalConflict(',metadataStart);
  assert.ok(metadataStart>=0&&metadataEnd>metadataStart);

  function harness(receipt) {
    const calls = [];
    const replaced = [];
    const pulls = [];
    const context = {
      _rcAtomicServerState: 'active', _rcAtomicServerCheckedAt: 0,
      RC_ATOMIC_RPC: 'https://example.invalid/rpc', RC_REST: 'https://example.invalid/records',
      _sbHeaders: {}, APP_VERSION: 'test', agaiDeviceId: () => 'device',
      _rcReplaceLocalOperationalRecord: (...args) => replaced.push(args),
      _rcRequestRealtimePull: delay => pulls.push(delay),
      console: { warn: () => {} },
      _agaiFetchWithTimeout: async (url, options, timeout) => {
        calls.push({ url, timeout });
        if (url.endsWith('/rpc')) return { ok: true, json: async () => ({ data: receipt.rpc }) };
        if (receipt.error) throw new Error('lecture indisponible');
        return { ok: true, json: async () => receipt.server ? [receipt.server] : [] };
      },
    };
    vm.runInNewContext(source.slice(metadataStart,metadataEnd)+source.slice(start, end) + '\nglobalThis.send=_rcSendAtomicOperationalRow;', context);
    return { context, calls, replaced, pulls };
  }

  test(`${file}: relit le reçu horodaté et rafraîchit la fiche validée`, async () => {
    const local = {
      id: '588', s: 'terminee', _sdis: false, _hFin: '19:19',
      _crValide: true, _crClientValideAt: '2026-11-29T18:22:49.028Z',
    };
    const server = { ...local, _crValideAt: '2026-11-29T18:22:49.330492+00:00', _crValidePar: 'agr=chef',
      _crDateValidation:'2026-11-29 19:22',_crValidationDateLimite:'2026-12-05' };
    const h = harness({ rpc: local, server: { id: 'CIS05__iv__588', caserne: 'CIS05', type: 'iv', deleted: false, data: server } });
    const row = { id: 'CIS05__iv__588', caserne: 'CIS05', type: 'iv', data: { ...local } };
    assert.equal((await h.context.send(row, 'chef')).ok, true);
    assert.equal(h.calls.length, 2);
    assert.match(h.calls[1].url, /id=eq\.CIS05__iv__588/);
    assert.equal(h.calls[1].timeout, 8000);
    assert.equal(row.data._crValideAt, server._crValideAt);
    assert.equal(row.data._crDateValidation,server._crDateValidation);
    assert.equal(row.data._crValidationDateLimite,server._crValidationDateLimite);
    assert.equal(row.data._hFin, '19:19');
    assert.equal(row._reportReceiptRefreshed, true);
    assert.equal(h.replaced.at(-1)[2]._crValidePar, 'agr=chef');
    assert.deepEqual(h.pulls, []);
    assert.match(source, /pushedRows\.some\(function\(row\)\{return row\._reportReceiptRefreshed;\}\)[\s\S]*?rI\(\);[\s\S]*?rHist\(\);/);
  });

  test(`${file}: une lecture du reçu en échec ne fait pas échouer le rapport`, async () => {
    const local = { id: '588', _sdis: false, _crValide: true, _crClientValideAt: '2026-11-29T18:22:49.028Z' };
    const h = harness({ rpc: local, error: true });
    const row = { id: 'CIS05__iv__588', caserne: 'CIS05', type: 'iv', data: { ...local } };
    assert.equal((await h.context.send(row, 'chef')).ok, true);
    assert.equal(row._reportReceiptRefreshed, undefined);
    assert.deepEqual(h.pulls, [0]);
  });

  test(`${file}: ignore un reçu qui ne correspond pas à la validation demandée`, async () => {
    const local = { id: '588', _sdis: false, _crValide: true, _crClientValideAt: '2026-11-29T18:22:49.028Z' };
    const stale = { ...local, _crClientValideAt: '2026-11-29T17:00:00.000Z', _crValideAt: '2026-11-29T17:00:01Z', _crValidePar: 'agr=chef',
      _crDateValidation:'2026-11-29 18:00',_crValidationDateLimite:'2026-12-05' };
    const h = harness({ rpc: local, server: { id: 'CIS05__iv__588', caserne: 'CIS05', type: 'iv', deleted: false, data: stale } });
    const row = { id: 'CIS05__iv__588', caserne: 'CIS05', type: 'iv', data: { ...local } };
    assert.equal((await h.context.send(row, 'chef')).ok, true);
    assert.equal(row._reportReceiptRefreshed, undefined);
    assert.equal(row.data._crValideAt, undefined);
    assert.deepEqual(h.pulls, [0]);
  });

  test(`${file}: une écriture ordinaire ne provoque pas de lecture supplémentaire`, async () => {
    const local = { id: '588', _sdis: false, _crValide: false };
    const h = harness({ rpc: local });
    const row = { id: 'CIS05__iv__588', caserne: 'CIS05', type: 'iv', data: { ...local } };
    assert.equal((await h.context.send(row, 'chef')).ok, true);
    assert.equal(h.calls.length, 1);
  });
}
