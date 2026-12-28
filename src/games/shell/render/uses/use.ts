import { Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import { mix, smooth } from '../../../../core/render/ease.ts';
import { signOf, type Side } from '../../../../core/render/person/bones.ts';
import type { ShellView } from '../../match.ts';
import type { Air } from '../air.ts';
import type { Gun } from '../gun.ts';
import type { HeldGun, Lie } from '../held.ts';
import type { Thing } from '../loose.ts';
import { angleOf, isFirst, local, palmFor, seen, world, type Player } from '../seats.ts';
import type { Curl, Hand, Sitter } from '../sitter.ts';
import { grasp, wrap } from '../things.ts';
import type { Traps } from '../traps.ts';

/** A movement, and what it is after: the chamber of the gun, the wick of the lamp that is out, what the glove takes, and what a card told, if the player may see that; the gun, how it is held, how many shells are in it, and the one that a hand brings to it; what waits beside the gun; the number a die is to show; and who it is for. */
export type DrawnMove = NonNullable<ShellView['move']> & { port: Vector3; wick: Vector3; taken: Thing | null; told: ShellView['known'][number] | null; gun: Gun; hold: HeldGun; shells: number; ball: Object3D; traps: Traps; n: number | null; to: Player | null };
/** Something small that falls on the table: a rod along its own y, `r` thick, flying at `v`, m/s. */
export interface Drop { o: Object3D; r: number; half: number; v: Vector3; spin: number }

/** One movement as drawn. `goals` before the figure moves, `follow` after it, so that things lie in the hand of the same picture. */
export interface Use {
  /** What is only there during the movement. */
  readonly props?: Object3D;
  /** What fell since it was looked at last. */
  readonly drops?: Drop[];
  reset(): void;
  goals(w: Player, a: Sitter, thing: Thing, m: DrawnMove, dt: number): void;
  follow(w: Player, a: Sitter, thing: Thing, m: DrawnMove, air: Air): void;
  /** Where the gun lies in the room while this is done to it. */
  lie?(w: Player): Lie;
  /** How far the slide of the gun is back, 0..1. */
  back?(m: NonNullable<ShellView['move']>, shells: number): number;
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
export function rod(w: Player, a: Sitter, S: Side, at: Vector3, up: Vector3, r: number, rate: number, fingers?: Vector3): Hand {
  return { at: local(w, palmFor(a, S, world(w, at), r)), thumb: up.clone().normalize(), grip: grasp(r).grip, rate, ...(fingers ? { fingers: fingers.clone().normalize() } : {}) };
}

/** The same with the fingers closed all the way round it. */
export function round(w: Player, a: Sitter, S: Side, at: Vector3, up: Vector3, r: number, rate: number, fingers: Vector3, elbow?: Vector3): Hand {
  const f = wrap(r);
  return { at: inPalm(w, a, S, at, f), thumb: up.clone().normalize(), fingers: fingers.clone().normalize(), grip: 0.4, curl: f.curl, rate, ...(elbow ? { elbow } : {}) };
}
/** Where a palm has to be so that `at` is so far out of it and on along its fingers, as the hand is turned now; seen from the seat. */
export function inPalm(w: Player, a: Sitter, S: Side, at: Vector3, { out, on }: { out: number; on: number }): Vector3 {
  const p = a.palm(S);
  return local(w, world(w, at).addScaledVector(p.out, -out).addScaledVector(p.fingers, -on));
}
/** An open hand over something. */
export const over = (S: Side, at: Vector3, curl: Curl, rate = 14, ahead = v3(0, -0.25, -1)): Hand => ({ at, thumb: v3(-signOf(S), 0, -0.1).normalize(), fingers: ahead.clone().normalize(), grip: 0.2, curl, rate });

export const basis = (x: Vector3, y: Vector3, z: Vector3): Quaternion => new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
/** Puts `o` into a hand that is `round` it: its y along the thumb's side, held at `y`. */
export function putRound(a: Sitter, S: Side, o: Object3D, r: number, y: number): void {
  const [p, f] = [a.palm(S), wrap(r)];
  o.quaternion.copy(basis(p.out, p.up, p.out.clone().cross(p.up)));
  o.position.copy(p.at).addScaledVector(p.out, f.out).addScaledVector(p.fingers, f.on).addScaledVector(p.up, -y * o.scale.y);
}
const UPRIGHT = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -Math.PI / 2);
/** Something long that lies `high` over the table: turns it so that its length is the y of `q`, and its middle at `at`. */
export function lengthwise(o: Object3D, at: Vector3, q: Quaternion, high: number): void {
  o.quaternion.copy(q).multiply(UPRIGHT);
  o.position.copy(at).sub(v3(0, high * o.scale.y, 0).applyQuaternion(o.quaternion));
}

/** A hand between two others. */
export function between(a: Hand, b: Hand, k: number): Hand {
  const way = (p: Vector3, q: Vector3): Vector3 => {
    const v = p.clone().lerp(q, k);
    return v.lengthSq() < 1e-6 ? q.clone() : v.normalize();
  };
  return {
    at: a.at.clone().lerp(b.at, k), thumb: way(a.thumb, b.thumb), grip: mix(a.grip, b.grip, k), rate: 60,
    ...(b.fingers ? { fingers: way(a.fingers ?? b.fingers, b.fingers) } : {}), ...(b.curl ? { curl: b.curl } : {}), ...(b.elbow ? { elbow: b.elbow } : {}),
  };
}

/** One hand takes a thing from the table, does something with it, and puts it away. */
export abstract class InHand implements Use {
  /** Since it was picked, and since it was done, s. */
  protected t = 0;
  protected over = 0;
  /** Since the last picture, s. */
  protected step = 0;
  private lay: { at: Vector3; q: Quaternion; size: number } | null = null;

  /** `size`: how large it is drawn in the hand. */
  constructor(protected side: Side, protected readonly size: number) {}

  reset(): void {
    this.t = this.over = 0;
    this.lay = null;
  }

  /** What the hand does while the thing is used. */
  protected abstract use(w: Player, a: Sitter, m: DrawnMove): Hand;
  /** Puts it into the hand as that is now. */
  protected abstract hold(w: Player, a: Sitter, o: Object3D, m: DrawnMove): void;
  /** How the hand takes it from the table, `at` from the seat: from above. */
  protected grab(_w: Player, _a: Sitter, at: Vector3): Hand {
    const s = signOf(this.side);
    return { at: at.add(v3(0, 0.022, 0.012)), thumb: v3(-s, 0, -0.15).normalize(), fingers: v3(-s * 0.2, -0.25, -1).normalize(), grip: 0.3 };
  }

  /** How far it is back from where it was used, 0..1. */
  protected get away(): number { return smooth(this.over / AWAY); }
  /** How far it is up from the table, 0..1. */
  protected get up(): number { return smooth((this.t - REACH) / LIFT); }

  goals(w: Player, a: Sitter, thing: Thing, m: DrawnMove, dt: number): void {
    this.lay ??= { at: thing.o.position.clone(), q: thing.o.quaternion.clone(), size: thing.o.scale.x };
    this.t += dt;
    this.step = dt;
    if (m.k >= 1) this.over += dt;
    const use = this.use(w, a, m);
    if (this.up >= 1) {
      a.goal[this.side] = use;
      return;
    }
    const grab = this.grab(w, a, local(w, this.lay.at));
    a.goal[this.side] = this.t < REACH ? { ...grab, rate: 16 } : between(grab, use, this.up);
  }

  follow(w: Player, a: Sitter, thing: Thing, m: DrawnMove, _air: Air): void {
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

/** How the gun lies while it is worked on, seen from the seat: turned to the left by `yaw`, and over to its left by `roll`, so that its right side is up. */
interface Laid { at: Vector3; yaw: number; roll: number }
const UP = new Vector3(0, 1, 0);
export const laid = (w: Player, { at, yaw, roll }: Laid): Lie => ({
  at: world(w, at), q: new Quaternion().setFromAxisAngle(UP, angleOf(w) + yaw).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), roll)),
});

