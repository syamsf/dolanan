import type { Object3D } from 'three';
import { clamp } from '../../../../core/render/ease.ts';
import type { Air } from '../air.ts';
import type { Thing } from '../loose.ts';
import { angleOf, palmFor, local, turned, world, type Player } from '../seats.ts';
import type { Hand, Sitter } from '../sitter.ts';
import { InHand, v3, type DrawnMove } from './use.ts';

/** Between the hands, seen from the seat; and where what goes in and comes out passes. */
const AT = v3(0, 1.05, -0.47);
export const MOUTH = v3(0, 1.02, -0.5);
/** The hands are so far from its middle, m, and so much further when it is open. */
const WIDE = [0.045, 0.075] as const;
const R = 0.006;
/** The hands have it by its rim, so far over its foot. */
const RIM = 0.066;
/** The left hand gets there after so long, s. */
const JOINS = 0.24;

/** The black bag is pulled open with both hands. What goes in and what comes out is drawn by the scene. */
export class Opening extends InHand {
  constructor() { super('R', 2.1); }

  private hand(w: Player, a: Sitter, S: 'R' | 'L', m: DrawnMove): Hand {
    const s = S === 'R' ? 1 : -1;
    const wide = (WIDE[0] + WIDE[1] * m.k) * (1 - 0.3 * this.away);
    return { at: local(w, palmFor(a, S, world(w, AT.clone().add(v3(s * wide, -0.12 * this.away, 0))), R)), thumb: v3(-s * 0.55, 0.6, 0.35).normalize(), fingers: v3(-s * 0.6, 0.1, -0.8).normalize(), grip: 0.85, rate: 22 };
  }

  protected use(w: Player, a: Sitter, m: DrawnMove): Hand { return this.hand(w, a, 'R', m); }

  protected hold(w: Player, a: Sitter, o: Object3D, m: DrawnMove): void {
    const [r, l] = [a.palm('R'), a.palm('L')];
    const both = clamp((this.t - JOINS) / 0.3, 0, 1);
    const middle = r.at.clone().lerp(l.at, 0.5);
    // Until the other hand has it too it hangs from this one.
    const hangs = r.at.clone().add(turned(w, v3(-0.045, 0, -0.02)));
    const gap = both < 1 ? 0.09 : r.at.distanceTo(l.at);
    o.scale.set(clamp(gap / 0.05, 1.5, 3.3), 2.1 - 0.25 * m.k, 1.9 + 0.9 * m.k);
    o.rotation.set(0, angleOf(w), 0);
    o.position.copy(hangs.lerp(middle, both)).add(v3(0, -RIM * o.scale.y, 0)).addScaledVector(r.out.clone().add(l.out), 0.012 * both);
  }

  override goals(w: Player, a: Sitter, thing: Thing, m: DrawnMove, dt: number): void {
    super.goals(w, a, thing, m, dt);
    if (this.t > JOINS) a.goal.L = this.hand(w, a, 'L', m);
  }

  override follow(w: Player, a: Sitter, thing: Thing, m: DrawnMove, air: Air): void {
    const was = thing.o.scale.clone();
    super.follow(w, a, thing, m, air);
    if (this.up < 1 && this.up > 0) thing.o.scale.lerp(was, 0.5); // it swells, and does not jump
    if (m.k >= 1 && this.over <= this.step * 1.5) air.puff(world(w, MOUTH), 6, 0.05, 0.4, '#8a7fa8');
  }
}
