import { RUN, unhurried } from '../render/person/stride.ts';

/** Someone who plays, as numbers only: a match moves them, a friend's screen is sent them, and an Athlete is drawn from them. */
export interface PuppetView {
  slot: number;
  x: number;
  z: number;
  /** Which way they look, rad: 0 is along -z, + is to their left. */
  turn: number;
  /** Where they are going, and how soon they have to be there, s; null for no hurry. */
  gx: number;
  gz: number;
  soon: number | null;
  /** The movement they are in, by its name, and where in it, s from its hit; `held`: it waits there. */
  clip: string | null;
  u: number;
  held: boolean;
  /** How high off the floor, m. */
  air: number;
  mood: 'glad' | 'sorry' | null;
}

/** When a movement begins, how long before its hit one waits wound up, and when it is over, s from the hit. */
export interface ClipTime { from: number; wait: number; to: number }

const TICK = 1 / 120;

export class Puppet {
  x = 0;
  z = 0;
  turn = 0;
  air = 0;
  mood: 'glad' | 'sorry' | null = null;
  clip: string | null = null;
  u = 0;
  private held = false;
  private vx = 0;
  private vz = 0;
  private goal = { x: 0, z: 0 };
  /** The goal that this run began for. */
  private from = { x: 0, z: 0 };
  private soon: number | null = null;
  private left = 0;

  /** `clips`: how long each movement takes. */
  constructor(readonly slot: number, private readonly clips: Readonly<Record<string, ClipTime>>) {}

  get speed(): number { return Math.hypot(this.vx, this.vz); }

  put(x: number, z: number, turn = this.turn): this {
    Object.assign(this, { x, z, turn, vx: 0, vz: 0, goal: { x, z }, from: { x, z }, soon: null, left: 0, clip: null, u: 0, held: false, air: 0, mood: null });
    return this;
  }

  /** Run there; `sec`: how soon they have to be there, null for no hurry. */
  go(x: number, z: number, sec: number | null = null): void {
    // As in Stride: a goal that creeps is a new one once it has crept so far.
    if (Math.hypot(x - this.from.x, z - this.from.z) > 0.12) {
      this.from = { x, z };
      this.left = unhurried(Math.hypot(x - this.x, z - this.z));
    }
    this.goal = { x, z };
    this.soon = sec;
  }

  /** The hit is `sec` away: wind up for it, and wait there for whoever has not swung yet; `sure`: it needs no waiting for. */
  expect(clip: string, sec: number, sure = false): void {
    const { from, wait } = this.clips[clip]!;
    this.clip = clip;
    this.u = Math.max(from, sure ? -sec : Math.min(-sec, wait));
    this.held = true;
  }

  /** They swing: `sec` until it hits. */
  swing(clip: string, sec: number): void { Object.assign(this, { clip, u: -sec, held: false }); }

  /** From `u` on to its end. */
  play(clip: string, u = this.clips[clip]!.from): void { Object.assign(this, { clip, u, held: false }); }

  drop(): void { Object.assign(this, { clip: null, held: false }); }
  feel(mood: 'glad' | 'sorry' | null): void { this.mood = mood; }

  step(dt: number): void {
    if (this.clip !== null && !this.held && (this.u += dt) > this.clips[this.clip]!.to) this.clip = null;
    this.held = false;
    const n = Math.max(1, Math.ceil(dt / TICK - 1e-6));
    for (let i = 0; i < n && dt > 0; i++) this.run(dt / n);
    if (this.soon !== null) this.soon = Math.max(0, this.soon - dt);
  }

  /** As the drawn one runs (Stride): the push that ends at the goal, at rest, just as the time is up. */
  private run(h: number): void {
    const [dx, dz] = [this.goal.x - this.x, this.goal.z - this.z];
    this.left = Math.max(0, this.left - h);
    const calm = this.soon === null ? this.left : Math.min(this.soon, unhurried(Math.hypot(dx, dz)));
    const t = Math.max(RUN.atLeast, calm);
    let ax = (6 * dx) / t ** 2 - (4 * this.vx) / t;
    let az = (6 * dz) / t ** 2 - (4 * this.vz) / t;
    const cut = Math.min(1, RUN.accel / Math.max(1e-9, Math.hypot(ax, az)));
    this.vx += (ax *= cut) * h;
    this.vz += (az *= cut) * h;
    const slow = Math.min(1, RUN.speed / Math.max(1e-9, this.speed));
    this.x += (this.vx *= slow) * h;
    this.z += (this.vz *= slow) * h;
  }

  view(): PuppetView {
    const { slot, x, z, turn, goal, soon, clip, u, held, air, mood } = this;
    return { slot, x, z, turn, gx: goal.x, gz: goal.z, soon, clip, u, held, air, mood };
  }
}

const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
/** `k` of the way between two moments. A movement runs on from one to the other; another one is another one. */
export function blendPuppet(a: PuppetView, b: PuppetView, k: number): PuppetView {
  const turn = a.turn + Math.atan2(Math.sin(b.turn - a.turn), Math.cos(b.turn - a.turn)) * k;
  const same = a.clip === b.clip && b.u >= a.u;
  return { ...a, x: mix(a.x, b.x, k), z: mix(a.z, b.z, k), turn, air: mix(a.air, b.air, k), ...(same ? { u: mix(a.u, b.u, k) } : {}) };
}
