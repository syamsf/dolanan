import type { Pool } from 'pg';
import { STORE_CAPS } from './db.ts';

/**
 * Loads calibration files saved before the database existed (npm run db:import). Older files carry
 * no phone id, so their runs link to no player; the name is the one typed on the phone.
 */

export interface FileRun { game: string; name: string; file: string; savedAt: Date; data: string }

/** calibration/<game>-YYYYMMDD-HHMMSS[-n].json, as server/plugin.ts names them. */
const FILE_RE = /^calibration\/([a-z0-9-]{1,32})-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})(?:-\d+)?\.json$/;

/** A saved calibration file as a run, saved at the local time in its name; null for any other file. */
export function runFromFile(file: string, json: string): FileRun | null {
  const m = FILE_RE.exec(file);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(2).map(Number) as [number, number, number, number, number, number];
  const savedAt = new Date(y, mo - 1, d, h, mi, s);
  if (savedAt.getMonth() !== mo - 1 || savedAt.getDate() !== d || savedAt.getHours() !== h) return null;
  let o: unknown;
  try { o = JSON.parse(json); } catch { return null; }
  if (typeof o !== 'object' || o === null || Array.isArray(o)) return null;
  const phone = (o as { phone?: unknown }).phone;
  const name = typeof phone === 'string' && phone.trim() ? phone.slice(0, 32) : 'unknown';
  return { game: m[1]!, name, file, savedAt, data: json };
}

/** Adds one run unless a run from the same file is stored already, or the store is at its run cap. */
export async function importRun(pool: Pick<Pool, 'query'>, r: FileRun, maxRuns = STORE_CAPS.maxRuns): Promise<'added' | 'known' | 'full'> {
  if ((await pool.query('SELECT 1 FROM calibration_runs WHERE file = $1', [r.file])).rowCount) return 'known';
  const n = (await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM calibration_runs')).rows[0]!.n;
  if (n >= maxRuns) return 'full';
  await pool.query(
    'INSERT INTO calibration_runs (phone_id, game, name, file, saved_at, data) VALUES (NULL, $1, $2, $3, $4, $5::jsonb)',
    [r.game, r.name, r.file, r.savedAt, r.data],
  );
  return 'added';
}
