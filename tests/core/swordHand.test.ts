import { readFileSync } from 'node:fs';
import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { BladeInput, SwordInput } from '../../src/core/game.ts';
import { SwordHand } from '../../src/core/swordHand.ts';

type Q = [number, number, number, number];
interface Piece { move: 'cut' | 'stab' | 'none'; line?: number; strength?: number; step: number; rows: number[][] }
/** Short pieces of real swings, stabs and lifts, 2026-12-24 and 25, turned so that the opponent is due north. */
const PIECES = JSON.parse(readFileSync(new URL('./sword-moves.json', import.meta.url), 'utf8')) as Piece[];

const DEG = 180 / Math.PI;
const MS = 10;
const isBlade = (i: SwordInput): i is BladeInput => i.kind === 'blade';
const moves = (all: SwordInput[]): SwordInput[] => all.filter((i) => !isBlade(i));
const lineOf = ({ x, y }: { x: number; y: number }): number => ((Math.round((Math.atan2(y, x) * DEG) / 45) * 45) % 180 + 180) % 180;

/** A pretend phone: it starts upright, its back to the opponent in the north, and is turned about the world's axes (east x, north y, up z). */
class Phone {
  readonly hand = new SwordHand();
  readonly out: SwordInput[] = [];
  /** Along the phone's top edge, cm/s2. */
  push = 0;
  constructor(public t = 1000, public q = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 70 / DEG)) {}

  /** Goes on turning at `dps` about `axis` for `sec`. */
  go(sec: number, dps = 0, axis = new Vector3(0, 0, 1), tremble = 1): SwordInput[] {
    const from = this.out.length;
    for (let i = 0; i < Math.round((sec * 1000) / MS); i++) {
      this.t += MS;
      this.q.premultiply(new Quaternion().setFromAxisAngle(axis, (dps * MS) / 1000 / DEG)).normalize();
      const own = axis.clone().multiplyScalar(dps).applyQuaternion(this.q.clone().invert());
      const g = [own.x + tremble, own.y, own.z, 0, this.push, 0].map(Math.round);
      this.out.push(...this.hand.feed({ t: this.t, q: this.q.toArray().toSpliced(0, 4, this.q.w, this.q.x, this.q.y, this.q.z) as Q, step: 5, g: [...g, ...g] }, 0.02));
    }
    return moves(this.out.slice(from));
  }
  get blade(): BladeInput { return this.out.findLast(isBlade)!; }
}
/** To the right, down, and on a slant, as the player sees it. */
const RIGHT = new Vector3(0, 0, -1);
const DOWN = new Vector3(-1, 0, 0);
const aimed = (at?: Quaternion): Phone => { const p = new Phone(1000, at); p.go(0.1); p.hand.aimHere(); return p; };
/** Pointing at the opponent, level. */
const level = (): Quaternion => new Quaternion();

describe('real moves', () => {
  it.each(PIECES.map((p, i) => [i, p.move, p.line ?? '', p] as const))('%i: %s %s', (_i, move, line, { strength, step, rows }) => {
    const hand = new SwordHand();
    hand.feed({ t: -1000, q: [1, 0, 0, 0], step: 5, g: [0, 0, 0, 0, 0, 0] }, 0);
    hand.aimHere();
    const got = moves(rows.flatMap(([t, w, x, y, z, ...g]) => hand.feed({ t: t!, q: [w!, x!, y!, z!], step, g }, 0)));
    if (move === 'none') {
      expect(got).toEqual([]);
      return;
    }
    expect(got).toHaveLength(1);
    const [m] = got as [Extract<SwordInput, { kind: 'cut' | 'stab' }>];
    expect(m.kind).toBe(move);
    expect(m.strength).toBeCloseTo(strength!, 1);
    if (m.kind === 'cut') expect(lineOf(m)).toBe(line);
  });
});

describe('the sword', () => {
  it('is where the phone\u2019s top edge points, seen with the opponent ahead', () => {
    const p = aimed(level());
    p.go(0.1);
    expect(p.blade.way.z).toBeCloseTo(-1, 2);
    p.go(0.3, 100, RIGHT);
    expect(p.blade.way.x).toBeCloseTo(Math.sin(30 / DEG), 1);
    expect(p.blade).toMatchObject({ sweep: null, aimed: true, ageSec: 0.02 });
  });

  it('turns the way its spin says', () => {
    const p = aimed(level());
    p.go(0.05, 150, RIGHT);
    const { way, spin } = p.blade;
    p.go(0.05, 150, RIGHT);
    const guess = new Vector3(way.x, way.y, way.z).applyAxisAngle(new Vector3(spin.x, spin.y, spin.z).normalize(), Math.hypot(spin.x, spin.y, spin.z) * 0.05);
    expect(guess.x).toBeCloseTo(p.blade.way.x, 2);
    expect(guess.x).toBeGreaterThan(way.x);
  });
});

