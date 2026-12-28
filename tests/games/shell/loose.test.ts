import { Group, Line3, Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import { EDGE, Loose, Thing } from '../../../src/games/shell/render/loose.ts';
import { TOP } from '../../../src/games/shell/render/sitter.ts';

const [R, HALF] = [0.025, 0.034];
const ends = (o: Object3D): [Vector3, Vector3] => {
  const along = new Vector3(0, HALF, 0).applyQuaternion(o.quaternion);
  return [o.position.clone().sub(along), o.position.clone().add(along)];
};
/** How near two of them are, by looking everywhere along both. */
const near = (a: Object3D, b: Object3D): number => {
  const line = new Line3(...ends(b));
  let least = Infinity;
  for (let i = 0; i <= 40; i++) {
    const p = ends(a)[0].lerp(ends(a)[1], i / 40);
    least = Math.min(least, p.distanceTo(line.closestPointToPoint(p, true, new Vector3())));
  }
  return least;
};
const drop = (l: Loose, n: number): Group[] => Array.from({ length: n }, (_, i) => {
  const o = new Group();
  l.add(o, new Vector3((i - (n - 1) / 2) * 0.062, TOP + 0.3 + i * 0.05, 0.2), new Vector3(0, -0.9, 0), 2, R, HALF);
  return o;
});

describe('loose shells', () => {
  it.each([30, 144])('lie still on the table beside each other after 3 s, at %i pictures a second', (fps) => {
    for (const n of [2, 5, 8]) {
      const l = new Loose();
      const all = drop(l, n);
      let heard = 0;
      l.onClack = (hard) => { heard++; expect(hard).toBeGreaterThan(0); };
      for (let i = 0; i < 3 * fps; i++) l.update(1 / fps);
      expect(heard).toBeGreaterThanOrEqual(n);
      const were = all.map((o) => o.position.clone());
      for (const [i, o] of all.entries()) {
        for (const p of ends(o)) {
          expect(p.y, `${i} of ${n} on the table`).toBeGreaterThan(TOP + R - 0.002);
          expect(p.y, `${i} of ${n} lies`).toBeLessThan(TOP + R + 0.004);
          expect(Math.hypot(p.x, p.z)).toBeLessThan(EDGE - R);
        }
        for (const q of all.slice(i + 1)) expect(near(o, q), `${i} of ${n} in another`).toBeGreaterThan(2 * R - 0.004);
      }
      for (let i = 0; i < fps; i++) l.update(1 / fps);
      all.forEach((o, i) => expect(o.position.distanceTo(were[i]!), 'still').toBeLessThan(0.01));
    }
  });

  it('come to rest at the same places however quick the pictures are', () => {
    const places = [30, 144].map((fps) => {
      const l = new Loose();
      const all = drop(l, 5);
      for (let i = 0; i < 4 * fps; i++) l.update(1 / fps);
      return all.map((o) => o.position);
    });
    places[0]!.forEach((p, i) => expect(p.distanceTo(places[1]![i]!)).toBeLessThan(0.02));
  });

  it('fall as fast however quick the pictures are', () => {
    const high = [30, 144].map((fps) => {
      const l = new Loose();
      const [o] = drop(l, 1);
      for (let i = 0; i < 0.2 * fps; i++) l.update(1 / fps);
      return o!.position.y;
    });
    expect(high[0]!).toBeLessThan(TOP + 0.2);
    expect(Math.abs(high[0]! - high[1]!)).toBeLessThan(0.03);
  });

  it('fall to the floor beyond the edge', () => {
    const l = new Loose();
    const o = new Group();
    l.add(o, new Vector3(0.6, TOP + 0.3, 0), new Vector3(2.5, 1, 0), 5, R, HALF);
    for (let i = 0; i < 240; i++) l.update(1 / 60);
    expect(o.position.y).toBeLessThan(0.1);
    expect(o.position.y).toBeGreaterThan(0);
  });

  it('go into the cup one after the other in the time that is told, and jump when the table does', () => {
    const l = new Loose();
    const all = drop(l, 4);
    for (let i = 0; i < 180; i++) l.update(1 / 60);
    l.kick();
    for (let i = 0; i < 6; i++) l.update(1 / 60);
    expect(Math.max(...all.map((o) => o.position.y))).toBeGreaterThan(TOP + 0.06);
    const sec = l.pull(() => new Vector3(0, 1, -0.5));
    const left: number[] = [];
    for (let t = 0; t < sec + 0.05; t += 1 / 60) {
      l.update(1 / 60);
      left.push(l.count);
    }
    expect(new Set(left)).toEqual(new Set([4, 3, 2, 1, 0]));
    expect(l.root.children).toHaveLength(0);
    expect(new Loose().pull(() => new Vector3())).toBe(0);
  });

  it('are gone after a clear', () => {
    const l = new Loose();
    drop(l, 3);
    l.clear();
    expect(l.count).toBe(0);
    expect(l.root.children).toHaveLength(0);
    l.update(1);
  });
});

describe('a thing with its own place', () => {
  it('falls there, hops, comes back, and is gone when it is tossed', () => {
    for (const fps of [25, 144]) {
      const home = new Vector3(0.1, TOP, 0.3);
      const th = new Thing(new Object3D(), home, 0.4, 1.15, createRng(1));
      const run = (sec: number): boolean => {
        let there = true;
        for (let i = 0; i < sec * fps; i++) there = th.update(1 / fps);
        return there;
      };
      th.fall(new Vector3(0, TOP + 0.5, 0));
      run(2.5);
      expect(th.o.position.distanceTo(home)).toBeLessThan(0.005);
      th.jump(1.4);
      let high = 0;
      for (let i = 0; i < fps; i++) { th.update(1 / fps); high = Math.max(high, th.o.position.y); }
      expect(high).toBeGreaterThan(TOP + 0.02);
      th.up = true;
      run(1.5);
      expect(th.o.position.y).toBeCloseTo(TOP + 0.09, 1);
      expect(th.o.scale.x).toBeGreaterThan(1.3);
      th.up = false;
      run(2);
      expect(th.o.position.distanceTo(home)).toBeLessThan(0.005);
      th.toss(new Vector3(0.7, 2.1, 1.6));
      expect(run(1.3)).toBe(true);
      expect(run(0.3)).toBe(false);
      th.rest();
      expect(th.o.position.distanceTo(home)).toBe(0);
    }
  });
});
