import type { Object3D } from 'three';
import { clamp } from '../../../../core/render/ease.ts';
import type { Air } from '../air.ts';
import type { Thing } from '../loose.ts';
import { angleOf, turned, type Player } from '../seats.ts';
import { TOP, type Hand, type Sitter } from '../sitter.ts';
import { InHand, v3, type DrawnMove } from './use.ts';

const BIG = 1.15;
/** How high it flies, m: at least, and at most. */
const HIGH = [0.25, 0.75] as const;
/** It comes down beside the gun, on the side of whoever tossed it. */
const DOWN = v3(0.12, TOP, 0.1);

/** The coin lies on the fist, flies up, and comes down on the table. */
export class Tossing extends InHand {
  constructor() { super('R', BIG); }

  protected use(_w: Player, _a: Sitter, m: DrawnMove): Hand {
    return { at: v3(0.13, 1.02 + clamp(m.along, -1.2, 1.2) * 0.07 * (1 - this.away), -0.47), thumb: v3(-0.75, 0.65, 0).normalize(), fingers: v3(0, 0.1, -1).normalize(), grip: 0.75, rate: 30 };
  }

  protected hold(w: Player, a: Sitter, o: Object3D): void {
    o.position.copy(a.palm('R').at).add(turned(w, v3(-0.03, 0.036, -0.054)));
    o.rotation.set(0, angleOf(w), 0);
  }

  override follow(w: Player, a: Sitter, thing: Thing, m: DrawnMove, air: Air): void {
    if (thing.state !== 'held') return;
    super.follow(w, a, thing, m, air);
    if (m.k >= 1) thing.flip(turned(w, DOWN), HIGH[0] + (HIGH[1] - HIGH[0]) * m.force);
  }
}
