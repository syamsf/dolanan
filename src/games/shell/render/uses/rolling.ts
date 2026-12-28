import { Quaternion, Vector3, type Object3D } from 'three';
import { clamp, mix, smooth } from '../../../../core/render/ease.ts';
import type { Air } from '../air.ts';
import type { Thing } from '../loose.ts';
import { world, type Player } from '../seats.ts';
import { TOP, type Hand, type Sitter } from '../sitter.ts';
import { basis, InHand, v3, type DrawnMove } from './use.ts';

/** So large it is in the fist, which hides it, and on the table, to be read from the seat. */
const SMALL = 1.05;
const BIG = 1.4;
/** Half as wide as it is on the table, m. */
const HALF = 0.016 * BIG;
/** The arm swings to the left in so long, and the die leaves the hand then; it rolls for so long, s. */
const SWINGS = 0.2;
const LEAVES = 0.15;
const ROLLS = 1.15;
/** Where it comes to rest, seen from the seat of whoever threw it: to the left, in a gap between the player's things; and that of Dalang almost under the gun, or the player could not read it. */
const DOWN = (w: Player): Vector3 => (w > 3 ? v3(-0.09, TOP, -0.325) : w === 1 ? v3(-0.2, TOP, -0.85) : v3(-0.105, TOP, -0.785));
/** The larger table has room for it only before the one who threw it, between their hands: the arm swings along the edge. */
const ALONG = v3(0.17, 0.86, -0.35);
/** It touches the table at these moments, 0..1 of its roll, and hops so high in between, m. From the last one on it only tumbles. */
const HITS = [0.17, 0.36, 0.48] as const;
const HOPS = [0.05, 0.016] as const;
/** How askew it lies at last, and how much it turns about itself on the way, rad. */
const ASKEW = 0.35;
const SPINS = 1.6;
/** In a fist that is shaken it knocks so often, s, and so hard, m/s. */
const RATTLE = { every: 0.085, hard: 0.9 } as const;
const [UP, RIGHT] = [v3(0, 1, 0), v3(1, 0, 0)];
/** By its number the side that has to be up. */
const SIDE: readonly Vector3[] = [v3(0, 1, 0), v3(1, 0, 0), v3(0, 0, 1), v3(0, 0, -1), v3(-1, 0, 0), v3(0, -1, 0)];
const about = (axis: Vector3, angle: number): Quaternion => new Quaternion().setFromAxisAngle(axis, angle);
/** How high it is after a throw from `high` over the table, `u` of its roll. */
function hop(u: number, high: number): number {
  if (u < HITS[0]) return high * (1 - (u / HITS[0]) ** 2);
  const i = HITS.findIndex((at) => u < at);
  if (i < 1) return 0;
  const k = (u - HITS[i - 1]!) / (HITS[i]! - HITS[i - 1]!);
  return HOPS[i - 1]! * 4 * k * (1 - k);
}

/** The die is shaken in the fist, thrown across the table, and tumbles over its edges until it lies; the number the match has told is up. */
export class Rolling extends InHand {
  private from: Vector3 | null = null;
  private was = 0;
  private due = 0;

  constructor() { super('R', SMALL); }

  override reset(): void {
    super.reset();
    this.from = null;
    this.was = this.due = 0;
  }

  /** How much the fist is shaken, 0..1. */
  private static wild(m: DrawnMove): number { return m.k >= 1 ? 0 : clamp((m.speed - 0.6) / 3, 0, 1); }

