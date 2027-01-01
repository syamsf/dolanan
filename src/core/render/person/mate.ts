import { Group, Vector3 } from 'three';
import { glad, sad } from './acts.ts';
import { alive, STAND, type Channels, type Part } from './channels.ts';
import { Feet } from './feet.ts';
import { Flow } from './flow.ts';
import { Mover, type Hold } from './mover.ts';
import { Person } from './person.ts';
import { pairSec, RUNS, sprint } from './sprint.ts';
import { smooth } from '../ease.ts';

/** From one pose to another. What neither names is as in standing. */
export function between(a: Part, b: Part, k: number): Part {
  const [from, to] = [{ ...STAND, ...a }, { ...STAND, ...b }];
  const out = { ...from };
  for (const n of Object.keys(out) as (keyof Channels)[]) out[n] = from[n] + (to[n] - from[n]) * k;
  return out;
}

const between1 = (a: number, b: number, k: number): number => a + (b - a) * k;
const CYCLE = (v: number): number => 1.12 - 0.28 * Math.min(1, v / 1.55);
/** Steps that never slide: the feet go back under them just as fast as they go ahead. `v`: m/s, `k`: where in a pair of steps, 0..1, `sec`: how long one pair takes. */
function steps(v: number, k: number, tall: number, sec: number): Record<'Rx' | 'Lx' | 'Rz' | 'Ry' | 'Rh' | 'Lz' | 'Ly' | 'Lh', number> {
  const long = Math.min(0.86, (v * 0.6 * sec) / tall);
  const up = Math.min(1, v / 0.5);
  const foot = (at: number): [z: number, y: number, heel: number] => {
    const p = ((at % 1) + 1) % 1;
    if (p < 0.6) {
      const q = p / 0.6;
      return [-long / 2 + long * q, 0, -0.22 * up * (1 - smooth(q / 0.25)) + 0.55 * up * smooth((q - 0.6) / 0.4)];
    }
    const q = (p - 0.6) / 0.4;
    return [long / 2 - long * smooth(q), Math.sin(q * Math.PI) * 0.1 * up, (0.55 * (1 - smooth(q * 1.6)) - 0.22 * smooth(q * 1.4 - 0.4)) * up];
  };
  const [r, l] = [foot(k), foot(k + 0.5)];
  return { Rx: 0.085, Lx: -0.085, Rz: r[0], Ry: r[1], Rh: r[2], Lz: l[0], Ly: l[1], Lh: l[2] };
}
/** These people have short legs: their steps are so much quicker than usual, and so much shorter. */
const QUICK = 1.6;

/**
 * `hard`: goes past the soft movement, at once; `holds`: what each hand is on; `calm`: how much they breathe and sway; `stands`: the feet stay where they stand, and step after the body;
 * `act`: how long this movement has gone on, s, for one that is a movement of its own; `dangle`: the feet are off the ground, and go where the legs take them.
 */
export interface How { hard?: Part; holds?: { R?: Hold; L?: Hold }; calm?: number; stands?: boolean; act?: number; dangle?: boolean }

/** One of the four who walks about, stands, bends down and takes hold of things: each pose is asked for anew in every picture, and they get there softly. */
export class Mate {
  readonly group = new Group();
  /** All of them, to lean or to fall over as one: the feet are its origin. */
  readonly tip = new Group();
  readonly person: Person;
  x = 0;
  z = 0;
  turn = 0;
  /** How high they are, m. */
  y = 0;
  /** m/s */
  speed = 0;
  private readonly mover: Mover;
  private readonly flow = new Flow({ ...STAND });
  private readonly feet = new Feet();
  private time: number;
  private was: { x: number; z: number } | null = null;
  private vx = 0;
  private vz = 0;
  private beat = 0;

