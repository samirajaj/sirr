import { spawnSync } from 'node:child_process';

export function loopbackTls() {
  const result = spawnSync('docker', [
    'run', '--rm', '--network=none', '--read-only', '--log-driver=none', '--cpus=0.5', '--memory=128m',
    '--entrypoint', 'openssl', 'postgres:18',
    'req', '-x509', '-nodes', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1',
    '-days', '1', '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1,DNS:localhost', '-keyout', '-', '-out', '-',
  ], { encoding: 'utf8', timeout: 30000 });
  if (result.status !== 0) throw new Error('Unable to generate the temporary loopback certificate');
  const key = result.stdout.match(/-----BEGIN PRIVATE KEY-----[\s\S]*?-----END PRIVATE KEY-----/)?.[0];
  const cert = result.stdout.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/)?.[0];
  if (!key || !cert) throw new Error('Missing ephemeral certificate');
  return { key, cert };
}
