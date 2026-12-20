import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import pg from 'pg';
import { dbConfig, parseEnv, pgStore, type Store } from '../../server/db.ts';

describe('parseEnv', () => {
  it('reads KEY=VALUE lines, skipping blanks and comments, keeping = inside values', () => {
    expect(parseEnv('# note\n\nPOSTGRES_USER=game\n POSTGRES_PASSWORD=a=b-c_d \nDB_PORT=55432\nnot a line\n')).toEqual({
      POSTGRES_USER: 'game', POSTGRES_PASSWORD: 'a=b-c_d', DB_PORT: '55432',
    });
  });
});

describe('dbConfig', () => {
  const env = { POSTGRES_USER: 'game', POSTGRES_PASSWORD: 'pw', POSTGRES_DB: 'game', DB_PORT: '55432' };

  it('connects to this laptop only, on the published port, failing fast when the database is down or stuck', () => {
    expect(dbConfig(env)).toEqual({
      host: '127.0.0.1', port: 55432, user: 'game', password: 'pw', database: 'game',
      connectionTimeoutMillis: 2000, max: 4, query_timeout: 3000, statement_timeout: 3000, lock_timeout: 2000,
    });
    expect(dbConfig(env, 'game_test')?.database).toBe('game_test');
  });

  it('is none without a password or user', () => {
    expect(dbConfig({ ...env, POSTGRES_PASSWORD: '' })).toBeNull();
    expect(dbConfig({ POSTGRES_PASSWORD: 'pw' })).toBeNull();
  });

  it('defaults the port and the database name', () => {
    expect(dbConfig({ POSTGRES_USER: 'u', POSTGRES_PASSWORD: 'p' })).toMatchObject({ port: 55432, database: 'u' });
  });
});