  constructor(readonly slot: number, color: string) {
    this.person = new Person(slot, 'court');
    this.person.dye.set(color);
    this.mover = new Mover(this.person);
    this.time = slot * 1.7;
    this.group.add(this.tip);
    this.tip.add(this.person.group);
  }
  get tall(): number { return this.person.who.tall; }

  /** What comes next has nothing to do with what was. */
  reset(): void {
    this.flow.put({ ...STAND });
    this.feet.reset();
    this.mover.reset();
    this.tip.rotation.set(0, 0, 0);
    this.tip.position.set(0, 0, 0);
    this.was = null;
    this.vx = this.vz = this.speed = this.y = 0;
  }
  private place(): void {
    this.group.position.set(this.x, this.y, this.z);
    this.group.rotation.y = this.turn;
  }

  /** Towards `pose`. Their feet step when they have been put somewhere else since the last picture. */
  draw(pose: Part, dt: number, how: How = {}): void {
    this.place();
    const was = this.was ?? { x: this.x, z: this.z };
    const q = 1 - Math.exp(-14 * dt);
    if (dt > 0) {
      this.vx += ((this.x - was.x) / dt - this.vx) * q;
      this.vz += ((this.z - was.z) / dt - this.vz) * q;
    }
    this.was = { x: this.x, z: this.z };
    const s = this.speed = Math.hypot(this.vx, this.vz);
    const runs = smooth((s - 0.35) / 0.5);
    if (runs < 0.02) return this.pose(pose, dt, { stands: true, ...how });
    const [c, n] = [Math.cos(this.turn), Math.sin(this.turn)];
    const [lx, lz] = [(this.vx * c - this.vz * n) / s, (this.vx * n + this.vz * c) / s];
    const pace = Math.min(1.5, s);
    const fast = smooth((s - RUNS.from) / (RUNS.to - RUNS.from)) * Math.max(0, lz * -1); // only ahead: nobody sprints backwards
    const sec = (CYCLE(pace) / QUICK) * (1 - fast) + pairSec(s / this.tall) * fast;
    this.beat = (this.beat + dt / sec) % 1;
    if (fast > 0.02) return this.sprints(pose, dt, how, s / this.tall, fast, [lx, lz]);
    const w = steps(pace, this.beat, this.tall, sec);
    const long = (1 - 0.45 * Math.abs(lx)) * runs;
    const hard = {
      Rx: 0.1 - lx * w.Rz * long, Rz: -lz * w.Rz * long, Ry: w.Ry * 0.75 * runs, Rh: Math.max(0, w.Rh * runs),
      Lx: -0.1 - lx * w.Lz * long, Lz: -lz * w.Lz * long, Ly: w.Ly * 0.75 * runs, Lh: Math.max(0, w.Lh * runs),
    };
    this.pose({ ...pose, hbend: (pose.hbend ?? 0) - 0.1 * runs * lz, htilt: (pose.htilt ?? 0) - 0.08 * runs * lx, hy: (pose.hy ?? 0) - 0.03 * runs }, dt, { ...how, stands: false, hard: { ...hard, ...how.hard } });
  }
  /** A run that one sees: what the pose says of the arms stays as it is, for whoever carries something. */
  private sprints(pose: Part, dt: number, how: How, v: number, k: number, [lx, lz]: readonly [number, number]): void {
    const { now } = this.flow;
    const w = steps(1.5, this.beat, this.tall, pairSec(v));
    const run: Part = sprint(v, this.beat);
    const walk: Part = { Rx: 0.1 - lx * w.Rz, Rz: -lz * w.Rz, Ry: w.Ry * 0.75, Rh: Math.max(0, w.Rh), Lx: -0.1 - lx * w.Lz, Lz: -lz * w.Lz, Ly: w.Ly * 0.75, Lh: Math.max(0, w.Lh) };
    const hard: Part = {};
    for (const n of Object.keys(run) as (keyof Channels)[]) {
      const keeps = /^[rl]/.test(n) ? pose[`${n[0]}x` as 'rx' | 'lx'] !== undefined : pose[n] !== undefined && !/^[RL]/.test(n);
      if (!keeps) hard[n] = between1(walk[n] ?? now[n], run[n]!, k);
    }
    this.pose({ rg: 0.85, lg: 0.85, ...pose }, dt, { ...how, stands: false, hard: { ...hard, ...how.hard } });
    Object.assign(this.flow.now, hard); // whatever comes next goes on from here
  }
  /** All of a movement that is written out, exactly as written. */
  act(pose: Part, dt: number, how: How = {}): void { this.still(); this.pose(pose, dt, { calm: 0, ...how, hard: pose, stands: false }); }
  /** The pose as it is now, from a place that is so far on (right, back; in the person's own space): they are put there, and nobody sees it. */
  rebase(x: number, z: number): void {
    const n = this.flow.now;
    this.flow.put({ ...n, hx: n.hx - x, hz: n.hz - z, Rx: n.Rx - x, Rz: n.Rz - z, Lx: n.Lx - x, Lz: n.Lz - z });
    this.feet.reset();
  }
  /** In `pose` where they are put, without a step: their place is part of what they do. */
  keep(pose: Part, dt: number, how: How = {}): void { this.still(); this.pose(pose, dt, how); }
  cheer(age: number, dt: number): void { this.still(); this.pose(glad(this.slot, age), dt, { act: age, calm: 0.1 }); }
  sorry(age: number, dt: number): void { this.still(); this.pose(sad(this.slot, age), dt, { act: age, calm: 0.1 }); }
  private still(): void { this.place(); this.was = { x: this.x, z: this.z }; this.vx = this.vz = this.speed = 0; }

