const assert = require('node:assert/strict');
const { mergeHistories, reconcileJournal } = require('../sync/history-merge');

const base = {
  operations: [], saleHistory: [], portfolioMatches: {}, portfolioExcluded: {},
  portfolioResets: {}, saldoUSDT: 100, saldoEUR: 0, saldoHistory: {},
  futuresOps: [], futuresSaldo: 0, symbols: ['BTC']
};
const spot = { ...base, operations: [{ id: 1 }], saldoUSDT: 90 };
const futures = { ...base, futuresOps: [{ id: 2 }] };
const edit = { ...spot, operations: [{ id: 1, notes: 'Local' }] };
const remove = { ...spot, operations: [], saldoUSDT: 100 };
const entry = (id, parents, history) => ({ id, parents, history });

const merged = mergeHistories(base, spot, futures);
assert.deepEqual(merged.history, { ...spot, futuresOps: futures.futuresOps });
assert.deepEqual(mergeHistories(spot, edit, edit).history, edit);
assert.equal(mergeHistories(spot, edit, remove).conflicts[0].group, 'spot');
assert.equal(mergeHistories(base, spot, { ...base, saldoUSDT: 200 }).conflicts[0].group, 'spot');
assert.equal(mergeHistories(
  { ...base, portfolioMatches: { 1: [], 2: [] } },
  { ...base, portfolioMatches: { 2: [], 1: [] } },
  futures
).conflicts.length, 0);

const root = entry('root', [], base);
const a = entry('a', ['root'], spot);
const b = entry('b', ['root'], futures);
assert.deepEqual(reconcileJournal([a, b, root, a]), {
  parents: ['a', 'b'], history: merged.history, conflicts: []
});
const reconciliation = entry('c', ['a','b'], merged.history);
assert.deepEqual(reconcileJournal([b, reconciliation, root, a]).parents, ['c']);
assert.equal(reconcileJournal([root, a, entry('other', [], futures)]).conflicts[0].group, 'common-base');
assert.equal(reconcileJournal([root, a, b, entry('third', ['root'], base)]).conflicts[0].group, 'multiple-revisions');
assert.throws(() => reconcileJournal([a]), /Falta una revisión/);
assert.throws(() => reconcileJournal([entry('a', ['b'], base), entry('b', ['a'], base)]), /ciclo/);
assert.throws(() => reconcileJournal([root, a, { ...a, history: futures }]), /identificador/);
console.log('Conciliación de revisiones: todas las comprobaciones pasaron.');
