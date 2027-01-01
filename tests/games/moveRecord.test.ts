import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { withoutIdentity } from '../../server/siteStore.ts';
import type { GameConfig, PlayerInput } from '../../src/core/game.ts';
import { MoveRecorder } from '../../src/core/moveRecorder.ts';
import { createRng } from '../../src/core/rng.ts';
import { MOVE_MORE, MOVE_WORDS, parseSaveMatch, type MatchRecord, type MoveRow } from '../../src/shared/matchData.ts';
import { NEW } from './plainPlay.ts';

/** A match by people who flick their phones about, half of it when the game waits for them, and hold them still in between. */
function wild(id: string, seed: number, special = false): { records: { moves: MoveRow[] }[]; head: ReturnType<MoveRecorder['head']> } {
  const g = NEW.find((x) => x.id === id)!;
  const slots = g.two ? [0, 2] : [0, 1, 2, 3];
  const people = [0, 2];
  const cfg: GameConfig = { mode: g.two ? 'singles' : 'doubles', length: g.lengths[0]!.value, controllers: { 0: 'human', 2: 'human' }, difficulty: 'normal', seed, ...(special ? { special: true } : {}) };
  const m = g.createMatch(cfg);
  const r = new MoveRecorder({
    game: id, mode: g.each ? 'friends' : cfg.mode, length: cfg.length, difficulty: 'normal', seed, rules: {}, screenDelayMs: 0, ...(g.each ? { each: true } : {}),
    players: slots.map((slot) => ({ slot, kind: people.includes(slot) ? 'phone' as const : 'ai' as const, phoneId: null, name: 'Sam', aim: null })),
  });
  const rng = createRng(seed);
  const records: { moves: MoveRow[] }[] = [];
  const pull = [0, 0];
  for (let i = 0; i < 60 * 420 && m.view.winner === null; i++) {
    people.forEach((slot, k) => {
      const rings = (m.view.scene as { rings?: { slot: number; in: number; way: string }[] }).rings?.find((q) => q.slot === slot);
      const ageSec = rng() * 0.05;
      const cut = (x: number, y: number): PlayerInput => ({ kind: 'cut', x, y, strength: 0.25 + rng() * 0.7, ageSec });
      if (rings && rings.in <= 0.02 && rng() < 0.3) m.input(slot, rings.way === 'down' ? cut(0.1, -1) : rng() < 0.8 ? cut(0.1, 1) : cut(rng() < 0.5 ? 1 : -1, 0));
      else if (rng() < 0.012) m.input(slot, rng() < 0.3 ? { kind: 'stab', strength: rng(), ageSec } : cut(rng() * 2 - 1, rng() * 2 - 1));
      // Swung back and through, for a club; and lowered, for a ball that is to be thrown.
      pull[k] = pull[k]! > 0 ? pull[k]! - 1 : rng() < 0.006 ? 50 : 0;
      const [n, was] = [pull[k]!, i % 7];
      const [up, speed] = n > 44 ? [0, 20] : n > 12 ? [-0.9, 100] : n > 6 ? [-0.9 + (12 - n) * 0.15, 700] : [0, was];
      if (n === 50) m.input(slot, { kind: 'choose', what: 'swing:down' });
      if (n === 1) m.input(slot, { kind: 'choose', what: 'swing:up' });
      const buttons = m.view.pads?.get(slot)?.buttons?.filter((b) => b.id !== 'swing') ?? [];
      if (buttons.length > 0 && rng() < 0.02) { const { id, hold } = buttons[Math.floor(rng() * buttons.length)]!; m.input(slot, { kind: 'choose', what: hold ? `${id}:${rng() < 0.5 ? 'down' : 'up'}` : id }); }
      // A string that is pulled for a while, and let go.
      if (m.view.pulls === slot) { const p = (i % 90) / 80; m.input(slot, { kind: p < 1 ? 'draw' : 'loose', pull: Math.min(1, p), yaw: rng() * 30 - 15, pitch: 0, ...(p < 1 ? {} : { phone: { hold: 'flat', shake: 0.4, jerk: 0.2, sec: 1, ageSec } }) } as PlayerInput); }
      if (rng() < 0.05) m.input(slot, { kind: 'pad', x: rng() * 2 - 1, y: rng() * 2 - 1 });
      m.input(slot, { kind: 'blade', way: { x: 0, y: Math.sin(up), z: -Math.cos(up) }, spin: { x: 0, y: 0, z: 0 }, speed, sweep: null, aimed: true, ageSec, lies: { x: rng() * 8 - 4, y: rng() * 8 - 4 } } as PlayerInput);
    });
    for (const e of m.step(1 / 60)) {
      if (e.type === 'moved') r.moved(e.move);
      if (e.type === 'point' || e.type === 'round' || e.type === 'match') records.push(...r.take(e.type === 'point' ? e.team : null));
    }
    if (i % 6 === 0 || m.view.winner !== null) r.frame(m.view, 0.1, 16, (s) => people.includes(s));
  }
  records.push(...r.take());
  m.dispose?.();
  return { records, head: r.head() };
}

