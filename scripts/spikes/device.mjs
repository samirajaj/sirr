// Isolated synthetic device state. The driver pins both identity keys before
// relaying packages. Neither the database nor the test listener receives keys.
import * as mls from 'ts-mls';

const encode = bytes => {
  let result = '';
  for (let i = 0; i < bytes.length; i += 8192) result += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(result);
};
const decode = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const text = value => new TextEncoder().encode(value);
let context, pair, state;
let pins;
const matches = ({ credential, signaturePublicKey }) =>
  credential.credentialType === mls.defaultCredentialTypes.basic &&
  pins.some(pin => pin.identity === encode(credential.identity) && pin.key === encode(signaturePublicKey));

export async function init(identity) {
  const cipherSuite = await mls.getCiphersuiteImpl('MLS_128_DHKEMP256_AES128GCM_SHA256_P256');
  const authService = { batchSize: 8, async validateCredentialBatch(batches) {
    return batches.flat().every(matches) ? { kind: 'ok' } : { kind: 'error', error: 'Unknown device' };
  } };
  context = { cipherSuite, authService };
  pair = await mls.generateKeyPackage({ cipherSuite,
    credential: { credentialType: mls.defaultCredentialTypes.basic, identity: text(identity) } });
  return { identity: encode(text(identity)), key: encode(pair.publicPackage.leafNode.signaturePublicKey),
    package: encode(mls.encode(mls.keyPackageEncoder, pair.publicPackage)) };
}

function validate(room) {
  const roster = mls.getGroupMembers(state);
  if (encode(state.groupContext.groupId) !== encode(text(room)) || roster.length !== pins.length ||
      !roster.every(matches) || new Set(roster.map(member => encode(member.credential.identity))).size !== pins.length) {
    throw new Error('Unexpected roster');
  }
}

export async function create({ room, roster }) {
  pins = roster;
  state = await mls.createGroup({ context, groupId: text(room),
    keyPackage: pair.publicPackage, privateKeyPackage: pair.privatePackage });
  const extraProposals = await Promise.all(roster.slice(1).map(peer => mls.processKeyPackage({
    context, state, keyPackage: mls.decode(mls.keyPackageDecoder, decode(peer.package)),
  })));
  const commit = await mls.createCommit({ context, state, extraProposals, ratchetTreeExtension: true });
  state = commit.newState;
  pair = null;
  validate(room);
  return encode(mls.encode(mls.mlsMessageEncoder, commit.welcome));
}

export async function join({ room, roster, welcome }) {
  pins = roster;
  state = await mls.joinGroup({ context,
    welcome: mls.decode(mls.mlsMessageDecoder, decode(welcome)).welcome,
    keyPackage: pair.publicPackage, privateKeys: pair.privatePackage });
  pair = null;
  validate(room);
}

export function discard() {
  context = pair = state = pins = null;
}

export async function seal(data) {
  const current = state;
  const sent = await mls.createApplicationMessage({ context, state, message: data });
  if (current !== state) throw new Error('Session changed');
  state = sent.newState;
  return mls.encode(mls.mlsMessageEncoder, sent.message);
}

export async function receive(frame) {
  const current = state;
  const message = mls.decode(mls.mlsMessageDecoder, frame);
  if (message?.wireformat !== mls.wireformats.mls_private_message) throw new Error('Invalid frame');
  const result = await mls.processMessage({ context, state, message });
  if (result.kind !== 'applicationMessage' || current !== state) throw new Error('Expected current private application data');
  const sender = mls.getLeafNodeAt(result.newState, result.senderLeafIndex);
  if (!matches(sender)) throw new Error('Unknown sender');
  state = result.newState;
  return { identity: encode(sender.credential.identity), message: result.message };
}

export async function open(frame) {
  return (await receive(frame)).message;
}

export const sendText = async value => encode(await seal(text(value)));
export const readText = async frame => new TextDecoder().decode(await open(decode(frame)));

const digest = async data => encode(new Uint8Array(await crypto.subtle.digest('SHA-256', data)));

export async function sealVoice(blob) {
  const object = await seal(new Uint8Array(await blob.arrayBuffer()));
  const envelope = await seal(text(JSON.stringify({ mime: blob.type, digest: await digest(object) })));
  return { object, envelope };
}

export async function openVoice(data, metadata) {
  const file = JSON.parse(await readText(metadata));
  if (file.digest !== await digest(data)) throw new Error('Unexpected object');
  return new Blob([await open(data)], { type: file.mime });
}
