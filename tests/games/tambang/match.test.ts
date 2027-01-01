import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../../src/core/game.ts';
import { blendTambang } from '../../../src/games/tambang/blend.ts';
import { TambangMatch } from '../../../src/games/tambang/match.ts';
import { T } from '../../../src/games/tambang/rules.ts';
import { HANDS, PAIR, play, press, pull, run, see, setup, until } from './play.ts';

const doing = (m: TambangMatch, slot: number): string => see(m).men.find((x) => x.slot === slot)!.does;
const on = (m: TambangMatch): GameEvent[] => until(m, (v) => v.phase === 'pull');
/** The computers do nothing by themselves. */
function quiet(m: TambangMatch): TambangMatch { on(m); for (const p of m.tug.all) if (p.level) { p.level = { ...p.level, guard: 0, counter: 0 }; p.next = 999; } return m; }

describe('a phone', () => {
  it('pulls whichever way it is jerked, and digs in for as long as its button is held', () => {
    for (const i of [pull(), { kind: 'cut', x: 0, y: -1, strength: 0.5, ageSec: 0 }, { kind: 'stab', strength: 0.5 }] as const) {
      const m = quiet(new TambangMatch(setup()));
      m.input(0, i);
      run(m, 0.05);
      expect(['load', 'heave']).toContain(doing(m, 0));
    }
    const m = quiet(new TambangMatch(setup()));
    m.input(0, press(true));
    run(m, 0.1);
    expect(doing(m, 0)).toBe('brace');
    m.input(0, press(false));
    run(m, 0.1);
    expect(doing(m, 0)).toBe('hold');
  });
  it('has its button, says how, and feels what happens', () => {
    const m = quiet(new TambangMatch(setup()));
    expect(m.view.pads!.get(0)!.buttons![0]).toMatchObject({ id: 'brace', hold: true });
    expect(m.view.pads!.has(2)).toBe(false);
    m.input(0, pull());
    expect(run(m, 0.2)).toContainEqual({ type: 'buzz', slot: 0, kind: 'tick' });
  });
  it('does nothing before the whistle, nor while the match stands still', () => {
    const m = new TambangMatch(setup());
    run(m, 0.5);
    m.input(0, pull());
    run(m, 0.1);
    expect(doing(m, 0)).toBe('hold');
    quiet(m);
    m.setPaused(true);
    m.input(0, pull());
    run(m, 0.3);
    m.setPaused(false);
    run(m, 0.1);
    expect(doing(m, 0)).toBe('hold');
  });
  it('of somebody who leaves holds nothing any more, and the computer takes the rope', () => {
    const m = quiet(new TambangMatch(setup()));
    m.input(0, press(true));
    run(m, 0.1);
    m.setController(0, 'ai');
    expect(m.tug.of(0).level).not.toBe(null);
    expect(m.view.pads!.has(0)).toBe(false);
    m.setController(0, 'human');
    run(m, 1.2);
    expect(doing(m, 0)).not.toBe('brace');
    expect(m.view.pads!.has(0)).toBe(true);
  });
});

it('a key that is held digs in, and another one pulls', () => {
  const m = quiet(new TambangMatch(setup()));
  m.input(0, { kind: 'hold', x: 0, y: 1 });
  run(m, 0.1);
  expect(doing(m, 0)).toBe('brace');
  m.input(0, { kind: 'hold', x: 0, y: 0 });
  m.input(0, { kind: 'cut', x: 0, y: -1, strength: 0.6 });
  run(m, 0.05);
  expect(['load', 'heave']).toContain(doing(m, 0));
});

it('in Solo 2v2 the partner is a computer that pulls with its person', () => {
  const m = quiet(new TambangMatch(setup(PAIR)));
  expect(m.tug.of(1).level).not.toBe(null);
  expect([...m.view.pads!.keys()]).toEqual([0]);
  m.input(0, pull());
  run(m, 0.25);
  expect([doing(m, 0), doing(m, 1)]).toEqual(['heave', 'heave']);
});

it('two people against each other, or two against two, each have their own', () => {
  const m = new TambangMatch(setup({ mode: 'doubles', controllers: { 0: 'human', 1: 'human', 2: 'human', 3: 'human' } }));
  on(m);
  m.input(3, press(true));
  m.input(1, pull());
  run(m, 0.1);
  expect([0, 1, 2, 3].map((s) => doing(m, s))).toEqual(['hold', 'load', 'hold', 'brace']);
  expect(see(m).people).toEqual([true, true]);
});

it('ends after enough pulls, with a point for each and the winner told once', () => {
  for (const [length, wins] of [[1, 1], [3, 2], [5, 3]] as const) {
    const { m, events } = play(setup({ length, seed: 4 }), HANDS.good);
    expect(m.view.winner).toBe(0);
    expect(m.tug.wins[0]).toBe(wins);
    expect(events.filter((e) => e.type === 'point')).toHaveLength(m.tug.wins[0] + m.tug.wins[1]);
    expect(events.filter((e) => e.type === 'match')).toEqual([{ type: 'match', team: 0 }]);
    expect(m.view.resultLabel).toBe(`${m.tug.wins[0]}\u2013${m.tug.wins[1]}`);
  }
});

it('a person who pulls whenever they like loses, and one who watches wins', () => {
  const won = (hand: keyof typeof HANDS): number => Array.from({ length: 12 }, (_, i) => play(setup({ seed: i + 1 }), HANDS[hand]).m.view.winner === 0).filter(Boolean).length;
  expect(won('good')).toBeGreaterThan(9);
  expect(won('careless')).toBeLessThan(3);
}, 30_000);

it('tells of every heave what came of it, and of the others whether they held it', () => {
  const m = quiet(new TambangMatch(setup()));
  Object.assign(m.tug.of(2), { does: 'open', t: 0.1, long: 0.9 });
  m.input(0, pull());
  const moves = run(m, 1).flatMap((e) => (e.type === 'moved' ? [e.move] : []));
  expect(moves).toContainEqual(expect.objectContaining({ slot: 0, ai: false, what: 'heave', came: 'slid', faced: 'open', way: 'up', strength: 0.6 }));
  expect(moves.find((x) => x.what === 'heave')!.late).toBeCloseTo(0.1 - 0.03, 2); // what its news took is taken off
  const h = quiet(new TambangMatch(setup()));
  h.input(0, press(true));
  run(h, 0.2);
  h.tug.of(2).next = 0;
  h.tug.of(2).level = { ...h.tug.of(2).level!, feint: 0 };
  expect(run(h, 1.5)).toContainEqual(expect.objectContaining({ type: 'moved', move: expect.objectContaining({ slot: 0, what: 'brace', came: 'held' }) }));
});

it('a view for another screen is small, and between two of them nothing jumps', () => {
  const m = new TambangMatch(setup(PAIR));
  on(m);
  run(m, 3);
  const a = see(m);
  expect(JSON.stringify(a).length).toBeLessThan(1500);
  run(m, 0.05);
  const b = see(m);
  const c = blendTambang(a, b, 0.5);
  expect(c.t).toBeCloseTo((a.t + b.t) / 2);
  expect(blendTambang(b, { ...a, pull: 2 }, 0.5)).toBe(b);
  expect(T.sec).toBeGreaterThan(c.t);
});

it('whoever lets go while the match stands still has let go', () => {
  const m = quiet(new TambangMatch(setup()));
  m.input(0, press(true));
  run(m, 0.1);
  m.setPaused(true);
  m.input(0, press(false));
  m.setPaused(false);
  run(m, 0.1);
  expect(doing(m, 0)).toBe('hold');
});
