import { Group, Matrix4, Vector3, type Object3D } from 'three';
import { clamp, smooth } from '../../../../core/render/ease.ts';
import type { Air } from '../air.ts';
import type { Thing } from '../loose.ts';
import { local, putInHand, type Player } from '../seats.ts';
import type { Hand, Sitter } from '../sitter.ts';
import { flame, glow, match, MATCH } from '../things.ts';
import { InHand, rod, v3, type DrawnMove, type Drop } from './use.ts';

const BIG = 1.25;
/** On the box, in its own space: the middle of the strip, and the end where the matches are. */
const STRIP = new Vector3(-0.0115, 0.0285, 0.0145);
const OPEN = new Vector3(0.05, 0.022, 0);
/** The hand has the match so far from its head, m. */
const HELD = 0.118;
/** It is taken out of the box, s after the box was picked. */
const TAKEN = 0.42;
/** Once lit it is over the lamp after so long, s. */
const CARRY = 0.35;
const TILT = { strike: v3(-0.86, -0.32, -0.4), over: v3(-0.5, 0.35, -0.8), low: v3(-0.5, -0.5, -0.7) };

/** The box in the left hand, a long match in the right one: struck along the box, and its flame brought down to the wick. */
export class Striking extends InHand {
  readonly props = new Group();
  readonly drops: Drop[] = [];
  private readonly match = match();
  private readonly fire = new Group().add(flame(), glow('#ff8a2a', 0.16, 0.5));
  /** For how long it burns, s; null when it does not. */
  private lit: number | null = null;
  private box: Object3D | null = null;

  constructor() {
    super('L', BIG);
    this.props.add(this.match, this.fire);
    this.fire.name = 'fire';
    this.reset();
  }

  override reset(): void {
    super.reset();
    this.lit = this.box = null;
    this.match.visible = this.fire.visible = false;
  }

  protected use(): Hand { return { at: v3(-0.1, 0.988, -0.44), thumb: v3(-1, 0, 0.12).normalize(), fingers: v3(0, 0.05, -1).normalize(), grip: 0.22, rate: 20 }; }

  /** It lies on the palm, its strip up, its matches to the right. */
  protected hold(_w: Player, a: Sitter, o: Object3D): void {
    const p = a.palm('L');
    const [x, y] = [p.up.negate(), p.out];
    o.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x, y, x.clone().cross(y)));
    o.position.copy(p.at).addScaledVector(p.fingers, 0.044).addScaledVector(p.out, 0.002);
  }

  override goals(w: Player, a: Sitter, thing: Thing, m: DrawnMove, dt: number): void {
    super.goals(w, a, thing, m, dt);
    this.box = thing.o;
    if (m.part === 'flame') this.lit = (this.lit ?? 0) + dt;
    else this.lit = null;
    const on = (at: Vector3): Vector3 => local(w, thing.o.localToWorld(at));
    const { tip, way } = this.t < TAKEN ? { tip: on(OPEN.clone()), way: TILT.strike } : this.where(w, m, on);
    const axis = way.clone().normalize();
    a.goal.R = rod(w, a, 'R', tip.addScaledVector(axis, -HELD), axis, MATCH.r, this.t < TAKEN ? 18 : this.lit === null ? 34 : 20);
  }

  /** Where its head is, and which way it points. */
  private where(w: Player, m: DrawnMove, on: (at: Vector3) => Vector3): { tip: Vector3; way: Vector3 } {
    const x = this.lit === null ? clamp(m.along, -1.2, 1.2) : 0.7;
    const strike = on(v3(STRIP.x + x * 0.05, STRIP.y, STRIP.z)).add(v3(0, Math.max(0, Math.abs(x) - 0.6) * 0.06, 0));
    if (this.lit === null) return { tip: strike, way: TILT.strike };
    const go = smooth(this.lit / CARRY);
    const low = go < 1 ? 0 : smooth(-m.along / 0.6) * (1 - this.away);
    const wick = local(w, m.wick);
    const over = wick.clone().add(v3(-0.02, 0.15, 0.06));
    return { tip: strike.lerp(over, go).lerp(wick, low), way: TILT.strike.clone().lerp(TILT.over, go).lerp(TILT.low, low) };
  }

  override follow(w: Player, a: Sitter, thing: Thing, m: DrawnMove, air: Air): void {
    super.follow(w, a, thing, m, air);
    this.match.visible = this.t >= TAKEN;
    putInHand(a, 'R', this.match, MATCH.r, MATCH.half - HELD);
    const tip = this.match.localToWorld(v3(0, MATCH.half, 0));
    const burns = m.part === 'flame' && this.away < 0.6;
    if (burns !== this.fire.visible && this.match.visible) {
      if (burns) air.sparks(tip, 9, 0.6, '#ffcf80');
      else air.puff(tip, 3, 0.03, 0.3);
    }
    this.fire.visible = burns;
    this.fire.position.copy(tip).add(v3(0, -0.006, 0));
    this.fire.scale.setScalar(0.72 + 0.05 * Math.sin(this.t * 31) + 0.04 * Math.sin(this.t * 53) + Math.min(0.4, m.speed * 0.05));
    this.fire.rotation.z = clamp(m.speed * 0.06, 0, 0.5);
  }

  /** The match falls on the table. */
  leave(): void {
    if (!this.match.visible) return;
    const o = match();
    o.position.copy(this.match.position);
    o.quaternion.copy(this.match.quaternion);
    this.drops.push({ o, r: MATCH.r, half: MATCH.half, v: v3(0, 0, 0), spin: 2 });
  }
}