describe('a swing', () => {
  it.each([
    ['to the right', RIGHT, 0, 1, 0], ['to the left', RIGHT.clone().negate(), 0, -1, 0], ['down', DOWN, 90, 0, -1],
  ] as const)('%s has its line and way', (_n, axis, line, x, y) => {
    const p = aimed(level());
    p.q.premultiply(new Quaternion().setFromAxisAngle(axis, -45 / DEG));
    p.go(0.2);
    const [cut, ...more] = p.go(0.25, 400, axis);
    expect(more).toEqual([]);
    expect(cut).toMatchObject({ kind: 'cut', ageSec: 0.02 });
    const way = cut as { x: number; y: number };
    expect(lineOf(way)).toBe(line);
    expect(Math.sign(Math.round(way.x))).toBe(x);
    expect(Math.sign(Math.round(way.y))).toBe(y);
    expect(p.blade.sweep).not.toBeNull();
  });

  it('is stronger the quicker it is', () => {
    const strength = (dps: number): number => (aimed(level()).go(0.4, dps, RIGHT)[0] as { strength: number }).strength;
    expect(strength(300)).toBeLessThan(0.2);
    expect(strength(600)).toBeCloseTo(0.55, 1); // about as people swing: harder is still stronger
    expect(strength(950)).toBe(1);
  });

  it('is not a slow move, a small one, a lift, or a turn about the blade', () => {
    expect(aimed(level()).go(0.5, 180, RIGHT)).toEqual([]);
    expect(aimed(level()).go(0.08, 400, RIGHT)).toEqual([]);
    const lift = aimed(new Quaternion().setFromAxisAngle(DOWN, 20 / DEG));
    expect(lift.go(0.3, 350, DOWN.clone().negate())).toEqual([]);
    expect(aimed(level()).go(0.3, 600, new Vector3(0, 1, 0))).toEqual([]);
  });

  it('comes once, and the way back within 350 ms is none', () => {
    const p = aimed(level());
    expect(p.go(0.25, 500, RIGHT)).toHaveLength(1);
    expect(p.go(0.2, 500, RIGHT.clone().negate())).toEqual([]);
    p.go(0.4);
    expect(p.go(0.25, 500, RIGHT)).toHaveLength(1);
  });

  it('is not made of a gap: the phone was away and is held elsewhere now', () => {
    const p = aimed(level());
    p.go(0.05, 400, RIGHT);
    p.t += 700;
    p.q.premultiply(new Quaternion().setFromAxisAngle(RIGHT, 45 / DEG));
    expect(p.go(0.1, 250, RIGHT)).toEqual([]);
    expect(p.blade.way.x).toBeGreaterThan(0.8); // and the opponent is still in the north
  });
});

describe('a stab', () => {
  it('is a push along the blade, once', () => {
    const p = aimed(level());
    p.push = 900;
    expect(p.go(0.2)).toHaveLength(1);
    p.push = 0;
    p.go(0.9);
    p.push = 900;
    expect(p.go(0.2)).toMatchObject([{ kind: 'stab' }]);
  });

  it('is told apart further up in a game that asks for it, and is not later for a soft one', () => {
    /** `push`: 0.01 m/s2, for 120 ms. */
    const one = (push: number, most?: number): { strength: number; at: number } => {
      const p = aimed(level());
      Object.assign(p, { hand: new SwordHand(290, most) });
      for (let at = 0; at < 300; at += 10) { p.push = at < 120 ? push : 0; const [m] = p.go(0.01); if (m) return { strength: (m as { strength: number }).strength, at }; }
      throw new Error('no push');
    };
    expect([one(2000).strength, one(3000).strength]).toEqual([1, 1]);
    expect(one(3000, 3).strength).toBeGreaterThan(one(2000, 3).strength + 0.2);
    expect(one(3000, 3).at).toBeLessThan(140);
    expect(one(900, 3).at).toBe(one(900).at);
  });
  it('is none to the side, and none while the sword turns quickly', () => {
    const side = aimed(level());
    side.go(0.6, 150, RIGHT);
    side.push = 900;
    expect(side.go(0.2)).toEqual([]);
    const quick = aimed(level());
    quick.push = 900;
    expect(quick.go(0.2, 500, RIGHT).map((m) => m.kind)).toEqual(['cut']);
  });
});

