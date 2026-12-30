import { Pool, type PoolConfig } from 'pg';
import type { DatabaseState } from '@sirr/contracts';

// Read only connection fields. Never pass arbitrary URL parameters to pg or
// let an option in the URL replace certificate verification.
export function databaseConfig(value: string): PoolConfig {
  const url = URL.parse(value);
  const invalid = () => { throw new Error('Invalid database configuration'); };
  if (!url || !['postgresql:', 'postgres:'].includes(url.protocol) || !url.hostname ||
      !url.username || !url.password || !/^\/[^/]+$/.test(url.pathname) || url.hash) return invalid();
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  const tls = url.searchParams.get('sslmode');
  if (tls && !['require', 'verify-ca', 'verify-full'].includes(tls) && !(loopback && tls === 'disable')) return invalid();
  const port = Number(url.port || '5432');
  if (port < 1 || port > 65535) return invalid();
  try {
    return {
      host: url.hostname === '[::1]' ? '::1' : url.hostname,
      port, user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
      database: decodeURIComponent(url.pathname.slice(1)),
      ssl: loopback && tls === 'disable' ? false : { rejectUnauthorized: true },
      enableChannelBinding: true,
      max: 2, connectionTimeoutMillis: 5000, query_timeout: 3000,
      idleTimeoutMillis: 5000, allowExitOnIdle: true,
    };
  } catch { return invalid(); }
}

type Probe = { check(): Promise<boolean>; end(): Promise<void> };
function open(config: PoolConfig): Probe {
  const pool = new Pool(config);
  // Disconnected idle clients are discarded by pg. Provider messages can
  // contain connection details and must not reach logs or the public API.
  pool.on('error', () => {});
  return {
    async check() {
      const result = await pool.query('SELECT 1 AS ready');
      return result.rows[0]?.ready === 1;
    },
    end: () => pool.end(),
  };
}

export class DatabaseReadiness {
  private connection?: Probe;
  private running: Promise<DatabaseState> | undefined;
  private recent?: { state: DatabaseState; until: number };

  constructor(private readonly url: string | undefined, private readonly connect = open,
    private readonly now = () => performance.now()) {}

  check(): Promise<DatabaseState> {
    if (!this.url) return Promise.resolve('unconfigured');
    if (this.recent && this.now() < this.recent.until) return Promise.resolve(this.recent.state);
    this.running ??= this.inspect(this.url).then(state => {
      this.recent = { state, until: this.now() + (state === 'ready' ? 30_000 : 5000) };
      return state;
    }).finally(() => { this.running = undefined; });
    return this.running;
  }

  private async inspect(url: string): Promise<DatabaseState> {
    try {
      this.connection ??= this.connect(databaseConfig(url));
      return await this.connection.check() ? 'ready' : 'unavailable';
    } catch { return 'unavailable'; }
  }

  async onModuleDestroy() {
    await this.connection?.end();
  }
}
