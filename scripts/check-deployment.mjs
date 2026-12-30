import assert from 'node:assert/strict';

const target = URL.parse(process.argv[2] ?? '');
assert.ok(target?.protocol === 'https:' && target.href === target.origin + '/',
  'Pass the public HTTPS origin as the only argument');

async function check(path, verify, allowed = [path === '/' ? 307 : 200]) {
  const response = await fetch(target.origin + path, { redirect: 'manual', signal: AbortSignal.timeout(15000) });
  const id = response.headers.get('x-vercel-id');
  const label = `${path} HTTP ${response.status}${id ? ' (' + id + ')' : ''}`;
  assert.ok(allowed.includes(response.status), label);
  const text = await response.text();
  assert.ok(verify(text, response.headers, response.status), 'Unexpected content at ' + label);
  console.log('PASS', label);
}

// Check the public launchers independently so a web failure cannot hide an API failure.
const checks = [
  check('/', (_, headers) => new URL(headers.get('location'), target).href === target.origin + '/en'),
  check('/ar', html => html.includes('lang="ar" dir="rtl"') && html.includes('id="main"')),
  check('/en', html => html.includes('lang="en" dir="ltr"') && html.includes('id="main"')),
  check('/api/runtime', text => JSON.parse(text).apiBaseUrl === ''),
  check('/api/v1/health', text => {
    const body = JSON.parse(text);
    return body.service === 'sirr-api' && body.status === 'ok';
  }),
  check('/api/v1/ready', (text, headers, status) => {
    const body = JSON.parse(text);
    if (Object.keys(body).sort().join(',') !== 'database,service' || body.service !== 'sirr-api' ||
        !headers.get('cache-control')?.includes('no-store')) return false;
    if (status === 200) return body.database === 'ready';
    if (body.database !== 'unconfigured') return false;
    console.log('PostgreSQL is not configured for this deployment');
    return true;
  }, process.argv.includes('--require-database') ? [200] : [200, 503]),
  check('/sitemap.xml', xml => xml.includes('<urlset')),
  check('/robots.txt', text => text.includes('Disallow: /api/')),
];
for (const result of await Promise.allSettled(checks)) {
  if (result.status === 'rejected') {
    console.error('FAIL', result.reason.message);
    process.exitCode = 1;
  }
}
