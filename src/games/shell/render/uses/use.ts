import { Quaternion, Vector3, type Object3D } from 'three';
import { mix, smooth } from '../../../../core/render/ease.ts';
import { signOf, type Side } from '../../../../core/render/person/bones.ts';
import type { ShellView } from '../../match.ts';
import type { Air } from '../air.ts';
import type { Thing } from '../loose.ts';
import { local, palmFor, world, type Who } from '../seats.ts';
import type { Hand, Sitter } from '../sitter.ts';
import { grasp } from '../things.ts';

/** A movement, and what it is after: the chamber of the gun, the wick of the lamp that is out, what the glove takes, and what a card told, if the player may see that. */
export type DrawnMove = NonNullable<ShellView['move']> & { port: Vector3; wick: Vector3; taken: Thing | null; told: ShellView['known'][number] | null };
/** Something small that falls on the table: a rod along its own y, `r` thick, flying at `v`, m/s. */
export interface Drop { o: Object3D; r: number; half: number; v: Vector3; spin: number }

/** One movement as drawn. `goals` before the figure moves, `follow` after it, so that things lie in the hand of the same picture. */
export interface Use {
  /** What is only there during the movement. */
  readonly props?: Object3D;
  /** What fell since it was looked at last. */
  readonly drops?: Drop[];
  reset(): void;
  goals(w: Who, a: Sitter, thing: Thing, m: DrawnMove, dt: number): void;
  follow(w: Who, a: Sitter, thing: Thing, m: DrawnMove, air: Air): void;
  /** The hand lets go of it, `used` or put back. */
  leave?(thing: Thing, used: boolean): void;
}

/** The hand is there after so long, and has it in its grip so much later, s. */
export const REACH = 0.3;
const GRIP = 0.14;
/** From the table to where it is used, s. */
const LIFT = 0.24;
/** The same way back once it is done, s. */
const AWAY = 0.4;

export const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** A hand that holds something round and `r` thick, so that it runs through `at` and `up` is on the thumb's side; all as seen from the seat. */
export function rod(w: Who, a: Sitter, S: Side, at: Vector3, up: Vector3, r: number, rate: number, fingers?: Vector3): Hand {
  return { at: local(w, palmFor(a, S, world(w, at), r)), thumb: up.clone().normalize(), grip: grasp(r).grip, rate, ...(fingers ? { fingers: fingers.clone().normalize() } : {}) };
}

/** A hand between two others. */
function between(a: Hand, b: Hand, k: number): Hand {
  const way = (p: Vector3, q: Vector3): Vector3 => {
    const v = p.clone().lerp(q, k);
    return v.lengthSq() < 1e-6 ? q.clone() : v.normalize();
  };
  return {
    at: a.at.clone().lerp(b.at, k), thumb: way(a.thumb, b.thumb), grip: mix(a.grip, b.grip, k), rate: 60,
    ...(b.fingers ? { fingers: way(a.fingers ?? b.fingers, b.fingers) } : {}),
  };
}

/** One hand takes a thing from the table, does something with it, and puts it away. */
export abstract class InHand implements Use {
  /** Since it was picked, and since it was done, s. */
  protected t = 0;
  protected over = 0;
  private lay: { at: Vector3; q: Quaternion; size: number } | null = null;

  /** `size`: how large it is drawn in the hand. */
  constructor(protected readonly side: Side, protected readonly size: number) {}

  reset(): void {
    this.t = this.over = 0;
    this.lay = null;
  }

  /** What the hand does while the thing is used. */
  protected abstract use(w: Who, a: Sitter, m: DrawnMove): Hand;
  /** Puts it into the hand as that is now. */
  protected abstract hold(w: Who, a: Sitter, o: Object3D, m: DrawnMove): void;
  /** How the hand takes it from the table, `at` from the seat: from above. */
  protected grab(_w: Who, _a: Sitter, at: Vector3): Hand {
    const s = signOf(this.side);
    return { at: at.add(v3(0, 0.022, 0.012)), thumb: v3(-s, 0, -0.15).normalize(), fingers: v3(-s * 0.2, -0.25, -1).normalize(), grip: 0.3 };
  }

  /** How far it is back from where it was used, 0..1. */
  protected get away(): number { return smooth(this.over / AWAY); }
  /** How far it is up from the table, 0..1. */
  protected get up(): number { return smooth((this.t - REACH) / LIFT); }

  goals(w: Who, a: Sitter, thing: Thing, m: DrawnMove, dt: number): void {
    this.lay ??= { at: thing.o.position.clone(), q: thing.o.quaternion.clone(), size: thing.o.scale.x };
    this.t += dt;
    if (m.k >= 1) this.over += dt;
    const use = this.use(w, a, m);
    if (this.up >= 1) {
      a.goal[this.side] = use;
      return;
    }
    const grab = this.grab(w, a, local(w, this.lay.at));
    a.goal[this.side] = this.t < REACH ? { ...grab, rate: 16 } : between(grab, use, this.up);
  }

  follow(w: Who, a: Sitter, thing: Thing, m: DrawnMove, _air: Air): void {
    if (this.t < REACH || !this.lay) return;
    const { o } = thing;
    o.scale.setScalar(this.size);
    this.hold(w, a, o, m);
    const k = smooth((this.t - REACH) / GRIP);
    if (k >= 1) return;
    o.position.lerpVectors(this.lay.at, o.position.clone(), k);
    o.quaternion.copy(this.lay.q.clone().slerp(o.quaternion, k));
    o.scale.setScalar(mix(this.lay.size, this.size, k));
  }
}

