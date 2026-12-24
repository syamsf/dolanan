import type { Difficulty } from '../../core/game.ts';
import { gaussian, type Rng } from '../../core/rng.ts';
import { centreAt, crossing, type Target } from './course.ts';
import { EYE, type Aim } from './flight.ts';

/** One standard deviation each: how far its hand is off, degrees, and by which part it misjudges the drop, the wind and a moving target. */
export interface Skill { hand: number; judge: number }

/** Average over 9 arrows in simulation (npm run balance:archery). */
export const ARCHERY_AI: Record<Difficulty, Skill> = {
  easy: { hand: 0.85, judge: 0.7 },
  normal: { hand: 0.57, judge: 0.45 },
  hard: { hand: 0.32, judge: 0.3 },
};

const DEG = 180 / Math.PI;

/** Straight at the middle, as if nothing pushed the arrow or the target. */
function straightAt(t: Target, clock: number): Aim {
  const c = centreAt(t, clock);
  return { yaw: Math.atan2(c.x, -c.z) * DEG, pitch: Math.atan2(c.y - EYE, Math.hypot(c.x, c.z)) * DEG };
}

/** The aim of an arrow that leaves `clock` s into the match with a full pull and lands in the middle. */
export function rightAim(t: Target, wind: number, clock: number): Aim {
  const aim = straightAt(t, clock);
  for (let i = 0; i < 6; i++) {
    const off = crossing({ aim, pull: 1, wind }, t, clock);
    if (!off) break;
    aim.yaw -= (off.dx / t.dist) * DEG;
    aim.pitch -= (off.dy / t.dist) * DEG;
  }
  return aim;
}

export function aimFor(t: Target, wind: number, clock: number, skill: Skill, rng: Rng): Aim {
  const straight = straightAt(t, clock);
  const right = rightAim(t, wind, clock);
  const judged = 1 + gaussian(rng) * skill.judge;
  return {
    yaw: straight.yaw + (right.yaw - straight.yaw) * judged + gaussian(rng) * skill.hand,
    pitch: straight.pitch + (right.pitch - straight.pitch) * judged + gaussian(rng) * skill.hand,
  };
}
