import { createRng } from '../src/core/rng.ts';
import { shotFor, waitFor, type Skill } from '../src/games/archery/ai.ts';
import { ARROWS, course, type Kind } from '../src/games/archery/course.ts';
import { TIMES } from '../src/games/archery/match.ts';
import { outcome, type Outcome } from '../src/games/archery/outcome.ts';
import { airOf, windAt } from '../src/games/archery/wind.ts';

/** `points`: as shot; `counts`: twice as much for the last of the game. */
export interface SimShot { target: number; kind: Kind; points: number; counts: number; what: Outcome['what']; wind: number; waited: number }

/** The computer's arrows in one game, at the moments it would shoot them. */
export function simulateArcher(seed: number, targets: number, skill: Skill): SimShot[] {
  const rng = createRng(1000 + seed);
  const all = course(seed, targets);
  const airs = airOf(seed, all);
  return all.flatMap((t, target) => {
    let turn = 0;
    const air = airs[target]!;
    const popped: number[] = [];
    return Array.from({ length: ARROWS }, (_, arrow) => {
      const drawn = turn + TIMES.think + TIMES.draw;
      const waited = waitFor(air, drawn, skill, rng);
      const moment = { clock: target * 30 + drawn + waited, since: drawn + waited, air };
      const wind = windAt(air, moment.since);
      const { points, balloon, what, t: flight } = outcome({ ...shotFor(t, moment, popped, skill, rng), wind }, t, moment, popped, null);
      if (balloon !== null) popped.push(balloon);
      turn = moment.since + flight + TIMES.show[1];
      return { target, kind: t.kind, points, counts: target === targets - 1 && arrow === ARROWS - 1 ? 2 * points : points, what, wind, waited };
    });
  });
}
