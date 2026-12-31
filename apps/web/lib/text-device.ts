import { createMessage, decrypt, encrypt, generateKey, readKey, readMessage, readPrivateKey } from 'openpgp';
import type { TextDevice, TextRecord } from '@sirr/contracts';

export function encode(bytes: Uint8Array) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
export function decode(value: string) {
  return Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
}
type Stored = { wrapping: CryptoKey; iv: Uint8Array<ArrayBuffer>; sealed: ArrayBuffer; proof: string; pinned?: string };
const encoder = new TextEncoder();
const store = 'devices';

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('sirr-text-v1', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(store);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Device unavailable'));
  });
}

async function record(slot: string, value?: Stored): Promise<Stored | undefined> {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(store, value ? 'readwrite' : 'readonly');
      const records = tx.objectStore(store);
      const read = records.get(slot);
      read.onsuccess = () => {
        if (!value) return;
        // A second tab must not silently overwrite an existing device.
        if (read.result && read.result.proof !== value.proof) { tx.abort(); return; }
        records.put(value, slot);
      };
      tx.oncomplete = () => resolve(value ?? read.result);
      tx.onabort = () => reject(new Error('Device not stored'));
    });
  } finally { db.close(); }
}

export async function deviceFor(slot: string) {
  const additionalData = encoder.encode(slot);
  let stored = await record(slot);
  if (!stored) {
    const wrapping = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const { privateKey } = await generateKey({
      type: 'ecc', curve: 'nistP256', userIDs: [{ name: 'sirr' }], format: 'binary',
    });
    const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, wrapping, new Uint8Array(privateKey));
    privateKey.fill(0);
    stored = { wrapping, iv, sealed, proof: encode(crypto.getRandomValues(new Uint8Array(32))) };
    await record(slot, stored);
  }
  const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: stored.iv, additionalData }, stored.wrapping, stored.sealed);
  const key = await readPrivateKey({ binaryKey: new Uint8Array(bytes) });
  return { slot, privateKey: key, publicKey: encode(key.toPublic().write()), stored };
}

export type Device = Awaited<ReturnType<typeof deviceFor>>;

export async function verificationCode(room: string, local: Device, pair: TextDevice) {
  const roster = [[pair.id, local.publicKey], [pair.peer, pair.key]].sort(([a], [b]) => a! < b! ? -1 : 1);
  const payload = encoder.encode(JSON.stringify(['sirr-text-v1', room, roster]));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', payload));
  return Array.from(digest.subarray(0, 16), n => n.toString(16).padStart(2, '0')).join('').toUpperCase().match(/.{4}/g)!.join(' ');
}

export async function pin(local: Device, code: string) {
  const next = { ...local.stored, pinned: code };
  await record(local.slot, next);
  local.stored = next;
}

type Voice = { digest: string; format: string };
export const voiceFormats = ['audio/webm;codecs=opus'] as const;

export async function prepare(room: string, local: Device, pair: TextDevice, text: string, voice?: Voice) {
  if ((!text.trim() && !voice) || encoder.encode(text).length > 4096) throw Error();
  const command = crypto.randomUUID();
  const payload = JSON.stringify({ room, sender: pair.id, receiver: pair.peer, command, text, voice });
  const receiver = await readKey({ binaryKey: decode(pair.key) });
  if (receiver.isPrivate()) throw Error();
  const data = await encrypt({
    message: await createMessage({ text: payload }), format: 'binary',
    encryptionKeys: [local.privateKey.toPublic(), receiver], signingKeys: local.privateKey,
  });
  return { command, ciphertext: encode(data), peer: pair.peer };
}

export async function readLine(room: string, local: Device, pair: TextDevice, item: TextRecord) {
  const own = item.sender === pair.id;
  if (!own && item.sender !== pair.peer) throw Error();
  const sender = own ? local.privateKey.toPublic() : await readKey({ binaryKey: decode(pair.key) });
  const result = await decrypt({
    message: await readMessage({ binaryMessage: decode(item.ciphertext) }),
    decryptionKeys: local.privateKey, verificationKeys: sender, expectSigned: true,
    config: { maxDecompressedMessageSize: 16384 },
  });
  if (result.signatures.length !== 1) throw Error();
  await result.signatures[0]!.verified;
  const content = JSON.parse(result.data);
  if (content.room !== room || content.sender !== item.sender || content.command !== item.command ||
      content.receiver !== (own ? pair.peer : pair.id) || typeof content.text !== 'string' ||
      encoder.encode(content.text).length > 4096) throw Error();
  const voice: Voice | undefined = content.voice;
  if (voice || item.attachment) {
    if (!voice || !item.attachment || content.text !== '' || typeof voice.digest !== 'string' ||
        !/^[\w-]{43}$/.test(voice.digest) || voice.format !== voiceFormats[0]) throw Error();
  }
  return { text: content.text as string, at: item.at, mine: own, sequence: item.sequence, command: item.command,
    recording: voice && item.attachment ? { ...voice, attachment: item.attachment } : undefined };
}

const digest = async (data: Uint8Array) => encode(new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(data))));

export async function prepareVoice(room: string, local: Device, pair: TextDevice, blob: Blob) {
  if (!blob.size || blob.size > 490_000 || blob.type !== voiceFormats[0]) throw Error();
  const receiver = await readKey({ binaryKey: decode(pair.key) });
  if (receiver.isPrivate()) throw Error();
  const audio = await encrypt({
    message: await createMessage({ binary: new Uint8Array(await blob.arrayBuffer()) }),
    format: 'binary', encryptionKeys: [local.privateKey.toPublic(), receiver], signingKeys: local.privateKey,
  });
  if (audio.length > 500_000) throw Error();
  const manifest = await prepare(room, local, pair, '', { format: blob.type, digest: await digest(audio) });
  return { ...manifest, audio: encode(audio) };
}

export async function openVoice(local: Device, pair: TextDevice, mine: boolean, voice: Voice, audio: string) {
  if (typeof audio !== 'string' || audio.length > 666667) throw Error();
  const binary = decode(audio);
  if (voice.format !== voiceFormats[0] || await digest(binary) !== voice.digest) throw Error();
  const sender = mine ? local.privateKey.toPublic() : await readKey({ binaryKey: decode(pair.key) });
  const result = await decrypt({
    message: await readMessage({ binaryMessage: binary }), format: 'binary', decryptionKeys: local.privateKey,
    verificationKeys: sender, expectSigned: true, config: { maxDecompressedMessageSize: 500_000 },
  });
  if (result.signatures.length !== 1 || !result.data.length || result.data.length > 490_000) throw Error();
  await result.signatures[0]!.verified;
  return new Blob([new Uint8Array(result.data)], { type: voice.format });
}
