const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { createDriveJournal, createJournalOutbox } = require('../sync/drive-journal');

async function main() {
  const files = new Map();
  const storage = new Map();
  let token = 'test';
  let reserved = 0;
  let loseAcknowledgement = true;
  let conflictPayload;
  const json = (value, status = 200) => new Response(JSON.stringify(value), { status });
  const transport = createDriveJournal({
    folderId: 'test_folder',
    getToken: () => token,
    validateHistory: history => {
      assert.ok(Array.isArray(history.operations));
      return history;
    },
    randomId: () => 'boundary',
    digest: async payload => createHash('sha256').update(payload).digest('hex'),
    fetch: async (address, options) => {
      const url = new URL(address);
      assert.equal(options.headers.Authorization, 'Bearer test');
      if (url.pathname.endsWith('/generateIds')) return json({ ids: ['drive_' + ++reserved] });
      if (options.method === 'POST') {
        const [, metadata, payload] = options.body.split('\r\n\r\n');
        const { id, parents } = JSON.parse(metadata.split('\r\n')[0]);
        assert.deepEqual(parents, ['test_folder']);
        if (files.has(id)) return json({}, 409);
        files.set(id, payload.split('\r\n')[0]);
        if (loseAcknowledgement) {
          loseAcknowledgement = false;
          throw new Error('Conexión interrumpida después de escribir');
        }
        return json({ id });
      }
      if (url.searchParams.get('alt') === 'media') {
        return new Response(conflictPayload ?? files.get(url.pathname.split('/').at(-1)));
      }
      assert.match(url.searchParams.get('q'), /trashed=false/);
      const [first, second] = [...files.keys()];
      return url.searchParams.has('pageToken')
        ? json({ files: [{ id: second }] })
        : json({ files: [{ id: first }], nextPageToken: 'next' });
    }
  });
  const queue = () => createJournalOutbox({
    storage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
    key: 'test-outbox', transport, withLock: (_, run) => run()
  });
  const root = { id: 'root', parents: [], history: { operations: [] } };
  const next = { id: 'next', parents: ['root'], history: { operations: [{ id: 1 }] } };
  const outbox = queue();
  token = '';
  await outbox.enqueue(root);
  await outbox.enqueue(root);
  await assert.rejects(outbox.flush(), /Conecta Google/);
  assert.equal(await outbox.pending(), 1);
  token = 'test';
  await assert.rejects(outbox.flush(), /Conexión interrumpida/);
  assert.equal(reserved, 1);
  assert.equal(files.size, 1);
  conflictPayload = '{}';
  await assert.rejects(queue().flush(), /existente difiere/);
  assert.equal(await queue().pending(), 1);
  conflictPayload = undefined;
  await queue().flush();
  assert.equal(await outbox.pending(), 0);
  assert.equal(reserved, 1);
  await outbox.enqueue(next);
  await outbox.flush();
  assert.deepEqual(await transport.list(), [root, next]);
  await assert.rejects(transport.decode((await transport.encode(next)).replace('next', 'other')), /integridad/);
  storage.set('test-outbox', 'null');
  await assert.rejects(outbox.flush(), /cola local está dañada/);
  assert.equal(storage.get('test-outbox'), 'null');
  console.log('Transporte Drive y cola offline: todas las comprobaciones pasaron.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
