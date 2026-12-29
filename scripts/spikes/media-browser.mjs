// Isolated, synthetic browser experiment only. Identity verification is deliberately absent.
import * as mls from 'ts-mls';

const ensure = (ok, message) => { if (!ok) throw new Error(message); };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const bytes = text => new TextEncoder().encode(text);

async function group() {
  const cipherSuite = await mls.getCiphersuiteImpl('MLS_128_DHKEMP256_AES128GCM_SHA256_P256');
  const context = { cipherSuite, authService: mls.unsafeTestingAuthenticationService };
  const key = identity => mls.generateKeyPackage({
    cipherSuite, credential: { credentialType: mls.defaultCredentialTypes.basic, identity: bytes(identity) },
  });
  const [sender, receiver, outsider] = await Promise.all(['sender', 'receiver', 'outsider'].map(key));
  const create = pair => mls.createGroup({
    context, groupId: crypto.getRandomValues(new Uint8Array(16)),
    keyPackage: pair.publicPackage, privateKeyPackage: pair.privatePackage,
  });
  const state = await create(sender);
  const add = await mls.processKeyPackage({ context, state, keyPackage: receiver.publicPackage });
  const commit = await mls.createCommit({ context, state, extraProposals: [add] });
  const member = await mls.joinGroup({
    context, welcome: commit.welcome.welcome, keyPackage: receiver.publicPackage,
    privateKeys: receiver.privatePackage, ratchetTree: commit.newState.ratchetTree,
  });
  return { context, sender: commit.newState, member, outsider: await create(outsider) };
}

async function reject(action) {
  let rejected = false;
  try { await action(); } catch { rejected = true; }
  ensure(rejected, 'Unexpected acceptance');
}

export async function roundTrip(plaintext) {
  const { context, sender, member, outsider } = await group();
  const sent = await mls.createApplicationMessage({ context, state: sender, message: plaintext });
  const frame = mls.encode(mls.mlsMessageEncoder, sent.message);
  const receive = async (state, data, budget = 5_000_000) => {
    if (data.length > budget) throw new RangeError('Allocation budget exceeded');
    const message = mls.decode(mls.mlsMessageDecoder, data);
    ensure(message?.wireformat === mls.wireformats.mls_private_message, 'Invalid frame');
    return mls.processMessage({ context, state, message });
  };
  const corrupt = frame.slice();
  corrupt[corrupt.length - 1] ^= 1;
  await reject(() => receive(member, frame, 100));
  await reject(() => receive(outsider, frame));
  await reject(() => receive(member, corrupt));
  await reject(() => receive(member, frame.slice(0, -1)));
  const result = await receive(member, frame);
  ensure(result.message?.length === plaintext.length && result.message.every((v, i) => v === plaintext[i]), 'Mismatch');
  await reject(() => receive(result.newState, frame));
  return { data: result.message, wireBytes: frame.length };
}

async function record(stream, mimeType) {
  const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32_000 });
  const chunks = [];
  const stopped = new Promise((resolve, reject) => {
    recorder.ondataavailable = event => chunks.push(event.data);
    recorder.onstop = resolve;
    recorder.onerror = reject;
  });
  recorder.start();
  await wait(5000);
  recorder.stop();
  await stopped;
  const blob = new Blob(chunks, { type: recorder.mimeType });
  ensure(blob.size > 0, 'Empty recording');
  return blob;
}

async function playback(data, type) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const audio = new Audio(url);
  audio.muted = true;
  try {
    await audio.play();
    await wait(200);
    audio.pause();
    ensure(audio.currentTime > 0, 'Playback stalled');
    const seek = new Promise(resolve => audio.addEventListener('seeked', resolve, { once: true }));
    audio.currentTime = 1.25;
    await Promise.race([seek, wait(2000)]);
    ensure(!audio.seeking && Math.abs(audio.currentTime - 1.25) < 0.1, 'Seek failed');
    return audio.currentTime;
  } finally {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    URL.revokeObjectURL(url);
  }
}

window.runProbe = async () => {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const results = [];
  try {
    for (const type of ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4;codecs=mp4a.40.2']) {
      if (!MediaRecorder.isTypeSupported(type)) { results.push({ type, supported: false }); continue; }
      const blob = await record(stream, type);
      const { data, wireBytes } = await roundTrip(new Uint8Array(await blob.arrayBuffer()));
      const seek = await playback(data, blob.type);
      results.push({ type, recorded: blob.type, bytes: data.length, wireBytes, seek });
    }
    ensure(results.some(r => r.seek), 'No compatible audio path');
    return results;
  } finally {
    stream.getTracks().forEach(track => track.stop());
  }
};
