import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { GameConfig, GameEvent } from '../../../src/core/game.ts';
import { LIMITS, loadPhysics } from '../../../src/games/bowling/lane.ts';
import { BowlingMatch, type BowlingView } from '../../../src/games/bowling/match.ts';
import { badmintonRules } from '../../../src/games/badminton/index.ts';
import { tennisRules } from '../../../src/games/tennis/index.ts';

beforeAll(loadPhysics);
const made: BowlingMatch[] = [];
afterEach(() => { for (const m of made.splice(0)) m.dispose(); });

function match(o: Partial<GameConfig> = {}): BowlingMatch {
  const m = new BowlingMatch({ mode: 'singles', length: 3, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1, ...o });
  made.push(m);
  return m;
}
const twoPeople = { controllers: { 0: 'human', 2: 'human' } } as const;
const view = (m: BowlingMatch): BowlingView => m.view.scene as BowlingView;
const PIN_THROW = { kind: 'throw', power: 0.5, curve: 0 } as const;

/** Steps until `stop`, at most `sec`. */
function until(m: BowlingMatch, stop: () => boolean, dt = 1 / 60, sec = 60): GameEvent[] {
  const events: GameEvent[] = [];
  for (let t = 0; !stop(); t += dt) {
    if (t > sec) throw new Error(`still ${view(m).phase} after ${sec} s`);
    events.push(...m.step(dt));
  }
  return events;
}
/** The player whose turn it is throws, and the count is made. */
function bowl(m: BowlingMatch, dt?: number): GameEvent[] {
  until(m, () => view(m).phase === 'aim');
  m.input(view(m).slot, PIN_THROW);
  return until(m, () => view(m).phase === 'show' || view(m).phase === 'over', dt);
}
const rolls = (m: BowlingMatch, slot: number): number[] => (view(m).sheets.get(slot) ?? []).flatMap((f) => f.balls);
/** Aim all the way to one side, so that the ball ends in the gutter. */
function aimAway(m: BowlingMatch): void {
  until(m, () => view(m).phase === 'aim');
  m.input(view(m).slot, { kind: 'aim', move: 1, turn: 1 });
  until(m, () => view(m).aim.x === LIMITS.x && view(m).aim.angle === LIMITS.angle);
}

describe('a turn', () => {
  it('goes from the run-up to the roll, the count and the next ball', () => {
    const m = match(twoPeople);
    expect(view(m)).toMatchObject({ phase: 'aim', slot: 0, frame: 0, ball: 0 });
    m.input(0, PIN_THROW);
    expect(view(m)).toMatchObject({ phase: 'run', rolling: null });
    const events = until(m, () => view(m).phase === 'roll');
    expect(events).toContainEqual(expect.objectContaining({ type: 'fx', name: 'release' }));
    expect(view(m).rolling).not.toBeNull();
    until(m, () => view(m).phase === 'show');
    expect(rolls(m, 0)).toEqual([view(m).result!.felled]);
    until(m, () => view(m).phase === 'aim');
    expect(view(m).rolling).toBeNull();
  });

  it('says how it went', () => {
    const m = match(twoPeople);
    const events = bowl(m);
    const { result } = view(m);
    expect(events).toContainEqual({ type: 'toast', text: result!.call });
    const fell = events.flatMap((e) => (e.type === 'fx' && e.name === 'pins' ? [(e.data as { n: number }).n] : []));
    expect(fell.reduce((a, b) => a + b, 0)).toBe(result!.felled);
  });

  it('calls a gutter ball, and leaves all ten pins for the second', () => {
    const m = match(twoPeople);
    aimAway(m);
    const events = bowl(m);
    expect(events).toContainEqual(expect.objectContaining({ type: 'fx', name: 'gutter' }));
    expect(view(m).result).toMatchObject({ felled: 0, call: 'Gutter ball' });
    until(m, () => view(m).phase === 'aim');
    expect(view(m)).toMatchObject({ slot: 0, ball: 1 });
    expect(view(m).standing.every(Boolean)).toBe(true);
  });

  it('keeps the aim within reach, and for the next turn of the same player', () => {
    const m = match(twoPeople);
    aimAway(m);
    m.input(0, { kind: 'aim', move: 0, turn: 0 });
    bowl(m);
    bowl(m);
    until(m, () => view(m).slot === 2 && view(m).phase === 'aim');
    expect(view(m).aim.x).not.toBe(LIMITS.x);
    aimAway(m);
    bowl(m);
    bowl(m);
    until(m, () => view(m).slot === 0 && view(m).phase === 'aim');
    expect(view(m).aim).toEqual({ x: LIMITS.x, angle: LIMITS.angle });
  });

  it('lets go of the aim when the ball is thrown', () => {
    const m = match(twoPeople);
    m.input(0, { kind: 'aim', move: 1, turn: 0 });
    m.step(0.1);
    m.input(0, PIN_THROW);
    const at = view(m).aim.x;
    until(m, () => view(m).phase === 'roll');
    expect(view(m).aim.x).toBe(at);
  });
});

