import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { GameConfig, GameEvent } from '../../../src/core/game.ts';
import { createRng } from '../../../src/core/rng.ts';
import { aimAt, BOWL_AI } from '../../../src/games/bowling/ai.ts';
import { blendBowling } from '../../../src/games/bowling/blend.ts';
import { blockX, COURSES, courseNo, distanceTo, nearest, type Block } from '../../../src/games/bowling/course.ts';
import { GRIP, LANE, Lane, LIMITS, loadPhysics, STEP, type Throw } from '../../../src/games/bowling/lane.ts';
import { BowlingMatch, type BowlingView } from '../../../src/games/bowling/match.ts';

beforeAll(loadPhysics);
const made: BowlingMatch[] = [];
afterEach(() => { for (const m of made.splice(0)) m.dispose(); });
const FULL = Array<boolean>(10).fill(true);
const WALL: Block = { x: 0, z: -8, wide: 0.6 };
const straight = (o: Partial<Throw> = {}): Throw => ({ x: 0, angle: 0, speed: 8, spin: 0, ...o });

function match(o: Partial<GameConfig> = {}): BowlingMatch {
  const m = new BowlingMatch({ mode: 'singles', length: 3, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1, special: true, ...o });
  made.push(m);
  return m;
}
const view = (m: BowlingMatch): BowlingView => m.view.scene as BowlingView;
function until(m: BowlingMatch, stop: () => boolean, dt = 1 / 60, sec = 60): GameEvent[] {
  const events: GameEvent[] = [];
  for (let t = 0; !stop(); t += dt) {
    if (t > sec) throw new Error(`still ${view(m).phase}`);
    events.push(...m.step(dt));
  }
  return events;
}
/** Rolls until the count. */
function roll(blocks: readonly Block[], t: Throw, from = 0): { lane: Lane; sec: number; far: number } {
  const lane = new Lane(FULL, blocks, from);
  lane.bowl(t);
  let [n, far] = [0, 0];
  while (!lane.settled) {
    lane.step();
    n++;
    far = Math.min(far, lane.ball!.pos.z);
  }
  return { lane, sec: n * STEP, far };
}

