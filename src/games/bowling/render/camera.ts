import type { CameraPose } from '../../../core/game.ts';
import { reducedMotion } from '../../../core/motion.ts';
import { ease, mix, smooth } from '../../../core/render/ease.ts';
import { Shake } from '../../../core/shake.ts';
import { v3, type Vec3 } from '../../../core/vec.ts';
import { LANE, SPOTS } from '../lane.ts';
import type { BowlingView } from '../match.ts';

/** The usual place, behind the bowler. */
const BEHIND: CameraPose = { pos: v3(0.62, 2.3, 8.2), look: v3(0.05, 0.55, -7), fov: 29 };
/** ... and higher with obstacles or items, to see over the bowler where they stand. */
const ABOVE: CameraPose = { pos: v3(0.7, 3.15, 7.6), look: v3(0.03, 0.2, -7), fov: 28 };
const PINS: CameraPose = { pos: v3(0.2, 1.75, -LANE.head + 3.2), look: v3(0, 0.02, -LANE.head - 0.3), fov: 36 };
/** Low over the edge of the lane, close to the pins, as the ball gets there. */
const LOW: CameraPose = { pos: v3(0.42, 0.55, -LANE.head + 2.05), look: v3(0, 0.17, -LANE.head - 0.35), fov: 37 };
/** It goes down there while the ball rolls the last metres: from so far before the pins, over so long, m, and then follows this closely. */
const DOWN = { from: 8, over: 4.5, back: 1.95 } as const;
/** Behind the pins, where the ball comes at you: only to see the hit again. It moves a little to the side meanwhile, m. */
const PIT = { pos: v3(-0.12, 0.62, LANE.end - 0.85), look: v3(0.02, 0.2, -LANE.head + 0.9), fov: 52, slide: 0.24 } as const;
/** How much closer a pin that is about to fall is seen. */
const TIPPING = { fov: 23, rate: 4 } as const;
/** After the hit it rises to where the pins that are left are seen best. */
const RISE = 1.8;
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
  private readonly shake = new Shake();
  /** How hard the ball that shook it was, 0 to 1. */
  private hard = 0;

  cut(): void {
    this.pose = null;
    this.shake.stop();
  }

  /** The ball has hit the pins, so hard, 0 to 1. */
  hit(hard: number): void {
    if (reducedMotion()) return;
    this.hard = hard;
    this.shake.hit();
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
    const s = this.shake.step(dt);
    const far = 0.2 + 0.35 * this.hard;
    const { pos } = this.pose;
    return { ...this.pose, pos: v3(pos.x + s.x * far, pos.y + s.y * far, pos.z) };
  }

  private target(v: BowlingView, t: number): { shot: string; to: CameraPose; rate: number } {
    if (v.phase === 'roll' && v.rolling && v.t > CHASE.after) {
      const z = Math.max(v.rolling.pos.z, -LANE.head);
      if (v.tense !== null) {
        const { x, z: far } = SPOTS[v.tense]!;
        return { shot: 'lane', to: { pos: LOW.pos, look: v3(x, 0.17, far), fov: TIPPING.fov }, rate: TIPPING.rate };
      }
      const passed = smooth((-1 - (this.pose?.pos.z ?? z)) / 4);
      const down = smooth((DOWN.from - (z + LANE.head)) / DOWN.over);
      const to: CameraPose = {
        pos: v3(
          mix(mix(v.aim.x + CHASE.beside, PINS.pos.x, passed), LOW.pos.x, down), mix(CHASE.high, LOW.pos.y, down),
          Math.max(z + mix(CHASE.back, DOWN.back, down), LOW.pos.z),
        ),
        look: v3(LOW.look.x * down, mix(0.02, LOW.look.y, down), Math.max(z - CHASE.ahead, LOW.look.z)), fov: mix(PINS.fov, LOW.fov, down),
      };
      return { shot: 'lane', to, rate: RATE.ball };
    }
    if (v.phase === 'show') {
      if (v.replay !== null) {
        const x = PIT.pos.x + PIT.slide * v.replay;
        return { shot: 'again', to: { pos: v3(x, PIT.pos.y, PIT.pos.z), look: PIT.look, fov: PIT.fov }, rate: 60 };
      }
      if (!v.result?.clear) return { shot: 'lane', to: PINS, rate: RISE };
      if (t < CLOSE_UP && this.shot !== 'again') return { shot: 'lane', to: LOW, rate: RATE.ball };
      return { shot: 'bowler', to: { pos: v3(v.aim.x - 0.7, 1.25, -1.7), look: v3(v.aim.x - 0.05, 1.16, 2.6), fov: 32 }, rate: RATE.ball };
    }
    return { shot: `behind ${v.slot} ${v.frame} ${v.ball}`, to: v.course ?? v.items ? ABOVE : BEHIND, rate: RATE.behind };
  }
}
