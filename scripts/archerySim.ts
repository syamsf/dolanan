import { createRng } from '../src/core/rng.ts';
import { aimFor, waitFor, type Skill } from '../src/games/archery/ai.ts';
import { ARROWS, course, shoot } from '../src/games/archery/course.ts';
import { FULL_SPEED } from '../src/games/archery/flight.ts';
import { TIMES } from '../src/games/archery/match.ts';
import { airOf, windAt } from '../src/games/archery/wind.ts';

export interface SimShot { target: number; points: number; wind: number; waited: number }

/** The computer's arrows in one game, at the moments it would shoot them. */
export function simulateArcher(seed: number, targets: number, skill: Skill): SimShot[] {
  const rng = createRng(1000 + seed);
  const all = course(seed, targets);
  const airs = airOf(seed, all);
  return all.flatMap((t, target) => {
    let turn = 0;
    return Array.from({ length: ARROWS }, () => {
      const drawn = turn + TIMES.think + TIMES.draw;
      const waited = waitFor(airs[target]!, drawn, skill, rng);
      const at = drawn + waited;
      const [wind, clock] = [windAt(airs[target]!, at), target * 30 + at];
      turn = at + t.dist / FULL_SPEED + TIMES.show[1];
      return { target, wind, waited, points: shoot({ aim: aimFor(t, wind, clock, skill, rng), pull: 1, wind }, t, clock)?.points ?? 0 };
    });
  });
}