describe('the arrangements', () => {
  it('stand where the ball still goes straight, on the lane and not in the gutters', () => {
    for (const course of COURSES) for (const b of course) {
      const long = (b.wide / 2) * Math.abs(Math.sin(b.turn ?? 0));
      expect(b.z - long).toBeGreaterThan(GRIP.dryFrom);
      expect(b.z + long).toBeLessThan(-5);
      const reach = Math.abs(b.x) + (b.slide?.far ?? 0) + (b.wide / 2) * Math.abs(Math.cos(b.turn ?? 0));
      expect(reach).toBeLessThan(LANE.half + 0.1);
    }
  });

  it('leave a way to the pocket: a ball a person could throw, not once but often enough', () => {
    COURSES.forEach((course, no) => {
      let open = 0;
      const moments = 40;
      for (let i = 0; i < moments; i++) {
        let room = 0;
        for (const goal of [-0.07, 0.07]) for (let x = -LIMITS.x; x <= LIMITS.x; x += 0.02) {
          room = Math.max(room, nearest(course, i * 0.1, straight({ x, angle: Math.atan2(goal - x, LANE.head) })) - LANE.ball);
        }
        if (room > 0.04) open++;
      }
      expect(open / moments, `frame ${no + 1}`).toBeGreaterThan(0.3);
    });
  });

  it('go from the first to one of the last, in a short game too', () => {
    const played = (n: number): number[] => Array.from({ length: n }, (_, f) => courseNo(f, n));
    expect(played(10)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(played(5)).toEqual([0, 2, 4, 6, 8]);
    expect(played(3)).toEqual([0, 3, 6]);
  });
});

describe('a block', () => {
  it('is as far away as it looks', () => {
    expect(distanceTo(WALL, 0, 0, -8)).toBe(0);
    expect(distanceTo(WALL, 0, 0.5, -8)).toBeCloseTo(0.2);
    expect(distanceTo(WALL, 0, 0, -7)).toBeCloseTo(0.93);
    // Turned to the left, its far end is on the right.
    const slanted: Block = { ...WALL, wide: 2, turn: Math.PI / 4 };
    expect(distanceTo(slanted, 0, 0.5, -8.5)).toBeCloseTo(0);
    expect(distanceTo(slanted, 0, -0.5, -8.5)).toBeGreaterThan(0.5);
  });

  it('stops the ball, and the count comes soon', () => {
    const { lane, sec, far } = roll([WALL], straight());
    expect(lane.bumps).toBeGreaterThan(0);
    expect(lane.hitAt).toBeNull();
    expect(far).toBeGreaterThan(-8);
    expect(sec).toBeLessThan(4);
    expect(FULL.every((_, i) => !lane.down(i))).toBe(true);
    lane.free();
  });

  it('is where the picture shows it while it slides, whenever the ball was thrown', () => {
    const slides: Block = { x: 0, z: -8, wide: 0.3, slide: { far: 0.36, sec: 3 } };
    for (const from of [0, 90, 200]) {
      const way = nearest([slides], from * STEP, straight()) - LANE.ball;
      const { lane } = roll([slides], straight(), from);
      expect(lane.bumps > 0, `thrown at step ${from}, room ${way.toFixed(2)}`).toBe(way < 0);
      lane.free();
    }
    expect(blockX(slides, 0.75)).toBeCloseTo(0.36);
  });

  it('far from the ball changes nothing about it', () => {
    const [a, b] = [roll([], straight({ x: 0.07 })), roll([{ x: -0.42, z: -9, wide: 0.1 }], straight({ x: 0.07 }))];
    expect(b.lane.bumps).toBe(0);
    expect(b.lane.hitAt).toBe(a.lane.hitAt);
    a.lane.free();
    b.lane.free();
  });
});

describe('the computer', () => {
  it('goes round what is in its way, and throws as ever when nothing is', () => {
    const sure = { place: 0, angle: 0, spin: 0, speed: 0, curve: 0 };
    for (let seed = 0; seed < 10; seed++) {
      const post = { blocks: COURSES[1]!, from: 1.7 };
      expect(nearest(post.blocks, post.from, aimAt(FULL, sure, createRng(seed), post)) - LANE.ball).toBeGreaterThan(0.03);
      const away = { blocks: [{ x: 0.5, z: -8, wide: 0.05 }], from: 0 };
      const usual = aimAt(FULL, BOWL_AI.hard, createRng(seed));
      if (usual.x < 0.2) expect(aimAt(FULL, BOWL_AI.hard, createRng(seed), away)).toEqual(usual);
    }
  });

  it('throws the same ball at the same moment, skipped or not', () => {
    const play = (skip: boolean): unknown => {
      const m = match({ length: 3, controllers: { 0: 'human', 2: 'ai' }, seed: 5 });
      m.setController(0, 'ai');
      m.setController(2, 'human');
      until(m, () => view(m).phase === 'aim' && view(m).t > 0.55);
      if (skip) m.input(2, { kind: 'skip' });
      const thrown = until(m, () => view(m).phase === 'show').find((e) => e.type === 'thrown');
      return thrown;
    };
    expect(play(true)).toEqual(play(false));
  });
});

describe('a match with obstacles', () => {
  it('is only played that way when it was chosen', () => {
    expect(view(match({ special: false })).course).toBeNull();
    expect(view(match()).course).toEqual({ no: 0, t: 0 });
  });

  it('shows the blocks sliding without a jump from the run-up to the count, at any frame rate', () => {
    for (const fps of [30, 60, 144]) {
      const m = match({ controllers: { 0: 'human', 2: 'human' } });
      until(m, () => view(m).t > 0.5);
      m.input(0, { kind: 'throw', power: 0.5, curve: 0 });
      let last = view(m).course!.t;
      while (view(m).phase !== 'show') {
        m.step(1 / fps);
        const { t } = view(m).course!;
        expect(t - last).toBeGreaterThanOrEqual(-1e-9);
        expect(t - last).toBeLessThan(1 / fps + 2.1 * STEP);
        last = t;
      }
    }
  });

  it('says that the ball was blocked, and what to do', () => {
    const m = match({ controllers: { 0: 'human', 2: 'human' } });
    // Frame 1 is a gate: far to the side there is no way through.
    m.input(0, { kind: 'aim', move: 1, turn: 0 });
    until(m, () => view(m).aim.x === LIMITS.x);
    m.input(0, { kind: 'throw', power: 0.5, curve: 0 });
    const events = until(m, () => view(m).phase === 'show');
    expect(events.filter((e) => e.type === 'fx' && e.name === 'bump')).not.toHaveLength(0);
    expect(events).toContainEqual({ type: 'toast', text: 'Blocked!', note: 'Go round the block' });
    expect(view(m).result).toMatchObject({ felled: 0, left: 10 });
    until(m, () => view(m).phase === 'aim');
    expect(view(m)).toMatchObject({ frame: 0, ball: 1, slot: 0 });
    expect(view(m).course!.t).toBeLessThan(0.1);
  });

  it('is the same for everyone in a frame, and plays to the end', () => {
    const m = match({ controllers: {}, seed: 3 });
    const seen = new Map<number, Set<number>>();
    until(m, () => view(m).winners !== null || (seen.set(view(m).frame, (seen.get(view(m).frame) ?? new Set()).add(view(m).course!.no)), false), 1 / 5, 400);
    expect([...seen.values()].map((s) => [...s])).toEqual([[0], [3], [6]]);
  });

  it('is blended for another screen, but not from one turn to the next', () => {
    const at = (t: number, o: Partial<BowlingView> = {}): BowlingView => ({ ...view(match()), course: { no: 0, t }, ...o });
    expect(blendBowling(at(1), at(2, { phase: 'run' }), 0.5).course!.t).toBeCloseTo(1.5);
    expect(blendBowling(at(1), at(2), 0.5).course!.t).toBeCloseTo(1.5);
    expect(blendBowling(at(5), at(0, { ball: 1 }), 0.5).course!.t).toBe(5);
  });
});

describe('the last frame', () => {
  it('is announced once, when the first player comes to it', () => {
    const m = match({ special: false, controllers: { 0: 'ai', 2: 'ai' } });
    const events: GameEvent[] = [];
    for (let i = 0; i < 4000 && view(m).winners === null; i++) {
      const now = m.step(1 / 10);
      events.push(...now);
      if (now.some((e) => e.type === 'fx' && e.name === 'lastFrame')) expect(view(m)).toMatchObject({ frame: 2, slot: 0, phase: 'aim' });
    }
    expect(events.filter((e) => e.type === 'fx' && e.name === 'lastFrame')).toHaveLength(1);
    expect(events).toContainEqual({ type: 'toast', text: 'Last frame' });
  });
});
