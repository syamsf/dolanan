import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { pgStore, type SeenPhone } from '../../server/db.ts';
import { Relay, type Conn } from '../../server/relay.ts';
import { report } from '../../server/report.ts';
import { siteStore, withoutIdentity } from '../../server/siteStore.ts';
import { ActRecorder } from '../../src/core/actRecorder.ts';
import { badmintonRules } from '../../src/games/badminton/index.ts';
import { loadPhysics } from '../../src/games/bowling/lane.ts';
import { tennisRules } from '../../src/games/tennis/index.ts';
import { parseSaveMatch, type MatchRecord, type SaveMatch } from '../../src/shared/matchData.ts';
import { playArchery } from '../games/archery/play.ts';
import { playBowling } from '../games/bowling/play.ts';
import { play } from '../games/play.ts';
import { facts, kept } from '../games/shell/keep.ts';
import { both, two } from '../games/shell/pair.ts';
import { playSword } from '../games/sword/play.ts';
import { act, head, MATCH_ID, move, record, runRow, save, shot, strike, thrown } from '../shared/matchData.ts';
import { openTestDb } from './testDb.ts';

const NAME = 'Ann Secretname';
const ID = 'phone-id-4711';
const id = (n: number): string => MATCH_ID.slice(0, -1) + n;

/** With a name and an ID in every place that takes any text at all. */
function spoiled(rec: MatchRecord): SaveMatch {
  const h = head({
    score: NAME, rules: { by: NAME, [ID]: 1, list: [ID, { deep: NAME }], ok: 'normal', n: 3 },
    runs: [runRow({ charms: [NAME, 'gong'], masks: [ID], bought: { [NAME]: ID } })],
  });
  h.players = h.players.map((p) => ({ ...p, name: NAME, phone_id: ID }));
  const r = 'point' in rec ? { point: { ...rec.point, score_after: NAME }, shots: rec.shots.map((s) => ({ ...s, ai: { who: NAME, id: ID } })) } : rec;
  return parseSaveMatch({ ...save({ head: h, record: r }) } as unknown as Record<string, unknown>)!;
}

describe('a match of the public site', () => {
  it.each([record(), { throw: thrown() }, { arrow: shot() }, { strikes: [strike()] }, { acts: [act()] }, { moves: [move()] }] as MatchRecord[])('is kept without anyone\u2019s name or phone, whatever its page sent: %#', (rec) => {
    const said = JSON.stringify(withoutIdentity(spoiled(rec)));
    for (const x of ['Ann', 'Secret', ID, '4711']) expect(said, x).not.toContain(x);
    expect(said).toContain('gong');
    expect(said).toContain('"ok":"normal"');
  });

  it('has no word in it that is not one of ours, wherever a word may stand', () => {
    const words = ['AnnSecretname', 'Budi-0812345678', 'a1b2c3d4-e5f6-4711', 'phone-id-4711'];
    for (const w of words) {
      const h = head({ ended: w, mode: w, rules: { [w]: true, Ann_Secretname: 1, ok: [w] }, score: '0812 3456 7890' });
      h.players = h.players.map((p) => ({ ...p, kind: w, felt: w, line: w }));
      const r = record();
      const shots = r.shots.map((x) => ({ ...x, faced: w, faced_kind: w, outcome: w, side: w, shot: w, kind: w, quality: w, lane: w, landed: w }));
      const recs: MatchRecord[] = [
        { point: { ...r.point, reason: w, score_after: '0812 345-678' }, shots }, { throw: thrown(1, { stood: w, remained: w }) }, { arrow: shot(1, { kind: w, hold: w }) },
        { strikes: [strike(1, { kind: w, came: w })] }, { acts: [act(1, { what: w, sort: w, how: w })] },
      ];
      for (const rec of recs) {
        const said = JSON.stringify(withoutIdentity(parseSaveMatch({ ...save({ head: h, record: rec }) } as unknown as Record<string, unknown>)!));
        for (const x of [w, 'Secretname', '0812']) expect(said, `${w} ${Object.keys(rec)[0]}`).not.toContain(x);
      }
    }
  });

  it('is refused when its shots have numbers that no point has', () => {
    const r = record();
    for (const no of [0, -1, 601, 2_000_000_000]) expect(() => withoutIdentity(save({ record: { ...r, shots: [{ ...r.shots[0]!, no }] } })), String(no)).toThrow();
  });

  it('calls everyone by their seat', () => {
    const m = withoutIdentity(save());
    expect(m.head.players.map((p) => [p.name, p.phone_id, p.aim])).toEqual([['Player 1', null, null], ['AI', null, null]]);
  });

  it('is refused when it is of no game of ours', () => {
    for (const over of [{ game: 'chess' }, { difficulty: 'Ann' }]) expect(() => withoutIdentity(save({ head: head(over) }))).toThrow();
  });

  it('loses nothing that a real one has', async () => {
    await loadPhysics();
    const m = two({ seed: 5, special: true });
    const rec = new ActRecorder(facts({ mode: 'friends-special' }));
    const shell = kept(m, rec, both(m, 5));
    const balls = playBowling({ seed: 2, record: true });
    const flown = playArchery({ seed: 2, record: true });
    const played: { head: SaveMatch['head']; records: MatchRecord[] }[] = [
      play(tennisRules, 3), play(tennisRules, 4, true, 'doubles'), play(badmintonRules, 3), play(badmintonRules, 5), { head: rec.head(), records: shell.sent },
      { head: balls.head, records: balls.throws.map((x) => ({ throw: x })) }, { head: flown.head, records: flown.arrows.map((x) => ({ arrow: x })) },
      ...[playSword({ seed: 2 }), playSword({ seed: 2, special: true })].map((s) => ({ head: s.head, records: [{ strikes: s.strikes }] })),
    ];
    for (const { head: h, records } of played) {
      expect(records.length, h.game).toBeGreaterThan(0);
      for (const r of records) {
        const was = { id: MATCH_ID, age: 1, head: h, record: r };
        const is = withoutIdentity(was);
        expect({ ...is.head, players: [] }, h.game).toEqual({ ...h, players: [] });
        expect(is.record, h.game).toEqual(r);
      }
    }
  });
});

