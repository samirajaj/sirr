import assert from 'node:assert/strict';

const web = 'http://127.0.0.1:' + (process.env.WEB_PORT || 3000);
const api = 'http://127.0.0.1:' + (process.env.API_PORT || 3001);
async function request(url, headers = {}) {
  const response = await fetch(url, { headers, redirect: 'error', signal: AbortSignal.timeout(5000) });
  assert.equal(response.status, 200, url);
  return response;
}

const config = await request(web + '/api/runtime');
assert.deepEqual(await config.json(), { appName: 'Sirr', apiBaseUrl: api, stage: 'foundation' });
for (const [lang, direction] of [['ar', 'rtl'], ['en', 'ltr']]) {
  for (const path of ['', '/features', '/security', '/privacy', '/terms', '/download', '/self-hosting']) {
    const response = await request(web + '/' + lang + path);
    const html = await response.text();
    assert.match(html, new RegExp('<html[^>]*lang="' + lang + '"'));
    assert.match(html, new RegExp('<html[^>]*dir="' + direction + '"'));
    assert.ok(html.includes('id="main"'), path);
  }
}
const health = await request(api + '/api/v1/health', { Origin: web });
assert.equal(health.headers.get('access-control-allow-origin'), web);
assert.deepEqual((await health.json()).capabilities, { messaging: false, endToEndEncryption: false });
const foreign = await request(api + '/api/v1/health', { Origin: 'https://foreign.example' });
assert.equal(foreign.headers.get('access-control-allow-origin'), null);
console.log('PASS 14 localized routes, API origin, capability flags and CORS');