/** The tool goes to the gun once that has come so far, 0..1. */
const NEARS = 0.4;
/** The right hand does something to the gun, which the left one has by its slide. */
export abstract class AtGun extends InHand {
  protected abstract readonly laid: Laid;

  lie(w: Player): Lie { return laid(w, this.laid); }

  /** What the hand does while the gun comes, and at the gun. */
  protected abstract waits(w: Player, a: Sitter, m: DrawnMove): Hand;
  protected abstract works(w: Player, a: Sitter, m: DrawnMove): Hand;

  /** How far the tool is at the gun, 0..1. */
  protected near(m: DrawnMove): number { return m.k >= 1 ? 1 - this.away : smooth((m.hold.k - NEARS) / (1 - NEARS)); }

  protected use(w: Player, a: Sitter, m: DrawnMove): Hand {
    a.still = true;
    a.lean = isFirst(w) ? -0.12 : -0.05;
    const k = this.near(m);
    if (k <= 0) return this.waits(w, a, m);
    const works = this.works(w, a, m);
    return k >= 1 ? works : { ...between(this.waits(w, a, m), works, k), rate: works.rate ?? 60 };
  }
}

/** A place on the gun and a way, seen from the seat. */
export const onGun = (w: Player, { gun: { root } }: DrawnMove, at: Vector3): Vector3 => local(w, at.applyQuaternion(root.quaternion).add(root.position));
export const alongGun = (w: Player, { gun: { root } }: DrawnMove, way: Vector3): Vector3 => seen(w, way.applyQuaternion(root.quaternion)).normalize();
