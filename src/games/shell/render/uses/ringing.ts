import type { Object3D } from 'three';
import { clamp } from '../../../../core/render/ease.ts';
import { BELL } from '../items.ts';
import { putInHand, type Player } from '../seats.ts';
import type { Hand, Sitter } from '../sitter.ts';
import { upright } from './mouth.ts';
import { InHand, rod, v3, type DrawnMove } from './use.ts';

const BIG = 1.35;
const AT = BELL.grip * BIG;
const R = BELL.r * BIG;

/** The bell: taken by its handle, held up and swung from side to side, its mouth down. */
export class Ringing extends InHand {
  constructor() { super('R', BIG); }

  protected use(w: Player, a: Sitter, m: DrawnMove): Hand {
    const back = 1 - this.away;
    const x = clamp(m.along, -1.2, 1.2) * back;
    return rod(w, a, 'R', v3(0.14 + x * 0.075, 1.12 - Math.abs(x) * 0.012, -0.44), v3(-x * 0.62, 1, 0.1), R, 30, v3(-0.75, 0, -0.65));
  }
  protected override grab(w: Player, a: Sitter, at: ReturnType<typeof v3>): Hand { return upright(w, a, at.add(v3(0, AT, 0)), R); }
  protected hold(_w: Player, a: Sitter, o: Object3D): void { putInHand(a, 'R', o, R, AT); }
}
