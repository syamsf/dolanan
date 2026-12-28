import { describe, expect, it } from 'vitest';
import { ActRecorder } from '../../../src/core/actRecorder.ts';
import type { ActFacts, GameEvent } from '../../../src/core/game.ts';
import type { RecordedMatch } from '../../../src/core/tally.ts';
import { shellRules } from '../../../src/games/shell/index.ts';
import type { ShellMatch, ShellView } from '../../../src/games/shell/match.ts';
import { byItself } from '../../../src/games/shell/moves.ts';
import type { ItemKind, Look } from '../../../src/games/shell/rules.ts';
import { LIMITS, parseSaveMatch, type ActRow, type MatchRecord } from '../../../src/shared/matchData.ts';
import { all, does, table, two } from './pair.ts';
import { choose, night, player, see, turnOf, until, whole } from './play.ts';

const ID = '00000000-0000-4000-8000-000000000001';
const [L, B]: Look[] = ['live', 'blank'];
const acts = (events: readonly GameEvent[]): ActFacts[] => events.flatMap((e) => (e.type === 'act' ? [e.act] : []));
const free = (v: ShellView): boolean => v.phase.name === 'turn' && !v.move && !v.taking && !v.asking;
const moves = (m: ShellMatch) => (): void => { const { move } = see(m); if (move) m.input(move.by, { kind: 'reach', along: byItself(move.part, move.age) }); };
const facts = (over: Partial<RecordedMatch> = {}): RecordedMatch => ({
  game: 'shell', mode: 'solo', length: 1, difficulty: 'normal', seed: 1, rules: shellRules.tuning!('normal'), screenDelayMs: 0, each: true,
  players: [{ slot: 0, kind: 'phone', phoneId: 'a', name: 'Ann', aim: null }, { slot: 2, kind: 'ai', phoneId: null, name: 'AI', aim: null }], ...over,
});
/** Plays it to its end, and keeps the record as the page does. */
function kept(m: ShellMatch, rec: ActRecorder, step: (heard: readonly GameEvent[]) => void, fps = 60, most = 3600): { sent: MatchRecord[]; seen: ShellView[]; events: GameEvent[] } {
  const [sent, seen, events]: [MatchRecord[], ShellView[], GameEvent[]] = [[], [], []];
  let heard: GameEvent[] = [];
  for (let i = 0; i < most * fps && events.at(-1)?.type !== 'match'; i++) {
    step(heard);
    heard = m.step(1 / fps);
    events.push(...heard);
    if (i % 6 === 0 || heard.length > 0) rec.frame(m.view, 1 / fps, 16, () => true);
    for (const e of heard) {
      if (e.type === 'act') rec.acted(e.act);
      if (e.type === 'run') rec.ran(e.run);
      if (e.type === 'round' || e.type === 'match') { sent.push(...rec.take()); seen.push(see(m)); }
    }
  }
  rec.frame(m.view, 1 / fps, 16, () => true);
  return { sent, seen, events };
}
const rowsOf = (sent: readonly MatchRecord[]): ActRow[] => sent.flatMap((r) => ('acts' in r ? r.acts : []));

describe('what is told for the record', () => {
  it('a shot: at whom, how likely it was to go well, whether they had looked, and what came of it', () => {
    const m = whole({ seed: 2, round: 2, lamps: 3, load: [[L, B, B, L, B]], things: [[['magnifier'], []]] });
    until(m, turnOf(0));
    choose(m, `item:${see(m).seats[0]!.items[0]!.id}`);
    choose(m, 'use');
    const looked = acts(until(m, free, 20, moves(m)));
    expect(looked).toMatchObject([{ slot: 0, what: 'magnifier', target: null, live: null, lost: 0, lit: 0, left: 5, round: 2, load: 1, how: 'phone', ai: false }]);
    expect(looked[0]!.took).toBeGreaterThan(0.5);
    choose(m, 'at:2');
    expect(acts(until(m, (v) => v.phase.name === 'pump'))).toEqual([{ slot: 0, ai: false, round: 2, load: 1, night: null, what: 'shot', target: 2, live: true, sort: null, good: 1, seen: true, lost: 1, lit: 0, left: 5, points: null, how: 'phone', took: null }]);
  });
  it('one at oneself, unseen: the chance is that of a blank, by the count', () => {
    const m = whole({ seed: 2, round: 2, lamps: 3, load: [[B, L, B, L, B]], things: [[[], []]] });
    until(m, turnOf(0));
    choose(m, 'at:0');
    expect(acts(until(m, (v) => v.phase.name === 'pump'))).toMatchObject([{ target: 0, live: false, good: 0.6, seen: false, lost: 0 }]);
  });
  it('things: what they cost and lit, whom they were for, and by a finger or by themselves', () => {
    const m = table(3, { seed: 3, round: 2, lamps: 4, load: [[B, L, B, L]], seats: [{ lamps: 2 }, { lamps: 2 }, { lamps: 2 }], things: [Array.from({ length: 3 }, () => ['cuffs', 'matches', 'tea'] as ItemKind[])] });
    until(m, free);
    const { up } = see(m);
    const item = (k: ItemKind): number => see(m).seats[up]!.items.find((x) => x.kind === k)!.id;
    does(m, up, `item:${item('cuffs')}`);
    does(m, up, 'use');
    does(m, up, `at:${(up + 2) % 3}`);
    expect(acts(until(m, free, 20, moves(m)))).toMatchObject([{ slot: up, what: 'cuffs', target: (up + 2) % 3 }]);
    does(m, up, `item:${item('matches')}`);
    does(m, up, 'use');
    does(m, up, 'touch');
    expect(acts(until(m, free, 20, moves(m)))).toMatchObject([{ what: 'matches', lit: 1, how: 'touch' }]);
    does(m, up, `item:${item('tea')}`);
    does(m, up, 'use');
    m.setController(up, 'ai');
    expect(acts(until(m, free, 20))).toMatchObject([{ what: 'tea', live: null, how: 'alone' }]);
  });
  it('a shot that earned points says how many, and a run tells where it stands after each round and at its end', () => {
    const m = night({ seed: 4, run: { night: 1, round: 1 }, lamps: 1, load: [[L, L]], things: [[[], []]] });
    until(m, turnOf(0));
    choose(m, 'at:2');
    const heard = until(m, (v) => v.phase.name === 'stall', 30, moves(m));
    expect(acts(heard)).toMatchObject([{ night: 1, good: 1, points: 50 }]);
    const runs = heard.flatMap((e) => (e.type === 'run' ? [e.run] : []));
    expect(runs.at(-1)).toMatchObject({ slot: 0, nights: 0, points: see(m).points, kept: null, charms: [], earned: 50, spent: 0, bought: [] });
    expect(heard.filter((e) => e.type === 'round')).toHaveLength(1);
  });
});

