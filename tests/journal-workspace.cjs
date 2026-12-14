const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const directory = path.join(__dirname, '..');
const context = vm.createContext({});
for (const filename of ['history-merge.js', 'drive-journal.js', 'journal-workspace.js']) {
  vm.runInContext(fs.readFileSync(path.join(directory, 'sync', filename), 'utf8'), context);
}
const base = {
  operations: [], saleHistory: [], portfolioMatches: {}, portfolioExcluded: {},
  portfolioResets: {}, saldoUSDT: 100, saldoEUR: 0, saldoHistory: {},
  futuresOps: [], futuresSaldo: 0, symbols: ['BTC']
};

async function main() {
  const remote = [];
  function device() {
    let anchor;
    let pending;
    const transport = { list: async () => [...remote] };
    const outbox = {
      enqueue: async revision => { pending = revision; },
      flush: async () => { remote.push(pending); pending = null; }
    };
    return context.createJournalWorkspace({
      transport, outbox,
      digest: async text => createHash('sha256').update(text).digest('hex'),
      readAnchor: () => anchor, writeAnchor: value => { anchor = value; }
    });
  }

  const mac = device();
  const phone = device();
  const root = await mac.sync(base, true);
  root.apply();
  assert.equal(remote.length, 1);
  (await phone.sync(base, true)).apply();

  const spot = { ...base, operations: [{ id: 1 }], saldoUSDT: 90 };
  const futures = { ...base, futuresOps: [{ id: 2 }] };
  (await mac.sync(spot, false)).apply();
  const merged = await phone.sync(futures, false);
  assert.equal(merged.history.operations[0].id, 1);
  assert.equal(merged.history.futuresOps[0].id, 2);
  assert.equal(merged.history.saldoUSDT, 90);
  merged.apply();
  (await mac.sync(spot, false)).apply();
  assert.equal(remote.length, 4);

  const edited = { ...merged.history, operations: [{ id: 1, notes: 'edited' }] };
  (await mac.sync(edited, false)).apply();
  const removed = { ...merged.history, operations: [], saldoUSDT: 100 };
  const conflict = await phone.sync(removed, false);
  assert.equal(conflict.conflicts[0].group, 'spot');
  assert.equal(conflict.parents.length, 2);
  await assert.rejects(phone.sync(removed, false, { heads: ['old'], history: removed }), /ha cambiado/);
  const healed = await phone.sync(removed, false, { heads: conflict.parents, history: removed });
  healed.apply();
  assert.equal(healed.history.operations.length, 0);
  assert.equal(healed.history.futuresOps.length, 1);
  assert.equal((await device().sync(removed, false)).conflicts.length, 0);

  const html = fs.readFileSync(path.join(directory, 'index.html'), 'utf8');
  assert.match(html, /<title>[^<]*v2\.14\.0-beta\.4<\/title>/);
  assert.match(html, /client_id: journalMode \? BETA_CLIENT_ID : CLIENT_ID/);
  assert.match(html, /const journalMode = journalAvailable &&/);
  for (const filename of ['history-merge.js', 'drive-journal.js', 'journal-workspace.js']) {
    assert.ok(html.includes('<script src="sync/' + filename + '"></script>'));
  }
  console.log('Beta de sincronización: dos dispositivos, cambios independientes y resolución de conflicto OK.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