  private pose(goal: Part, dt: number, { hard, holds, calm = 0.3, stands, act, dangle }: How): void {
    this.time += dt;
    const to = { ...STAND, ...goal };
    const now = act === undefined ? this.flow.step(to, dt) : this.flow.act(to, act, dt);
    const p = alive({ ...now, ...hard }, this.time, calm, this.slot * 1.7);
    this.group.updateWorldMatrix(true, false);
    if (stands) this.feet.step(p, { x: this.x, z: this.z, turn: this.turn, tall: this.tall }, dt);
    else this.feet.reset();
    this.mover.lifted.R = this.mover.lifted.L = dangle === true;
    this.mover.over = this.y;
    this.mover.shade.visible = this.y < 0.8 && Math.hypot(this.tip.rotation.x, this.tip.rotation.z) < 0.9;
    this.mover.trunk(p);
    this.mover.limbs(p, dt, holds);
  }

  /** A place of the person's own space (right, up, back, as poses have it) in the world. */
  out(x: number, y: number, z: number): Vector3 { this.ready(); return this.person.group.localToWorld(new Vector3(x, y, z)); }
  /** A hand on something that is at `at` in the world, the thumb's side towards `thumb`; `k`: how firmly, 0..1. */
  grab(at: Vector3, thumb: Vector3, fingers?: Vector3, k = 1): Hold {
    this.ready();
    const inside = this.person.group.worldToLocal(at.clone());
    const back = this.person.group.matrixWorld.clone().invert();
    const turned = (d: Vector3): Vector3 => d.clone().transformDirection(back);
    return { at: () => inside.clone(), thumb: turned(thumb), k, ...(fingers ? { fingers: turned(fingers) } : {}) };
  }
  /** A place in the world, in the person's own space. */
  inside(at: Vector3): Vector3 { this.ready(); return this.person.group.worldToLocal(at.clone()); }
  /** Where the palm is in the world, as it was drawn last. */
  palm(S: 'R' | 'L'): Vector3 {
    const o = this.person.palms[S];
    o.updateWorldMatrix(true, false);
    return o.getWorldPosition(new Vector3());
  }
  private ready(): void { this.place(); this.person.group.updateWorldMatrix(true, false); }
}
