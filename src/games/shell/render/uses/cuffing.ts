import { Matrix4, Vector3, type Object3D } from 'three';
import { clamp } from '../../../../core/render/ease.ts';
import type { Air } from '../air.ts';
import type { Thing } from '../loose.ts';
import { heldIn, type Who } from '../seats.ts';
import type { Hand, Sitter } from '../sitter.ts';
import { InHand, v3, type DrawnMove } from './use.ts';

const BIG = 1.35;
/** The hand has them by the chain. */
const CHAIN = new Vector3(0, 0.0095, 0.04);
const R = 0.012;

/** How many of the two are shut. */
export const shutBy = (k: number): number => Math.min(2, Math.floor(k * 2 + 0.01));

/** The handcuffs are snapped at the other one: from the first snap on they are no longer in the hand, see cuffs.ts. */
export class Cuffing extends InHand {
  constructor() { super('R', BIG); }

  protected use(_w: Who, _a: Sitter, m: DrawnMove): Hand {
    const y = clamp(m.along, -1.2, 1.2) * (1 - this.away);
    return { at: v3(0.17, 1.04 + y * 0.13, -0.5 - Math.max(0, -y) * 0.09), thumb: v3(-0.35, 0.8, -0.3).normalize(), grip: shutBy(m.k) ? 0.35 : 0.85, rate: 30 };
  }

  /** The rings hang from the chain in the fist. */
  protected hold(_w: Who, a: Sitter, o: Object3D): void {
    const { at, up } = heldIn(a, 'R', R);
    const x = up;
    const z = v3(0, 1, 0).addScaledVector(a.palm('R').fingers, -0.9);
    z.addScaledVector(x, -z.dot(x)).normalize();
    o.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x, z.clone().cross(x), z));
    o.position.copy(at).sub(CHAIN.clone().multiplyScalar(BIG).applyQuaternion(o.quaternion));
  }

  override follow(w: Who, a: Sitter, thing: Thing, m: DrawnMove, air: Air): void {
    super.follow(w, a, thing, m, air);
    thing.o.visible = shutBy(m.k) === 0;
  }

  leave({ o }: Thing, used: boolean): null {
    o.visible = !used; // then they are on somebody's wrists
    return null;
  }
}
