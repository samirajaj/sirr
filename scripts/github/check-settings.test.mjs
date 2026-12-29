import assert from 'node:assert/strict';
import test from 'node:test';
import { checkSettings } from './check-settings.mjs';

function fixture() {
  return {
    '': { default_branch: 'main', has_issues: true, allow_merge_commit: true },
    '/rules/branches/main': [
      { type: 'deletion' }, { type: 'non_fast_forward' },
      { type: 'pull_request', parameters: {
        required_approving_review_count: 0, require_code_owner_review: false,
        require_last_push_approval: false, required_review_thread_resolution: true,
        allowed_merge_methods: ['merge'],
      } },
      { type: 'required_status_checks', parameters: {
        strict_required_status_checks_policy: true,
        required_status_checks: [{ context: 'repository-checks', integration_id: 15368 }],
      } },
    ],
    '/codeowners/errors': { errors: [] },
    '/private-vulnerability-reporting': { enabled: true },
    '/vulnerability-alerts': null,
    '/automated-security-fixes': { enabled: true, paused: false },
  };
}

test('check only the expected settings endpoints without reading reports', () => {
  const responses = fixture();
  const calls = [];
  checkSettings(path => { calls.push(path); return responses[path]; });
  assert.deepEqual(calls, Object.keys(responses));
});

test('a missing guard, substituted check provider or impossible approval fails the review', () => {
  for (const modify of [
    rules => rules.shift(),
    rules => { rules[2].parameters.required_approving_review_count = 1; },
    rules => { rules[2].parameters.allowed_merge_methods = ['squash']; },
    rules => { rules[3].parameters.strict_required_status_checks_policy = false; },
    rules => { rules[3].parameters.required_status_checks[0].integration_id = 1; },
  ]) {
    const responses = fixture();
    modify(responses['/rules/branches/main']);
    assert.throws(() => checkSettings(path => responses[path]), assert.AssertionError);
  }
});

test('inaccessible or disabled settings never count as verified', () => {
  const responses = fixture();
  assert.throws(() => checkSettings(path => {
    if (path === '/vulnerability-alerts') throw new Error('HTTP 403');
    return responses[path];
  }), /HTTP 403/);
  for (const [endpoint, result] of [
    ['/codeowners/errors', { errors: [{}] }],
    ['/private-vulnerability-reporting', { enabled: false }],
    ['/automated-security-fixes', { enabled: true, paused: true }],
  ]) {
    assert.throws(() => checkSettings(path => path === endpoint ? result : responses[path]), assert.AssertionError);
  }
});
