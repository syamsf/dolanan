import type { Difficulty } from '../../core/game.ts';
import { gaussian, type Rng } from '../../core/rng.ts';
import type { Vec3 } from '../../core/vec.ts';
import { balloonAt, centreAt, crossing, type Balloon, type Target } from './course.ts';
import { EYE, type Aim } from './flight.ts';
import type { Moment } from './outcome.ts';
import { windAt, type Air } from './wind.ts';

/** One standard deviation each: how far its hand is off, degrees, and by which part it misjudges the drop, the wind and a moving target.
 * `waits`: how often it waits for a calmer moment with the string pulled, 0..1, and s at most. */
export interface Skill { hand: number; judge: number; waits: { often: number; most: number } }

/** Average over 9 arrows in simulation (npm run balance:archery): 50, 70 and 82 of 100. To be set again once people have played with the balloons and the hedge. */
export const ARCHERY_AI: Record<Difficulty, Skill> = {
  easy: { hand: 0.7, judge: 0.45, waits: { often: 0, most: 0 } },
  normal: { hand: 0.38, judge: 0.35, waits: { often: 0.5, most: 1.5 } },
  hard: { hand: 0.25, judge: 0.22, waits: { often: 1, most: 2 } },
};

const DEG = 180 / Math.PI;

/** So far it pulls the string to get over the hedge, and by this part it misjudges that, for each part it misjudges anything. */
const HEDGE_PULL = { is: 0.47, off: 0.06 } as const;
/** It knows that it has to aim high there, so it misjudges only this part of what it would elsewhere. */
const HEDGE_JUDGE = 0.15;

type Spot = (sec: number) => Vec3;

/** Straight at `c`, as if nothing pushed the arrow. */
const straightAt = (c: Vec3): Aim => ({ yaw: Math.atan2(c.x, -c.z) * DEG, pitch: Math.atan2(c.y - EYE, Math.hypot(c.x, c.z)) * DEG });

/** The aim of an arrow that leaves `clock` s into the match and lands in the middle, or on `spot`, given by the time since it left. */
export function rightAim(t: Target, wind: number, clock: number, pull = 1, spot: Spot = (sec) => centreAt(t, clock + sec)): Aim {
  const aim = straightAt(spot(0));
  for (let i = 0; i < 24; i++) {
    const off = crossing({ aim, pull, wind }, t, clock, spot);
    if (!off) { // into the ground before it gets there
      aim.pitch += 2;
      continue;
    }
    if (Math.hypot(off.dx, off.dy) < 1e-6) break;
    aim.yaw -= (off.dx / t.dist) * DEG;
    aim.pitch -= (off.dy / t.dist) * DEG;
  }
  return aim;
}

/** The balloon that promises the most points to someone whose arrows go that far off, m. */
function bestBalloon(balloons: readonly Balloon[], popped: readonly number[], off: number): number {
  const worth = balloons.map(({ r, points }, i) => (popped.includes(i) ? -1 : points * (1 - Math.exp(-(r * r) / (2 * off * off)))));
  return worth.indexOf(Math.max(...worth));
}

/** How the computer shoots an arrow that leaves then: the right way, but for what its skill misjudges. `most`: how far it can pull. */
export function shotFor(t: Target, { clock, since, air }: Moment, popped: readonly number[], skill: Skill, rng: Rng, most = 1): { aim: Aim; pull: number } {
  const wind = windAt(air, since);
  const judged = gaussian(rng) * skill.judge;
  const [yaw, pitch] = [gaussian(rng) * skill.hand, gaussian(rng) * skill.hand];
  const hedge = t.kind === 'hedge';
  const pull = hedge ? Math.min(HEDGE_PULL.is, most) : most;
  let spot: Spot = (sec) => centreAt(t, clock + sec);
  if (t.balloons) {
    const i = bestBalloon(t.balloons, popped, (skill.hand / DEG) * t.dist * 1.3);
    spot = (sec) => balloonAt(t, i, clock + sec, windAt(air, since + sec));
  }
  const [straight, right] = [straightAt(spot(0)), rightAim(t, wind, clock, pull, spot)];
  const k = 1 + judged * (hedge ? HEDGE_JUDGE : 1);
  return {
    aim: { yaw: straight.yaw + (right.yaw - straight.yaw) * k + yaw, pitch: straight.pitch + (right.pitch - straight.pitch) * k + pitch },
    pull: pull * (1 + (hedge ? judged * HEDGE_PULL.off : 0)),
  };
}

/** How long it waits for the calmest moment that its skill allows, s, when it could shoot `from` s into the turn. */
export function waitFor(air: Air, from: number, { waits: { often, most } }: Skill, rng: Rng): number {
  if (rng() >= often) return 0;
  let best = 0;
  const blows = (wait: number): number => Math.abs(windAt(air, from + wait));
  for (let wait = 0.1; wait <= most + 1e-9; wait += 0.1) if (blows(wait) < blows(best) - 0.02) best = wait;
  return best;
}
