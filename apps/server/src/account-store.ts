import { Pool } from 'pg';
import { databaseConfig } from './database.js';

export class AccountStore {
  private connection?: Pool;

  constructor(private readonly url: string | undefined) {}

  pool(): Pool {
    if (!this.url) throw new Error('Storage unavailable');
    if (!this.connection) {
      this.connection = new Pool(databaseConfig(this.url));
      this.connection.on('error', () => {});
    }
    return this.connection;
  }

  async ready(): Promise<boolean> {
    try {
      const result = await this.pool().query(
        "SELECT 1 FROM managed.schema_migrations WHERE filename='007-text-devices.sql' " +
        "AND to_regclass('managed.text_devices') IS NOT NULL " +
        "AND to_regclass('managed.authenticators') IS NOT NULL AND to_regclass('managed.recovery_codes') IS NOT NULL " +
        "AND to_regclass('managed.accounts') IS NOT NULL AND to_regclass('managed.web_sessions') IS NOT NULL " +
        "AND to_regprocedure('managed.begin_enrollment()') IS NOT NULL");
      return result.rowCount === 1;
    } catch { return false; }
  }

  async onModuleDestroy() {
    await this.connection?.end();
  }
}
