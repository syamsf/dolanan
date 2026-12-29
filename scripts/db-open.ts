import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { dbConfig, parseEnv, pgStore } from '../server/db.ts';

export const root = join(import.meta.dirname, '..');

/** The public site's database, as `.env` names it. */
export function siteDb(): string {
  let text = '';
  try { text = readFileSync(join(root, '.env'), 'utf8'); } catch { /* said below */ }
  const name = process.env.SITE_DB || parseEnv(text).SITE_DB;
  if (name) return name;
  console.error('The site keeps no matches: there is no SITE_DB in .env.');
  process.exit(1);
}

/** Runs `job` on the game database, or on `name` (tables ready), says plainly why when it can't, and always disconnects. Never prints the settings. */
export async function withDb(job: (pool: pg.Pool) => Promise<void>, name?: string): Promise<void> {
  let text = '';
  try { text = readFileSync(join(root, 'docker', '.env'), 'utf8'); } catch { /* reported below */ }
  const cfg = dbConfig(parseEnv(text), name);
  if (!cfg) {
    console.error('The database is not set up: run npm run db:up first.');
    process.exitCode = 1;
    return;
  }
  const pool = new pg.Pool({ ...cfg, query_timeout: 60_000, statement_timeout: 60_000 });
  pool.on('error', (err) => console.error(`[db] ${err.message}`));
  try {
    await pgStore(pool).ready();
    await job(pool);
  } catch (err) {
    const e = err as NodeJS.ErrnoException;
    console.error(e.code === 'ECONNREFUSED' ? 'The database is not running: npm run db:up.' : `Failed: ${e.message}`);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
