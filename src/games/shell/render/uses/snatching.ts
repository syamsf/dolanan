import type { Object3D, Vector3 } from 'three';
import { clamp, mix, smooth } from '../../../../core/render/ease.ts';
import type { Air } from '../air.ts';
import type { Thing } from '../loose.ts';
import { local, type Player } from '../seats.ts';
import type { Hand, Sitter } from '../sitter.ts';
import { InHand, REACH, v3, type DrawnMove } from './use.ts';

const BIG = 1.3;
/** It is on the hand after so long, s. */
const ON = REACH + 0.16;
/** The movement takes hold when the hand is so far out; over there it is by then. */
const THERE = 0.55;
/** From its place into the glove, s. */
const STICKS = 0.12;
const HERE = v3(0.12, 1, -0.42);

/** The sticky glove goes on, the arm goes across the table, and what it touches comes back with it. */
export class Snatching extends InHand {
  private taken: Thing | null = null;
  /** Where the taken thing lay, and for how long it has stuck to the glove, s. */
  private from: { thing: Thing; at: Vector3 } | null = null;
  private stuck: number | null = null;
  private dt = 0;
  private a: Sitter | null = null;

  constructor() { super('R', BIG); }

  override reset(): void {
    super.reset();
    this.taken = this.from = this.stuck = null;
    if (this.a) this.a.gloved = false;
  }

  protected use(w: Player, a: Sitter, m: DrawnMove): Hand {
    const there = local(w, this.from!.at).add(v3(0, 0.055, 0.02));
    const k = smooth(clamp(m.along / THERE, 0, 1)) * (1 - this.away);
    const at = HERE.clone().lerp(there, k);
    at.y += Math.sin(k * Math.PI) * 0.1; // over the gun
    a.across = k;
    a.still = w === 0; // no further than the camera goes along
    a.lean = w === 0 ? 0.1 * k : 0;
    a.look = k > 0.1 ? there : null;
    return { at, thumb: v3(-1, 0.1, -0.15).normalize(), fingers: v3(-0.05, mix(0.05, -0.35, k), -1).normalize(), grip: this.stuck === null ? 0.12 : 0.42, rate: 30 };
  }

  protected hold(w: Player, a: Sitter, o: Object3D): void {
    const p = a.palm('R');
    o.position.copy(p.at).addScaledVector(p.out, 0.01);
    o.rotation.set(0, w ? Math.PI : 0, 0);
  }

  override goals(w: Player, a: Sitter, thing: Thing, m: DrawnMove, dt: number): void {
    this.a = a;
    this.dt = dt;
    this.taken = m.taken;
    if (m.taken) this.from ??= { thing: m.taken, at: m.taken.home.clone() };
    this.from ??= { thing, at: thing.home.clone() };
    super.goals(w, a, thing, m, dt);
  }

  override follow(w: Player, a: Sitter, thing: Thing, m: DrawnMove, air: Air): void {
    super.follow(w, a, thing, m, air);
    a.gloved = this.t >= ON;
    thing.o.visible = !a.gloved;
    const { taken } = this;
    if (!taken || !this.from || m.k < 0.5) return;
    if (this.stuck === null) {
      this.stuck = 0;
      this.from.at = taken.o.position.clone();
      taken.state = 'held';
    }
    this.stuck += this.dt;
    const p = a.palm('R');
    // Upright as it stood, under the fingers.
    const at = p.at.clone().addScaledVector(p.fingers, 0.03).addScaledVector(p.out, 0.02).add(v3(0, -0.045, 0));
    taken.o.position.lerpVectors(this.from.at, at, smooth(this.stuck / STICKS));
  }

  leave({ o }: Thing, used: boolean): void {
    if (this.a) {
      this.a.gloved = false;
      if (used) o.position.copy(this.a.palm('R').at);
    }
    o.visible = true;
    if (!used && this.stuck !== null) this.taken?.letGo();
  }
}
