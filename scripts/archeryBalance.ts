// How well the computer shoots, over simulated games of 9 arrows, or of 12 with 4 targets:
//   npm run balance:archery -- normal 3 1000 '{"hand":0.3}'
import { createRng } from '../src/core/rng.ts';
import type { Difficulty } from '../src/core/game.ts';
import { ARCHERY_AI, aimFor } from '../src/games/archery/ai.ts';
import { ARROWS, course, shoot } from '../src/games/archery/course.ts';

const [level = 'normal', targets = '3', games = '1000', changes = '{}'] = process.argv.slice(2);
if (!(level in ARCHERY_AI)) {
  console.error('Usage: npm run balance:archery -- [easy|normal|hard] [targets] [games] [changes as JSON]');
  process.exit(1);
}
const skill = { ...ARCHERY_AI[level as Difficulty], ...(JSON.parse(changes) as object) };
const each = Array.from({ length: Number(targets) }, () => ({ sum: 0, tens: 0, misses: 0 }));
for (let seed = 0; seed < Number(games); seed++) {
  const rng = createRng(1000 + seed);
  course(seed, each.length).forEach((t, k) => {
    for (let i = 0; i < ARROWS; i++) {
      const [wind, clock] = [t.winds[i]!, k * 20 + i * 3];
      const points = shoot({ aim: aimFor(t, wind, clock, skill, rng), pull: 1, wind }, t, clock)?.points ?? 0;
      each[k]!.sum += points;
      if (points === 10) each[k]!.tens++;
      if (points === 0) each[k]!.misses++;
    }
  });
}
const shots = Number(games) * ARROWS;
const total = each.reduce((a, e) => a + e.sum, 0) / Number(games);
console.log(`${level}: average ${total.toFixed(1)} of ${each.length * ARROWS * 10}`);
each.forEach((e, k) => console.log(`  target ${k + 1}: ${(e.sum / shots).toFixed(1)} an arrow, tens ${((100 * e.tens) / shots).toFixed(0)}%, misses ${((100 * e.misses) / shots).toFixed(0)}%`));
