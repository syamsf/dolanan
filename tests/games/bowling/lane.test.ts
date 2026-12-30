import { beforeAll, describe, expect, it } from 'vitest';
import { LANE, Lane, SPOTS, STEP, loadPhysics, playOut, type Spell, type Throw } from '../../../src/games/bowling/lane.ts';

const FULL = Array<boolean>(10).fill(true);
const only = (...pins: number[]): boolean[] => FULL.map((_, i) => pins.includes(i + 1));
const straight = (x: number, speed = 7.5): Throw => ({ x, angle: 0, speed, spin: 0 });
const count = (up: readonly boolean[]): number => up.filter(Boolean).length;
const run = (lane: Lane, sec: number): void => { for (let i = 0; i < sec / STEP; i++) lane.step(); };

beforeAll(loadPhysics);

it('has the real sizes, pin 1 in front and pin 10 at the back right', () => {
  expect(SPOTS).toHaveLength(10);
  expect(SPOTS[0]).toEqual({ x: 0, z: -LANE.head });
  expect(SPOTS[9]!.x).toBeCloseTo(0.457, 2);
  expect(SPOTS[9]!.z).toBeCloseTo(-LANE.head - 0.792, 2);
});

it('leaves pins standing that nothing touches', () => {
  const lane = new Lane(FULL);
  run(lane, 8);
  expect(FULL.map((_, i) => lane.down(i))).toEqual(FULL.map(() => false));
  lane.free();
});

it('plays the same throw the same way every time', () => {
  const t: Throw = { x: 0.13, angle: 0.004, speed: 7.1, spin: 3 };
  const seen = [0, 1].map(() => {
    const lane = new Lane(FULL);
    lane.bowl(t);
    run(lane, 6);
    const pins = FULL.map((_, i) => lane.pin(i));
    lane.free();
    return JSON.stringify(pins);
  });
  expect(seen[0]).toBe(seen[1]);
});

it('strikes just beside the front pin, not dead on it', () => {
  expect(count(playOut(FULL, straight(0.07)))).toBe(0);
  expect(count(playOut(FULL, straight(0)))).toBeGreaterThan(0);
});

it('curls to the left late, into the strike spot', () => {
  const lane = new Lane(FULL);
  lane.bowl({ x: 0.22, angle: 0, speed: 7.5, spin: 12 });
  let middle = 0;
  while (lane.hitAt === null) {
    lane.step();
    if (middle === 0 && lane.ball!.pos.z < -LANE.head / 2) middle = lane.ball!.pos.x;
  }
  const end = lane.ball!.pos.x;
  lane.free();
  expect(0.22 - middle).toBeLessThan(0.05);
  expect(middle - end).toBeGreaterThan(0.1);
  expect(count(playOut(FULL, { x: 0.22, angle: 0, speed: 7.5, spin: 12 }))).toBe(0);
});

it('ends a gutter ball with every pin standing', () => {
  expect(playOut(FULL, { x: 0.3, angle: 0.06, speed: 7.5, spin: 0 })).toEqual(FULL);
});

it('ends every throw, also one too slow to reach the pins', () => {
  for (const t of [straight(0, 4.5), straight(0, 0.4), { x: 0.4, angle: 0.07, speed: 0.6, spin: 0 }]) {
    const lane = new Lane(FULL);
    lane.bowl(t);
    let steps = 0;
    while (!lane.settled && steps * STEP < 20) { lane.step(); steps++; }
    lane.free();
    expect(steps * STEP, JSON.stringify(t)).toBeLessThan(15);
  }
});

it('is settled only when nothing will change any more', () => {
  for (const x of [-0.3, -0.2, -0.1, 0, 0.08, 0.15, 0.22, 0.32]) {
    for (const spin of [-4, 0, 6]) {
      const lane = new Lane(FULL);
      lane.bowl({ x, angle: 0, speed: 7.5, spin });
      while (!lane.settled) lane.step();
      const then = FULL.map((_, i) => lane.down(i));
      run(lane, 3);
      expect(FULL.map((_, i) => lane.down(i)), `${x} ${spin}`).toEqual(then);
      lane.free();
    }
  }
}, 30_000);

it('sets up only the pins that are left', () => {
  const lane = new Lane(only(7, 10));
  expect(lane.pin(6)).not.toBeNull();
  expect(lane.pin(0)).toBeNull();
  lane.free();
  expect(playOut(only(10), straight(0.42))).toEqual(only());
  expect(playOut(only(10), straight(0))).toEqual(only(10));
});

