import type { Mesh, Object3D } from 'three';
import { clamp } from '../../../../core/render/ease.ts';
import type { Thing } from '../loose.ts';
import { putInHand, type Player } from '../seats.ts';
import type { Hand, Sitter } from '../sitter.ts';
import { toMouth, upright } from './mouth.ts';
import { InHand, v3, type DrawnMove } from './use.ts';

const BIG = 1.08;
/** The hand has it at this height of its own. */
const AT = 0.058 * BIG;
const GLASS = { r: 0.031, rim: 0.04, wide: 0.034 } as const;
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

  protected use(w: Player, a: Sitter, m: DrawnMove): Hand {
    const back = 1 - this.away;
    const up = clamp(m.along, 0, 1);
    a.lean = -0.15 * m.k * back;
    return toMouth(w, a, GLASS, Math.min(1, up * 1.3) * back, Math.max(up * 0.3, m.k * 1.15) * back);
  }

  protected override grab(w: Player, a: Sitter, at: ReturnType<typeof v3>): Hand { return upright(w, a, at.add(v3(0, AT, 0)), GLASS.r); }

  protected hold(_w: Player, a: Sitter, o: Object3D, m: DrawnMove): void {
    putInHand(a, 'R', o, GLASS.r, AT);
    fill(o, 1 - m.k);
  }

  leave({ o }: Thing, used: boolean): void { if (!used) fill(o, 1); }
}