const device = { model: 'Pixel 9', android: '16', app: '1.19' };

// As in db.test.ts: DB_TESTS=1 npx vitest run tests/server/siteStore.test.ts
describe.runIf(process.env.DB_TESTS === '1')('the database of the public site (Postgres)', () => {
  let pool: pg.Pool;
  let close: () => Promise<void>;
  const TABLES = ['players', 'aim_profiles', 'calibration_runs', 'matches', 'match_players', 'points', 'shots', 'throws', 'arrows', 'strikes', 'moves', 'shells', 'shell_runs'];
  beforeAll(async () => { ({ pool, close } = await openTestDb()); }, 60_000);
  afterAll(async () => { await close(); });
  beforeEach(async () => {
    await pgStore(pool).ready();
    expect((await pool.query('SELECT current_database() AS db')).rows[0]!.db).toBe('game_test');
    await pool.query(`TRUNCATE ${TABLES.join(', ')} RESTART IDENTITY CASCADE`);
  });
  const everything = async (): Promise<string> => (await Promise.all(TABLES.map(async (t) => (await pool.query(`SELECT row_to_json(t)::text AS row FROM ${t} t`)).rows.map((r) => r.row).join('\n')))).join('\n');

  it('has the model of each phone and nobody\u2019s name or ID, by way of the relay', async () => {
    const relay = new Relay({ store: siteStore(pool, { matches: 10, mb: 5000 }), links: { makeKey: () => 'key-of-the-room-01', mayHost: () => true, rooms: 9, roomsEach: 9, idleMs: 1e9 } });
    const talk = (guest?: string): Conn & { sent: any[] } => { const sent: any[] = []; return { id: String(Math.random()), sent, send: (d) => sent.push(JSON.parse(d)), close: () => {}, ...(guest ? { guest } : {}) }; };
    const host = talk();
    relay.onMessage(host, JSON.stringify({ type: 'host', key: 'a-secret-of-this-page' }));
    const { room, key } = host.sent[0];
    for (const [clientId, model] of [[ID, 'Pixel 9'], ['phone-id-0815', '<b>my phone</b>']]) relay.onMessage(talk(key), JSON.stringify({ type: 'join', v: 4, room, name: 'Secretname', clientId, device: { ...device, model } }));
    const players = [head().players[0]!, { ...head().players[0]!, slot: 2, team: 1, phone_id: '2' }].map((p, i) => ({ ...p, phone_id: String(i + 1), name: `Player ${p.slot + 1}` }));
    relay.onMessage(host, JSON.stringify({ type: 'saveMatch', ...save({ head: head({ players }) }) }));
    await expect.poll(() => host.sent.at(-1)).toMatchObject({ type: 'matchSaved', ok: true });
    expect((await pool.query('SELECT slot, name, phone_id, aim, model, app_version FROM match_players ORDER BY slot')).rows).toEqual([
      { slot: 0, name: 'Player 1', phone_id: null, aim: null, model: 'Pixel 9', app_version: '1.19' }, { slot: 2, name: 'Player 3', phone_id: null, aim: null, model: null, app_version: '1.19' },
    ]);
    const all = await everything();
    expect(all).toContain('Pixel 9');
    for (const x of ['Secretname', '4711', '0815']) expect(all).not.toContain(x);
    expect((await pool.query('SELECT count(*)::int AS n FROM players')).rows[0].n).toBe(0);
  });

  it('still knows of every move in which match it was made, by which player, in what order and with what phone', async () => {
    const store = siteStore(pool, { matches: 9, mb: 5000 });
    const seen = new Map<string, SeenPhone>([['c1', { name: 'Sam', device, no: 1 }], ['c2', { name: 'Kim', device: { ...device, model: 'Galaxy S24' }, no: 2 }]]);
    const between = (first: string, second: string) => head({ players: [{ ...head().players[0]!, phone_id: first }, { ...head().players[0]!, slot: 2, team: 1, phone_id: second }] });
    const swung = (no: number, slots: number[]) => { const r = record(no); return { ...r, shots: slots.map((slot, i) => ({ ...r.shots[0]!, no: i + 1, slot, timing_ms: 100 * no + slot })) }; };
    await store.saveMatch(save({ id: id(1), head: between('1', '2'), record: swung(1, [0, 2]) }), seen, 'v');
    await store.saveMatch(save({ id: id(2), head: between('2', '1'), record: swung(1, [2, 0]) }), seen, 'v');
    await store.saveMatch(save({ id: id(1), head: between('1', '2'), record: swung(2, [2]) }), seen, 'v');
    await store.saveMatch(save({ id: id(2), head: between('2', '1'), record: { strikes: [strike(1, { slot: 2 })] } }), seen, 'v');
    const moves = (await pool.query(`SELECT right(match_id::text, 1) AS match, point_no AS point, s.no, p.name, p.model, timing_ms AS ms FROM shots s JOIN match_players p USING (match_id, slot) ORDER BY 1, 2, 3`)).rows;
    expect(moves.map((r) => Object.values(r))).toEqual([
      ['1', 1, 1, 'Player 1', 'Pixel 9', 100], ['1', 1, 2, 'Player 3', 'Galaxy S24', 102], ['1', 2, 1, 'Player 3', 'Galaxy S24', 202],
      ['2', 1, 1, 'Player 3', 'Pixel 9', 102], ['2', 1, 2, 'Player 1', 'Galaxy S24', 100],
    ]);
    expect((await pool.query('SELECT right(match_id::text, 1) AS match, name, model FROM strikes JOIN match_players USING (match_id, slot)')).rows).toEqual([{ match: '2', name: 'Player 3', model: 'Pixel 9' }]);
  });

  it('keeps only so many, and reports on everyone together', async () => {
    const store = siteStore(pool, { matches: 2, mb: 5000 });
    const seen = new Map<string, SeenPhone>([['c1', { name: 'Sam', device, no: 1 }]]);
    for (const n of [1, 2, 3]) await store.saveMatch(save({ id: id(n), age: 100 - n, head: head({ ended: 'finished', winner: 0, players: head().players.map((p) => ({ ...p, phone_id: p.phone_id && '1' })) }) }), seen, 'v');
    expect((await pool.query('SELECT id FROM matches ORDER BY id')).rows.map((r) => r.id)).toEqual([id(2), id(3)]);
    const text = await report(pool, { everyone: true });
    expect(text).toContain('=== Everyone with a phone \u00b7 Badminton');
    expect(text).not.toContain('Removed');
    expect(await report(pool)).toContain('Removed phones');
  });

  it('takes no new match once it is as large as it may be, and goes on with those it has', async () => {
    const seen = new Map<string, SeenPhone>();
    await siteStore(pool, { matches: 9, mb: 1000 }).saveMatch(save({ id: id(1) }), seen, 'v');
    const full = siteStore(pool, { matches: 9, mb: 1 });
    await full.saveMatch(save({ id: id(1), record: record(2) }), seen, 'v');
    await expect(full.saveMatch(save({ id: id(2) }), seen, 'v')).rejects.toMatchObject({ code: 'full' });
    expect((await pool.query('SELECT (SELECT count(*)::int FROM matches) AS m, (SELECT count(*)::int FROM points) AS p')).rows[0]).toEqual({ m: 1, p: 2 });
  });

  it('keeps no aim and no recording', async () => {
    const store = siteStore(pool, { matches: 2, mb: 5000 });
    expect(await store.saveAim('tennis', 'c1', 'Ann', { left: 1, middle: 2, right: 3 })).toBe(false);
    expect(await store.saveRun({ game: 'tennis', phoneId: 'c1', name: 'Ann', file: null, data: '{}' })).toBe(false);
    expect(await store.loadAim('tennis', 'c1')).toBeNull();
    expect((await everything()).trim()).toBe('');
  });

  it('a match at home is as it was: with its player, and no model beside it', async () => {
    await pgStore(pool).saveMatch(save(), new Map([['c1', { name: 'Sam', device }]]), 'v');
    expect((await pool.query('SELECT name, phone_id, model, app_version FROM match_players ORDER BY slot')).rows).toEqual([
      { name: 'Sam', phone_id: 'c1', model: null, app_version: '1.19' }, { name: 'AI', phone_id: null, model: null, app_version: null },
    ]);
  });
});
