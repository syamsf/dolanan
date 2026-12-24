import type { CameraPose } from '../../../core/game.ts';
import { ease, mix, smooth } from '../../../core/render/figure/pose.ts';
import { v3, type Vec3 } from '../../../core/vec.ts';
import { LANE } from '../lane.ts';
import type { BowlingView } from '../match.ts';

/** The usual place, behind the bowler. */
const BEHIND: CameraPose = { pos: v3(0.62, 2.3, 8.2), look: v3(0.05, 0.55, -7), fov: 29 };
const PINS: CameraPose = { pos: v3(0.2, 1.75, -LANE.head + 3.2), look: v3(0, 0.02, -LANE.head - 0.3), fov: 36 };
/** It goes after the ball this long after it is thrown, and stays this far behind it, m. */
const CHASE = { after: 0.12, back: 3.7, ahead: 3, high: 1.75, /** passes the bowler this far to the right of the aim */ beside: 1.1 } as const;
/** After a strike or a spare it cuts to the bowler, this far into the show, as if the show were a player's. */
export const CLOSE_UP = 0.9;
/** How fast it gets to where it should be, part of the way per s. */
const RATE = { behind: 3.2, ball: 4.2 } as const;

const near = (a: Vec3, b: Vec3, k: number): Vec3 => v3(mix(a.x, b.x, k), mix(a.y, b.y, k), mix(a.z, b.z, k));

/** Behind the bowler, after the ball, over the pins, and on the bowler for a strike or a spare. */
export class LaneCamera {
  private pose: CameraPose | null = null;
  private shot = '';

  cut(): void {
    this.pose = null;
  }

  /** `t`: how far into the show, as long as a player's. */
  update(v: BowlingView, t: number, dt: number): CameraPose {
    const { shot, to, rate } = this.target(v, t);
    // Along the lane it moves; back to the bowler it cuts.
    const cut = shot !== this.shot && shot !== 'lane';
    this.shot = shot;
    const k = this.pose && !cut ? ease(rate, dt) : 1;
    const from = this.pose ?? to;
    this.pose = { pos: near(from.pos, to.pos, k), look: near(from.look, to.look, k), fov: mix(from.fov, to.fov, k) };
    return this.pose;
  }

  private target(v: BowlingView, t: number): { shot: string; to: CameraPose; rate: number } {
    if (v.phase === 'roll' && v.rolling && v.t > CHASE.after) {
      const z = Math.max(v.rolling.pos.z, -LANE.head);
      const passed = smooth((-1 - (this.pose?.pos.z ?? z)) / 4);
      const to: CameraPose = {
        pos: v3(mix(v.aim.x + CHASE.beside, PINS.pos.x, passed), CHASE.high, Math.max(z + CHASE.back, PINS.pos.z)),
        look: v3(0, 0.02, Math.max(z - CHASE.ahead, PINS.look.z)), fov: PINS.fov,
      };
      return { shot: 'lane', to, rate: RATE.ball };
    }
    if (v.phase === 'show') {
      if (!v.result?.clear || t < CLOSE_UP) return { shot: 'lane', to: PINS, rate: RATE.ball };
      return { shot: 'bowler', to: { pos: v3(v.aim.x - 0.7, 1.25, -1.7), look: v3(v.aim.x - 0.05, 1.16, 2.6), fov: 32 }, rate: RATE.ball };
    }
    return { shot: `behind ${v.slot} ${v.frame} ${v.ball}`, to: BEHIND, rate: RATE.behind };
  }
}
