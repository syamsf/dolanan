import type { CameraPose } from '../../../core/game.ts';
import { ease, mix } from '../../../core/render/figure/pose.ts';
import { v3, type Vec3 } from '../../../core/vec.ts';
import type { SwordView } from '../match.ts';
import { DECK } from '../rules.ts';

/** Over the right shoulder of whoever plays, from the middle between the two, m. */
const DUEL = { x: 2, y: 2.75, back: 3.7, look: { x: 0.2, y: 1.05, ahead: 0.55 }, fov: 46 } as const;
/** From the side: a fall into the water. */
const SIDE = { x: 9.4, y: 2.3, fov: 44, look: 0.75, out: 0.1 } as const;
/** Nobody plays: slowly to and fro beside the deck. */
const WATCH = { x: 5.4, y: 2.1, swing: 3.2, rate: 0.22, fov: 42 } as const;
/** In front of the winner, who is beside the results. */
const WINNER = { front: 4.6, aside: 1.5, y: 1.5, fov: 40 } as const;
const RATE = { duel: 9, turn: 4.5 } as const;

const near = (a: Vec3, b: Vec3, k: number): Vec3 => v3(mix(a.x, b.x, k), mix(a.y, b.y, k), mix(a.z, b.z, k));

/** `mid`: the middle between the two as they are drawn; `z`: where each of them is. */
export interface Drawn { mid: number; z: readonly [number, number] }

export class DuelCamera {
  private pose: CameraPose | null = null;
  private time = 0;

  cut(): void {
    this.pose = null;
  }

  update(v: SwordView, side: 0 | 1 | null, at: Drawn, dt: number): CameraPose {
    this.time += dt;
    const to = this.target(v, side, at);
    const k = this.pose ? ease(v.phase === 'fight' ? RATE.duel : RATE.turn, dt) : 1;
    const from = this.pose ?? to;
    return this.pose = { pos: near(from.pos, to.pos, k), look: near(from.look, to.look, k), fov: mix(from.fov, to.fov, k) };
  }

  private target(v: SwordView, side: 0 | 1 | null, { mid, z }: Drawn): CameraPose {
    const down = v.fighters.findIndex((f) => f.fallen);
    if (v.phase === 'over' && down >= 0) {
      const up = 1 - down;
      const s = up === 0 ? -1 : 1; // they look this way along z
      return { pos: v3(-s * 0.4, WINNER.y, z[up]! + s * WINNER.front), look: v3(s * WINNER.aside, 1.15, z[up]!), fov: WINNER.fov };
    }
    const s = side === 1 ? -1 : 1;
    if (v.phase === 'fall' && down >= 0) {
      const out = down === 0 ? 1 : -1;
      return { pos: v3(s * SIDE.x, SIDE.y, out * (DECK.reach[0] - 0.6)), look: v3(0, SIDE.look, out * (DECK.reach[0] + SIDE.out)), fov: SIDE.fov };
    }
    if (side === null) {
      return { pos: v3(WATCH.x, WATCH.y, mid + WATCH.swing * Math.sin(this.time * WATCH.rate)), look: v3(0, 0.95, mid), fov: WATCH.fov };
    }
    return {
      pos: v3(s * DUEL.x, DUEL.y, mid + s * DUEL.back),
      look: v3(s * DUEL.look.x, DUEL.look.y, mid - s * DUEL.look.ahead), fov: DUEL.fov,
    };
  }
}
