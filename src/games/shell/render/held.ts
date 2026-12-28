import { Euler, Quaternion, Vector3 } from 'three';
import { clamp, ease, smooth } from '../../../core/render/ease.ts';
import type { Side } from '../../../core/render/person/bones.ts';
import { GUN, type Gun } from './gun.ts';
import type { Plan } from './plan.ts';
import { angleOf, isFirst, localOf, palmFor, seenOf, turned, worldOf, type Who } from './seats.ts';
import { TOP, type Hand, type Sitter } from './sitter.ts';
import { grasp } from './things.ts';

export interface Lie { at: Vector3; q: Quaternion }

/** Hands reach for it so long, and lift it so long; back on its stand it is in so long, s. */
const TAKE = { reach: 0.3, lift: 0.38, back: 0.4 } as const;
/** On its stand it turns with some swing. */
const TURN = { pull: 46, brake: 6.5 } as const;
const STEP = 1 / 120;
/** How high over the table the stand holds it, and how far its middle is from the stand's, towards the butt, m. */
const STAND = { y: TOP + 0.165, z: 0.12 } as const;
/** Pointed at the one who shoots, the muzzle looks up a little, rad. */
const TILT = 0.2;
/** To be sawn or worked on it turns right round: so far out over the table, m, that its stock does not go through whoever takes it. */
const OUT = { shoulder: 0, loading: 0, emptied: 0, sawing: 0.16, working: 0.26 } as const;
/** At the larger table Dalang's neighbours sit close by: out of his hands it goes over the table first. */
const PAST = 0.24;
/** On its way it goes so far up, m, and higher when it is laid before someone. */
const BOW = { usual: 0.05, working: 0.1 } as const;
/** What it is held for: against the shoulder; belly up; over a glass; under the saw; its side up, to be worked on. */
type For = keyof typeof OUT;
const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const turn = (x: number, y: number, z: number): Quaternion => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'));

/** How the stand is turned for whoever's turn it is, or with the muzzle towards them; at the larger table the shorter way round from `yaw`. */
function turnedTo(w: Who, self: boolean, yaw: number): number {
  if (w < 2) return self ? (w ? 0 : Math.PI) : w ? -Math.PI / 2 : Math.PI / 2;
  const to = angleOf(w) + (self ? Math.PI : Math.PI / 2);
  return yaw + Math.atan2(Math.sin(to - yaw), Math.cos(to - yaw));
}

/** Where the gun is: on its stand, in somebody's hands, or between the two. */
export class HeldGun {
  /** Who has it or had it last; null on its stand. */
  by: Who | null = null;
  /** How far it is out of its stand, 0..1. */
  k = 0;
  /** What is left of the kick of a shot. */
  recoil = 0;
  private reached = 0;
  /** From the saw to the shoulder it goes past its stand, not through a chest. */
  private use: For = 'shoulder';
  private yaw = Math.PI / 2;
  private turning = 0;
  /** Where the hands have it, or had it last. */
  private readonly lie: Lie = { at: v3(0, 1, 0), q: new Quaternion() };

  constructor(private readonly gun: Gun) {}

  /** What it is held for now, or was last. */
  get does(): For { return this.use; }
  /** How the stand is turned. */
  get stand(): number { return this.yaw; }

  reset(): void {
    this.by = null;
    this.k = this.recoil = this.reached = this.turning = 0;
    this.yaw = Math.PI / 2;
  }

  /** Against the shoulder, wherever that is now: it turns about its butt, and so never goes through whoever holds it. */
  private shouldered(w: Who, a: Sitter, aimed: boolean): Lie {
    const base = angleOf(w) + a.turn;
    const q = aimed ? turn(isFirst(w) ? 0.09 : 0.2, base + 0.07, 0) : turn(0.34, base + 0.16, -0.12);
    return { at: worldOf(a, w, a.shoulder()).sub(GUN.butt.clone().applyQuaternion(q)), q };
  }

  /** `lie`: where it is to be in the hands, when it is not held against the shoulder. */
  update(p: Plan, sitters: (w: Who) => Sitter, lie: Lie | null, dt: number): void {
    const want = turnedTo(p.self ?? p.up, p.self !== null, this.yaw);
    for (let left = dt; left > 1e-6; left -= STEP) {
      const h = Math.min(STEP, left);
      this.turning += ((want - this.yaw) * TURN.pull - this.turning * TURN.brake) * h;
      this.yaw += this.turning * h;
    }
    const onStand = turn(p.self === null ? 0 : TILT * clamp(1 - Math.abs(want - this.yaw), 0, 1), this.yaw, 0);
    const there = v3(0, STAND.y, 0).add(v3(0, 0, STAND.z).applyQuaternion(onStand));

    const use: For = !p.held || p.held.how === 'aimed' || p.held.how === 'ready' ? 'shoulder' : p.held.how;
    if (p.held && (this.k === 0 || (this.by === p.held.by && this.use === use))) {
      this.use = use;
      const to = lie ?? this.shouldered(p.held.by, sitters(p.held.by), p.held.how === 'aimed');
      const e = this.by === null || this.k === 0 ? 1 : ease(10, dt);
      this.by = p.held.by;
      this.lie.at.lerp(to.at, e);
      this.lie.q.slerp(to.q, e);
      this.reached += dt;
      if (this.reached > TAKE.reach) this.k = Math.min(1, this.k + dt / TAKE.lift);
    } else {
      this.reached = p.held?.by === this.by ? TAKE.reach : 0; // their hands are there already
      this.k = Math.max(0, this.k - dt / TAKE.back);
      if (this.k === 0 && !p.held) this.by = null;
    }

    const s = smooth(this.k);
    const { root } = this.gun;
    root.position.lerpVectors(there, this.lie.at, s);
    const bow = Math.sin(s * Math.PI);
    root.position.y += bow * (this.use === 'working' ? BOW.working : BOW.usual);
    root.position.add(turned(this.by ?? 0, v3(0, 0, -(this.use === 'loading' && (this.by ?? 0) > 3 ? PAST : OUT[this.use]) * bow)));
    root.quaternion.copy(onStand).slerp(this.lie.q, s);
    this.recoil *= Math.exp(-dt * 6);
    root.position.add(v3(0, this.recoil * 0.03, this.recoil * 0.03).applyQuaternion(root.quaternion));
    root.rotateX(this.recoil * 0.26);
    root.updateMatrixWorld(true);
  }

  /** What a hand does that holds the gun: the right one at the grip, the left one at the slide. */
  hand(w: Who, a: Sitter, S: Side): Hand {
    const { root, back } = this.gun;
    const right = S === 'R';
    const r = right ? 0.0185 : 0.029;
    const at = (right ? GUN.grip.clone() : v3(0, -0.02, GUN.slide(back))).applyQuaternion(root.quaternion).add(root.position);
    const way = (v: Vector3): Vector3 => seenOf(a, w, v.applyQuaternion(root.quaternion));
    return {
      at: localOf(a, w, palmFor(a, S, at, r)), thumb: way(right ? GUN.up.clone() : v3(0, 0, -1)), grip: grasp(r).grip, rate: this.k === 1 ? Infinity : this.k > 0.05 ? 70 : 13, // once they have it they never lose it, however it jumps
      ...(right ? { fingers: way(v3(-0.25, -0.1, -1)) } : {}),
    };
  }
}
