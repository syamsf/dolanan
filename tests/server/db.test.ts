import { writeFileSync } from 'node:fs';
import { ActRecorder } from '../../src/core/actRecorder.ts';
import type { GameEvent } from '../../src/core/game.ts';
import type { ShellMatch } from '../../src/games/shell/match.ts';
import type { ActRow } from '../../src/shared/matchData.ts';
import { facts, kept } from '../games/shell/keep.ts';
import { all as all3, table } from '../games/shell/pair.ts';
import { night, player, see, whole } from '../games/shell/play.ts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { dbConfig, parseEnv, pgStore, type Store } from '../../server/db.ts';
import { forgetPhone } from '../../server/matches.ts';
import { report, share } from '../../server/report.ts';
import { openTestDb } from './testDb.ts';
import { badmintonRules } from '../../src/games/badminton/index.ts';
import { tennisRules } from '../../src/games/tennis/index.ts';
import { play } from '../games/play.ts';
import { MATCH_ID, act, head, move, record, runRow, save, shot, strike, thrown } from '../shared/matchData.ts';
import { PLAIN, playArchery, seedOf } from '../games/archery/play.ts';
import { playBowling } from '../games/bowling/play.ts';
import { CHALLENGE, SPECIAL, WITH_FOE } from '../../src/shared/matchData.ts';
import { plainMatch } from '../games/plainPlay.ts';
import { RIVALS } from '../../src/games/sword/challenge.ts';
import { playSword } from '../games/sword/play.ts';
import { loadPhysics } from '../../src/games/bowling/lane.ts';
import type { SaveMatch } from '../../src/shared/matchData.ts';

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
    const { DB_PORT: _, ...box } = env;
    expect(dbConfig({ ...box, DB_HOST: 'db' }), 'in a container beside it').toMatchObject({ host: 'db', port: 5432 });
    expect(dbConfig({ ...env, DB_HOST: 'db' })).toMatchObject({ host: 'db', port: 55432 });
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

  let close: () => Promise<void>;
  beforeAll(async () => { ({ pool, close } = await openTestDb()); }, 60_000);
  afterAll(async () => { await close(); });
  beforeEach(async () => {
    store = pgStore(pool, { maxRuns: 3, maxPlayers: 2, maxMatches: 2 });
    await store.ready();
    const db = (await pool.query<{ db: string }>('SELECT current_database() AS db')).rows[0]!.db;
    expect(db).toBe('game_test'); // never wipe the real game database
    await pool.query('TRUNCATE players, aim_profiles, calibration_runs, matches, match_players, points, shots, throws, arrows, strikes, moves, shells, shell_runs RESTART IDENTITY CASCADE');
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

  const device = { model: 'Pixel 9', android: '16', app: '1.1' };
  const id = (n: number): string => MATCH_ID.slice(0, -1) + String(n);
  const all = async (sql: string, args: unknown[] = []): Promise<Record<string, unknown>[]> => (await pool.query(sql, args)).rows;

  it('stores a match, every column as it was sent, and its phone', async () => {
    await store.saveMatch(save(), new Map([['c1', { name: 'Sam', device }]]), 'abc123-dirty');
    const { players, ...m } = head();
    expect((await all('SELECT * FROM matches'))[0]).toMatchObject({ id: MATCH_ID, game_version: 'abc123-dirty', ...m });
    expect(await all('SELECT * FROM match_players ORDER BY slot')).toMatchObject([{ ...players[0], app_version: '1.1' }, { ...players[1], app_version: null }]);
    expect(await all('SELECT * FROM points')).toEqual([{ match_id: MATCH_ID, ...record().point }]);
    expect(await all('SELECT * FROM shots ORDER BY no')).toEqual(record().shots.map((s) => ({ match_id: MATCH_ID, point_no: 1, ...s })));
    expect(await all('SELECT phone_id, name, model, android, app_version FROM players')).toEqual([{ phone_id: 'c1', name: 'Sam', model: 'Pixel 9', android: '16', app_version: '1.1' }]);
  });

  it('keeps the start, takes the latest of the rest, and stores a repeated point once', async () => {
    const seen = new Map([['c1', { name: 'Sam', device }]]);
    await store.saveMatch(save(), seen, 'v1');
    const [{ started_at: start }] = await all('SELECT started_at FROM matches') as [{ started_at: Date }];
    await store.saveMatch(save(), seen, 'v1');
    const done = head({ ended: 'finished', winner: 0, score: '2\u20130', seconds: 30 });
    done.players[0]!.felt = 'hard';
    await store.saveMatch(save({ head: done, record: record(2) }), seen, 'v2');
    expect(await all('SELECT ended, winner, score, game_version, started_at FROM matches')).toEqual([{ ended: 'finished', winner: 0, score: '2\u20130', game_version: 'v1', started_at: start }]);
    expect(await all('SELECT felt FROM match_players ORDER BY slot')).toEqual([{ felt: 'hard' }, { felt: null }]);
    expect(await all('SELECT point_no, count(*)::int AS n FROM shots GROUP BY 1 ORDER BY 1')).toEqual([{ point_no: 1, n: 2 }, { point_no: 2, n: 2 }]);
  });

  it('does not take the word of a host for a phone that never joined', async () => {
    await store.saveMatch(save(), new Map(), null);
    expect((await all('SELECT phone_id, name FROM match_players WHERE slot = 0'))[0]).toEqual({ phone_id: null, name: 'Sam' });
    expect(await all('SELECT 1 FROM players')).toEqual([]);
  });

  it('drops the oldest match past the cap, with everything in it', async () => {
    for (const n of [1, 2, 3]) {
      await store.saveMatch(save({ id: id(n) }), new Map(), null);
      await pool.query("UPDATE matches SET started_at = now() - interval '1 day' * $1 WHERE id = $2", [10 - n, id(n)]);
    }
    expect((await all('SELECT id FROM matches ORDER BY id')).map((r) => r.id)).toEqual([id(2), id(3)]);
    expect(await all('SELECT DISTINCT match_id FROM shots ORDER BY 1')).toEqual([{ match_id: id(2) }, { match_id: id(3) }]);
  });

  it('forgets one phone, and leaves the other player their shared match', async () => {
    const two = head();
    two.players[1] = { ...two.players[0]!, slot: 2, team: 1, phone_id: 'c2', name: 'Sam' };
    const seen = new Map([['c1', { name: 'Sam' }], ['c2', { name: 'Sam' }]]);
    await store.saveMatch(save({ id: id(1) }), seen, null);
    await store.saveMatch(save({ id: id(2), head: two }), seen, null);
    await store.saveRun({ game: 'tennis', phoneId: 'c1', name: 'Sam', file: 'calibration/a.json', data: '{}' });
    await store.saveAim('tennis', 'c1', 'Sam', { left: 0, middle: 30, right: 60 });
    expect(await forgetPhone(pool, 'nobody')).toBeNull();
    expect(await forgetPhone(pool, 'c1')).toEqual({ matches: 1, shared: 1, runs: 1, files: ['calibration/a.json'] });
    expect(await all('SELECT match_id, phone_id, name, aim FROM match_players ORDER BY slot')).toMatchObject([
      { match_id: id(2), phone_id: null, name: '(removed)', aim: null }, { match_id: id(2), phone_id: 'c2', name: 'Sam' },
    ]);
    expect(await all('SELECT phone_id FROM players')).toEqual([{ phone_id: 'c2' }]);
    expect(await all('SELECT 1 FROM aim_profiles UNION ALL SELECT 1 FROM calibration_runs')).toEqual([]);
  });

  it('takes matches stored before the screen delay setting along, and reports the setting', async () => {
    await pool.query('ALTER TABLE matches DROP COLUMN screen_delay_ms CASCADE');
    const store = pgStore(pool, { maxRuns: 3, maxPlayers: 2, maxMatches: 5 });
    await store.ready();
    const seen = new Map([['aaaa1111', { name: 'Sam' }]]);
    const { records, head: h } = play(badmintonRules, 6, true, 'singles', 'aaaa1111');
    const save = (k: number, ms: number | null) => store.saveMatch({ id: id(k), age: 60, head: { ...h, screen_delay_ms: ms }, record: records[0]! }, seen, 'v1');
    await save(1, null);
    expect(await report(pool)).not.toContain('Screen delay');
    await save(2, 40);
    expect(await report(pool)).toMatch(/Screen delay set to +40 ms, .*not in 1 from before/);
    await save(3, 0);
    expect(await report(pool)).toMatch(/Screen delay set to +0 to 40 ms/);
  });

  it('keeps matches with another screen apart from the numbers on the computer, also next to matches from before', async () => {
    await pool.query('ALTER TABLE matches DROP COLUMN online CASCADE');
    await pool.query('ALTER TABLE match_players DROP COLUMN seen_late_ms');
    const store = pgStore(pool, { maxRuns: 3, maxPlayers: 2, maxMatches: 5 });
    await store.ready();
    const seen = new Map([['aaaa1111', { name: 'Sam' }]]);
    const { records, head: h } = play(badmintonRules, 6, true, 'singles', 'aaaa1111');
    const save = async (k: number, online: boolean | null): Promise<void> => {
      for (const record of records) await store.saveMatch({ id: id(k), age: 60, head: { ...h, online, players: h.players.map((p) => (p.slot === 0 && online ? { ...p, seen_late_ms: 130 } : p)) }, record }, seen, 'v1');
    };
    const returned = async (): Promise<string> => (await report(pool)).split('=== The AI, against everyone ===')[1]!;
    await save(1, null);
    const before = await returned();
    await save(2, true);
    expect(await returned()).toBe(before);
    const text = await report(pool);
    expect(text).toContain('Badminton singles against Normal AI ===');
    expect(text).toContain('Badminton singles against Normal AI, online ===');
    expect((await pool.query('SELECT seen_late_ms FROM match_players WHERE slot = 0 ORDER BY match_id')).rows).toEqual([{ seen_late_ms: null }, { seen_late_ms: 130 }]);
  });

  it('says by which way the phones came, also next to matches from before', async () => {
    await pool.query('ALTER TABLE match_players DROP COLUMN line');
    await pool.query('ALTER TABLE matches DROP COLUMN host_ms_median, DROP COLUMN host_ms_high');
    const store = pgStore(pool, { maxRuns: 3, maxPlayers: 2, maxMatches: 5 });
    await store.ready();
    const seen = new Map([['aaaa1111', { name: 'Sam' }]]);
    const { records, head: h } = play(badmintonRules, 6, true, 'singles', 'aaaa1111');
    const save = (k: number, line: string | null, ms: number) => store.saveMatch({ id: id(k), age: 60, head: { ...h, host_ms_median: line ? ms / 2 : null, host_ms_high: line ? ms * 2 : null, players: h.players.map((p) => (p.slot === 0 ? { ...p, line, delay_ms_median: ms } : p)) }, record: records[0]! }, seen, 'v1');
    await save(1, null, 50);
    expect(await report(pool)).not.toContain('which way');
    await save(2, 'direct', 40);
    await save(3, 'relay', 90);
    await save(4, 'relay', 100);
    const text = (await report(pool)).split('=== By which way the phones came ===')[1]!;
    expect(text).toMatch(/Direct +1 match, delay usually 40 ms/);
    expect(text).toMatch(/Relay +2 matches, delay usually 95 ms/);
    expect(text).toMatch(/The computer to the server +usually 45 ms, 180 ms at its slow moments/);
  });

  it('reports on real matches, each phone by itself though both have one name', async () => {
    const store = pgStore(pool); // room for these four matches
    expect(await report(pool)).toContain('No matches stored yet');
    const seen = new Map([['aaaa1111', { name: 'Sam', device }], ['bbbb2222', { name: 'Sam' }]]);
    let k = 0;
    const counts = { hits: 0, chances: 0 };
    for (const [game, phone] of [[badmintonRules, 'aaaa1111'], [badmintonRules, 'aaaa1111'], [badmintonRules, 'bbbb2222'], [tennisRules, 'aaaa1111']] as const) {
      const { records, head: h } = play(game, 5 + ++k, true, 'singles', phone);
      for (const r of records) await store.saveMatch({ id: id(k), age: 60, head: h, record: r }, seen, 'v1');
      if (game === badmintonRules && phone === 'aaaa1111') {
        for (const { point, shots } of records) for (const s of shots) {
          if (s.slot !== 0 || s.serve || s.outcome === 'stray' || (s.outcome === 'none' && point.winner_team === 0)) continue;
          counts.chances++;
          if (s.outcome === 'hit') counts.hits++;
        }
      }
    }
    const text = await report(pool);
    if (process.env.SHOW_REPORT) writeFileSync(process.env.SHOW_REPORT, text);
    expect(text.match(/^=== .*$/gm)!.sort()).toEqual([
      '=== Sam \u00b7 Pixel 9 \u00b7 ID aaaa1111 \u00b7 Badminton singles against Normal AI ===', '=== Sam \u00b7 Pixel 9 \u00b7 ID aaaa1111 \u00b7 Tennis singles against Normal AI ===',
      '=== Sam \u00b7 unknown phone \u00b7 ID bbbb2222 \u00b7 Badminton singles against Normal AI ===', '=== The AI, against everyone ===',
    ]);
    const mine = text.slice(text.indexOf('aaaa1111 \u00b7 Badminton')).split('===')[1]!;
    const sum = [...mine.matchAll(/Facing a .*\((\d+) of (\d+)/g)].reduce((a, m) => [a[0]! + Number(m[1]), a[1]! + Number(m[2])], [0, 0]);
    expect(sum).toEqual([counts.hits, counts.chances]);
    expect(text).not.toMatch(/undefined|null|NaN|\[object/);
  });

  /** The share lines of a report that start with `label`: [part, whole] of each. */
  const shares = (text: string, label: string): number[][] =>
    [...text.matchAll(new RegExp(`^ +${label}.*\\((\\d+) of (\\d+)`, 'gm'))].map((m) => [Number(m[1]), Number(m[2])]);

  it('accounts for every point once, in doubles too, and tells a partner from a rival', async () => {
    const store = pgStore(pool);
    for (const [k, game] of [badmintonRules, tennisRules].entries()) {
      const { records, head: h } = play(game, 5, true, 'doubles', 'c1');
      for (const r of records) await store.saveMatch({ id: id(k + 1), age: 60, head: h, record: r }, new Map([['c1', { name: 'Sam' }]]), null);
      const text = (await report(pool)).split('=== The AI')[0]!.split('=== Sam').find((t) => t.includes(game.name))!;
      const of = (team: number) => records.filter((r) => r.point.winner_team === team);
      for (const [label, team] of [['Won:', 0], ['Lost:', 1]] as const) {
        const lines = shares(text, label);
        expect(lines.reduce((a, [part]) => a + part!, 0), `${game.id} ${label}`).toBe(of(team).length);
        expect(lines.every(([, whole]) => whole === of(team).length)).toBe(true);
      }
      expect(shares(text, 'Won: by the partner')[0]![0]).toBe(of(0).filter((r) => r.point.last_slot === 1).length);
      expect(shares(text, 'Won: rival')[0]?.[0] ?? 0).toBe(of(0).filter((r) => r.point.last_slot! >= 2).length);
    }
  });

  it('counts a solo 2v2 match once, and both of its players as one person', async () => {
    const { records, head: h } = play(tennisRules, 5, true, 'doubles', 'c1');
    const both = { ...h, mode: 'solo2v2', players: h.players.map((p) => (p.slot === 1 ? { ...p, kind: 'phone', phone_id: 'c1', name: 'Sam' } : p)) };
    // Their partner's shots, as if they had swung for it.
    for (const r of records) await pgStore(pool).saveMatch({ id: id(1), age: 60, head: both, record: { ...r, shots: r.shots.map((s) => (s.slot === 1 ? { ...s, by_ai: false, ai: null } : s)) } }, new Map([['c1', { name: 'Sam' }]]), null);
    const text = await report(pool);
    expect(text.match(/^=== Sam.*$/gm)).toEqual(['=== Sam \u00b7 unknown phone \u00b7 ID c1 \u00b7 Tennis solo 2v2 against Normal AI ===']);
    const me = text.split('=== The AI')[0]!;
    expect(shares(me, 'matches won')[0]![1]).toBe(1);
    expect(shares(me, 'points won')[0]![1]).toBe(records.length);
    expect(me).not.toContain('by the partner');
    expect([...shares(me, 'Won:'), ...shares(me, 'Lost:')].reduce((a, [part]) => a + part!, 0)).toBe(records.length);
    expect(await forgetPhone(pool, 'c1')).toMatchObject({ matches: 1, shared: 0 });
  });

  it('keeps matches between people apart from those against the AI', async () => {
    const store = pgStore(pool);
    const two = head({ ended: 'finished', winner: 0 });
    two.players[1] = { ...two.players[0]!, slot: 2, team: 1, phone_id: 'c2', name: 'Kim' };
    const seen = new Map([['c1', { name: 'Sam' }], ['c2', { name: 'Kim' }]]);
    await store.saveMatch(save({ id: id(1), head: two }), seen, null);
    await store.saveMatch(save({ id: id(2) }), seen, null);
    const text = await report(pool);
    expect(text.match(/^=== .* ===$/gm)!.map((t) => t.replace(/ \u00b7 unknown phone/, '')).sort()).toEqual([
      '=== By which way the phones came ===', '=== Kim \u00b7 ID c2 \u00b7 Badminton singles against people ===', '=== Sam \u00b7 ID c1 \u00b7 Badminton singles against Normal AI ===',
      '=== Sam \u00b7 ID c1 \u00b7 Badminton singles against people ===', '=== The AI, against everyone ===',
    ]);
  });

  it('counts a ball returned as one there was time for, whoever won the point', async () => {
    const r = record();
    const chance = { ...r.shots[1]!, slot: 0, by_ai: false, ai: null, time_s: 1 };
    r.point.winner_team = 1;
    r.shots = [...Array.from({ length: 9 }, (_, i) => ({ ...chance, no: i + 1, outcome: 'hit' })), { ...chance, no: 10, outcome: 'none' }];
    await pgStore(pool).saveMatch(save({ record: r }), new Map([['c1', { name: 'Sam' }]]), null);
    const won = record(2);
    won.shots = [{ ...chance, no: 1, outcome: 'hit' }];
    await pgStore(pool).saveMatch(save({ record: won }), new Map([['c1', { name: 'Sam' }]]), null);
    expect(shares(await report(pool), 'No swing, with time to')).toEqual([[1, 11]]);
  });

  it('dates a match by when it was played, not by when it was saved', async () => {
    const times = async (): Promise<number[]> => Object.values((await all('SELECT extract(epoch FROM now() - started_at)::float8 AS a, extract(epoch FROM ended_at)::float8 AS b FROM matches'))[0]!) as number[];
    await store.saveMatch(save({ age: 600, head: head({ ended: 'finished' }) }), new Map(), null);
    const [since, ended] = await times();
    expect(since).toBeCloseTo(600, 0);
    const later = head({ ended: 'finished' });
    later.players[0]!.felt = 'easy';
    await store.saveMatch(save({ age: 660, head: later }), new Map(), null);
    expect((await times())[1]).toBe(ended);
  });

  it('leaves nothing of a match once both its phones are forgotten', async () => {
    const two = head();
    two.players[1] = { ...two.players[0]!, slot: 2, team: 1, phone_id: 'c2', name: 'Kim' };
    await store.saveMatch(save({ head: two }), new Map([['c1', { name: 'Sam' }], ['c2', { name: 'Kim' }]]), null);
    await forgetPhone(pool, 'c1');
    expect(await forgetPhone(pool, 'c2')).toMatchObject({ matches: 1, shared: 0 });
    expect(await all('SELECT 1 FROM matches UNION ALL SELECT 1 FROM shots')).toEqual([]);
  });

  it('stores throws, every column as sent and each once, and lets them go with their match', async () => {
    const h = head({ game: 'bowling', mode: 'solo' });
    h.players[1]!.team = 2;
    h.players[0]!.total = 87;
    const seen = new Map([['c1', { name: 'Sam' }]]);
    const throwing = (no: number, n = 1): SaveMatch => ({ id: id(n), age: 20, head: h, record: { throw: thrown(no) } });
    await store.saveMatch(throwing(1), seen, null);
    await store.saveMatch(throwing(1), seen, null);
    await store.saveMatch(throwing(2), seen, null);
    expect(await all('SELECT * FROM throws ORDER BY no')).toEqual([1, 2].map((no) => ({ match_id: id(1), ...thrown(no) })));
    expect(await all('SELECT team, total FROM match_players ORDER BY slot')).toEqual([{ team: 0, total: 87 }, { team: 2, total: null }]);
    expect(await all('SELECT 1 FROM points UNION ALL SELECT 1 FROM shots')).toEqual([]);
    expect(await forgetPhone(pool, 'c1')).toMatchObject({ matches: 1 });
    expect(await all('SELECT 1 FROM throws')).toEqual([]);
  });

  it('stores arrows, every column as sent and each once, and lets them go with their match', async () => {
    const h = head({ game: 'archery', mode: 'solo' });
    const seen = new Map([['c1', { name: 'Sam' }]]);
    const rows = [shot(1), shot(2, { off_x_m: null, off_y_m: null, points: 10, kite: true, hold: null, shake_deg: null, jerk_deg: null, aim_s: null, delay_ms: null })];
    for (const arrow of [rows[0]!, rows[0]!, rows[1]!]) await store.saveMatch({ id: id(1), age: 20, head: h, record: { arrow } }, seen, null);
    expect(await all('SELECT * FROM arrows ORDER BY no')).toEqual(rows.map((r) => ({ match_id: id(1), ...r })));
    expect(await all('SELECT 1 FROM points UNION ALL SELECT 1 FROM throws')).toEqual([]);
    expect(await forgetPhone(pool, 'c1')).toMatchObject({ matches: 1 });
    expect(await all('SELECT 1 FROM arrows')).toEqual([]);
  });

  it('stores strikes a round at a time, every column as sent and each once, and lets them go with their match', async () => {
    const h = head({ game: 'sword' });
    const seen = new Map([['c1', { name: 'Sam' }]]);
    const one = [strike(1), strike(2, { kind: 'stab', line_deg: null, guard_deg: null, across_deg: null, delay_ms: null, wild: true })];
    const two = [strike(3, { round: 2, slot: 2, by_ai: true, came: 'blocked', push_m: 0 })];
    for (const strikes of [one, one, two]) await store.saveMatch({ id: id(1), age: 20, head: h, record: { strikes } }, seen, null);
    expect(await all('SELECT * FROM strikes ORDER BY no')).toEqual([...one, ...two].map((r) => ({ match_id: id(1), ...r })));
    expect(await all('SELECT 1 FROM points UNION ALL SELECT 1 FROM arrows')).toEqual([]);
    expect(await forgetPhone(pool, 'c1')).toMatchObject({ matches: 1 });
    expect(await all('SELECT 1 FROM strikes')).toEqual([]);
  });

  it('stores the moves of a point, every column as sent and each once, lets them go with their match, and takes a database from before them along', async () => {
    await pool.query('DROP TABLE moves');
    const fresh = pgStore(pool);
    await fresh.ready();
    const h = head({ game: 'pickle' });
    const seen = new Map([['c1', { name: 'Sam' }]]);
    const one = [move(1), move(2, { slot: 2, by_ai: true, faced: null, asked: null, way: null, what: 'end', came: 'in', timing_ms: null, strength: null, won: true, delay_ms: null, more: null })];
    const two = [move(3, { part: 2, won: null })];
    for (const moves of [one, one, two]) await fresh.saveMatch({ id: id(1), age: 20, head: h, record: { moves } }, seen, null);
    expect(await all('SELECT * FROM moves ORDER BY no')).toEqual([...one, ...two].map((r) => ({ match_id: id(1), ...r })));
    expect(await forgetPhone(pool, 'c1')).toMatchObject({ matches: 1 });
    expect(await all('SELECT 1 FROM moves')).toEqual([]);
    await pool.query('DROP VIEW player_shots; DROP VIEW player_matches'); // as the game from before does
    await pgStore(pool).ready();
  });

  it('stores shots and things a round at a time, and what became of a run, each once, and lets them go with their match', async () => {
    const h = head({ game: 'shell', mode: 'solo-challenge' });
    const seen = new Map([['c1', { name: 'Sam' }]]);
    const one = [act(1), act(2, { what: 'tea', target: null, live: null, good_pct: null, seen: null, lost: 0, points: null, how: 'touch', took_s: 3.2 })];
    const two = [act(3, { round: 3, slot: 2, by_ai: true, target: 0, sort: 'gold', lost: 2, night: 1, points: 150 })];
    await store.saveMatch({ id: id(1), age: 20, head: { ...h, runs: [runRow({ kept: null, nights: 0 })] }, record: { acts: one } }, seen, null);
    await store.saveMatch({ id: id(1), age: 21, head: { ...h, runs: [runRow({ kept: null, nights: 1 })] }, record: { acts: one } }, seen, null);
    await store.saveMatch({ id: id(1), age: 22, head: { ...h, runs: [runRow()] }, record: { acts: two } }, seen, null);
    expect(await all('SELECT * FROM shells ORDER BY no')).toEqual([...one, ...two].map((r) => ({ match_id: id(1), ...r })));
    expect(await all('SELECT * FROM shell_runs')).toEqual([{ match_id: id(1), ...runRow() }]);
    expect(await forgetPhone(pool, 'c1')).toMatchObject({ matches: 1 });
    expect(await all('SELECT match_id FROM shells UNION ALL SELECT match_id FROM shell_runs')).toEqual([]);
  });

  it('takes a database from before Last Shell was stored along, and leaves it fit for the game from before', async () => {
    await pool.query('DROP TABLE shells, shell_runs');
    const store = pgStore(pool);
    await store.ready();
    await store.saveMatch(save({ record: { acts: [act()] } }), new Map(), null);
    expect(await all('SELECT count(*)::int AS n FROM shells')).toEqual([{ n: 1 }]);
    await pool.query('DROP VIEW player_shots; DROP VIEW player_matches');
    await pgStore(pool).ready();
  });

  it('takes a database from before the sword along, and leaves it fit for the game from before', async () => {
    await pool.query('DROP TABLE strikes');
    const store = pgStore(pool);
    await store.ready();
    await store.saveMatch(save({ record: { strikes: [strike()] } }), new Map(), null);
    expect(await all('SELECT count(*)::int AS n FROM strikes')).toEqual([{ n: 1 }]);
    await pool.query('DROP VIEW player_shots; DROP VIEW player_matches');
    await pgStore(pool).ready();
  });

  it('reports on the sword: against the computer, against each other, and the computer', async () => {
    const store = pgStore(pool);
    const seen = new Map([['aaaa1111', { name: 'Sam', device }], ['bbbb2222', { name: 'Kim' }]]);
    let k = 0;
    const keep = async (g: ReturnType<typeof playSword>): Promise<ReturnType<typeof playSword>> => {
      k++;
      for (const strikes of g.rounds) await store.saveMatch({ id: id(k), age: 60, head: g.head, record: { strikes } }, seen, 'v1');
      await store.saveMatch({ id: id(k), age: 60, head: g.head }, seen, 'v1');
      return g;
    };
    const phones = ['aaaa1111'];
    const alone = [await keep(playSword({ seed: 5, phones })), await keep(playSword({ seed: 6, phones })), await keep(playSword({ seed: 7, phones }))];
    const helped = await keep(playSword({ seed: 8, phones, aiFrom: 5 }));
    const both = await keep(playSword({ seed: 9, phones: ['aaaa1111', 'bbbb2222'] }));
    await keep(playSword({ seed: 10, phones: ['aaaa1111', 'bbbb2222'], aiFrom: 3, drops: 2 })); // Kim goes: from then on Sam fights the computer
    const text = await report(pool);
    if (process.env.SHOW_REPORT) writeFileSync(`${process.env.SHOW_REPORT}.sword`, text);
    expect(text.match(/^=== .*$/gm)!.sort()).toEqual([
      '=== Kim \u00b7 unknown phone \u00b7 ID bbbb2222 \u00b7 Sword against people ===',
      '=== Sam \u00b7 Pixel 9 \u00b7 ID aaaa1111 \u00b7 Sword against Normal AI ===', '=== Sam \u00b7 Pixel 9 \u00b7 ID aaaa1111 \u00b7 Sword against people ===',
      '=== The computer with a sword ===',
    ]);
    expect(text).not.toMatch(/undefined|null|NaN|\[object/);

    // Worked out here from the strikes themselves.
    const mine = text.slice(text.indexOf('Sword against Normal AI')).split('\n=== ')[0]!;
    const won = alone.filter((g) => g.head.winner === 0).length;
    expect(mine).toMatch(new RegExp(`games won +\\d+% \\(${won} of 3.*, 1 left out: the computer fought part`));
    expect(mine).not.toMatch(/Average/);
    const all4 = [...alone, helped].flatMap((g) => g.strikes);
    const cuts = all4.filter((s) => s.slot === 0 && !s.by_ai && s.kind === 'cut');
    const stabs = all4.filter((s) => s.slot === 0 && !s.by_ai && s.kind === 'stab');
    const count = (l: typeof cuts, ...how: string[]): number => l.filter((s) => how.includes(s.came)).length;
    expect(shares(mine, 'Swings that hit')).toEqual([[count(cuts, 'hit', 'counter'), cuts.length]]);
    expect(shares(mine, 'Glanced off')).toEqual([[count(cuts, 'glance'), cuts.length]]);
    expect(shares(mine, 'Stopped')).toEqual([[count(cuts, 'blocked', 'clash'), cuts.length]]);
    expect(shares(mine, 'Stabs that hit')).toEqual([[count(stabs, 'hit', 'counter'), stabs.length]]);
    const level = cuts.filter((s) => Math.round(s.line_deg! / 45) % 4 === 0);
    expect(shares(mine, '  level')).toEqual([[level.length, cuts.length]]);
    const theirs = alone.flatMap((g) => g.strikes).filter((s) => s.slot === 2);
    expect(shares(mine, 'Swings they stopped')).toEqual([[count(theirs, 'blocked', 'clash'), theirs.length]]);

    expect(shares(mine, 'With a full sword')).toEqual([[cuts.filter((s) => s.full_sword).length, cuts.length]]);
    expect(shares(mine, '  at the last moment')).toEqual([[theirs.filter((s) => s.timely).length, theirs.length]]);

    const kim = text.slice(text.indexOf('ID bbbb2222')).split('\n=== ')[0]!;
    const hers = both.strikes.filter((s) => s.slot === 2 && s.kind === 'cut');
    expect(shares(kim, 'Swings that hit')).toEqual([[count(hers, 'hit', 'counter'), hers.length]]);
    const against = text.slice(text.indexOf('Sam', text.indexOf('Sword against people') - 60)).split('\n=== ').find((p) => p.includes('Sam') && p.includes('against people'))!;
    expect(against).toMatch(/games won +\d+% \([01] of 1.*, 1 left out: the computer fought part/);
    const his = both.strikes.filter((s) => s.slot === 0 && s.kind === 'cut');
    expect(shares(against, 'Swings that hit')).toEqual([[count(his, 'hit', 'counter'), his.length]]);
    expect(shares(against, 'Swings they stopped')).toEqual([[count(hers, 'blocked', 'clash'), hers.length]]);
    const computer = text.slice(text.indexOf('The computer with a sword'));
    expect(shares(computer, 'Won')).toEqual([[3 - won, 3]]);
    expect(shares(computer, 'Its cuts stopped')).toEqual([[count(theirs, 'blocked', 'clash'), theirs.length]]);
  }, 60_000);

  it('reports on the challenge by itself: how far they got, and who stopped them', async () => {
    const store = pgStore(pool);
    const seen = new Map([['aaaa1111', { name: 'Sam', device }]]);
    const runs = [21, 22, 23].map((seed) => playSword({ seed, phones: ['aaaa1111'], special: true, sec: 900 }));
    for (const [i, g] of runs.entries()) {
      expect(g.head).toMatchObject({ ended: 'finished', mode: 'singles-special' });
      for (const strikes of g.rounds) await store.saveMatch({ id: id(i + 1), age: 60, head: g.head, record: { strikes } }, seen, 'v1');
      await store.saveMatch({ id: id(i + 1), age: 60, head: g.head }, seen, 'v1');
    }
    const text = await report(pool);
    if (process.env.SHOW_REPORT) writeFileSync(`${process.env.SHOW_REPORT}.challenge`, text);
    expect(text.match(/^=== .*$/gm)).toEqual(['=== Sam \u00b7 Pixel 9 \u00b7 ID aaaa1111 \u00b7 Sword against Normal AI, the challenge ===']); // and not in the computer's share
    expect(text).not.toMatch(/undefined|null|NaN|\[object/);
    const beaten = runs.map((g) => g.view.progress!.done);
    expect(text).toContain(`${(beaten.reduce((a, b) => a + b, 0) / 3).toFixed(1)} of 6, the most ${Math.max(...beaten)}`);
    const stopped = beaten.filter((b) => b < 6);
    for (const b of new Set(stopped)) expect(shares(text, `  stopped by ${RIVALS[b]!.name}`)).toEqual([[stopped.filter((x) => x === b).length, 3]]);
  }, 60_000);

  it('reports on Last Shell: against Dalang, with friends, the Challenge, and Dalang himself', async () => {
    const store = pgStore(pool);
    const seen = new Map([['aaaa1111', { name: 'Sam', device }], ['bbbb2222', { name: 'Kim' }]]);
    let k = 0;
    const phones = [{ slot: 0, kind: 'phone' as const, phoneId: 'aaaa1111', name: 'Sam', aim: null }, { slot: 1, kind: 'phone' as const, phoneId: 'bbbb2222', name: 'Kim', aim: null }, { slot: 2, kind: 'keyboard' as const, phoneId: null, name: 'Keys', aim: null }];
    const store_ = async (m: ShellMatch, over: Parameters<typeof facts>[0], step: (h: readonly GameEvent[]) => void, most = 3600) => {
      k++;
      const rec = new ActRecorder(facts(over));
      const { sent } = kept(m, rec, step, 60, most);
      const acts = sent.flatMap((r) => ('acts' in r ? r.acts : []));
      for (const record of sent) await store.saveMatch({ id: id(k), age: 60, head: rec.head(), record }, seen, 'v1');
      await store.saveMatch({ id: id(k), age: 60, head: rec.head() }, seen, 'v1');
      return { acts, head: rec.head(), view: see(m) };
    };
    const solo = { players: [phones[0]!, { slot: 2, kind: 'ai' as const, phoneId: null, name: 'AI', aim: null }] };
    const alone: Awaited<ReturnType<typeof store_>>[] = [];
    for (const seed of [1, 2, 3]) { const m = whole({ seed }); alone.push(await store_(m, solo, player(m, 1, 60))); }
    const gone = whole({ seed: 4 });
    const play = player(gone, 1, 60);
    let t = 0;
    await store_(gone, solo, (h) => { if ((t += 1 / 60) > 30) gone.setController(0, 'ai'); else play(h); });
    const three = table(3, { seed: 5 });
    const friends = await store_(three, { mode: 'friends', players: phones }, all3(three, 5, 60), 7200);
    const runs: Awaited<ReturnType<typeof store_>>[] = [];
    for (const seed of [4, 6]) { const m = night({ seed }); runs.push(await store_(m, { ...solo, mode: 'solo-challenge' }, player(m, 1, 60), 2400)); }
    const text = await report(pool);
    if (process.env.SHOW_REPORT) writeFileSync(`${process.env.SHOW_REPORT}.shell`, text);
    expect(text.match(/^=== .*$/gm)!.sort()).toEqual([
      '=== Dalang ===',
      '=== Keyboard \u00b7 Last Shell with friends ===',
      '=== Kim \u00b7 unknown phone \u00b7 ID bbbb2222 \u00b7 Last Shell with friends ===',
      '=== Sam \u00b7 Pixel 9 \u00b7 ID aaaa1111 \u00b7 Last Shell against Normal AI ===',
      '=== Sam \u00b7 Pixel 9 \u00b7 ID aaaa1111 \u00b7 Last Shell against Normal AI, the Challenge ===',
      '=== Sam \u00b7 Pixel 9 \u00b7 ID aaaa1111 \u00b7 Last Shell with friends ===',
    ]);
    expect(text).not.toMatch(/undefined|null|NaN|\[object/);
    const part = (title: string): string => text.slice(text.indexOf(title)).split('\n=== ')[0]!;

    const mine = part('Sam \u00b7 Pixel 9 \u00b7 ID aaaa1111 \u00b7 Last Shell against Normal AI ===');
    const won = alone.filter((g) => g.head.winner === 0).length;
    expect(mine).toMatch(new RegExp(`games won +\\d+% \\(${won} of 3.*, 1 left out: the computer played part`));
    const own = (await all('SELECT s.* FROM shells s JOIN matches m ON m.id = match_id WHERE m.mode = \'solo\' AND slot = 0 AND NOT by_ai')) as unknown as ActRow[];
    const shots = own.filter((a) => a.what === 'shot');
    const [self, other] = [shots.filter((a) => a.target === 0), shots.filter((a) => a.target !== 0)];
    expect(shares(mine, 'Shots at themselves')).toEqual([[self.length, shots.length]]);
    expect(shares(mine, '  that were blank')).toEqual([[self.filter((a) => !a.live).length, self.length]]);
    expect(shares(mine, 'Shots at others that hit')).toEqual([[other.filter((a) => a.live).length, other.length]]);
    expect(shares(mine, 'Had seen the shell')).toEqual([[shots.filter((a) => a.seen).length, shots.length]]);
    expect(mine).toContain(`${Math.round(shots.reduce((x, a) => x + a.good_pct!, 0) / shots.length)}% to go well`);
    expect(mine).toMatch(new RegExp(`Lamps lost by own hand +${own.filter((a) => a.target === null || a.target === 0).reduce((x, a) => x + a.lost, 0)}\\b`));
    const saws = own.filter((a) => a.what === 'saw').length;
    if (saws) expect(mine).toMatch(new RegExp(`  Saw +${saws}\\b`));
    const struck = own.filter((a) => a.what === 'matches');
    const none = struck.filter((a) => a.lit === 0).length;
    if (struck.length) expect(mine).toMatch(new RegExp(`  Matches +${struck.length}\\b.*${none ? `lit nothing ${none} times?` : ''}`));
    if (struck.length && none === 0) expect(mine).not.toMatch(/ {2}Matches.*lit nothing/);

    const kim = part('ID bbbb2222');
    const { wins } = friends.view.friends!;
    expect(shares(kim, 'Rounds won')).toEqual([[wins[1], wins.reduce((a, b) => a + b)]]);
    const challenge = part('Normal AI, the Challenge');
    const nights = runs.map((r) => r.head.runs![0]!.nights!);
    expect(challenge).toContain(`${((nights[0]! + nights[1]!) / 2).toFixed(1)} a run, the most ${Math.max(...nights)}`);
    expect(shares(challenge, 'Went home with points')).toEqual([[runs.filter((r) => r.head.runs![0]!.kept).length, 2]]);
    const dalang = part('Dalang ===');
    expect(shares(dalang, 'Won')).toEqual([[3 - won, 3]]);
    expect(dalang).toContain('about 30, 50 and 65 in 100 on Easy, Normal and Hard');
  }, 60_000);

  it('takes arrows from before the hedge and the balloons along, and still reports on them', async () => {
    await pool.query('ALTER TABLE arrows DROP COLUMN kind, DROP COLUMN lull_ms, DROP COLUMN gust_ms, DROP COLUMN golden');
    const h = head({ game: 'archery', mode: 'solo', ended: 'finished', winner: 0 });
    h.players[0]!.total = 27;
    h.players[1]!.total = 20;
    const seen = new Map([['c1', { name: 'Sam' }]]);
    await pgStore(pool).saveMatch({ id: id(1), age: 20, head: h }, seen, null);
    const { kind: _k, lull_ms: _l, gust_ms: _g, golden: _o, ...old } = shot(1, { dist_m: 30, moving: true });
    const row = { match_id: id(1), ...old };
    await pool.query(`INSERT INTO arrows (${Object.keys(row).join()}) VALUES (${Object.keys(row).map((_, i) => `$${i + 1}`).join()})`, Object.values(row));
    const now = pgStore(pool);
    await now.ready();
    await now.saveMatch({ id: id(1), age: 20, head: h, record: { arrow: shot(2, { arrow: 2, kind: 'hedge', golden: true }) } }, seen, null);
    expect(await all('SELECT no, kind, golden FROM arrows ORDER BY no')).toEqual([{ no: 1, kind: null, golden: null }, { no: 2, kind: 'hedge', golden: true }]);
    const text = await report(pool);
    expect(text).toMatch(/30 m, sliding, old rules +9\.0 an arrow, .*hit 100% \(1 of 1/);
    expect(text).toMatch(/15 m, over the hedge +9\.0 an arrow/);
    expect(text).not.toMatch(/undefined|null|NaN/);
  });

  it('takes a database from before archery along, and leaves it fit for the game from before', async () => {
    await pool.query('DROP TABLE arrows');
    const store = pgStore(pool);
    await store.ready();
    await store.saveMatch(save({ record: { arrow: shot() } }), new Map(), null);
    expect(await all('SELECT count(*)::int AS n FROM arrows')).toEqual([{ n: 1 }]);
    await pool.query('DROP VIEW player_shots; DROP VIEW player_matches');
    await pgStore(pool).ready();
  });

  it('takes a database from before bowling along, and leaves it fit for the game from before', async () => {
    await pool.query('ALTER TABLE match_players DROP COLUMN total; DROP TABLE throws');
    const store = pgStore(pool);
    await store.ready();
    await store.saveMatch(save({ record: { throw: thrown() } }), new Map(), null);
    expect(await all('SELECT count(*)::int AS n FROM throws')).toEqual([{ n: 1 }]);
    // What the older game does first: it would fail if anything newer were built on these.
    await pool.query('DROP VIEW player_shots; DROP VIEW player_matches');
    await pgStore(pool).ready();
  });

  it('reports on the games of which only whole matches are stored', async () => {
    const store = pgStore(pool);
    const seen = new Map([['aaaa1111', { name: 'Sam', device }]]);
    let k = 0;
    for (const [game, mode] of [['hoops', 'solo'], ['ping', 'singles'], ['golf', `solo${SPECIAL}`]] as const) for (const seed of [1, 2]) await store.saveMatch({ id: id(++k), age: 60, head: { ...plainMatch(game, seed, 'aaaa1111').head, mode } }, seen, 'v1');
    const moves = [
      move(1, { way: 'up', what: 'dink', came: 'perfect', timing_ms: -20, won: true }), move(2, { way: null, what: 'swing', came: 'none', timing_ms: null, won: true }), move(3, { part: 2 }), move(4, { part: 2, came: 'late', timing_ms: 200 }),
      move(5, { part: 2, what: 'swing', came: 'weak', timing_ms: -400 }), move(6, { part: 3, asked: null, way: null, what: 'end', came: 'in', timing_ms: null }), move(7, { slot: 2, by_ai: true, came: 'good' }), move(8, { by_ai: true, came: 'good' }),
    ];
    await store.saveMatch({ id: id(++k), age: 60, head: { ...plainMatch('pickle', 1, 'aaaa1111').head, mode: 'solo' }, record: { moves } }, seen, 'v1');
    const text = await report(pool);
    expect(text.match(/^=== Sam.*$/gm)!.sort()).toEqual(['Golf against Normal AI, three holes', 'Hoop shoot-out against Normal AI', 'Pickleball against Normal AI', 'Table tennis singles against Normal AI'].map((g) => `=== Sam \u00b7 Pixel 9 \u00b7 ID aaaa1111 \u00b7 ${g} ===`));
    expect(text).toMatch(/matches won +.*of 2/);
    const pickle = text.slice(text.indexOf('Pickleball against'), text.indexOf('5. The connection', text.indexOf('Pickleball against')));
    for (const line of [/Pop +0% \(0 of 2/, /Dink +100% \(1 of 1/, /Usually +20 ms early, over 3 moves/, /Too early +33% \(1 of 3/, /Too late +33% \(1 of 3/, /Weak and too soon +1, 0 far too soon, 1 never made/, /Asked up, and did +33% \(1 of 3/, /Moved right +67% \(2 of 3/, /Points lost after: late +100% \(1 of 1/]) expect(pickle).toMatch(line);
    expect(text).toMatch(/Average +[\d.]+, best \d+/);
    expect(text).not.toMatch(/undefined|null|NaN|\[object/);
  }, 60_000);

  it('reports on boxing: whom they met, what their punches came to and what helped against the others', async () => {
    const store = pgStore(pool);
    const seen = new Map([['aaaa1111', { name: 'Sam', device }]]);
    const hit = (no: number, o: object, more: object): ReturnType<typeof move> => move(no, { asked: null, way: 'left', timing_ms: null, won: null, ...o, more: { power: 0.9, hurt: 5, ...more } });
    const moves = [
      hit(1, { what: 'hook', came: 'hit', strength: 0.8 }, {}), hit(2, { what: 'hook', came: 'blocked', strength: 0.7 }, { hurt: 0 }), hit(3, { what: 'hook', came: 'counter', strength: 0.6 }, { power: 0.4, hurt: 2 }),
      hit(4, { what: 'straight', came: 'hit', strength: 0.2 }, { power: 0.3, hurt: 1 }), hit(5, { what: 'duck', came: 'struck', faced: 'upper' }, { hurt: 11 }), hit(6, { what: 'lean', came: 'perfect', faced: 'upper' }, { hurt: 0 }),
      hit(7, { what: 'rise', came: 'good' }, {}), hit(8, { slot: 2, by_ai: true, what: 'upper', came: 'hit' }, {}),
    ];
    const head = plainMatch('boxing', 1, 'aaaa1111').head;
    await store.saveMatch({ id: id(1), age: 60, head: { ...head, mode: `singles${WITH_FOE}`, winner: 0, rules: { foe: 'bima' } }, record: { moves } }, seen, 'v1');
    await store.saveMatch({ id: id(2), age: 60, head: { ...head, mode: `singles${CHALLENGE}` } }, seen, 'v1');
    const text = await report(pool);
    expect(text).toMatch(/Boxing singles against Normal AI, one of the three/);
    expect(text).toMatch(/Boxing singles against Normal AI, all three in a row/);
    for (const line of [/against Bima +100% \(1 of 1/, /Hook +75% \(3 of 4[^)]*\) of them; 67% \(2 of 3[^)]*\) hit, 1 blocked, 3.5 each/, /Hard ones +50% \(2 of 4/, /Swung hard, landed soft +33% \(1 of 3/, /Uppercut: ducked +0% \(0 of 1[^)]*\) came to nothing, 11 taken/, /Uppercut: leaned aside +100% \(1 of 1/, /Got up again +100% \(1 of 1/]) expect(text).toMatch(line);
    expect(text).not.toMatch(/undefined|null|NaN|\[object/);
  }, 60_000);

  it('reports on bowling: alone, with friends, and the computer', async () => {
    await loadPhysics();
    const store = pgStore(pool);
    const seen = new Map([['aaaa1111', { name: 'Sam', device }], ['bbbb2222', { name: 'Kim' }], ['cccc3333', { name: 'Lee' }]]);
    let k = 0;
    const keep = async (g: ReturnType<typeof playBowling>): Promise<ReturnType<typeof playBowling>> => {
      k++;
      for (const t of g.throws) await store.saveMatch({ id: id(k), age: 60, head: g.head, record: { throw: t } }, seen, 'v1');
      await store.saveMatch({ id: id(k), age: 60, head: g.head }, seen, 'v1');
      return g;
    };
    const phones = ['aaaa1111'];
    const alone = [await keep(playBowling({ seed: 5, phones })), await keep(playBowling({ seed: 6, phones })), await keep(playBowling({ seed: 7, phones, sec: 40 }))];
    const three = await keep(playBowling({ seed: 8, slots: [0, 1, 3], phones: ['aaaa1111', 'bbbb2222', 'cccc3333'] }));
    await keep(playBowling({ seed: 1, slots: [0, 1], gutters: true, phones: ['bbbb2222', 'cccc3333'] }));
    const text = await report(pool);
    if (process.env.SHOW_REPORT) writeFileSync(process.env.SHOW_REPORT, text);
    expect(text.match(/^=== .*$/gm)!.sort()).toEqual([
      '=== Kim \u00b7 unknown phone \u00b7 ID bbbb2222 \u00b7 Bowling with friends ===', '=== Lee \u00b7 unknown phone \u00b7 ID cccc3333 \u00b7 Bowling with friends ===',
      '=== Sam \u00b7 Pixel 9 \u00b7 ID aaaa1111 \u00b7 Bowling against Normal AI ===', '=== Sam \u00b7 Pixel 9 \u00b7 ID aaaa1111 \u00b7 Bowling with friends ===',
      '=== The computer at bowling ===',
    ]);
    expect(text).not.toMatch(/undefined|null|NaN|\[object/);
    const mine = text.slice(text.indexOf('Bowling against Normal AI')).split('\n=== ')[0]!;

    // Worked out here from the throws themselves.
    const totals = alone.slice(0, 2).map((g) => g.head.players[0]!.total!);
    const won = alone.slice(0, 2).filter((g) => g.head.winner === 0).length;
    expect(mine).toMatch(new RegExp(`Average +${Math.round((totals[0]! + totals[1]!) / 2)}, best ${Math.max(...totals)}, over 2 games`));
    expect(mine).toMatch(new RegExp(`games won +\\d+% \\(${won} of 2.*, 1 not finished`));
    const throws = alone.flatMap((g) => g.throws).filter((t) => t.slot === 0);
    const firsts = throws.filter((t) => t.fresh);
    const second = throws.filter((t) => !t.fresh);
    const clear = (t: { remained: string }): boolean => t.remained === '0000000000';
    expect(shares(mine, 'Strikes')).toEqual([[firsts.filter(clear).length, firsts.length]]);
    expect(shares(mine, 'Spares')).toEqual([[second.filter(clear).length, second.length]]);
    expect(shares(mine, 'Gutter balls')).toEqual([[throws.filter((t) => t.gutter).length, throws.length]]);
    expect(mine).toMatch(/Arm speed +525 deg\/s/);

    const lee = text.slice(text.indexOf('ID cccc3333')).split('\n=== ')[0]!;
    expect(lee).toMatch(new RegExp(`games won +\\d+% \\(${three.head.winner === 3 ? 1 : 0} of 2.*, 1 drawn`));
  }, 60_000);

  it('reports on bowling with obstacles apart from the usual game', async () => {
    await loadPhysics();
    const store = pgStore(pool);
    const seen = new Map([['aaaa1111', { name: 'Sam', device }]]);
    for (const [i, special] of [false, true].entries()) {
      const g = playBowling({ seed: 5, phones: ['aaaa1111'], special });
      for (const t of g.throws) await store.saveMatch({ id: id(i), age: 60, head: g.head, record: { throw: t } }, seen, 'v1');
      await store.saveMatch({ id: id(i), age: 60, head: g.head }, seen, 'v1');
    }
    const text = await report(pool);
    expect(text.match(/^=== .*$/gm)!.sort()).toEqual([
      '=== Sam \u00b7 Pixel 9 \u00b7 ID aaaa1111 \u00b7 Bowling against Normal AI ===', '=== Sam \u00b7 Pixel 9 \u00b7 ID aaaa1111 \u00b7 Bowling against Normal AI, with obstacles ===',
      '=== The computer at bowling ===',
    ]);
    expect(text.match(/Normal, 3 frames( with obstacles)?, settings/g)!.sort()).toEqual(['Normal, 3 frames with obstacles, settings', 'Normal, 3 frames, settings']);
    expect(text.match(/two in three/g)).toHaveLength(1);
    expect(text).not.toMatch(/undefined|null|NaN|\[object/);
  }, 60_000);

  it('reports on archery: alone, with friends, and the computer', async () => {
    const store = pgStore(pool);
    const seen = new Map([['aaaa1111', { name: 'Sam', device }], ['bbbb2222', { name: 'Kim' }], ['cccc3333', { name: 'Lee' }]]);
    let k = 0;
    const keep = async (g: ReturnType<typeof playArchery>): Promise<ReturnType<typeof playArchery>> => {
      k++;
      for (const arrow of g.arrows) await store.saveMatch({ id: id(k), age: 60, head: g.head, record: { arrow } }, seen, 'v1');
      await store.saveMatch({ id: id(k), age: 60, head: g.head }, seen, 'v1');
      return g;
    };
    const phones = ['aaaa1111'];
    const off = (n: number): { yaw: number; pitch: number } => (n % 7 === 6 ? { yaw: 8, pitch: 0 } : { yaw: 0.3, pitch: -0.1 * (n % 4) });
    const alone = [await keep(playArchery({ seed: seedOf(['', 'balloons', 'hedge']), phones, off })), await keep(playArchery({ seed: PLAIN, phones, off })), await keep(playArchery({ seed: 7, phones, off, sec: 40 }))];
    await keep(playArchery({ seed: 8, slots: [0, 1, 3], phones: ['aaaa1111', 'bbbb2222', 'cccc3333'] }));
    const text = await report(pool);
    if (process.env.SHOW_REPORT) writeFileSync(`${process.env.SHOW_REPORT}.archery`, text);
    expect(text.match(/^=== .*$/gm)!.sort()).toEqual([
      '=== Kim \u00b7 unknown phone \u00b7 ID bbbb2222 \u00b7 Archery with friends ===', '=== Lee \u00b7 unknown phone \u00b7 ID cccc3333 \u00b7 Archery with friends ===',
      '=== Sam \u00b7 Pixel 9 \u00b7 ID aaaa1111 \u00b7 Archery against Normal AI ===', '=== Sam \u00b7 Pixel 9 \u00b7 ID aaaa1111 \u00b7 Archery with friends ===',
      '=== The computer at archery ===',
    ]);
    expect(text).not.toMatch(/undefined|null|NaN|\[object/);
    const mine = text.slice(text.indexOf('Archery against Normal AI')).split('\n=== ')[0]!;

    // Worked out here from the arrows themselves.
    const totals = alone.slice(0, 2).map((g) => g.head.players[0]!.total!);
    expect(mine).toMatch(new RegExp(`Average +${Math.round((totals[0]! + totals[1]!) / 2)}, best ${Math.max(...totals)}, over 2 games`));
    expect(mine).toMatch(/games of 3 targets/);
    expect(mine).toMatch(/games won .*, 1 not finished/);
    const shots = alone.flatMap((g) => g.arrows).filter((a) => a.slot === 0);
    const tens = (l: typeof shots): number => l.filter((a) => a.points === 10 && !a.kite).length;
    expect(shares(mine, 'Tens')).toEqual([[tens(shots), shots.length]]);
    expect(shares(mine, 'Misses')).toEqual([[shots.filter((a) => a.points === 0).length, shots.length]]);
    for (const [dist, kind, words] of [[15, 'still', ''], [25, 'balloons', ', balloons'], [30, 'hedge', ', over the hedge'], [30, 'slide', ', sliding']] as const) {
      const here = shots.filter((a) => a.dist_m === dist && a.kind === kind);
      const mean = here.reduce((sum, a) => sum + a.points, 0) / here.length;
      expect(mine).toMatch(new RegExp(`${dist} m${words} +${mean.toFixed(1)} an arrow, .*hit \\d+% \\(${here.filter((a) => a.points > 0).length} of ${here.length}`));
    }
    const windy = shots.filter((a) => a.gust_ms! > 0);
    expect(shares(mine, 'Shot in a lull')).toEqual([[windy.filter((a) => Math.abs(a.wind_ms) <= a.lull_ms! + 0.1).length, windy.length]]);
    const hedge = shots.filter((a) => a.kind === 'hedge');
    expect(shares(mine, 'In or before the hedge')).toEqual([[hedge.filter((a) => a.off_x_m === null).length, hedge.length]]);
    expect(mine).toMatch(/Pull at the hedge +usually 47%/);
    expect(mine).toMatch(new RegExp(`Golden arrows +${(shots.filter((a) => a.golden).reduce((sum, a) => sum + a.points, 0) / 2).toFixed(1)} an arrow`));
    expect(shares(mine, 'Full pulls')).toEqual([[shots.length - hedge.length, shots.length - hedge.length]]);
    expect(mine).toMatch(/15 m +.*\d+ cm to the right/);
    expect(mine).toMatch(/Hand shake +0\.12 degrees/);
    expect(mine).toMatch(/Held +upright 100%/);
  }, 60_000);

  it('does not credit a player with a game the computer partly shot for them', async () => {
    const h = head({ game: 'archery', mode: 'solo', ended: 'finished', winner: 0 });
    h.players[1]!.team = 2;
    const store = pgStore(pool);
    for (const [k, total, by_ai] of [[1, 50, false], [2, 88, true]] as const) {
      const mine = { ...h, players: [{ ...h.players[0]!, total }, h.players[1]!] };
      for (const [no, ai] of [[1, false], [2, by_ai]] as const) await store.saveMatch({ id: id(k), age: 20, head: mine, record: { arrow: shot(no, { by_ai: ai }) } }, new Map([['c1', { name: 'Sam' }]]), null);
    }
    const text = await report(pool);
    expect(text).toMatch(/games won +100% \(1 of 1.*, 1 left out: the computer shot part/);
    expect(text).toMatch(/Average +50, best 50, over 1 game\n/);
  });

  it('does not credit a player with a game the computer bowled for them', async () => {
    const h = head({ game: 'bowling', mode: 'solo', ended: 'finished', winner: 0 });
    h.players[1]!.team = 2;
    const seen = new Map([['c1', { name: 'Sam' }]]);
    const store = pgStore(pool);
    for (const [k, total, by_ai] of [[1, 90, false], [2, 200, true]] as const) {
      const mine = { ...h, players: [{ ...h.players[0]!, total }, h.players[1]!] };
      for (const [no, ai] of [[1, false], [2, by_ai]] as const) await store.saveMatch({ id: id(k), age: 20, head: mine, record: { throw: thrown(no, { by_ai: ai }) } }, seen, null);
    }
    const text = await report(pool);
    expect(text).toMatch(/games won +100% \(1 of 1.*, 1 left out: the computer bowled part/);
    expect(text).toMatch(/Average +90, best 90, over 1 game\n/);
  });

  it('applies its schema more than once without harm', async () => {
    await pgStore(pool).ready();
    await pgStore(pool).ready();
  });
});

describe('share', () => {
  it('always says how many, and when that is too few', () => {
    expect(share(28, 45)).toBe('62% (28 of 45)');
    expect(share('3', '5')).toBe('60% (3 of 5, too few to say)');
    expect(share(0, 0)).toBe('none yet');
  });
});
