import type { Mesh, Object3D } from 'three';
import { clamp, mix } from '../../../../core/render/ease.ts';
import type { Thing } from '../loose.ts';
import { putInHand, type Who } from '../seats.ts';
import type { Hand, Sitter } from '../sitter.ts';
import { InHand, rod, v3, type DrawnMove } from './use.ts';

const BIG = 1.08;
/** The hand has it at this height of its own, where it is so thick. */
const AT = 0.058 * BIG;
const R = 0.031;
/** How high the tea stands in a full glass, m, and how much of that is left when it is empty: the ice. */
const FULL = 0.08;
const LEFT = 0.12;

/** How much is in the glass, 1 full to 0. */
export function fill(o: Object3D, k: number): void {
  const [tea, ice] = o.children as [Mesh, Mesh];
  const high = LEFT + (1 - LEFT) * k;
  tea.scale.y = high;
  tea.position.y = 0.005 + 0.0375 * high;
  ice.position.y = FULL * (high - 1);
}

/** The rim comes to the mouth, and tips there. */
export class Drinking extends InHand {
  constructor() { super('R', BIG); }

  protected use(w: Who, a: Sitter, m: DrawnMove): Hand {
    const back = 1 - this.away;
    const up = clamp(m.along, 0, 1);
    const near = Math.min(1, up * 1.3) * back;
    const tip = Math.max(up * 0.3, m.k * 1.15) * back;
    const axis = v3(0, Math.cos(tip), Math.sin(tip));
    const mouth = w ? v3(0, 1.15, -0.285) : v3(0.02, 1.29, -0.24);
    const at = mouth.addScaledVector(axis, -0.04).sub(v3(0, -Math.sin(tip), Math.cos(tip)).multiplyScalar(0.034));
    a.lean = mix(0, -0.15, m.k * back);
    return rod(w, a, 'R', v3(0.17, 1, -0.45).lerp(at, near), axis, R, 24, v3(-0.75, 0, -0.65));
  }

  protected override grab(w: Who, a: Sitter, at: ReturnType<typeof v3>): Hand { return rod(w, a, 'R', at.add(v3(0, AT, 0)), v3(0, 1, 0), R, 24, v3(-0.75, 0, -0.65)); }

  protected hold(_w: Who, a: Sitter, o: Object3D, m: DrawnMove): void {
    putInHand(a, 'R', o, R, AT);
    fill(o, 1 - m.k);
  }

  leave({ o }: Thing, used: boolean): null {
    if (!used) fill(o, 1);
    return null;
  }
}
