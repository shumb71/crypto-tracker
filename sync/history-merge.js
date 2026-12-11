'use strict';

// A spot mutation may change operations, lot references and both cash balances.
// Keep that set atomic until balances can be derived from a ledger.
const groups = {
  spot: [
    'operations', 'saleHistory', 'portfolioMatches', 'portfolioExcluded',
    'portfolioResets', 'saldoUSDT', 'saldoEUR', 'saldoHistory'
  ],
  futures: ['futuresOps', 'futuresSaldo'],
  symbols: ['symbols']
};

function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value !== null && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(key =>
      JSON.stringify(key) + ':' + canonical(value[key])
    ).join(',') + '}';
  }
  return JSON.stringify(value);
}

function pick(history, fields) {
  return Object.fromEntries(fields.map(field => [field, history[field]]));
}

function same(a, b) {
  return canonical(a) === canonical(b);
}

function mergeHistories(base, local, remote) {
  const history = {};
  const conflicts = [];
  for (const [group, fields] of Object.entries(groups)) {
    const before = pick(base, fields);
    const left = pick(local, fields);
    const right = pick(remote, fields);
    if (same(left, right) || same(before, right)) Object.assign(history, left);
    else if (same(before, left)) Object.assign(history, right);
    else conflicts.push({ group, base: before, local: left, remote: right });
  }
  return conflicts.length ? { conflicts } : { history, conflicts };
}

// Journal entries are immutable snapshots. The caller validates the history
// schema and hashes before passing entries to this function.
function inspectJournal(entries) {
  const revisions = new Map();
  for (const entry of entries) {
    if (!entry || typeof entry.id !== 'string' || !entry.id ||
        !Array.isArray(entry.parents) || new Set(entry.parents).size !== entry.parents.length ||
        !entry.parents.every(parent => typeof parent === 'string' && parent !== entry.id)) {
      throw new Error('Cabecera de revisión no válida.');
    }
    if (revisions.has(entry.id) && !same(revisions.get(entry.id), entry)) {
      throw new Error('Dos revisiones distintas comparten identificador.');
    }
    revisions.set(entry.id, entry);
  }
  const remainingParents = new Map();
  const children = new Map();
  for (const entry of revisions.values()) {
    remainingParents.set(entry.id, entry.parents.length);
    for (const parent of entry.parents) {
      if (!revisions.has(parent)) throw new Error('Falta una revisión anterior. Vuelve a leer Drive.');
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent).push(entry.id);
    }
  }
  const ordered = [...revisions.keys()].filter(id => remainingParents.get(id) === 0);
  for (let index = 0; index < ordered.length; index++) {
    for (const child of children.get(ordered[index]) || []) {
      const count = remainingParents.get(child) - 1;
      remainingParents.set(child, count);
      if (count === 0) ordered.push(child);
    }
  }
  if (ordered.length !== revisions.size) throw new Error('El historial de revisiones contiene un ciclo.');
  const heads = [...revisions.keys()].filter(id => !children.has(id)).sort();
  return { revisions, heads };
}

function ancestorsOf(revisions, id) {
  const ancestors = new Set([id]);
  const pending = [id];
  for (let index = 0; index < pending.length; index++) {
    for (const parent of revisions.get(pending[index]).parents) {
      if (!ancestors.has(parent)) {
        ancestors.add(parent);
        pending.push(parent);
      }
    }
  }
  return ancestors;
}

function reconcileJournal(entries) {
  const { revisions, heads } = inspectJournal(entries);
  if (heads.length < 2) {
    return { parents: heads, history: revisions.get(heads[0])?.history, conflicts: [] };
  }
  if (heads.length > 2) return { parents: heads, conflicts: [{ group: 'multiple-revisions' }] };
  const [left, right] = heads;
  const rightAncestors = ancestorsOf(revisions, right);
  const shared = [...ancestorsOf(revisions, left)].filter(id => rightAncestors.has(id));
  const shadowed = new Set(shared.flatMap(id => revisions.get(id).parents));
  const bases = shared.filter(id => !shadowed.has(id));
  if (bases.length !== 1) return { parents: heads, conflicts: [{ group: 'common-base' }] };
  return { parents: heads, ...mergeHistories(
    revisions.get(bases[0]).history, revisions.get(left).history, revisions.get(right).history
  ) };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { mergeHistories, reconcileJournal };
}
