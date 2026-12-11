'use strict';

const journalFormat = 'crypto-tracker-journal-v1';
const safeId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(value);

function createDriveJournal({ folderId, fetch, getToken, validateHistory, randomId, digest }) {
  if (!safeId(folderId)) throw new Error('Carpeta de revisiones no válida.');
  const api = 'https://www.googleapis.com/drive/v3/';
  const upload = 'https://www.googleapis.com/upload/drive/v3/';
  const properties = { cryptoTrackerFormat: journalFormat };

  async function request(url, options = {}) {
    const token = getToken();
    if (!token) throw new Error('Conecta Google Drive para continuar.');
    const response = await fetch(url, {
      ...options,
      headers: { ...options.headers, Authorization: 'Bearer ' + token },
      cache: 'no-store'
    });
    if (getToken() !== token) throw new Error('La sesión de Drive ha cambiado.');
    return response;
  }

  function requireSuccess(response) {
    if (!response.ok) throw new Error('Drive HTTP ' + response.status);
    return response;
  }

  async function reserve() {
    const response = requireSuccess(await request(api + 'files/generateIds?count=1&space=drive&type=files'));
    const id = (await response.json()).ids?.[0];
    if (!safeId(id)) throw new Error('Drive no devolvió un identificador válido.');
    return id;
  }

  async function readPayload(id) {
    if (!safeId(id)) throw new Error('Identificador de Drive no válido.');
    return requireSuccess(await request(api + 'files/' + id + '?alt=media')).text();
  }

  async function encode(revision) {
    const payload = JSON.stringify(revision);
    return JSON.stringify({ format: journalFormat, payload, sha256: await digest(payload) });
  }

  async function decode(text) {
    const envelope = JSON.parse(text);
    if (envelope?.format !== journalFormat || typeof envelope.payload !== 'string' ||
        await digest(envelope.payload) !== envelope.sha256) {
      throw new Error('La integridad de una revisión de Drive no coincide.');
    }
    const revision = JSON.parse(envelope.payload);
    if (!safeId(revision?.id) || !Array.isArray(revision.parents) ||
        !revision.parents.every(safeId) || revision.parents.includes(revision.id) ||
        new Set(revision.parents).size !== revision.parents.length) {
      throw new Error('Cabecera de revisión no válida.');
    }
    return { ...revision, history: validateHistory(revision.history) };
  }

  async function publish({ fileId, payload }) {
    if (!safeId(fileId)) throw new Error('Identificador de Drive no válido.');
    const revision = await decode(payload);
    const boundary = 'ct-' + randomId();
    if (!safeId(boundary) || payload.includes(boundary)) throw new Error('Límite multipart no válido.');
    const metadata = JSON.stringify({
      id: fileId, name: revision.id + '.json', parents: [folderId],
      mimeType: 'application/json', appProperties: properties
    });
    const body = [
      '--' + boundary, 'Content-Type: application/json; charset=UTF-8', '', metadata,
      '--' + boundary, 'Content-Type: application/json', '', payload,
      '--' + boundary + '--', ''
    ].join('\r\n');
    const response = await request(upload + 'files?uploadType=multipart&fields=id', {
      method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body
    });
    if (response.status === 409) {
      if (await readPayload(fileId) !== payload) throw new Error('La revisión existente difiere del envío pendiente.');
    } else {
      requireSuccess(response);
      if ((await response.json()).id !== fileId) throw new Error('Drive no confirmó el archivo esperado.');
    }
  }

  async function list() {
    const ids = new Set();
    const seenTokens = new Set();
    let pageToken;
    do {
      const query = new URLSearchParams({
        q: "'" + folderId + "' in parents and trashed=false and appProperties has " +
          "{ key='cryptoTrackerFormat' and value='" + journalFormat + "' }",
        fields: 'nextPageToken,incompleteSearch,files(id)', pageSize: '100'
      });
      if (pageToken) query.set('pageToken', pageToken);
      const page = await requireSuccess(await request(api + 'files?' + query)).json();
      if (page.incompleteSearch || !Array.isArray(page.files)) throw new Error('La lista de Drive está incompleta.');
      for (const file of page.files) ids.add(file.id);
      pageToken = page.nextPageToken;
      if (pageToken && seenTokens.has(pageToken)) throw new Error('Drive repitió una página de revisiones.');
      seenTokens.add(pageToken);
    } while (pageToken);
    const entries = [];
    for (const id of ids) entries.push(await decode(await readPayload(id)));
    return entries;
  }

  return { reserve, encode, decode, publish, list };
}

// Use one outbox per workspace and device. Exclusive locking across tabs is
// supplied by the caller, alongside storage and the account-bound transport.
function createJournalOutbox({ storage, key, transport, withLock }) {
  const read = () => {
    const raw = storage.getItem(key);
    if (raw === null) return [];
    const queue = JSON.parse(raw);
    if (!Array.isArray(queue) || !queue.every(item => item && safeId(item.id) &&
        typeof item.payload === 'string' && (item.fileId === null || safeId(item.fileId)))) {
      throw new Error('La cola local está dañada. Se conserva para su recuperación.');
    }
    return queue;
  };
  const write = queue => storage.setItem(key, JSON.stringify(queue));

  async function enqueue(revision) {
    const payload = await transport.encode(revision);
    await transport.decode(payload);
    return withLock(key, async () => {
      const queue = read();
      const existing = queue.find(item => item.id === revision.id);
      if (existing && existing.payload !== payload) throw new Error('Ya existe otra revisión con ese identificador.');
      if (!existing) write([...queue, { id: revision.id, payload, fileId: null }]);
    });
  }

  async function flush() {
    return withLock(key, async () => {
      const queue = read();
      while (queue.length) {
        const item = queue[0];
        if (!item.fileId) {
          item.fileId = await transport.reserve();
          write(queue);
        }
        await transport.publish(item);
        queue.shift();
        write(queue);
      }
    });
  }

  async function pending() {
    return withLock(key, async () => read().length);
  }

  return { enqueue, flush, pending };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { createDriveJournal, createJournalOutbox };
}
