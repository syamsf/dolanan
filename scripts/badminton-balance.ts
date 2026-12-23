// npm run balance -- [level] [timing error, s] [matches] [AI changes as JSON] [share of drop shots]
// How often a simulated player beats the badminton AI in solo matches to 11, for example:
//   npm run balance -- normal 0.09 96
//   npm run balance -- normal 0.09 96 '{"smash":0.4}'
//   npm run balance -- normal 0.09 96 '{}' 0.2
// The player reaches the shuttle as the game allows, needs about 0.5 s to react to a shot, swings at a
// random power, misses the ideal moment by a random time (about 0.09 s for an average player), and its
// swings arrive 0.06 s late, as from a phone. It does not aim, so it is a yardstick, not a real opponent.
import type { Difficulty } from '../src/core/game.ts';
import { B_AI } from '../src/games/badminton/ai.ts';
import { BadmintonMatch } from '../src/games/badminton/match.ts';

const [level = 'normal', error = '0.09', matches = '48', changes = '{}', drops = '0'] = process.argv.slice(2);
if (!(level in B_AI) || !(Number(error) >= 0) || !(Number(matches) >= 1) || !(Number(drops) >= 0)) {
  console.error('Usage: npm run balance -- [easy|normal|hard] [timing error, s] [matches] [AI changes as JSON] [share of drop shots]');
  process.exit(1);
}
const difficulty = level as Difficulty;
Object.assign(B_AI[difficulty], JSON.parse(changes));

const STEP = 1 / 120;
const PHONE_DELAY = 0.06;
const REACTION = { mean: 0.5, spread: 0.06 };
interface Swing { at: number; power: number; drop: boolean }
const LONGEST = 900; // s; a match this long is given up

let won = 0;
let played = 0;
const points = [0, 0];
for (let seed = 1; seed <= Number(matches); seed++) {
  let state = seed * 7919;
  const random = (): number => (state = (state * 16807) % 2147483647) / 2147483647;
  const around = (mean: number, spread: number): number => mean + spread * (random() + random() + random() + random() - 2) * 1.73;
  const swing = (at: number): Swing => ({ at, power: 0.3 + 0.7 * random(), drop: Number(drops) > 0 && random() < Number(drops) });

  const m = new BadmintonMatch({ mode: 'singles', length: 11, controllers: { 0: 'human', 2: 'ai' }, difficulty, seed });
  let plan: Swing | null = null;
  let view = m.view;
  for (let t = 0; view.winner === null && t < LONGEST; t += STEP) {
    if (view.serveWaitSlot === 0) plan ??= swing(t + 0.6);
    if (plan && t >= plan.at + PHONE_DELAY) {
      m.input(0, { kind: 'swing', ageSec: PHONE_DELAY, power: plan.power, side: 'fore', drop: plan.drop });
      plan = null;
    }
    const events = m.step(STEP);
    view = m.view;
    for (const e of events) {
      if (e.type === 'point') plan = null;
      const { contact } = view;
      if (e.type !== 'hit' || e.slot !== 2 || contact?.slot !== 0) continue;
      plan = swing(t + STEP + Math.max(around(contact.inSec, Number(error)), around(REACTION.mean, REACTION.spread)));
    }
  }
  const { winner, resultLabel } = view;
  if (winner === null) continue;
  played++;
  if (winner === 0) won++;
  resultLabel.split('\u2013').forEach((p, team) => (points[team]! += Number(p)));
}
const share = won / played;
const margin = 1.96 * Math.sqrt((share * (1 - share)) / played);
console.log(
  `${level.padEnd(6)} player \u00b1${error} s, ${Math.round(Number(drops) * 100)}% drops: won ${won}/${played} (${Math.round(share * 100)}% \u00b1${Math.round(margin * 100)}), ` +
  `average ${(points[0]! / played).toFixed(1)}\u2013${(points[1]! / played).toFixed(1)}${changes === '{}' ? '' : `  with ${changes}`}`,
);
