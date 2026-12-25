// How well the computer bowls, over simulated games of 10 frames:
//   npm run balance:bowling -- normal 100 '{"place":0.02}'
//   npm run balance:bowling -- normal 100 '{}' obstacles
import { createRng } from '../src/core/rng.ts';
import type { Difficulty } from '../src/core/game.ts';
import { BOWL_AI, aimAt } from '../src/games/bowling/ai.ts';
import { COURSES, courseNo } from '../src/games/bowling/course.ts';
import { loadPhysics, playOut } from '../src/games/bowling/lane.ts';
import { frameDone, frames, totalOf } from '../src/games/bowling/scoring.ts';

const [level = 'normal', games = '100', changes = '{}', lane = ''] = process.argv.slice(2);
if (!(level in BOWL_AI)) {
  console.error('Usage: npm run balance:bowling -- [easy|normal|hard] [games] [changes as JSON] [obstacles]');
  process.exit(1);
}
const skill = { ...BOWL_AI[level as Difficulty], ...(JSON.parse(changes) as object) };
const FRAMES = 10;
/** The computer's ball goes this long after its turn began, s. */
const GOES = 1.7;
/** By arrangement of blocks: balls, those that felled nothing, and pins. */
const each = COURSES.map(() => ({ balls: 0, none: 0, pins: 0 }));
const FULL = Array<boolean>(10).fill(true);
await loadPhysics();

const totals: number[] = [];
let [firsts, strikes, seconds, spares] = [0, 0, 0, 0];
for (let g = 0; g < Number(games); g++) {
  const rng = createRng(1000 + g);
  const rolls: number[] = [];
  let up = FULL;
  for (;;) {
    const fresh = up.every(Boolean);
    const done = frames(rolls, FRAMES);
    const no = courseNo(done.length > 0 && !frameDone(done.at(-1)!, done.length === FRAMES) ? done.length - 1 : done.length, FRAMES);
    const blocks = COURSES[no]!;
    const next = lane ? playOut(up, aimAt(up, skill, rng, { blocks, from: GOES }), blocks, GOES * 120) : playOut(up, aimAt(up, skill, rng));
    const felled = up.filter(Boolean).length - next.filter(Boolean).length;
    if (fresh) { each[no]!.balls++; each[no]!.pins += felled; if (felled === 0) each[no]!.none++; }
    const cleared = !next.some(Boolean);
    if (fresh) { firsts++; if (cleared) strikes++; } else { seconds++; if (cleared) spares++; }
    rolls.push(felled);
    const sheet = frames(rolls, FRAMES);
    const over = frameDone(sheet.at(-1)!, sheet.length === FRAMES);
    if (over && sheet.length === FRAMES) break;
    up = over || cleared ? FULL : next;
  }
  totals.push(totalOf(rolls, FRAMES));
}
totals.sort((a, b) => a - b);
const mean = totals.reduce((a, b) => a + b, 0) / totals.length;
const spread = Math.sqrt(totals.reduce((a, b) => a + (b - mean) ** 2, 0) / totals.length);
console.log(`${level}: average ${mean.toFixed(0)} (give or take ${(2 * spread / Math.sqrt(totals.length)).toFixed(0)}), from ${totals[0]} to ${totals.at(-1)}; strikes ${((100 * strikes) / firsts).toFixed(0)}%, second balls that clear ${((100 * spares) / seconds).toFixed(0)}%`);
if (lane) each.forEach((e, i) => console.log(`  frame ${i + 1}: ${(e.pins / e.balls).toFixed(1)} pins with the first ball, ${((100 * e.none) / e.balls).toFixed(0)}% fell none`));
