import { Euler, Quaternion, Vector3, type Object3D } from 'three';
import { clamp, mix, smooth } from '../../../../core/render/ease.ts';
import type { Air } from '../air.ts';
import type { Thing } from '../loose.ts';
import type { Who } from '../seats.ts';
import { TOP, type Hand, type Sitter } from '../sitter.ts';
import { basis, InHand, v3, type DrawnMove } from './use.ts';

const BIG = 1.12;
/** On the table it is so large, to be read from the seat. */
const LARGE = 1.5;
/** The hand opens in so long, and the die leaves it then; it rolls for so long, s. */
const OPENS = 0.16;
const LEAVES = 0.15;
const ROLLS = 1.15;
/** It comes down beside the gun, before whoever threw it: in the room. */
const DOWN = [new Vector3(-0.13, TOP, 0.2), new Vector3(0.13, TOP, -0.14)] as const;
/** So far through it touches the table, once and again; and so high it hops in between, m. */
const HITS = [0.42, 0.68, 0.85] as const;
const HOPS = [0.07, 0.025] as const;
/** So far it turns, rad. */
const TURNS = 13;
/** By its number the side that has to be up. */
const UP: readonly Vector3[] = [v3(0, 1, 0), v3(1, 0, 0), v3(0, 0, 1), v3(0, 0, -1), v3(-1, 0, 0), v3(0, -1, 0)];
const hop = (k: number, from: number, to: number, high: number): number => (k > from && k < to ? Math.sin(((k - from) / (to - from)) * Math.PI) * high : 0);

/** The die is shaken in the fist and rolls out of it; the number the match has told is up. */
export class Rolling extends InHand {
  private from: Vector3 | null = null;
  private was = 0;

  constructor() { super('R', BIG); }

  override reset(): void {
    super.reset();
    this.from = null;
    this.was = 0;
  }

  protected use(_w: Who, a: Sitter, m: DrawnMove): Hand {
    if (this.over > 0.5) return { ...a.goal.R, rate: 8 };
    const open = smooth(this.over / OPENS);
    const along = clamp(m.along, -1.2, 1.2);
    const wild = Math.min(1, m.speed / 3) * (1 - open);
    const [j, i] = [Math.sin(this.t * 31) * wild, Math.cos(this.t * 27) * wild];
    return {
      at: v3(0.13 + i * 0.008, 1.05 + along * 0.05 + j * 0.02, -0.41).lerp(v3(0.03, 0.98, -0.7), open), thumb: v3(-0.35 + j * 0.25, 1, 0.1 + i * 0.2).normalize().lerp(v3(-1, 0.25, 0), open).normalize(),
      fingers: v3(-0.4, 0.05 + i * 0.2, -1).normalize().lerp(v3(0, 0.05, -1), open).normalize(), grip: 0.6, curl: open > 0.45 ? [0, 0, -0.1, 0] : [1.35, 1, 0.95, 0.45], rate: 32,
    };
  }

  /** Its foot is its origin; in the fist it is held by its middle. */
  protected hold(_w: Who, a: Sitter, o: Object3D): void {
    const p = a.palm('R');
    const j = Math.sin(this.t * 31) * 0.4;
    o.quaternion.copy(basis(p.out, p.up, p.out.clone().cross(p.up))).multiply(new Quaternion().setFromAxisAngle(v3(1, 1, 0).normalize(), j * 0.7));
    o.position.copy(p.at).addScaledVector(p.out, 0.019).addScaledVector(p.fingers, 0.004).addScaledVector(p.up, 0.006 * j - 0.006);
  }

  override follow(w: Who, a: Sitter, thing: Thing, m: DrawnMove, air: Air): void {
    const { o } = thing;
    const box = o.children[0]!;
    if (this.over < LEAVES || m.n === null) {
      super.follow(w, a, thing, m, air);
      return;
    }
    this.from ??= o.position.clone();
    const k = Math.min(1, (this.over - LEAVES) / ROLLS);
    const far = 1 - (1 - k) ** 2;
    const down = DOWN[w];
    o.quaternion.identity();
    o.position.lerpVectors(this.from, down, far);
    o.position.y = (k < HITS[0] ? mix(this.from.y, TOP, (k / HITS[0]) ** 2) : TOP) + hop(k, 0, HITS[0], 0.1 + 0.1 * m.force) + hop(k, HITS[0], HITS[1], HOPS[0]) + hop(k, HITS[1], HITS[2], HOPS[1]);
    o.scale.setScalar(mix(BIG, LARGE, smooth(k / 0.2)));
    const left = (1 - far) * TURNS;
    const end = new Quaternion().setFromAxisAngle(v3(0, 1, 0), 0.5).multiply(new Quaternion().setFromUnitVectors(UP[m.n - 1]!, v3(0, 1, 0)));
    box.quaternion.setFromEuler(new Euler(left, 0, left * 0.7)).multiply(end);
    for (const at of HITS) if (this.was < at && k >= at) thing.struck = 2.6 - at * 2;
    this.was = k;
  }

  leave({ o }: Thing, used: boolean): void { if (!used) o.children[0]!.quaternion.identity(); }
}
