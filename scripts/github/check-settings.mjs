import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// Keep this owner-operated check out of pull request CI. The endpoints need
// repository administration read access. Never request advisory contents.
function read(path) {
  const raw = execFileSync('gh', ['api', '--method', 'GET', 'repos/samirajaj/sirr' + path],
    { encoding: 'utf8', timeout: 30_000 });
  return raw.trim() ? JSON.parse(raw) : null;
}

export function checkSettings(get = read) {
  const repository = get('');
  assert.equal(repository.default_branch, 'main', 'Review the default branch');
  assert.equal(repository.allow_merge_commit, true, 'Enable merge commits to preserve task history');
  assert.equal(repository.has_issues, true, 'Issues are unavailable');
  const rules = get('/rules/branches/main');
  for (const type of ['deletion', 'non_fast_forward', 'pull_request', 'required_status_checks']) {
    assert.ok(rules.some(rule => rule.type === type), 'Missing main rule ' + type);
  }
  for (const rule of rules.filter(rule => rule.type === 'pull_request')) {
    const params = rule.parameters;
    assert.equal(params.required_approving_review_count, 0, 'Review solo-maintainer approvals');
    assert.equal(params.require_code_owner_review, false, 'Review mandatory owner approval');
    assert.equal(params.require_last_push_approval, false, 'Review mandatory last-push approval');
    assert.equal(params.required_review_thread_resolution, true, 'Review threads can remain unresolved');
    assert.ok(params.allowed_merge_methods.includes('merge'), 'Branch rules block merge commits');
  }
  assert.ok(rules.some(({ type, parameters }) => type === 'required_status_checks' &&
    parameters.strict_required_status_checks_policy === true &&
    parameters.required_status_checks.some(check => check.context === 'repository-checks' &&
      check.integration_id === 15368)), 'Missing up-to-date GitHub Actions repository-checks requirement');
  assert.deepEqual(get('/codeowners/errors').errors, [], 'CODEOWNERS errors');
  assert.equal(get('/private-vulnerability-reporting').enabled, true, 'Private reporting disabled');
  // A successful empty response means the alerts endpoint is enabled.
  assert.equal(get('/vulnerability-alerts'), null, 'Unexpected alert settings response');
  const fixes = get('/automated-security-fixes');
  assert.ok(fixes.enabled === true && fixes.paused === false, 'Automatic security fixes unavailable');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  checkSettings();
  console.log('PASS main rules, merge commits, issues, CODEOWNERS, private reporting setting and Dependabot settings');
  console.log('Independent private report receipt and response require a separate test.');
}
