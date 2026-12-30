// Trial only. The caller must obtain the encrypted object through an authorized
// download on every playback. No offline playback or saved MLS group state.
type Frame = Uint8Array<ArrayBuffer>;
type Scope = {
  account: string; device: string; room: string; sequence: string; attachment: string;
};
type Entry = { key: CryptoKey; iv: Frame; sealed: ArrayBuffer; mime: string };
const limit = 5_000_000;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const encoder = new TextEncoder();
const invalid = (): never => { throw Error('INVALID_ARCHIVE'); };

function storageKey(scope: Scope) {
  if (![scope.account, scope.device, scope.room, scope.attachment].every(id => uuid.test(id)) ||
      !/^[1-9]\d{0,18}$/.test(scope.sequence)) return invalid();
  return JSON.stringify(['sirr.voice.v1', scope.account, scope.device, scope.room, scope.sequence, scope.attachment]);
}

async function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('sirr-local-voice', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('voice');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
}

async function transaction<T>(db: IDBDatabase, signal: AbortSignal, mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>) {
  signal.throwIfAborted();
  const tx = db.transaction('voice', mode);
  const cancel = () => { try { tx.abort(); } catch { /* Already committed. */ } };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = action(tx.objectStore('voice'));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error ?? Error('ABORTED'));
    });
  } finally { signal.removeEventListener('abort', cancel); }
}

export function archivedVoice(scope: Scope, open: (wire: Frame, envelope: string) => Promise<Blob>) {
  const id = storageKey(scope);
  return async (wire: Frame, envelope: string, signal: AbortSignal) => {
    signal.throwIfAborted();
    if (!wire.length || wire.length > limit || !envelope.length || envelope.length > 22_000) return invalid();
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', wire));
    function bind(mime: string) {
      if (typeof mime !== 'string' || mime.length > 120 || !/^audio\/(webm|mp4|ogg)(;|$)/.test(mime)) return invalid();
      return encoder.encode(JSON.stringify([id, envelope, [...hash], mime]));
    }
    const db = await database();
    try {
      const saved = await transaction<Entry | undefined>(db, signal, 'readonly', store => store.get(id));
      signal.throwIfAborted();
      if (saved !== undefined) {
        if (!(saved.key instanceof CryptoKey) || saved.key.extractable || !(saved.iv instanceof Uint8Array) ||
            saved.iv.length !== 12 || !(saved.sealed instanceof ArrayBuffer) ||
            saved.sealed.byteLength <= 16 || saved.sealed.byteLength > limit + 16) return invalid();
        const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: saved.iv, additionalData: bind(saved.mime) },
          saved.key, saved.sealed);
        try {
          signal.throwIfAborted();
          return new Blob([data], { type: saved.mime });
        } finally { new Uint8Array(data).fill(0); }
      }
      const audio = await open(wire, envelope);
      signal.throwIfAborted();
      if (!audio.size || audio.size > limit) return invalid();
      const additionalData = bind(audio.type);
      const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = await audio.arrayBuffer();
      try {
        signal.throwIfAborted();
        const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, key, data);
        const entry: Entry = { iv, sealed, key, mime: audio.type };
        await transaction(db, signal, 'readwrite', store => store.add(entry, id));
      } finally { new Uint8Array(data).fill(0); }
      signal.throwIfAborted();
      return audio;
    } finally { db.close(); }
  };
}
