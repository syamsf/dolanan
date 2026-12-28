import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { GameConfig, GameEvent } from '../../../src/core/game.ts';
import { FIT } from '../../../src/games/bowling/arm.ts';
import { LIMITS, loadPhysics } from '../../../src/games/bowling/lane.ts';
import { BowlingMatch, type BowlingView } from '../../../src/games/bowling/match.ts';
import { MatchSession } from '../../../src/core/session.ts';
import { bowlingRules } from '../../../src/games/bowling/index.ts';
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
    expect(events).toContainEqual({ type: 'toast', text: result!.call, ...(result!.note ? { note: result!.note } : {}), ...(result!.clear ? { big: true } : {}) });
    const fell = events.flatMap((e) => (e.type === 'fx' && e.name === 'pins' ? [(e.data as { n: number }).n] : []));
    expect(fell.reduce((a, b) => a + b, 0)).toBe(result!.felled);
  });

  it('calls a gutter ball, and leaves all ten pins for the second', () => {
    const m = match(twoPeople);
    aimAway(m);
    const events = bowl(m);
    expect(events).toContainEqual(expect.objectContaining({ type: 'fx', name: 'gutter' }));
    expect(view(m).result).toMatchObject({ felled: 0, call: 'Gutter ball', note: 'Too far right' });
    until(m, () => view(m).phase === 'aim');
    expect(view(m)).toMatchObject({ slot: 0, ball: 1 });
    expect(view(m).standing.every(Boolean)).toBe(true);
  });

  it('calls all ten with the second ball a spare, not a strike', () => {
    for (let seed = 1; ; seed++) {
      const m = match({ ...twoPeople, seed });
      aimAway(m);
      bowl(m);
      until(m, () => view(m).phase === 'aim');
      m.input(0, { kind: 'aim', move: -1, turn: -1 });
      until(m, () => Math.abs(view(m).aim.angle) < 0.001);
      m.input(0, { kind: 'aim', move: -1, turn: 0 });
      until(m, () => view(m).aim.x < 0.06);
      const events = bowl(m);
      if (view(m).result!.left > 0) continue;
      expect(rolls(m, 0)).toEqual([0, 10]);
      expect(view(m).result!.call).toBe('SPARE!');
      expect(events).toContainEqual({ type: 'fx', name: 'clear', data: { streak: 0, split: false } });
      expect(events.filter((e) => e.type === 'buzz' && e.kind === 'strike')).toEqual([]);
      return;
    }
  }, 60_000);

  it('keeps the aim within reach, and the place for the next turn of the same player, who then faces a full rack straight', () => {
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
    expect(view(m).aim).toEqual({ x: LIMITS.x, angle: 0 });
  });

  it('keeps the turn for the second ball, at the pins that are left', () => {
    const m = match(twoPeople);
    aimAway(m);
    m.input(0, { kind: 'aim', move: 0, turn: 0 });
    const { angle } = view(m).aim;
    bowl(m);
    until(m, () => view(m).phase === 'aim');
    expect(view(m)).toMatchObject({ slot: 0, ball: 1, aim: { angle } });
  });

  it('turns a little for a tap, and faster when the button is held', () => {
    const after = (sec: number): number => {
      const m = match(twoPeople);
      m.input(0, { kind: 'aim', move: 0, turn: 1 });
      for (let t = 0; t < sec - 1e-9; t += 1 / 60) m.step(1 / 60);
      return view(m).aim.angle * (180 / Math.PI);
    };
    expect(after(0.25)).toBeGreaterThan(0.2);
    expect(after(0.25)).toBeLessThan(0.5);
    expect(after(0.8)).toBeGreaterThan(2.5);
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
  }, 60_000);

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
  }, 60_000);

  it('is a draw when the totals are equal', () => {
    const m = match(twoPeople);
    while (view(m).phase !== 'over') {
      aimAway(m);
      bowl(m);
      until(m, () => view(m).phase === 'aim' || view(m).phase === 'over');
    }
    expect(m.view.winners).toEqual([0, 2]);
  }, 60_000);

  it('is played by three when three are there, each in turn, with their totals', () => {
    const m = match({ mode: 'doubles', slots: [0, 1, 3], controllers: { 0: 'human', 1: 'human', 3: 'human' }, length: 3 });
    const turns: number[] = [];
    while (view(m).phase !== 'over') {
      if (view(m).ball === 0) turns.push(view(m).slot);
      bowl(m);
      until(m, () => view(m).phase === 'aim' || view(m).phase === 'over');
    }
    expect(turns.filter((s, i) => s !== turns[i - 1])).toEqual([0, 1, 3, 0, 1, 3, 0, 1, 3]);
    expect([...m.view.totals!]).toEqual([0, 1, 3].map((s) => [s, view(m).sheets.get(s)!.at(-1)!.total]));
    expect(m.view.players.map((p) => p.slot)).toEqual([0, 1, 3]);
  }, 60_000);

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
    while (view(m).slot === 0) {
      bowl(m);
      until(m, () => view(m).phase === 'aim');
    }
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