describe('a whole match as it is stored', () => {
  const adds = (sent: readonly MatchRecord[], seen: readonly ShellView[], full: (round: number) => number): void => {
    sent.forEach((r, i) => {
      if (!('acts' in r)) return;
      for (const s of seen[i]!.seats.filter((x) => x.max > 0)) { // whoever is not in the extra round has none
        // What each lost and lit in that round, against the lamps that are left.
        const rows = r.acts;
        const lost = rows.reduce((n, a) => n + ((a.target ?? a.slot) === s.slot ? a.lost : 0), 0);
        const lit = rows.reduce((n, a) => n + ((a.what === 'shot' ? a.target : a.slot) === s.slot ? a.lit : 0), 0);
        expect(full(i) - lost + lit, `round ${i + 1}, slot ${s.slot}`).toBe(s.lamps);
      }
    });
  };
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('against Dalang, seed %i: in a form the server takes, numbered through, and the lamps add up', (seed) => {
    const [m, rec] = [whole({ seed }), new ActRecorder(facts({ seed }))];
    const { sent, seen } = kept(m, rec, player(m, 1, 60));
    const rows = rowsOf(sent);
    expect(rows.map((r) => r.no)).toEqual(rows.map((_, i) => i + 1));
    adds(sent, seen, (i) => [2, 4, 4][i]!);
    for (const record of sent) {
      const msg = JSON.parse(JSON.stringify({ id: ID, age: 9, head: rec.head(), record })) as Record<string, unknown>;
      expect(parseSaveMatch(msg), JSON.stringify(msg).slice(0, 400)).toMatchObject({ head: { game: 'shell', ended: 'finished', winner: m.view.winners![0] }, record });
    }
    expect(new Set(rows.map((r) => r.by_ai))).toEqual(new Set([false, true]));
  }, 30_000);
  it.each([2, 3, 4] as const)('of %i friends', (n) => {
    for (let seed = 1; seed <= 4; seed++) {
      const m = n === 2 ? two({ seed }) : table(n, { seed });
      const step = all(m, seed, 60);
      const { sent, seen } = kept(m, new ActRecorder(facts({ mode: 'friends' })), step, 60, 7200);
      expect(sent).toHaveLength(see(m).friends!.wins.reduce((a, b) => a + b));
      expect(new Set(rowsOf(sent).map((r) => r.slot))).toEqual(new Set(see(m).seats.map((s) => s.slot)));
      adds(sent, seen, (i) => (i === 0 ? 2 : 4));
    }
  }, 60_000);
  it('a run has one row, which is the last word on it', () => {
    const m = night({ seed: 4, run: { night: 1, round: 1 } });
    const rec = new ActRecorder(facts({ mode: 'solo-challenge' }));
    kept(m, rec, player(m, 1, 60), 60, 1200);
    expect(rec.head().runs).toHaveLength(1);
    const [run] = rec.head().runs!;
    expect(run!.kept).not.toBeNull();
    expect(parseSaveMatch({ id: ID, age: 9, head: JSON.parse(JSON.stringify(rec.head())) as object })).toMatchObject({ head: { runs: [run] } });
    expect(rec.head().players.map((p) => p.total)).toEqual([null, null]);
  }, 30_000);
  it('it plays the same whether anybody keeps it or not', () => {
    const [a, b] = [whole({ seed: 3 }), whole({ seed: 3 })];
    const rec = new ActRecorder(facts());
    const [p, q] = [player(a, 1, 60), player(b, 1, 60)];
    let [x, y]: GameEvent[][] = [[], []];
    for (let i = 0; i < 60 * 90; i++) { p(x!); q(y!); x = a.step(1 / 60); y = b.step(1 / 60); for (const e of x) if (e.type === 'act') rec.acted(e.act); }
    expect(JSON.stringify(see(a))).toBe(JSON.stringify(see(b)));
  });
  it('a very long run stops being written down before the server would refuse it', () => {
    const rec = new ActRecorder(facts());
    const one: ActFacts = { slot: 0, ai: false, round: 1, load: 1, night: 1, what: 'tea', target: null, live: null, sort: null, good: null, seen: null, lost: 0, lit: 0, left: 3, points: null, how: 'phone', took: 1 };
    for (let i = 0; i < LIMITS.allStrikes + 40; i++) rec.acted(one);
    const out = rec.take();
    expect(out.map((r) => ('acts' in r ? r.acts.length : 0)).reduce((x, y) => x + y)).toBe(LIMITS.allStrikes);
    expect(Math.max(...out.map((r) => ('acts' in r ? r.acts.length : 0)))).toBe(LIMITS.strikes);
  });
});
