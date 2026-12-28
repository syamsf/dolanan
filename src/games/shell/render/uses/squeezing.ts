import type { Object3D } from 'three';
import { smooth } from '../../../../core/render/ease.ts';
import { signOf, type Side } from '../../../../core/render/person/bones.ts';
import type { Air } from '../air.ts';
import type { Thing } from '../loose.ts';
import { angleOf, freeSide, local, turned, type Player } from '../seats.ts';
import type { Hand, Sitter } from '../sitter.ts';
import { wrap } from '../things.ts';
import { HUGGED } from '../traps.ts';
import { InHand, REACH, v3, type DrawnMove } from './use.ts';

/** Between the hands, seen from the seat. */
const AT = v3(0.02, 1.06, -0.45);
/** The doll's middle is so high over her foot, and she is so far before the palms, m. */
const MIDDLE = 0.036;
const BEFORE = 0.045;
const WIDE = 0.043;
/** Squeezed as often as she squeaks. */
const TIMES = 3;
const JOINS = 0.15;

/** The rag doll is squeezed between two hands, and set down beside the gun. */
export class Squeezing extends InHand {
  constructor() { super('R', HUGGED.size); }

  private static squeezed(m: DrawnMove): number { return Math.sin(m.k * TIMES * Math.PI) ** 2; }
  private get joined(): number { return smooth((this.t - REACH - JOINS) / 0.25); }

  private hand(S: Side, m: DrawnMove): Hand {
    const [s, q] = [signOf(S), Squeezing.squeezed(m)];
    const off = S === 'L' ? 0.09 * (1 - this.joined) : 0;
    return {
      at: AT.clone().add(v3(s * (WIDE * (1 - 0.42 * q) + 0.012 + off), 0, 0.03)), thumb: v3(-s * 0.25, 1, 0.3).normalize(), fingers: v3(-s * 0.2, 0.3, -1).normalize(),
      grip: 0.2, curl: [0.55 + 0.35 * q, 0.35, 0.5 + 0.3 * q, 0.1], rate: S === 'L' && this.joined < 0.7 ? 15 : 26, elbow: v3(s * 0.75, -0.7, 0.35),
    };
  }

  protected use(w: Player, a: Sitter, m: DrawnMove): Hand {
    if (m.k < 1) return this.hand('R', m);
    const s = freeSide(w);
    return s > 0 ? Squeezing.sets(w, m, s) : a.goal.R;
  }
  /** By the head to her place, with the hand on that side. */
  private static sets(w: Player, m: DrawnMove, s: 1 | -1): Hand {
    return { at: local(w, m.traps.at(w, 'doll').clone()).add(v3(s * 0.035, 0.09, 0.02)), thumb: v3(-s * 0.3, 1, 0).normalize(), fingers: v3(-s * 0.5, -0.1, -0.85).normalize(), grip: 0.3, curl: wrap(0.03).curl, rate: 60 };
  }

  protected hold(w: Player, a: Sitter, o: Object3D, m: DrawnMove): void {
    const [q, r, l] = [Squeezing.squeezed(m), a.palm('R'), a.palm('L')];
    const both = smooth((this.joined - 0.5) * 2);
    const alone = r.at.clone().add(turned(w, v3(-WIDE - 0.012, 0, -0.03)));
    const middle = alone.lerp(r.at.clone().lerp(l.at, 0.5), both);
    o.scale.set(1 - 0.34 * q, 1 + 0.27 * q, 1 + 0.12 * q).multiplyScalar(this.size);
    o.rotation.set(0.12 * q, w > 3 ? angleOf(w) + Math.PI : Math.PI, 0.05 * Math.sin(this.t * 3)); // her face to the player, whoever has her; at the larger table to whoever has her
    o.position.copy(middle).add(v3(0, -MIDDLE * o.scale.y, 0)).add(turned(w, v3(0, 0, -BEFORE)));
  }

  override goals(w: Player, a: Sitter, thing: Thing, m: DrawnMove, dt: number): void {
    super.goals(w, a, thing, m, dt);
    if (this.joined > 0 && m.k < 1) a.goal.L = this.hand('L', m);
    if (m.k >= 1 && freeSide(w) < 0) a.goal.L = Squeezing.sets(w, m, -1);
  }

  override follow(w: Player, a: Sitter, thing: Thing, m: DrawnMove, air: Air): void {
    thing.o.visible = m.k < 1; // from now on she waits: see traps.ts
    if (m.k < 1) super.follow(w, a, thing, m, air);
  }

  leave({ o }: Thing, used: boolean): void { o.visible = !used; }
}