describe('a great moment', () => {
  /** A game in which the player's first ball, a little to the right, is a strike. */
  const strike = (o: Partial<GameConfig> = {}): { m: BowlingMatch; events: GameEvent[] } => {
    for (let seed = 1; seed < 30; seed++) {
      const m = match({ seed, ...o });
      m.input(0, { kind: 'aim', move: 1, turn: 0 });
      until(m, () => view(m).aim.x >= 0.07);
      const events = bowl(m);
      if (view(m).result!.strike) return { m, events };
    }
    throw new Error('no strike');
  };
  const showSec = (m: BowlingMatch): number => {
    let sec = 0;
    until(m, () => { sec += 1 / 60; return view(m).phase !== 'show'; });
    return sec;
  };

  it('is shown again after a strike, while the show stands still', () => {
    const { m, events } = strike();
    expect(view(m)).toMatchObject({ replay: null, result: { call: 'STRIKE!', streak: 1 } });
    expect(events).toContainEqual({ type: 'fx', name: 'clear', data: { streak: 1, split: false } });
    until(m, () => view(m).replay !== null);
    const { t } = view(m);
    let last = 0;
    until(m, () => {
      const { replay } = view(m);
      if (replay === null) return true;
      expect(replay).toBeGreaterThanOrEqual(last);
      expect(view(m).t).toBeCloseTo(t, 1);
      last = replay;
      return false;
    });
    expect(last).toBeGreaterThan(0.95);
    expect(view(m).phase).toBe('show');
  });

  it('ends at once with a key, but not with one pressed as it began, and throws nothing', () => {
    const long = showSec(strike().m);
    const { m } = strike();
    until(m, () => view(m).replay !== null);
    m.input(0, PIN_THROW);
    m.step(1 / 60);
    expect(view(m).replay).not.toBeNull();
    until(m, () => view(m).replay! > 0.3);
    m.input(0, PIN_THROW);
    m.step(1 / 60);
    expect(view(m)).toMatchObject({ phase: 'show', replay: null });
    expect(showSec(m)).toBeLessThan(long - 2);
    expect(view(m)).toMatchObject({ phase: 'aim', slot: 2 });
  });

  it('is not shown again for the computer, nor for other balls', () => {
    const m = match({ controllers: {}, length: 10, difficulty: 'hard', seed: 3 });
    let strikes = 0;
    until(m, () => {
      expect(view(m).replay).toBeNull();
      expect(view(m).tense).toBeNull();
      if (view(m).phase === 'show' && view(m).t < 1 / 60 && view(m).result!.strike) strikes++;
      return view(m).phase === 'over';
    }, 1 / 60, 600);
    expect(strikes).toBeGreaterThan(0);
    const other = match(twoPeople);
    aimAway(other);
    bowl(other);
    until(other, () => { expect(view(other).replay).toBeNull(); return view(other).phase === 'aim'; });
  }, 60_000);

  it('waits for one of the last pins that is about to fall, and the same pins fall as without', () => {
    let waited = 0;
    for (let seed = 1; seed <= 14; seed++) {
      const m = match({ ...twoPeople, seed });
      m.input(0, { kind: 'aim', move: 1, turn: 0 });
      until(m, () => view(m).aim.x >= 0.05);
      m.input(0, PIN_THROW);
      until(m, () => view(m).phase === 'roll');
      let sec = 0;
      const events = until(m, () => {
        const { tense, standing } = view(m);
        if (tense !== null) {
          sec += 1 / 60;
          expect(standing.filter(Boolean).length).toBeLessThanOrEqual(2);
          expect(standing[tense]).toBe(true);
        }
        return view(m).phase === 'show';
      });
      expect(sec).toBeLessThan(2.2);
      expect(events.filter((e) => e.type === 'fx' && e.name === 'tense')).toHaveLength(sec > 0 ? 1 : 0);
      expect(events.filter((e) => e.type === 'fx' && e.name === 'impact')).toHaveLength(1);
      if (sec > 0.3) waited++;
    }
    expect(waited).toBeGreaterThan(0);
  }, 60_000);

  it('has no ball hitting the pins from the gutter', () => {
    const m = match(twoPeople);
    aimAway(m);
    expect(bowl(m).some((e) => e.type === 'fx' && e.name === 'impact')).toBe(false);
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

describe('a throw with the phone', () => {
  const release = { kind: 'release', dps: 525, twist: 0 } as const;
  const steps = (m: BowlingMatch, sec: number): GameEvent[] => {
    const events: GameEvent[] = [];
    for (let t = 0; t < sec; t += 1 / 60) events.push(...m.step(1 / 60));
    return events;
  };

  it('has the bowler follow the arm, there and back', () => {
    const m = match(twoPeople);
    expect(view(m).throwing).toBeNull();
    m.input(0, { kind: 'arm', swing: 1 });
    steps(m, 0.1);
    const soon = view(m).throwing!;
    expect(soon).toBeGreaterThan(0);
    expect(soon).toBeLessThan(0.5); // no jump
    steps(m, 1);
    expect(view(m)).toMatchObject({ phase: 'aim', throwing: expect.closeTo(0.86) });
    m.input(0, { kind: 'arm', swing: null });
    steps(m, 0.1);
    expect(view(m).throwing).toBeGreaterThan(0.3);
    steps(m, 1);
    expect(view(m).throwing).toBeNull();
    expect(rolls(m, 0)).toEqual([]);
  });

  it.each([{ line: 'evenly', every: 2 }, { line: 'in bursts, as over Wi-Fi', every: 8 }])('has the bowler move on without a stop while the arm is told $line', ({ every }) => {
    const m = match(twoPeople);
    const at: number[] = [];
    for (let f = 0; f < 60; f++) {
      if (f % every === 0) m.input(0, { kind: 'arm', swing: f / 60 }); // back in a second
      m.step(1 / 60);
      at.push(view(m).throwing ?? 0);
    }
    const speed = at.slice(1).map((x, i) => (x - at[i]!) * 60).slice(every + 4);
    expect(Math.min(...speed)).toBeGreaterThan(0.3);
    expect(Math.max(...speed)).toBeLessThan(1.7);
    expect(at.at(-1)).toBeGreaterThan(0.65); // and is not far behind
  });

  it.each([{ swing: null }, { swing: 0 }, { swing: 1 }, { swing: 1.7 }])('sends the ball at most 0.35 s after it, with the arm at $swing', ({ swing }) => {
    const m = match(twoPeople);
    if (swing !== null) m.input(0, { kind: 'arm', swing });
    steps(m, 1);
    m.input(0, release);
    let sec = 0;
    until(m, () => { sec += 1 / 60; return view(m).phase === 'roll'; });
    expect(sec).toBeLessThan(0.4);
  });

  it('never moves the arm backwards from there on', () => {
    const m = match(twoPeople);
    m.input(0, { kind: 'arm', swing: 1 });
    steps(m, 1);
    m.input(0, release);
    let at = view(m).throwing!;
    until(m, () => {
      if (view(m).phase !== 'run') return true;
      expect(view(m).throwing!).toBeGreaterThanOrEqual(at);
      at = view(m).throwing!;
      return false;
    });
    expect(at).toBeGreaterThan(1);
  });

  it('is as fast as the arm, curves with the wrist and goes a little to the side the swing went', () => {
    const ball = (first: object, second: object): { speed: number; angle: number; x: number } => {
      const m = match({ ...twoPeople, seed: 9 });
      for (const more of [first, second]) {
        until(m, () => view(m).phase === 'aim');
        m.input(view(m).slot, { ...release, ...more });
        until(m, () => view(m).phase === 'roll');
      }
      const { angle } = view(m).aim;
      const at = (): number => view(m).rolling!.pos.x;
      until(m, () => view(m).rolling!.pos.z < -18); // it curls in the last two metres
      const x = at();
      until(m, () => view(m).phase === 'show');
      return { speed: view(m).result!.speed, angle, x };
    };
    const plain = ball({ dir: 100 }, { dir: 100, dps: 375 });
    expect(ball({ dir: 100 }, { dir: 100, dps: 540 }).speed).toBeGreaterThan(plain.speed + 2);
    expect(ball({ dir: 100 }, { dir: 100, dps: 375, twist: 80 }).x).toBeLessThan(plain.x - 0.08);
    expect(ball({ dir: 100 }, { dir: 100, dps: 375, twist: -80 }).x).toBeGreaterThan(plain.x + 0.08);
    expect(ball({ dir: 100 }, { dir: 110 }).angle - plain.angle).toBeCloseTo(10 * FIT.crooked, 5);
  });

  it('forgets the arm when the game is paused or the computer takes over', () => {
    for (const stop of [(m: BowlingMatch) => { m.setPaused(true); m.setPaused(false); }, (m: BowlingMatch) => m.setController(0, 'ai')]) {
      const m = match(twoPeople);
      m.input(0, { kind: 'arm', swing: 1 });
      steps(m, 0.5);
      stop(m);
      steps(m, 0.8);
      expect(view(m).phase === 'aim' ? view(m).throwing : null).toBeNull();
    }
  });

  it('listens to nobody whose turn it is not', () => {
    const m = match(twoPeople);
    m.input(2, { kind: 'arm', swing: 1 });
    m.input(2, release);
    steps(m, 0.5);
    expect(view(m)).toMatchObject({ phase: 'aim', slot: 0, throwing: null });
  });

  it('shows the keyboard\u2019s throw from start to end, as before', () => {
    const m = match(twoPeople);
    m.input(0, PIN_THROW);
    m.step(1 / 60);
    expect(view(m).throwing).toBeLessThan(0.05);
    let sec = 0;
    until(m, () => { sec += 1 / 60; return view(m).phase === 'roll'; });
    expect(sec).toBeCloseTo(1.12, 1);
  });
});

describe('the skip button', () => {
  it('is there only in the computer\u2019s turn, works at once and changes nothing else', () => {
    const play = (skip: boolean): number[] => {
      const m = match();
      expect(m.view.skippable).toBe(false);
      m.input(0, { kind: 'skip' });
      expect(view(m).phase).toBe('aim');
      while (view(m).slot === 0) { bowl(m); until(m, () => view(m).phase === 'aim'); }
      expect(m.view.skippable).toBe(true);
      if (skip) {
        m.input(0, { kind: 'skip' });
        expect(m.view.skippable).toBe(false);
      }
      let sec = 0;
      until(m, () => { sec += 1 / 60; return view(m).phase === 'show'; });
      if (skip) expect(sec).toBeLessThan(0.2);
      expect(m.view.skippable).toBe(false);
      return rolls(m, 2);
    };
    expect(play(true)).toEqual(play(false));
  });
});

describe('the sound of the ball', () => {
  it.each([0.3, 0.7, 1.1, 1.5, 2.2])('is over once the pins are counted, also when skipped after %f s', (sec) => {
    const m = match({ controllers: { 0: 'ai', 2: 'human' }, seed: 7 });
    const events: GameEvent[] = [];
    for (let t = 0; t < sec; t += 1 / 60) events.push(...m.step(1 / 60));
    m.input(2, { kind: 'skip' });
    events.push(...until(m, () => view(m).phase === 'show'));
    const names = events.flatMap((e) => (e.type === 'fx' ? [e.name] : []));
    expect(names).toContain('counted');
    expect(names.lastIndexOf('counted')).toBeGreaterThan(names.lastIndexOf('release'));
    expect(names.filter((n) => n === 'release')).toHaveLength(1);
  });
});

describe('what the thrower feels', () => {
  const buzzes = (m: BowlingMatch): GameEvent[] => {
    const events: GameEvent[] = [];
    while (view(m).phase !== 'over') {
      if (view(m).phase === 'aim' && m.view.players.some((p) => p.owner && p.slot === 0)) m.input(0, PIN_THROW);
      events.push(...m.step(1 / 60));
    }
    return events.filter((e) => e.type === 'buzz');
  };

  it('is the pins once a ball, and a strike, and nothing of the computer\u2019s', () => {
    let strikes = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const m = match({ seed });
      const felt = buzzes(m);
      const balls = rolls(m, 0);
      expect(felt.every((e) => e.type === 'buzz' && e.slot === 0)).toBe(true);
      expect(felt.filter((e) => e.type === 'buzz' && e.kind === 'pins')).toHaveLength(balls.filter((n) => n > 0).length);
      const clean = [...m.view.scene ? (view(m).sheets.get(0) ?? []) : []].flatMap((f) => f.balls.filter((n, i) => n === 10 && (i === 0 || f.balls[i - 1] === 10)));
      expect(felt.filter((e) => e.type === 'buzz' && e.kind === 'strike')).toHaveLength(clean.length);
      strikes += clean.length;
    }
    expect(strikes).toBeGreaterThan(0);
  }, 60_000);
});

describe('played through a session, as in the game', () => {
  it('goes on aiming and following the arm from frame to frame', () => {
    const s = new MatchSession(bowlingRules, { mode: 'singles', length: 3, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1 }, { 0: 'Ann' });
    const scene = (): BowlingView => s.view.scene as BowlingView;
    s.input(0, { kind: 'aim', move: 1, turn: -1 });
    s.input(0, { kind: 'arm', swing: 1 });
    for (let i = 0; i < 30; i++) s.step(1 / 60);
    expect(scene().aim.x).toBeCloseTo(0.3);
    expect(scene().aim.angle).toBeLessThan(-0.02);
    expect(scene().throwing).toBeGreaterThan(0.8);
    s.left(0);
    s.step(1 / 60);
    s.joined(0, 'Ann');
    const { x } = scene().aim;
    for (let i = 0; i < 60; i++) s.step(1 / 60);
    expect(scene()).toMatchObject({ aim: { x }, throwing: null }); // a phone that dropped out holds nothing any more
    s.dispose();
  });

  it('gives the lane back to a player whose turn the computer had begun, as if it had not', () => {
    const cfg: GameConfig = { mode: 'doubles', slots: [0, 1], length: 3, controllers: { 0: 'human', 1: 'human' }, difficulty: 'normal', seed: 1 };
    const s = new MatchSession(bowlingRules, cfg, { 0: 'Ann', 1: 'Ben' });
    const scene = (): BowlingView => s.view.scene as BowlingView;
    s.left(0);
    while (s.isHuman(0)) s.step(1 / 60);
    for (let i = 0; i < 30; i++) s.step(1 / 60);
    expect(scene()).toMatchObject({ phase: 'aim', slot: 0, quick: true });
    s.input(1, { kind: 'skip' });
    s.joined(0, 'Ann');
    s.step(1 / 60);
    expect(scene()).toMatchObject({ phase: 'aim', slot: 0, quick: false }); // `quick` hides the aiming arrows
    s.input(0, PIN_THROW);
    for (let i = 0; i < 30; i++) s.step(1 / 60);
    expect(scene().phase).toBe('run'); // the skip was for the computer's ball
    s.dispose();
  });
});

describe('a bowler at another screen', () => {
  const far = { delay: 0.25, transit: 0.3, waits: true, stands: true };
  /** Steps aside and turns for 1 s as they see it, and lets go: the word of it comes 0.3 s after what they saw. */
  function stop(said: boolean, sec = 1): { x: number; angle: number } {
    const m = match(twoPeople);
    if (said) m.setReach(0, far);
    until(m, () => view(m).phase === 'aim');
    for (let i = 0; i < 60; i++) m.step(1 / 120);
    m.input(0, { kind: 'aim', move: 1, turn: 1, ageSec: 0.05 });
    for (let i = 0; i < Math.round((sec + 0.3) * 120); i++) m.step(1 / 120);
    m.input(0, { kind: 'aim', move: 0, turn: 0, ageSec: 0.05 });
    m.step(1 / 120);
    return view(m).aim;
  }
  it('stops where they saw themselves stop', () => {
    const m = match(twoPeople);
    until(m, () => view(m).phase === 'aim');
    m.input(0, { kind: 'aim', move: 1, turn: 1 });
    for (let i = 0; i < 60; i++) m.step(1 / 120);
    const home = view(m).aim;
    expect(stop(true, 0.5).x).toBeCloseTo(home.x, 2);
    expect(stop(true, 0.5).angle).toBeCloseTo(home.angle, 2);
    expect(stop(false, 0.5).x).toBeGreaterThan(home.x + 0.1);
  });
  /** Taps after having walked the other way before, if they did, and says how far the tap moved them. */
  function tap(held: number, delay: number, before = 0): number {
    const m = match(twoPeople);
    if (delay > 0) m.setReach(0, { ...far, delay });
    until(m, () => view(m).phase === 'aim');
    const hold = (move: 1 | -1, sec: number): void => {
      m.input(0, { kind: 'aim', move, turn: 0, ageSec: 0.03 });
      for (let i = 0; i < Math.round(sec * 120); i++) m.step(1 / 120);
      m.input(0, { kind: 'aim', move: 0, turn: 0, ageSec: 0.03 });
    };
    if (before > 0) hold(1, before);
    for (let i = 0; i < 12; i++) m.step(1 / 120);
    const { x } = view(m).aim;
    hold(-1, held);
    return view(m).aim.x - x;
  }
  it('takes a short step with a short tap, as at the laptop', () => {
    for (const held of [0.05, 0.1, 0.2]) {
      for (const delay of [0.1, 0.25, 0.5]) {
        expect(tap(held, delay)).toBeCloseTo(tap(held, 0), 3);
        expect(tap(held, delay, 0.4)).toBeCloseTo(tap(held, 0, 0.4), 3);
      }
    }
  });
  it('never steps less for holding it longer', () => {
    const steps = Array.from({ length: 12 }, (_, i) => -tap(0.05 + i * 0.07, 0.25));
    steps.reduce((a, b) => { expect(b).toBeGreaterThanOrEqual(a - 1e-9); return b; });
  });
  it('keeps going one way when only the other button is let go', () => {
    const m = match(twoPeople);
    m.setReach(0, far);
    until(m, () => view(m).phase === 'aim');
    m.input(0, { kind: 'aim', move: 1, turn: 1 });
    for (let i = 0; i < 60; i++) m.step(1 / 120);
    const { x } = view(m).aim;
    m.input(0, { kind: 'aim', move: 1, turn: 0 });
    expect(view(m).aim.x).toBe(x);
  });
});
