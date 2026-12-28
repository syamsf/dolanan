import type { Object3D, Vector3 } from 'three';
import { clamp } from '../../../../core/render/ease.ts';
import type { Air } from '../air.ts';
import type { Thing } from '../loose.ts';
import { putInHand, towards, world, type Player } from '../seats.ts';
import type { Hand, Sitter } from '../sitter.ts';
import { InHand, rod, v3, type DrawnMove } from './use.ts';

const BIG = 1.15;
const R = 0.0225;
/** The hand has the tin at this y. */
const AT = 0.028;
/** From the tin to the face of the other one, seen from the seat of each. */
const FROM = v3(0.1, 1.2, -0.62);
const FACE = v3(0, 1.25, -0.3);
const UP = v3(0, 1, 0);
/** To a neighbour the arm goes so much of the way; the powder goes all of it. */
const TURNS = 0.55;

/** Chili powder is swung into the other one's face. */
export class Throwing extends InHand {
  private threw = false;

  constructor() { super('R', BIG); }

  override reset(): void {
    super.reset();
    this.threw = false;
  }

  protected use(w: Player, a: Sitter, m: DrawnMove): Hand {
    const back = 1 - this.away;
    const [up, wound] = [clamp(m.along, 0, 1) * back, clamp(-m.along * 3, 0, 1) * back];
    const tip = up * 1.5 - 0.35 * wound;
    const to = (v: Vector3): Vector3 => v.applyAxisAngle(UP, w > 3 && m.to !== null ? towards(w, m.to).turn * TURNS * Math.max(up, 0.4 * back) : 0);
    return rod(w, a, 'R', to(v3(0.13, 1.08 + up * 0.13, -0.42 - up * 0.17)), to(v3(-0.05, Math.cos(tip), -Math.sin(tip))), R, 30, to(v3(-0.55, 0, -0.8)));
  }

  protected hold(_w: Player, a: Sitter, o: Object3D): void { putInHand(a, 'R', o, R, AT * o.scale.y); }

  override follow(w: Player, a: Sitter, thing: Thing, m: DrawnMove, air: Air): void {
    super.follow(w, a, thing, m, air);
    if (m.k < 1 || this.threw) return;
    this.threw = true;
    const from = w > 3 ? thing.o.position.clone() : world(w, FROM);
    const way = world(m.to ?? (w ? 0 : 1), FACE).sub(from).multiplyScalar(2.6);
    air.puff(from, 23, 0.08, 0.6, '#d83a1a', way);
    air.puff(from, 11, 0.06, 0.6, '#ff8a3a', way);
  }
}
