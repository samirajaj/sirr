// Test-only peers. The fixture supplies a trusted roster out of band.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(resolve('.local/sirr-m0/package.json'));
const mls = require('ts-mls');

export async function testGroup(names, id) {
  const cipherSuite = await mls.getCiphersuiteImpl('MLS_128_DHKEMP256_AES128GCM_SHA256_P256');
  const generate = identity => mls.generateKeyPackage({
    cipherSuite, credential: { credentialType: mls.defaultCredentialTypes.basic, identity: Buffer.from(identity) },
  });
  const packages = await Promise.all(names.map(generate));
  const pins = packages.map(pair => pair.publicPackage.leafNode.signaturePublicKey.slice());
  const matches = ({ credential, signaturePublicKey }) => credential.credentialType === mls.defaultCredentialTypes.basic &&
    names.some((name, i) => Buffer.from(name).equals(credential.identity) &&
      Buffer.from(pins[i]).equals(signaturePublicKey));
  const authService = {
    batchSize: 8,
    async validateCredentialBatch(groups) {
      return groups.flat().every(matches) ? { kind: 'ok' } : { kind: 'error', error: 'Unknown credential' };
    },
  };
  const context = { cipherSuite, authService };
  const [creator, ...guests] = packages;
  const state = await mls.createGroup({
    context, groupId: Buffer.from(id), keyPackage: creator.publicPackage, privateKeyPackage: creator.privatePackage,
  });
  const add = pair => mls.processKeyPackage({ context, state, keyPackage: pair.publicPackage });
  await assert.rejects(add(await generate(names[1])));
  const extraProposals = await Promise.all(guests.map(add));
  const commit = await mls.createCommit({ context, state, extraProposals });
  const members = await Promise.all(guests.map(pair => mls.joinGroup({
    context, welcome: commit.welcome.welcome, keyPackage: pair.publicPackage,
    privateKeys: pair.privatePackage, ratchetTree: commit.newState.ratchetTree,
  })));
  const clients = [commit.newState, ...members];
  for (const client of clients) {
    assert.ok(Buffer.from(id).equals(client.groupContext.groupId));
    const roster = mls.getGroupMembers(client);
    assert.equal(roster.length, names.length);
    assert.ok(roster.every(matches));
    assert.equal(new Set(roster.map(l => Buffer.from(l.credential.identity).toString())).size, names.length);
  }
  return {
    async send(index, data) {
      const sent = await mls.createApplicationMessage({ context, state: clients[index], message: data });
      clients[index] = sent.newState;
      return Buffer.from(mls.encode(mls.mlsMessageEncoder, sent.message));
    },
    async receive(index, frame) {
      const message = mls.decode(mls.mlsMessageDecoder, frame);
      assert.equal(message.wireformat, mls.wireformats.mls_private_message);
      const result = await mls.processMessage({ context, state: clients[index], message });
      assert.ok(result.message);
      clients[index] = result.newState;
      return Buffer.from(result.message);
    },
  };
}
