import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { dbConfig, parseEnv, pgStore } from '../../server/db.ts';
import { importRun, runFromFile } from '../../server/import.ts';

const json = JSON.stringify({ game: 'tennis', protocol: 4, startedAt: '2026-12-20T05:07:38.119Z', phone: 'Ann', steps: [] });

describe('runFromFile', () => {
  it('reads a saved calibration file as a run saved at the time in its name (local time)', () => {
    expect(runFromFile('calibration/tennis-20261220-120944.json', json)).toEqual({
      game: 'tennis', name: 'Ann', file: 'calibration/tennis-20261220-120944.json', savedAt: new Date(2026, 11, 20, 12, 9, 44), data: json,
    });
    expect(runFromFile('calibration/badminton-20261220-091012-2.json', json)?.game).toBe('badminton');
  });

  it('names a run without a phone name "unknown" and cuts a long one to 32 characters', () => {
    expect(runFromFile('calibration/tennis-20261220-120944.json', JSON.stringify({ steps: [] }))?.name).toBe('unknown');
    expect(runFromFile('calibration/tennis-20261220-120944.json', JSON.stringify({ phone: 'x'.repeat(40) }))?.name).toBe('x'.repeat(32));
  });

  it('skips files it did not write: another name, broken JSON, or not an object', () => {
    expect(runFromFile('calibration/notes.json', json)).toBeNull();
    expect(runFromFile('calibration/Tennis-20261220-120944.json', json)).toBeNull();
    expect(runFromFile('calibration/tennis-20261220-120944.json', '{oops')).toBeNull();
    expect(runFromFile('calibration/tennis-20261220-120944.json', '[1,2]')).toBeNull();
    expect(runFromFile('calibration/tennis-20261399-120944.json', json)).toBeNull(); // no 99th day
  });
});

describe.runIf(process.env.DB_TESTS === '1')('importRun (Postgres)', () => {
  let pool: pg.Pool;
  const run = runFromFile('calibration/tennis-20261220-120944.json', json)!;
  beforeAll(() => {
    pool = new pg.Pool(dbConfig(parseEnv(readFileSync(new URL('../../docker/.env', import.meta.url), 'utf8')), 'game_test')!);
  });
  afterAll(async () => { await pool.end(); });
  beforeEach(async () => {
    await pgStore(pool).ready();
    const db = (await pool.query<{ db: string }>('SELECT current_database() AS db')).rows[0]!.db;
    expect(db).toBe('game_test'); // never wipe the real game database
    await pool.query('TRUNCATE players, aim_profiles, calibration_runs RESTART IDENTITY CASCADE');
  });

  it('adds a file once, with its own save time and no player', async () => {
    expect(await importRun(pool, run)).toBe('added');
    expect(await importRun(pool, run)).toBe('known');
    const rows = (await pool.query('SELECT game, phone_id, name, file, saved_at, data->>\'phone\' AS phone FROM calibration_runs')).rows;
    expect(rows).toEqual([{ game: 'tennis', phone_id: null, name: 'Ann', file: run.file, saved_at: run.savedAt, phone: 'Ann' }]);
  });

  it('stops at the run cap', async () => {
    expect(await importRun(pool, run, 1)).toBe('added');
    expect(await importRun(pool, { ...run, file: 'calibration/tennis-20261220-120945.json' }, 1)).toBe('full');
  });
});
