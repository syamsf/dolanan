// npm run db:import — loads calibration/*.json into the database. Safe to run again: a file already
// stored (imported, or saved by the relay) is skipped. Prints counts only, never the connection settings.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { dbConfig, parseEnv, pgStore } from '../server/db.ts';
import { importRun, runFromFile } from '../server/import.ts';

const root = join(import.meta.dirname, '..');
let envText: string;
try {
  envText = readFileSync(join(root, 'docker', '.env'), 'utf8');
} catch {
  console.error('No docker/.env: run npm run db:up first.');
  process.exit(1);
}
const cfg = dbConfig(parseEnv(envText));
if (!cfg) {
  console.error('docker/.env has no POSTGRES_USER or POSTGRES_PASSWORD.');
  process.exit(1);
}
const pool = new pg.Pool(cfg);
pool.on('error', (err) => console.error(`[db] ${err.message}`));
const counts = { added: 0, known: 0, full: 0, skipped: 0 };
try {
  await pgStore(pool).ready();
  let files: string[] = [];
  try { files = readdirSync(join(root, 'calibration')).filter((f) => f.endsWith('.json')).sort(); } catch { /* no folder: nothing to import */ }
  for (const f of files) {
    const rel = `calibration/${f}`;
    const run = runFromFile(rel, readFileSync(join(root, rel), 'utf8'));
    if (!run) { counts.skipped++; continue; }
    counts[await importRun(pool, run)]++;
  }
  console.log(`added ${counts.added}, already stored ${counts.known}, skipped ${counts.skipped} (not a calibration file)${counts.full ? `, ${counts.full} not added: the database is full` : ''}`);
} catch (err) {
  console.error(`Import failed: ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