describe('messages', () => {
  it('that are old or come twice change nothing', () => {
    const p = aimed(level());
    p.go(0.1);
    const again = { t: p.t, q: [1, 0, 0, 0] as Q, step: 5, g: [0, 0, 900, 0, 0, 0] };
    expect(p.hand.feed(again, 0)).toEqual([]);
    expect(p.hand.feed({ ...again, t: p.t - 50 }, 0)).toEqual([]);
  });
});

describe('the salute', () => {
  const east = (tilt: number): Quaternion => new Quaternion().setFromAxisAngle(RIGHT, 90 / DEG).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), tilt / DEG));

  it('takes the direction the sword is held still in, and goes on doing so', () => {
    const p = aimed();
    p.hand.saluting(true);
    p.q = east(0);
    p.go(0.4);
    expect(p.blade.aimed).toBe(false);
    p.go(0.2);
    expect(p.blade.aimed).toBe(true);
    expect(p.blade.way.z).toBeCloseTo(-1, 2);
    p.go(1, 20, RIGHT);
    expect(p.blade.way.z).toBeCloseTo(-1, 2);
    p.hand.saluting(false);
    p.go(1, 20, RIGHT);
    expect(p.blade.way.z).toBeCloseTo(Math.cos(20 / DEG) * -1, 1);
  });

  it('takes it from a sword held upright too', () => {
    const p = aimed();
    p.hand.saluting(true);
    p.q = east(85);
    p.go(0.8);
    expect(p.blade.aimed).toBe(true);
    p.hand.saluting(false);
    p.go(0.3, -280, new Vector3(0, 1, 0)); // forward, to the east
    expect(Math.abs(p.blade.way.x)).toBeLessThan(0.15);
  });

  it.each([['an arm that hangs down', -80, 1], ['a table', 0, 0]])('does not take it from %s', (_n, tilt, tremble) => {
    const p = aimed(level());
    p.hand.saluting(true);
    p.q = east(tilt);
    p.go(3, 0, RIGHT, tremble);
    expect(p.blade.aimed).toBe(false);
    p.q = level();
    p.go(0.1);
    expect(p.blade.way.z).toBeCloseTo(-1, 2); // as it was
  });

  it('is asked for again before each round', () => {
    const p = aimed(level());
    p.hand.saluting(true);
    p.go(0.8);
    p.hand.saluting(false);
    p.go(0.1);
    p.hand.saluting(true);
    p.go(0.2);
    expect(p.blade.aimed).toBe(false);
    p.hand.aimHere();
    p.go(0.05);
    expect(p.blade.aimed).toBe(true);
  });
});

it('tells what each move was like, with the motion before it, once', () => {
  const p = aimed(level());
  p.go(0.25, 400, RIGHT);
  p.go(0.4);
  p.go(0.1, 300, RIGHT);
  p.go(0.2);
  const [cut, small, ...rest] = p.hand.take();
  expect(rest).toEqual([]);
  expect(cut).toMatchObject({ move: 'cut' });
  expect(small).toMatchObject({ move: 'none', why: 'small' });
  expect(cut!.trace.at(-1)).toHaveLength(11);
  expect(cut!.trace.at(-1)![0]).toBe(0);
  expect(JSON.stringify(cut!.trace).length).toBeLessThan(3500);
  expect(p.hand.take()).toEqual([]);
});

it('counts a quick lift that goes away from the opponent only where a game asks for lifts', () => {
  const lift = (lifts: boolean): SwordInput[] => {
    const p = new Phone(1000, new Quaternion());
    Object.assign(p, { hand: new SwordHand(lifts ? 400 : null) });
    p.go(0.1);
    p.hand.aimHere();
    p.go(0.3);
    return p.go(0.25, 420, new Vector3(1, 0, 0)); // from level to straight up and over
  };
  expect(lift(false)).toEqual([]);
  const [m] = lift(true);
  expect(m).toMatchObject({ kind: 'cut' });
  expect((m as { y: number }).y).toBeGreaterThan(0.9);
});
