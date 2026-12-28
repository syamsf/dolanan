import { Matrix4, Vector3, type Object3D } from 'three';
import { clamp } from '../../../../core/render/ease.ts';
import { heldIn, local, type Player } from '../seats.ts';
import type { Hand, Sitter } from '../sitter.ts';
import { InHand, rod, v3, type DrawnMove } from './use.ts';

/** The handle in its own space, how far that is from the glass, and how thick it is as drawn. */
const BIG = 1.35;
const HANDLE = new Vector3(0, 0.0101, 0.045);
const FAR = (0.045 + 0.026) * BIG;
const R = 0.0125;
const UP = v3(-0.45, 1, 0).normalize();

/** The magnifier is brought before the chamber. */
export class Looking extends InHand {
  constructor() { super('R', BIG); }

  protected use(w: Player, a: Sitter, m: DrawnMove): Hand {
    const near = clamp(m.along, 0, 1) * (1 - this.away);
    const glass = v3(0.12, 1.08, -0.42).lerp(local(w, m.port).add(v3(0, 0.1, 0.13)), near);
    a.lean = 0.24 * near;
    a.look = local(w, m.port);
    return rod(w, a, 'R', glass.addScaledVector(UP, -FAR), UP, R, 24, v3(-0.35, 0, -1));
  }

  /** Its glass is turned to the eyes, the handle runs through the hand. */
  protected hold(_w: Player, a: Sitter, o: Object3D): void {
    const { at, up } = heldIn(a, 'R', R);
    const y = a.palm('R').fingers.negate();
    const z = up.clone().negate();
    o.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(y.clone().cross(z), y, z));
    o.position.copy(at).sub(HANDLE.clone().multiplyScalar(BIG).applyQuaternion(o.quaternion));
  }
}