describe('with items', () => {
  const rolled = (t: Throw, spell: Spell, up = FULL): Lane => {
    const lane = new Lane(up, [], 0, spell);
    lane.bowl(t);
    return lane;
  };
  const until = (lane: Lane, z: number): { x: number; sec: number } => {
    let n = 0;
    while (lane.ball!.pos.z > z && n < 3000) { lane.step(); n++; }
    return { x: lane.ball!.pos.x, sec: n * STEP };
  };

  it('Fire bursts as it touches a pin, and pushes those near it away', () => {
    const [plain, fire] = [rolled(straight(0.25, 8), {}), rolled(straight(0.25, 8), { burst: 1 })];
    for (const l of [plain, fire]) until(l, -LANE.head + 0.4);
    expect(fire.burst).toBe(false);
    for (const l of [plain, fire]) run(l, 5);
    expect(fire.burst).toBe(true);
    const down = (l: Lane): number => FULL.filter((_, i) => l.down(i)).length;
    expect(down(fire)).toBeGreaterThan(down(plain));
    plain.free(); fire.free();
  });

  it('Fire does nothing when it touches no pin', () => {
    const lane = rolled(straight(-0.4), { burst: 2 }, only(10));
    run(lane, 6);
    expect(lane.burst).toBe(false);
    expect(lane.down(9)).toBe(false);
    lane.free();
  });

  it('Twin sends another ball beside it, that fells pins too and stays on the lane', () => {
    expect(playOut(only(4, 6), straight(-0.3), [], 0, {})[5]).toBe(true);
    expect(count(playOut(only(4, 6), straight(-0.3), [], 0, { beside: [0.6] }))).toBe(0);
    const lane = rolled(straight(0.1), { beside: [0.9, -0.4] });
    expect(lane.beside.map((b) => Number(b.pos.x.toFixed(3)))).toEqual([Number((LANE.half - LANE.ball).toFixed(3)), -0.3]);
    lane.free();
  });

  it('waits for the last ball before the pins are counted', () => {
    const lane = rolled(straight(0), { beside: [0.4] });
    while (!lane.settled) lane.step();
    expect(lane.beside[0]!.pos.z).toBeLessThan(LANE.end + 0.2);
    lane.free();
  });

  it('waits for one that is stuck in the glue, however late it comes', () => {
    const lane = rolled(straight(0, 5.5), { beside: [0.4], goo: [{ x: 0, z: -9, size: 1 }] });
    while (!lane.settled) lane.step();
    expect(lane.ball!.pos.z).toBeLessThan(LANE.end + 0.2);
    const left = FULL.map((_, i) => lane.down(i));
    run(lane, 3);
    expect(FULL.map((_, i) => lane.down(i))).toEqual(left);
    lane.free();
  });

  it('Wind pushes it aside, as far as somebody who sees it can aim against', () => {
    const lane = rolled(straight(0, 8), { wind: 0.1 });
    const { x } = until(lane, -LANE.head + 0.3);
    expect(x).toBeGreaterThan(0.2);
    expect(x).toBeLessThan(0.32);
    lane.free();
  });

  it('Glue takes most of its speed, and nothing when it rolls by', () => {
    const goo = [{ x: 0, z: -9, size: 1 }];
    const sec = (x: number): number => { const l = rolled(straight(x, 8), { goo }); const r = until(l, -LANE.head + 0.3); expect(l.stuck).toBe(x === 0); l.free(); return r.sec; };
    expect(sec(0)).toBeGreaterThan(sec(0.35) * 2);
  });

  it('a steered ball goes where it is told, but never off the lane', () => {
    for (const side of [-1, 1]) {
      const lane = rolled(straight(0, 7), {});
      lane.steer(side);
      const { x } = until(lane, -LANE.head + 0.3);
      expect(x * side).toBeGreaterThan(0.36);
      expect(x * side).toBeLessThan(LANE.half - 0.05);
      lane.free();
    }
    const back = rolled(straight(0.4, 7), {});
    back.steer(-1);
    until(back, -8);
    back.steer(0);
    const from = back.ball!.pos.x;
    expect(from).toBeLessThan(0.1);
    expect(Math.abs(until(back, -14).x - from)).toBeLessThan(0.12);
    back.free();
  });
});
