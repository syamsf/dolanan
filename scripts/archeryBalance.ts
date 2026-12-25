// How well the computer shoots, over simulated games of 9 arrows, or of 12 with 4 targets, of which the last counts double:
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
const count = Number(targets);
const sums = () => ({ arrows: 0, sum: 0, tens: 0, misses: 0, waited: 0, wind: 0 });
const each = new Map<string, ReturnType<typeof sums>>();
let total = 0;
for (let seed = 0; seed < Number(games); seed++) {
  for (const { target, kind, points, counts, waited, wind } of simulateArcher(seed, count, skill)) {
    const name = `target ${target + 1}, ${kind}`;
    const e = each.get(name) ?? sums();
    each.set(name, e);
    total += counts;
    e.arrows++;
    e.sum += points;
    e.waited += waited;
    e.wind += Math.abs(wind);
    if (points === 10) e.tens++;
    if (points === 0) e.misses++;
  }
}
console.log(`${level}: average ${(total / Number(games)).toFixed(1)} of ${(count * ARROWS + 1) * 10}`);
for (const [name, e] of [...each].sort(([a], [b]) => a.localeCompare(b))) {
  const part = (n: number): string => `${((100 * n) / e.arrows).toFixed(0)}%`;
  console.log(`  ${name}: ${(e.sum / e.arrows).toFixed(1)} an arrow, tens ${part(e.tens)}, misses ${part(e.misses)}, waits ${(e.waited / e.arrows).toFixed(1)} s, wind ${(e.wind / e.arrows).toFixed(1)} m/s`);
}
