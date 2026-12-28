import { Group, Object3D, Quaternion, Vector3 } from 'three';
import { smooth } from '../../../core/render/ease.ts';
import { createRng, type Rng } from '../../../core/rng.ts';
import { TOP } from './sitter.ts';

/** The table is round, m. */
export const EDGE = 0.76;
const UP = new Vector3(0, 1, 0);
const H = 1 / 240;
const GRAVITY = 9.8;
/** It lies still after so long, s, when it moves no faster than this, m/s. */
const STILL = { sec: 0.6, speed: 0.045 } as const;
/** A fall onto the table faster than this can be heard and jumps back by so much; whatever slides or rolls is slowed by the rest. */
const FALL = { heard: 0.35, back: 0.36, rub: 0.955 } as const;
/** Into the cup: one after the other, each on its way for so long, s, and so high, m. */
const PULL = { apart: 0.13, sec: 0.345, high: 0.3 } as const;
/** No longer behind than this, s: a page that was away does not make up for all of it. */
const MOST_BEHIND = 0.06;

/** Something round and long: the middles of its two ends stay the same way apart, so it falls, tips, rolls and comes to rest by itself. */
class Rod {
  readonly ends: readonly [Vector3, Vector3];
  /** Where they were a step ago. */
  readonly were: readonly [Vector3, Vector3];
  still = 0;
  pull: { from: Vector3; late: number; t: number } | null = null;
  private readonly long: number;

  constructor(readonly o: Object3D, at: Vector3, v: Vector3, spin: number, readonly r: number, half: number, rng: Rng) {
    const along = UP.clone().applyQuaternion(o.quaternion).multiplyScalar(half);
    this.ends = [at.clone().sub(along), at.clone().add(along)];
    this.were = [this.ends[0].clone(), this.ends[1].clone()];
    this.long = half * 2;
    this.push(v, spin, rng);
  }

  /** `v`: m/s. `spin`: how wildly it turns. */
  push(v: Vector3, spin: number, rng: Rng): void {
    for (const p of this.were) p.addScaledVector(v, -H).add(new Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).multiplyScalar(spin * 0.0012));
    this.still = 0;
  }

  /** Returns how hard it hit the table or the floor, m/s; 0 when it did not. */
  step(edge: number): number {
    if (this.still > STILL.sec) return 0;
    let [moved, hard] = [0, 0];
    this.ends.forEach((p, i) => {
      const q = this.were[i]!;
      const v = p.clone().sub(q);
      q.copy(p);
      p.addScaledVector(v, 0.999);
      p.y -= GRAVITY * H * H;
      const floor = (Math.hypot(p.x, p.z) < edge && q.y > TOP - 0.03 ? TOP : 0) + this.r;
      if (p.y < floor) {
        const fall = (q.y - p.y) / H;
        p.y = floor;
        q.y = floor;
        if (fall > FALL.heard) {
          hard = Math.max(hard, fall);
          q.y -= fall * H * FALL.back;
        }
        q.x = p.x - (p.x - q.x) * FALL.rub;
        q.z = p.z - (p.z - q.z) * FALL.rub;
      }
      moved += p.distanceTo(q);
    });
    const [a, b] = this.ends;
    const way = b.clone().sub(a);
    const now = way.length() || 1e-5;
    way.multiplyScalar((now - this.long) / now / 2);
    a.add(way);
    b.sub(way);
    this.still = moved / H < STILL.speed * 2 ? this.still + H : 0;
    return hard;
  }

  draw(): void {
    const [a, b] = this.ends;
    this.o.position.lerpVectors(a, b, 0.5);
    this.o.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
  }
}

/** Where two rods are closest to each other: how far along each, 0..1. */
function closest([p, p2]: Rod['ends'], [q, q2]: Rod['ends']): [number, number] {
  const [d1, d2, r] = [p2.clone().sub(p), q2.clone().sub(q), p.clone().sub(q)];
  const [a, e, f, c, b] = [d1.lengthSq(), d2.lengthSq(), d2.dot(r), d1.dot(r), d1.dot(d2)];
  const to01 = (v: number): number => Math.min(1, Math.max(0, v));
  const both = a * e - b * b;
  let s = both > 1e-12 ? to01((b * f - c * e) / both) : 0.5;
  const t = to01((b * s + f) / e);
  s = to01((b * t - c) / a);
  return [s, t];
}

/** Shells and whatever else falls on the table. */
export class Loose {
  readonly root = new Group();
  /** How large the table is, m. */
  edge = EDGE;
  onClack: (hard: number) => void = () => {};
  private rods: Rod[] = [];
  private to: () => Vector3 = () => new Vector3();
  private owed = 0;
  private readonly rng = createRng(4096);

