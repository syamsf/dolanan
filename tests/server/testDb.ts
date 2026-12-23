import { readFileSync } from 'node:fs';
import pg from 'pg';
import { dbConfig, parseEnv } from '../../server/db.ts';

/**
 * The container's separate game_test database, for one test file at a time: they all empty the same tables,
 * and Vitest runs files side by side.
 */
export async function openTestDb(): Promise<{ pool: pg.Pool; close: () => Promise<void> }> {
  const cfg = dbConfig(parseEnv(readFileSync(new URL('../../docker/.env', import.meta.url), 'utf8')), 'game_test')!;
  const turn = new pg.Client({ ...cfg, query_timeout: 0, statement_timeout: 0, lock_timeout: 0 });
  await turn.connect();
  await turn.query('SELECT pg_advisory_lock(1)'); // held until this connection closes
  const pool = new pg.Pool(cfg);
  return { pool, close: async () => { await pool.end(); await turn.end(); } };
}