describe('input at the wrong time', () => {
  it('throws once, however often it is asked', () => {
    const m = match(twoPeople);
    m.input(0, PIN_THROW);
    until(m, () => view(m).phase === 'show', 1 / 60);
    const once = rolls(m, 0);
    m.input(0, PIN_THROW);
    m.input(0, { kind: 'aim', move: 1, turn: 1 });
    m.step(1 / 60);
    expect(view(m).phase).toBe('show');
    expect(rolls(m, 0)).toEqual(once);
    expect(once).toHaveLength(1);
  });

  it('ignores a player whose turn it is not, and keeps going when they press keys', () => {
    const m = match(twoPeople);
    m.input(2, PIN_THROW);
    m.input(2, { kind: 'aim', move: 1, turn: 0 });
    m.step(0.2);
    expect(view(m)).toMatchObject({ phase: 'aim', slot: 0 });
    expect(view(m).aim).toEqual(view(match(twoPeople)).aim);
  });
});

describe('a game', () => {
  it('takes turns frame by frame, and a strike ends the frame at once', () => {
    const m = match({ ...twoPeople, seed: 3 });
    const turns: number[] = [];
    while (view(m).phase !== 'over') {
      until(m, () => view(m).phase === 'aim' || view(m).phase === 'over');
      if (view(m).phase === 'over') break;
      const { slot, frame, ball } = view(m);
      if (ball === 0) turns.push(frame * 10 + slot);
      bowl(m);
      const f = view(m).sheets.get(slot)![frame]!;
      if (frame < 2 && f.balls[0] === 10) expect(f.balls).toHaveLength(1);
      until(m, () => view(m).phase !== 'show');
    }
    expect(turns).toEqual([0, 2, 10, 12, 20, 22]);
  }, 20_000);

  it('is won by the highest total, and ends once', () => {
    const m = match({ controllers: {}, difficulty: 'easy' });
    const events = until(m, () => view(m).phase === 'over', 1 / 60, 400);
    expect(events.filter((e) => e.type === 'match')).toHaveLength(1);
    const totals = [0, 2].map((s) => view(m).sheets.get(s)!.at(-1)!.total!);
    const best = Math.max(...totals);
    expect(m.view.winners).toEqual([0, 2].filter((_, i) => totals[i] === best));
    expect(view(m).winners).toEqual(m.view.winners);
    expect(m.view.winner).not.toBeNull();
    expect(m.view.resultLabel).toBe(totals.join(' \u2013 '));
    expect(m.step(1)).toEqual([]);
  }, 20_000);

  it('is a draw when the totals are equal', () => {
    const m = match(twoPeople);
    while (view(m).phase !== 'over') {
      aimAway(m);
      bowl(m);
      until(m, () => view(m).phase === 'aim' || view(m).phase === 'over');
    }
    expect(m.view.winners).toEqual([0, 2]);
  }, 20_000);

  it('gives four players a turn each', () => {
    const m = match({ mode: 'doubles', controllers: {}, length: 3 });
    expect(view(m).slots).toEqual([0, 1, 2, 3]);
  });
});