  /** How many lie there or are on their way down. */
  get count(): number { return this.rods.length; }

  /** `at`: its middle; it is as long as it is turned now, along its own y. `v`: m/s. `half`: from its middle to the middle of its round ends. */
  add(o: Object3D, at: Vector3, v: Vector3, spin: number, r: number, half = 0.034): void {
    const rod = new Rod(o, at, v, spin, r, half, this.rng);
    this.rods.push(rod);
    this.root.add(o);
    rod.draw();
  }

  /** The table jumps. */
  kick(): void {
    for (const r of this.rods) if (!r.pull) r.push(new Vector3((this.rng() - 0.5) * 1.1, 1.5 + this.rng() * 1.5, (this.rng() - 0.5) * 1.1), 6, this.rng);
  }

  /** All shells go to `to`, one after the other. Returns how long that takes, s. */
  pull(to: () => Vector3): number {
    this.to = to;
    const all = this.rods.filter((r) => r.o.name !== 'cuffs');
    all.forEach((r, i) => { r.pull = { from: r.o.position.clone(), late: i * PULL.apart, t: 0 }; });
    return all.length > 0 ? (all.length - 1) * PULL.apart + PULL.sec : 0;
  }

  clear(): void {
    this.root.clear();
    this.rods = [];
    this.owed = 0;
  }

  update(dt: number): void {
    this.owed = Math.min(MOST_BEHIND, this.owed + dt);
    for (; this.owed >= H; this.owed -= H) {
      for (const r of this.rods) {
        const hard = r.pull ? 0 : r.step(this.edge);
        if (hard > 0) this.onClack(hard);
      }
      this.apart();
    }
    this.rods = this.rods.filter((r) => {
      if (!r.pull) {
        r.draw();
        return true;
      }
      return this.fly(r, r.pull, dt);
    });
  }

  private fly(r: Rod, p: NonNullable<Rod['pull']>, dt: number): boolean {
    p.late -= dt;
    if (p.late > 0) return true;
    p.t = Math.min(1, p.t + dt / PULL.sec);
    r.o.position.lerpVectors(p.from, this.to(), p.t);
    r.o.position.y += Math.sin(p.t * Math.PI) * PULL.high;
    r.o.quaternion.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), dt * 14));
    if (p.t < 1) return true;
    r.o.removeFromParent();
    this.onClack(2);
    return false;
  }

  /** Rods do not lie in one another. */
  private apart(): void {
    this.rods.forEach((a, i) => this.rods.slice(i + 1).forEach((b) => {
      if (a.pull || b.pull || (a.still > STILL.sec && b.still > STILL.sec)) return;
      const [s, t] = closest(a.ends, b.ends);
      const way = b.ends[0].clone().lerp(b.ends[1], t).sub(a.ends[0].clone().lerp(a.ends[1], s));
      const [far, least] = [way.length(), a.r + b.r];
      if (far >= least) return;
      if (far < 1e-5) way.set(1, 0, 0);
      way.normalize().multiplyScalar((least - far) * 0.5);
      way.y *= 0.3; // beside each other rather than in a heap
      const move = (rod: Rod, k: number, by: number): void => {
        rod.ends[0].addScaledVector(way, by * (1 - k));
        rod.ends[1].addScaledVector(way, by * k);
        rod.still = Math.min(rod.still, 0.3);
      };
      move(a, s, -1);
      move(b, t, 1);
    }));
  }
}

/** Let go, it has turned back to how it lies after so long, s. */
const LET_GO = 0.25;
/** A tossed coin: in the air for so long and so much longer for each m it goes up, s; how fast it turns, rad/s; and how long it lies there. */
const FLIGHT = { sec: 0.5, more: 0.9, spin: 26, lies: 0.25 } as const;

/** Something with a place of its own on the table: it falls there, hops when the table jumps, and comes back. `home`: where that is, and `yaw` how it lies. */
export class Thing {
  state: 'home' | 'held' | 'flies' | 'gone' = 'home';
  /** How hard it came down on the table just now, m/s. */
  struck = 0;
  /** The player looks at it: it floats a little. */
  up = false;
  private readonly v = new Vector3();
  private readonly turn = new Vector3();
  private readonly spin = new Vector3();
  private age = 0;
  /** How it was held when it was let go, and how much of that is left, 0..1. */
  private was: { q: Quaternion; k: number } | null = null;
  private way: { from: Vector3; to: Vector3; high: number; sec: number } | null = null;

  constructor(readonly o: Object3D, readonly home: Vector3, private readonly yaw: number, private size: number, private readonly rng: Rng) {
    o.scale.setScalar(size);
    o.position.copy(home);
  }

