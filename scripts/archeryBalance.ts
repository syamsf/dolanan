// How well the computer shoots, over simulated games of 9 arrows, or of 12 with 4 targets:
//   npm run balance:archery -- normal 3 1000 '{"hand":0.3}'
import type { Difficulty } from '../src/core/game.ts';
import { ARCHERY_AI } from '../src/games/archery/ai.ts';
import { ARROWS } from '../src/games/archery/course.ts';
import { simulateArcher } from './archerySim.ts';

const [level = 'normal', targets = '3', games = '1000', changes = '{}'] = process.argv.slice(2);
if (!(level in ARCHERY_AI)) {
  console.error('Usage: npm run balance:archery -- [easy|normal|hard] [targets] [games] [changes as JSON]');
  process.exit(1);
}
const skill = { ...ARCHERY_AI[level as Difficulty], ...(JSON.parse(changes) as object) };
const each = Array.from({ length: Number(targets) }, () => ({ sum: 0, tens: 0, misses: 0, waited: 0, wind: 0 }));
for (let seed = 0; seed < Number(games); seed++) {
  for (const { target, points, waited, wind } of simulateArcher(seed, each.length, skill)) {
    const e = each[target]!;
    e.sum += points;
    e.waited += waited;
    e.wind += Math.abs(wind);
    if (points === 10) e.tens++;
    if (points === 0) e.misses++;
  }
}
const shots = Number(games) * ARROWS;
const total = each.reduce((a, e) => a + e.sum, 0) / Number(games);
console.log(`${level}: average ${total.toFixed(1)} of ${each.length * ARROWS * 10}`);
each.forEach((e, k) => console.log(`  target ${k + 1}: ${(e.sum / shots).toFixed(1)} an arrow, tens ${((100 * e.tens) / shots).toFixed(0)}%, misses ${((100 * e.misses) / shots).toFixed(0)}%, waits ${(e.waited / shots).toFixed(1)} s, wind ${(e.wind / shots).toFixed(1)} m/s`));