describe('the computer', () => {
  it('ends its turn at once when asked, with the same pins as when waiting', () => {
    const seen = [false, true].map((skip) => {
      const m = match({ controllers: { 0: 'ai', 2: 'human' }, seed: 7 });
      if (skip) {
        m.step(0.7);
        m.input(2, PIN_THROW);
        m.step(1 / 30);
        expect(view(m).phase).toBe('show');
      }
      until(m, () => view(m).phase === 'show');
      return JSON.stringify([rolls(m, 0), view(m).standing]);
    });
    expect(seen[0]).toBe(seen[1]);
  });

  it('does not mistake the end of a player\u2019s own throw for a skip', () => {
    const m = match();
    bowl(m);
    until(m, () => view(m).slot === 2);
    m.input(0, PIN_THROW); // a key still being pressed
    m.step(1 / 60);
    expect(view(m).phase).toBe('aim');
  });

  it('goes on for a player who has gone', () => {
    const m = match();
    m.setController(0, 'ai');
    until(m, () => view(m).slot === 2);
    expect(rolls(m, 0).length).toBeGreaterThan(0);
  });
});

describe('time', () => {
  it('fells the same pins at any frame rate', () => {
    const seen = [1 / 30, 1 / 60, 1 / 144, 0.05].map((dt) => {
      const m = match(twoPeople);
      bowl(m, dt);
      return JSON.stringify([rolls(m, 0), view(m).standing]);
    });
    expect(new Set(seen).size).toBe(1);
  });

  it('draws an even roll at a frame rate the physics does not have', () => {
    const m = match(twoPeople);
    m.input(0, PIN_THROW);
    until(m, () => view(m).phase === 'roll');
    m.step(0.1);
    const z = Array.from({ length: 60 }, () => { m.step(1 / 144); return view(m).rolling!.pos.z; });
    const moved = z.slice(1).map((v, i) => z[i]! - v);
    expect(Math.max(...moved) / Math.min(...moved)).toBeLessThan(1.05);
  });

  it('stands still while paused', () => {
    const m = match(twoPeople);
    m.input(0, PIN_THROW);
    until(m, () => view(m).phase === 'roll');
    m.setPaused(true);
    const before = JSON.stringify(view(m).rolling);
    m.input(0, { kind: 'aim', move: 1, turn: 0 });
    m.step(0.5);
    expect(JSON.stringify(view(m).rolling)).toBe(before);
    expect(m.view.paused).toBe(true);
  });

  it('may be disposed twice, also in the middle of a roll', () => {
    const m = match(twoPeople);
    m.input(0, PIN_THROW);
    until(m, () => view(m).phase === 'roll');
    m.dispose();
    m.dispose();
    expect(m.step(1 / 60)).toEqual([]);
  });
});

it('tells the core whose turn it is', () => {
  const m = match(twoPeople);
  expect(m.view).toMatchObject({ serveWaitSlot: 0, atServeBoundary: true, contact: null, ball: null, winner: null });
  m.input(0, PIN_THROW);
  expect(m.view).toMatchObject({ serveWaitSlot: null, atServeBoundary: false });
});

it('court sports take no notice of aiming and throwing', () => {
  for (const rules of [tennisRules, badmintonRules]) {
    const m = rules.createMatch({ mode: 'singles', length: rules.defaultLength, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1 });
    const before = JSON.stringify(m.view);
    m.input(0, { kind: 'aim', move: 1, turn: 1 });
    m.input(0, PIN_THROW);
    expect(JSON.stringify(m.view)).toBe(before);
    m.step(1 / 60);
    expect(m.view.serveWaitSlot).toBe(0);
  }
});