  /** Its place and its size from now on: it slides there. */
  belongs(at: Vector3, size: number): void {
    this.home.copy(at);
    this.size = size;
  }

  /** From above, at the beginning. */
  fall(from: Vector3): void {
    this.o.position.copy(from);
    this.v.set(0, 0, 0);
    this.spin.set(this.any(9), 0, this.any(9));
  }

  jump(v: number): void {
    if (this.state !== 'home') return;
    this.v.y += v * (0.6 + 0.6 * this.rng());
    this.spin.set(this.any(1), this.any(1), this.any(1)).multiplyScalar(v * 5);
  }

  /** Out of a hand: it goes back to its place. */
  letGo(): void {
    this.state = 'home';
    this.was = { q: this.o.quaternion.clone(), k: 1 };
    for (const v of [this.v, this.turn, this.spin]) v.set(0, 0, 0);
  }

  /** Tossed up from where it is, `high` m, and down on the table at `to`. A little later it is `held` again: whoever tossed it is done with it. */
  flip(to: Vector3, high: number): void {
    this.state = 'flies';
    this.age = 0;
    this.way = { from: this.o.position.clone(), to: to.clone(), high, sec: FLIGHT.sec + high * FLIGHT.more };
  }

  /** Used up: away with it. */
  toss(way: Vector3): void {
    this.state = 'gone';
    this.age = 0;
    this.v.copy(way);
    this.spin.set(this.any(12), 0, this.any(12));
  }

  /** Back on its place at once. */
  rest(): void {
    this.state = 'home';
    this.o.position.copy(this.home);
    for (const v of [this.v, this.turn, this.spin]) v.set(0, 0, 0);
  }

  private any(most: number): number { return (this.rng() * 2 - 1) * most; }

  /** False once it is gone for good. */
  update(dt: number): boolean {
    if (this.state === 'held') return true;
    if (this.state !== 'flies') for (let left = Math.min(dt, MOST_BEHIND); left > 1e-6; left -= H) this.step(Math.min(H, left));
    this.age += dt;
    if (this.state === 'flies') return this.fly(this.way!, dt);
    const { position: p, rotation, scale } = this.o;
    if (this.state === 'gone') {
      rotation.x += this.spin.x * dt;
      rotation.z += this.spin.z * dt;
      return this.age < 1.4;
    }
    scale.setScalar(scale.x + (this.size * (this.up ? 1.25 : 1) - scale.x) * Math.min(1, dt * 9));
    rotation.set(this.turn.x, this.yaw + this.turn.y, this.turn.z + (this.up ? Math.sin(this.age * 5) * 0.12 : 0));
    if (this.was) {
      this.was.k -= dt / LET_GO;
      if (this.was.k > 0) this.o.quaternion.slerp(this.was.q, smooth(this.was.k));
      else this.was = null;
    }
    if (p.y < this.home.y) p.y = this.home.y;
    return true;
  }

  private fly({ from, to, high, sec }: NonNullable<Thing['way']>, dt: number): true {
    const k = Math.min(1, this.age / sec);
    this.o.position.lerpVectors(from, to, k).y += Math.sin(k * Math.PI) * high;
    this.o.rotation.set(k * Math.round((sec * FLIGHT.spin) / (2 * Math.PI)) * 2 * Math.PI, this.yaw, 0);
    if (this.age >= sec && this.age - dt < sec) this.struck = 1.2;
    if (this.age > sec + FLIGHT.lies) this.state = 'held';
    return true;
  }

  private step(h: number): void {
    const { v, turn, spin, home } = this;
    const p = this.o.position;
    if (this.state === 'gone') {
      v.y -= GRAVITY * h;
      p.addScaledVector(v, h);
      if (p.y > 0.02) return;
      p.y = 0.02;
      v.multiplyScalar(0.4);
      v.y = Math.abs(v.y);
      return;
    }
    v.x += ((home.x - p.x) * 70 - v.x * 14) * h;
    v.z += ((home.z - p.z) * 70 - v.z * 14) * h;
    if (this.up) v.y += ((home.y + 0.09 - p.y) * 190 - v.y * 15) * h;
    else v.y -= GRAVITY * h;
    p.addScaledVector(v, h);
    if (p.y < home.y && !this.up) {
      p.y = home.y;
      v.y = v.y < -0.35 ? -v.y * 0.38 : 0;
      spin.multiplyScalar(0.4);
    }
    turn.addScaledVector(spin, h);
    spin.addScaledVector(turn, -120 * h).multiplyScalar(Math.exp(-8 * h));
  }
}
