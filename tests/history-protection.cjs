const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const script = html.split('<script>')[1].split('</script>')[0]
  .replace(/^loadData\(\);[\s\S]*?^setInterval\(fetchFng, 3600000\);/m, '');

function browser(search = '') {
  const storage = new Map();
  const elements = new Map();
  const messages = [];
  const context = vm.createContext({
    URL, URLSearchParams, TextEncoder, structuredClone, crypto: webcrypto,
    location: { search, href: 'https://example.test/' + search, assign: () => {} },
    confirm: () => true,
    alert: message => messages.push(message),
    document: { getElementById(id) {
      if (!elements.has(id)) elements.set(id, {});
      return elements.get(id);
    } },
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value)
    },
    setTimeout: () => 1, clearTimeout: () => {},
    fetch: async () => { throw new Error('Unmocked network request'); }
  });
  const run = code => vm.runInContext(code, context);
  run(fs.readFileSync(path.join(__dirname, '..', 'sync', 'history-merge.js'), 'utf8'));
  run(script);
  run('showToast = alert; renderOpsTable = populateSymSelects = renderSymChips = refreshAll = () => {}');
  return { context, elements, messages, storage, run };
}

const key = 'crypto_tracker_v2';
const operation = { id: 1, type: 'buy', sym: 'BTC', qty: 1, price: 100, date: '2026-01-01', notes: 'A & B < C' };
const response = (data, status = 200) => ({
  ok: status === 200, status, text: async () => data === null ? '' : JSON.stringify(data)
});

async function main() {
  const app = browser();
  app.storage.set(key, JSON.stringify({ operations: [operation] }));
  app.run('loadData(); saldoEUR = 10; scheduleSave()');
  assert.equal(JSON.parse(app.storage.get(key)).saldoEUR, 10);
  assert.equal(app.run('escapeHtml(operations[0].notes)'), 'A &amp; B &lt; C');
  assert.equal(app.run("validSymbol('BTC/USDT')"), false);

  const damaged = browser();
  damaged.storage.set(key, '{"operations":');
  damaged.run('loadData(); scheduleSave()');
  assert.equal(damaged.storage.get(key), '{"operations":');
  assert.equal(damaged.run('storageProtected'), true);

  const payload = JSON.stringify({ operations: [operation] });
  app.context.fileInput = { files: [] };
  const sha256 = await app.run('backupDigest(' + JSON.stringify(payload) + ')');
  const envelope = { format: 'crypto-tracker-backup', version: 1, payload, sha256 };
  app.context.fileInput.files = [{ text: async () => JSON.stringify(envelope) }];
  await app.run('reviewBackup(fileInput)');
  assert.equal(app.elements.get('openBackup').hidden, false);
  const before = app.storage.get(key);
  app.run('openBackupWorkspace()');
  assert.equal(app.storage.get(key), before);
  assert.equal(JSON.parse(app.storage.get(key + '_backup_workspace')).operations.length, 1);
  app.context.fileInput.files = [{ text: async () => JSON.stringify({ ...envelope, payload: '{"operations":[]}' }) }];
  await app.run('reviewBackup(fileInput)');
  assert.equal(app.elements.get('openBackup').hidden, true);

  const isolated = browser('?historial=copia');
  isolated.storage.set(key, before);
  isolated.run('loadData(); saldoEUR = 42; scheduleSave()');
  assert.equal(isolated.storage.get(key), before);
  assert.equal(isolated.elements.get('driveBtn').disabled, true);

  app.run("accessToken = 'test'; driveFileId = 'test'; findOrCreateFile = async () => driveFileId");
  app.context.fetch = async () => response({ operations: [] });
  await app.run('loadFromDrive()');
  assert.equal(app.run('operations.length'), 1);
  assert.equal(app.run('driveReady'), false);

  const remote = JSON.parse(JSON.stringify(app.run('snapshot()')));
  const reverseFields = record => Object.fromEntries(Object.entries(record).reverse());
  const reordered = reverseFields({
    ...remote, lastSaved: '21:08:03', operations: remote.operations.map(reverseFields)
  });
  app.context.fetch = async () => response(reordered);
  await app.run('loadFromDrive()');
  assert.equal(app.run('driveReady'), true);
  app.run('saldoEUR = 20; scheduleSave()');
  app.context.fetch = async (_, options) => options.method === 'PATCH' ? response(null, 401) : response(remote);
  await app.run('saveToDrive()');
  assert.match(app.messages.at(-1), /No se confirmó.*401/);
  assert.equal(app.run('lastSaved'), null);
  assert.equal(JSON.parse(app.storage.get(key)).saldoEUR, 20);

  app.run('driveReady = true');
  let writes = 0;
  app.context.fetch = async (_, options) => {
    if (options.method === 'PATCH') writes++;
    return response({ ...remote, saldoEUR: 15 });
  };
  await app.run('saveToDrive()');
  assert.equal(writes, 0);
  assert.match(app.messages.at(-1), /otro dispositivo/);

  app.run('driveReady = true');
  app.context.fetch = async (_, options) => {
    if (options.method !== 'PATCH') return response(remote);
    assert.equal(JSON.parse(options.body).saldoEUR, 20);
    return response({});
  };
  await app.run('saveToDrive()');
  assert.match(app.messages.at(-1), /Guardado en Drive/);
  assert.ok(app.run('lastSaved'));

  const storageError = browser();
  storageError.context.localStorage.setItem = () => { throw new Error('quota'); };
  storageError.run('loadData(); scheduleSave()');
  assert.match(storageError.elements.get('storageStatus').textContent, /No se pudo guardar/);
  console.log('Protección del historial: todas las comprobaciones pasaron.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
