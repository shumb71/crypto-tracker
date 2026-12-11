'use strict';

function createJournalWorkspace({ transport, outbox, readAnchor, writeAnchor, digest }) {
  function content(history) {
    const { lastSaved, ...data } = history;
    return data;
  }

  async function sync(local, pristine, selection) {
    const anchor = readAnchor();
    const history = content(local);
    const entries = await transport.list();
    if (anchor && !anchor.parents.every(id => entries.some(entry => entry.id === id))) {
      throw new Error('Falta la revisión local de referencia en Drive. Se conservan tus cambios.');
    }

    const current = reconcileJournal(entries);
    let parents = anchor?.parents ?? current.parents;
    const changed = anchor ? !same(anchor.history, history) : !pristine;
    if (selection) {
      if (!same(current.parents, selection.heads)) throw new Error('Drive ha cambiado. Vuelve a revisar el conflicto.');
      parents = current.parents;
    } else if (!anchor && current.parents.length && changed) {
      if (current.parents.length === 1 && same(content(current.history), history)) {
        return { ...current, apply: () => writeAnchor({ parents: current.parents, history }) };
      }
      return { ...current, conflicts: [{ group: 'first-connection' }], entries, local: history };
    }

    async function publish(nextHistory, nextParents) {
      const revision = {
        id: await digest(canonical({ parents: nextParents, history: nextHistory })),
        parents: nextParents, history: nextHistory
      };
      if (!entries.some(entry => entry.id === revision.id)) {
        await outbox.enqueue(revision);
        await outbox.flush();
        entries.push(revision);
      }
    }

    if (selection || changed || entries.length === 0) {
      await publish(selection ? selection.history : history, parents);
    }
    let result = reconcileJournal(entries);
    if (result.conflicts.length) return { ...result, entries, local: history };
    if (result.parents.length > 1) {
      await publish(content(result.history), result.parents);
      result = reconcileJournal(entries);
    }
    const confirmed = { parents: result.parents, history: content(result.history) };
    return { ...result, apply: () => writeAnchor(confirmed) };
  }

  return { sync };
}
