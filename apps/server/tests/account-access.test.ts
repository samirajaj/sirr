import assert from 'node:assert/strict';
import test from 'node:test';
import { accountOrigin } from '@sirr/contracts';
import { username, verifier } from '../src/accounts/credentials.js';
import { cookieName, readCookie } from '../src/accounts/sessions.js';

test('managed access is opt-in and limited to the designated project on Vercel', () => {
  const local = { SIRR_ACCOUNTS_ORIGIN: 'https://localhost:4400/' };
  assert.equal(accountOrigin(local), 'https://localhost:4400');
  for (const value of ['', 'http://localhost', 'https://u:p@site.dev', 'https://site.dev/path', 'https://site.dev/?x']) {
    assert.equal(accountOrigin({ SIRR_ACCOUNTS_ORIGIN: value }), undefined);
  }
  const deployment = {
    ...local, VERCEL: '1', VERCEL_GIT_REPO_OWNER: 'samirajaj', VERCEL_GIT_REPO_SLUG: 'sirr',
    VERCEL_GIT_COMMIT_REF: 'main', VERCEL_ENV: 'production', VERCEL_PROJECT_PRODUCTION_URL: 'sirr-website.vercel.app',
  };
  assert.equal(accountOrigin(deployment), 'https://sirr-website.vercel.app');
  for (const name of Object.keys(deployment).filter(key => key.startsWith('VERCEL_'))) {
    assert.equal(accountOrigin({ ...deployment, [name]: 'preview' }), undefined);
  }
});

test('reject ambiguous cookies and invalid usernames before storage', () => {
  const token = 'z'.repeat(43);
  const cookie = cookieName + '=' + token;
  assert.equal(readCookie('other=value; ' + cookie), token);
  assert.throws(() => readCookie(cookie + '; ' + cookie));
  assert.throws(() => readCookie(cookie + '='));
  assert.equal(username('TEST-1'), 'test-1');
  for (const value of ['ab', ' ', 'a@b', 'a'.repeat(49), null]) assert.throws(() => username(value));
});

test('password records use separate random salts and enforce input limits', async () => {
  const sample = 'test credential for local checks';
  const first = await verifier(sample);
  const second = await verifier(sample);
  assert.equal(first.nonce.length, 16);
  assert.equal(first.digest.length, 32);
  assert.ok(!first.digest.equals(second.digest) && !first.nonce.equals(second.nonce));
  await assert.rejects(verifier('a'.repeat(14)));
  await assert.rejects(verifier('ك'.repeat(129)));
});