// Against the real container's separate game_test database: DB_TESTS=1 npx vitest run tests/server/db.test.ts
describe.runIf(process.env.DB_TESTS === '1')('pgStore (Postgres)', () => {
  let pool: pg.Pool;
  let store: Store;
  const run = (phone: string, steps: unknown[]) => JSON.stringify({ game: 'tennis', phone, steps });

  beforeAll(() => {
    const cfg = dbConfig(parseEnv(readFileSync(new URL('../../docker/.env', import.meta.url), 'utf8')), 'game_test');
    pool = new pg.Pool(cfg!);
  });
  afterAll(async () => { await pool.end(); });
  beforeEach(async () => {
    store = pgStore(pool, { maxRuns: 3, maxPlayers: 2 });
    await store.ready();
    const db = (await pool.query<{ db: string }>('SELECT current_database() AS db')).rows[0]!.db;
    expect(db).toBe('game_test'); // never wipe the real game database
    await pool.query('TRUNCATE players, aim_profiles, calibration_runs RESTART IDENTITY CASCADE');
  });

  it('keeps a player\u2019s aim per game, replaces it, and drops it', async () => {
    expect(await store.loadAim('tennis', 'phone-1')).toBeNull();
    expect(await store.saveAim('tennis', 'phone-1', 'Ann', { left: -25, middle: 35, right: 83 })).toBe(true);
    expect(await store.loadAim('tennis', 'phone-1')).toEqual({ left: -25, middle: 35, right: 83 });
    expect(await store.loadAim('badminton', 'phone-1')).toBeNull();
    await store.saveAim('tennis', 'phone-1', 'Annie', { left: -20, middle: 30, right: 80 });
    expect(await store.loadAim('tennis', 'phone-1')).toEqual({ left: -20, middle: 30, right: 80 });
    expect((await pool.query('SELECT name FROM players')).rows).toEqual([{ name: 'Annie' }]);
    expect(await store.saveAim('tennis', 'phone-1', 'Annie', null)).toBe(true);
    expect(await store.loadAim('tennis', 'phone-1')).toBeNull();
  });

  it('stores calibration runs with their player, and one view row per swing', async () => {
    const steps = [
      { id: 'forehand', swings: [{ side: 'fore', power: 0.9, read: 'fore', ok: true, point: 12.5, tip: 3 }, { side: 'back', power: 0.2, read: 'back', ok: false }] },
      { id: 'aim-left', swings: [{ side: 'fore', power: 1, read: 'direction \u221225\u00b0', ok: null, point: -25 }] },
    ];
    expect(await store.saveRun({ game: 'tennis', phoneId: 'phone-1', name: 'Ann', file: 'calibration/tennis-x.json', data: run('Ann', steps) })).toBe(true);
    const rows = (await pool.query(
      'SELECT game, phone_id, step, swing_no, side, power, read, ok, point FROM calibration_swings ORDER BY step_no, swing_no',
    )).rows;
    expect(rows).toEqual([
      { game: 'tennis', phone_id: 'phone-1', step: 'forehand', swing_no: '1', side: 'fore', power: 0.9, read: 'fore', ok: true, point: 12.5 },
      { game: 'tennis', phone_id: 'phone-1', step: 'forehand', swing_no: '2', side: 'back', power: 0.2, read: 'back', ok: false, point: null },
      { game: 'tennis', phone_id: 'phone-1', step: 'aim-left', swing_no: '1', side: 'fore', power: 1, read: 'direction \u221225\u00b0', ok: null, point: -25 },
    ]);
  });

  it('keeps the swing view readable when a stored run has an unexpected shape', async () => {
    const store = pgStore(pool); // room for these six runs
    for (const data of [{ steps: {} }, { steps: 'x' }, { steps: [{ id: 'a', swings: { side: 'fore' } }] }, { steps: [7] }, {}]) {
      expect(await store.saveRun({ game: 'tennis', phoneId: null, name: 'x', file: null, data: JSON.stringify(data) })).toBe(true);
    }
    const odd = { steps: [{ id: 'b', swings: [{ side: 'fore', power: 'hard', ok: 'yes', point: true, tip: '3' }, 5] }] };
    expect(await store.saveRun({ game: 'tennis', phoneId: null, name: 'x', file: null, data: JSON.stringify(odd) })).toBe(true);
    const rows = (await pool.query('SELECT step, swing_no, side, power, ok, point, tip FROM calibration_swings ORDER BY swing_no')).rows;
    expect(rows).toEqual([
      { step: 'b', swing_no: '1', side: 'fore', power: null, ok: null, point: null, tip: null },
      { step: 'b', swing_no: '2', side: null, power: null, ok: null, point: null, tip: null },
    ]);
  });

  it('stores a run with no phone (a keyboard player) without a player row', async () => {
    expect(await store.saveRun({ game: 'tennis', phoneId: null, name: 'Keys', file: null, data: run('Keys', []) })).toBe(true);
    expect((await pool.query('SELECT count(*)::int AS n FROM players')).rows[0].n).toBe(0);
  });

  it('stops storing past its caps', async () => {
    for (let i = 0; i < 3; i++) expect(await store.saveRun({ game: 'tennis', phoneId: null, name: 'x', file: null, data: run('x', []) })).toBe(true);
    expect(await store.saveRun({ game: 'tennis', phoneId: null, name: 'x', file: null, data: run('x', []) })).toBe(false);
    expect(await store.saveAim('tennis', 'p1', 'A', { left: 0, middle: 30, right: 60 })).toBe(true);
    expect(await store.saveAim('tennis', 'p2', 'B', { left: 0, middle: 30, right: 60 })).toBe(true);
    expect(await store.saveAim('tennis', 'p3', 'C', { left: 0, middle: 30, right: 60 })).toBe(false); // a third player
    expect(await store.saveAim('tennis', 'p1', 'A', { left: 1, middle: 31, right: 61 })).toBe(true); // a known one still saves
  });

  it('applies its schema more than once without harm', async () => {
    await pgStore(pool).ready();
    await pgStore(pool).ready();
  });
});