describe('every move is kept, in words that are allowed', () => {
  const cases = NEW.flatMap((g) => [[g.id, false] as const, ...(g.special ? [[g.id, true] as const] : [])]);
  it.each(cases)('%s (its other way: %s)', (id, special) => {
    const rows: MoveRow[] = [];
    for (const seed of [1, 2]) {
      const { records, head } = wild(id, seed, special);
      for (const record of records) {
        const m = JSON.parse(JSON.stringify({ id: '00000000-0000-4000-8000-000000000001', age: 1, head, record })) as Record<string, unknown>;
        const parsed = parseSaveMatch(m);
        expect(parsed, JSON.stringify(record.moves.filter((x) => parseSaveMatch({ ...m, record: { moves: [JSON.parse(JSON.stringify(x))] } }) === null).slice(0, 3))).not.toBeNull();
        expect(parsed!.record).toEqual(record);
        expect(withoutIdentity(parsed!)).toMatchObject({ head: { game: id, score: head.score }, record });
        rows.push(...record.moves);
      }
      expect(records.flatMap((r) => r.moves).map((r) => r.no)).toEqual(records.flatMap((r) => r.moves).map((_, i) => i + 1));
    }
    const own = rows.filter((r) => !r.by_ai);
    expect(own.length, 'moves of people').toBeGreaterThan(id === 'sendok' ? 3 : 8); // a marble that is carried tells only how that ended
    if (id !== 'golf' && id !== 'kelereng' && id !== 'sendok') expect(own.some((r) => r.way !== null && r.strength !== null && r.delay_ms !== null)).toBe(true); // a club is swung in its own way, a marble thrown by a string or carried
    // The billiards, the golf and the marbles have no moment to hit.
    if (id !== 'pool' && id !== 'kelereng' && id !== 'golf' && id !== 'boxing' && id !== 'sendok') expect(own.some((r) => r.timing_ms !== null)).toBe(true);
    if (process.env.SHOW_MOVES) appendFileSync(process.env.SHOW_MOVES, `${id} ${special} ${rows.length} rows, ${Math.round(JSON.stringify(rows).length / 2048)} KB a match: ${[...rows.reduce((n, r) => n.set(`${r.by_ai ? 'ai-' : ''}${r.what}:${r.came}`, (n.get(`${r.by_ai ? 'ai-' : ''}${r.what}:${r.came}`) ?? 0) + 1), new Map<string, number>())].map(([k, v]) => `${k} ${v}`).join(', ')}\n`);
  }, 60_000);
});

it('says who won the point, only where there are points', () => {
  const won = (id: string): Set<boolean | null> => new Set((id === 'pickle' ? wild(id, 3).records.slice(0, -1) : wild(id, 3).records).flatMap((r) => r.moves).map((r) => r.won));
  expect(won('pickle')).toEqual(new Set([true, false]));
  expect(won('boxing')).toEqual(new Set([null]));
  expect(won('hoops')).toEqual(new Set([null]));
});

it('takes no word, name or number that is not ours', () => {
  const { records, head } = wild('pickle', 1);
  const [one] = records[0]!.moves;
  const taken = (over: object): boolean => parseSaveMatch({ id: '00000000-0000-4000-8000-000000000001', age: 1, head, record: { moves: [{ ...one, ...over }] } as MatchRecord }) !== null;
  expect(taken({})).toBe(true);
  for (const col of Object.keys(MOVE_WORDS)) expect(taken({ [col]: 'AnnSecretname' }), col).toBe(false);
  for (const more of [{ AnnSecretname: 1 }, { run: 'Ann' }, { run: null }, ['Ann'], 'Ann', { run: { Ann: 1 } }]) expect(taken({ more }), JSON.stringify(more)).toBe(false);
  expect(taken({ more: { run: 1.5 } })).toBe(true);
  for (const list of [...Object.values(MOVE_WORDS), MOVE_MORE]) expect(new Set(list.split(' ')).size, list).toBe(list.split(' ').length);
});