  protected use(w: Player, a: Sitter, m: DrawnMove): Hand {
    if (this.over > SWINGS + 0.25) return { ...a.goal.R, rate: 8 };
    const swing = smooth(this.over / SWINGS);
    const along = m.k >= 1 ? 0 : clamp(m.along, -1, 1);
    const j = Math.sin(this.t * 31) * Rolling.wild(m);
    // From the right to the left, low over the table; the hand opens on the way.
    return {
      at: v3(0.24, 1.02 + along * 0.07 + j * 0.012, -0.44).lerp(w > 3 ? ALONG : v3(0.1, 0.87, -0.7), swing), thumb: v3(-0.35 + j * 0.15, 1, 0.1).normalize().lerp(v3(-0.1, 1, -0.25), swing).normalize(),
      fingers: v3(-0.4, 0.05, -1).normalize().lerp(v3(-0.85, -0.1, -0.5), swing).normalize(), grip: 0.6, curl: swing > 0.55 ? [0.1, 0.1, -0.1, 0] : [1.3, 1, 0.8, 0.4], rate: 34,
    };
  }

  /** It lies in the hollow of the hand, and only a hand that is shaken shakes it. */
  protected hold(_w: Player, a: Sitter, o: Object3D, m: DrawnMove): void {
    const p = a.palm('R');
    const wild = Rolling.wild(m);
    const j = Math.sin(this.t * 47) * wild;
    o.quaternion.copy(basis(p.out, p.up, p.out.clone().cross(p.up))).multiply(about(v3(1, 1, 0).normalize(), j * 0.35));
    o.position.copy(p.at).addScaledVector(p.out, 0.018 + 0.003 * j).addScaledVector(p.fingers, 0.004).addScaledVector(p.up, 0.004 * Math.cos(this.t * 39) * wild).sub(v3(0, 0.016 * o.scale.y, 0).applyQuaternion(o.quaternion));
  }

  override follow(w: Player, a: Sitter, thing: Thing, m: DrawnMove, air: Air): void {
    if (this.over < LEAVES || m.n === null) {
      super.follow(w, a, thing, m, air);
      if (this.up >= 1 && Rolling.wild(m) > 0.4 && (this.due += this.step) > RATTLE.every) {
        this.due = 0;
        thing.struck = RATTLE.hard;
      }
      return;
    }
    this.roll(w, thing, m.n, Math.min(1, (this.over - LEAVES) / ROLLS));
  }

  /** Along one straight line from the hand to its place, slower and slower. It turns as far as it goes, so it tumbles and does not slip. */
  private roll(w: Player, thing: Thing, n: number, u: number): void {
    const { o } = thing;
    const from = this.from ??= o.localToWorld(v3(0, 0.016, 0));
    const end = world(w, DOWN(w));
    const way = end.clone().sub(from).setY(0);
    const far = way.length();
    way.divideScalar(far);
    const left = (1 - u) ** 2.6;
    // So many quarter turns are still to come. The slower it is, the longer it lies on a side before it tips over the next edge.
    const quarters = Math.round(far / (2 * HALF)) * left;
    const tips = Math.floor(quarters) + mix(quarters % 1, smooth(quarters % 1), u);
    const angle = (tips * Math.PI) / 2;
    // It tumbles about its own x, which lies across the way; from there it is turned to that way, and a little further.
    const yaw = Math.atan2(way.x, way.z) + ASKEW + SPINS * left * (1 - u);
    const up = new Quaternion().setFromUnitVectors(SIDE[n - 1]!, UP);
    o.quaternion.identity();
    const size = mix(SMALL, BIG, smooth(u / HITS[0]));
    o.scale.setScalar(size);
    o.children[0]!.quaternion.copy(about(UP, yaw)).multiply(about(RIGHT, -angle)).multiply(up);
    // On an edge its middle is higher than on a side.
    const stands = HALF * (Math.abs(Math.cos(angle)) + Math.abs(Math.sin(angle)));
    const middle = end.clone().addScaledVector(way, -far * left).setY(TOP + stands + hop(u, Math.max(0, from.y - TOP - stands)));
    o.position.copy(middle).sub(v3(0, 0.016 * size, 0));
    HITS.forEach((at, i) => { if (this.was < at && u >= at) thing.struck = [2.4, 1.5, 0.9][i]!; });
    this.was = u;
  }

  leave({ o }: Thing, used: boolean): void { if (!used) o.children[0]!.quaternion.identity(); }
}
