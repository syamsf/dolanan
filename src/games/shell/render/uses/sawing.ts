import { Euler, Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import { clamp, mix, smooth } from '../../../../core/render/ease.ts';
import type { ShellView } from '../../match.ts';
import type { Air } from '../air.ts';
import { GUN, type Gun } from '../gun.ts';
import type { HeldGun, Lie } from '../held.ts';
import { angleOf, heldIn, local, palmFor, seen, turned, world, type Player } from '../seats.ts';
import { TOP, type Sitter } from '../sitter.ts';
import { grasp } from '../things.ts';

const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
/** The gun points away and to the right, so that the strokes go the way the player's hand goes. */
const YAW = -0.62;
/** The saw is drawn so much larger in the hand. */
const BIG = 1.75;
/** The handle in its own space, and how thick it is as drawn. */
const HANDLE = { at: new Vector3(0.06, 0.008, -0.004), r: 0.0135 } as const;
/** A stroke is so long to each side, m, and a finished cut so deep. */
const STROKE = 0.062;
const DEEP = 0.034;
/** The hand takes it from the table and has it at the barrel, s after it began. */
const FETCH = { from: 0.2, to: 0.45 } as const;
/** Dust and sparks after every so many reaches of the hand. */
const DUST = 0.3;

type Move = NonNullable<ShellView['move']>;

/** The barrel is sawn off: one hand holds the gun under it, the other one has the saw. */
export class Sawing {
  private t = 0;
  private due = 0;
  /** Where the saw lay when it was taken. */
  private from: { at: Vector3; q: Quaternion; size: number } | null = null;
  /** The cut in the room, the way of the strokes, and up. */
  private readonly cut = { at: v3(0, 0, 0), way: v3(1, 0, 0), up: v3(0, 1, 0) };

  reset(): void {
    this.t = this.due = 0;
    this.from = null;
  }

  /** Where the gun is while it is sawn. */
  lie(w: Player, m: Move): Lie {
    const shiver = Math.min(1, m.speed / 9) * Math.sin(this.t * 74);
    return {
      at: world(w, v3(-0.2, TOP + 0.215 + shiver * 0.0012 - m.k * 0.004, -0.3)),
      q: new Quaternion().setFromEuler(new Euler(-0.02 + shiver * 0.004, angleOf(w) + YAW, shiver * 0.01, 'YXZ')),
    };
  }

  /** How far the saw is from where it lay to the barrel, 0..1. */
  private get there(): number { return smooth((this.t - FETCH.from) / (FETCH.to - FETCH.from)); }

  /** Where the saw belongs: how it lies over the cut, or on its way there. `along`: how far along its stroke. */
  private place(w: Player, along: number): { at: Vector3; q: Quaternion; size: number } {
    const { at, way, up } = this.cut;
    const [x, z] = [turned(w, way), turned(w, up).negate()];
    const y = z.clone().cross(x);
    const q = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
    const over = world(w, at).addScaledVector(x, along + 0.013 * BIG).addScaledVector(z, -0.0125 * BIG).addScaledVector(y, -HANDLE.at.y * BIG);
    const k = this.there;
    if (!this.from || k >= 1) return { at: over, q, size: BIG };
    const on = this.from.at.clone().lerp(over, k).add(v3(0, Math.sin(k * Math.PI) * 0.06, 0));
    return { at: on, q: this.from.q.clone().slerp(q, k), size: mix(this.from.size, BIG, k) };
  }

  /** Before the figures move. */
  before(w: Player, a: Sitter, m: Move, saw: Object3D | null, gun: Gun, hold: HeldGun, dt: number): void {
    this.t += dt;
    if (saw && !this.from) this.from = { at: saw.position.clone(), q: saw.quaternion.clone(), size: saw.scale.x };
    gun.cut = m.k;
    const hand = clamp(-m.along, -1.2, 1.2); // forward is away from the handle
    const out = v3(Math.cos(YAW), 0, -Math.sin(YAW));
    const rock = hand * 0.05;
    this.cut.up.set(0, 1, 0).addScaledVector(out, -rock).normalize();
    this.cut.way.copy(out).addScaledVector(v3(0, 1, 0), rock).normalize();
    // The hands wait where the gun will be: stretched out for it, the player would look into their own sleeves.
    const [lie, come] = [this.lie(w, m), smooth(hold.k * 2 - 1)];
    const onGun = (at: Vector3): Vector3 => at.clone().applyQuaternion(lie.q).add(lie.at).lerp(at.applyQuaternion(gun.root.quaternion).add(gun.root.position), come);
    this.cut.at.copy(local(w, onGun(v3(0, 0.022, GUN.cut)))).add(v3(0, 0.017 - DEEP * m.k, 0));

    const to = this.place(w, hand * STROKE);
    const handle = HANDLE.at.clone().multiplyScalar(to.size).applyQuaternion(to.q).add(to.at);
    a.goal.R = {
      at: local(w, palmFor(a, 'R', handle, HANDLE.r)), thumb: seen(w, v3(0, 0, -1).applyQuaternion(to.q)), fingers: seen(w, v3(-1, 0, 0).applyQuaternion(to.q)),
      grip: this.t < FETCH.from ? 0.1 : grasp(HANDLE.r).grip, rate: this.there < 1 ? 26 : 60,
    };
    a.goal.L = { at: local(w, palmFor(a, 'L', onGun(v3(0, 0.005, GUN.slide(0))), 0.04)), thumb: seen(w, v3(0, 0, -1).applyQuaternion(lie.q)), grip: 0.06, rate: hold.k === 1 ? Infinity : 13 };
    a.under = true;
    a.lean = 0.08;
  }

  /** After the figures have moved: the hand says how far along the saw is, and the blade stays in its cut. */
  after(w: Player, a: Sitter, saw: Object3D): void {
    const rod = heldIn(a, 'R', HANDLE.r).at;
    const x = turned(w, this.cut.way);
    const along = rod.clone().sub(world(w, this.cut.at)).dot(x) - (HANDLE.at.x + 0.013) * BIG;
    const { at, q, size } = this.place(w, along);
    const k = this.there;
    saw.scale.setScalar(size);
    saw.quaternion.copy(q);
    saw.position.copy(at);
    if (this.t < FETCH.from || k >= 1) return;
    // On the way it is where the hand is.
    const slip = rod.sub(HANDLE.at.clone().multiplyScalar(size).applyQuaternion(q).add(at));
    saw.position.addScaledVector(slip, Math.min(1, (this.t - FETCH.from) / 0.05) * (1 - smooth((k - 0.7) / 0.3)));
  }

  /** How fast it goes is to be seen. Returns whether something flew just now. */
  dust(w: Player, m: Move, air: Air, dt: number): boolean {
    if (m.k >= 1) return false;
    this.due += Math.min(m.speed, 9) * dt;
    if (this.due <= DUST) return false;
    this.due = 0;
    air.sparks(world(w, this.cut.at), 3, 0.5, '#ffcf80', 0.3);
    return true;
  }
}
