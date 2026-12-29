// npm run balance -- [game] [level] [timing error, s, or usual] [matches] [AI changes as JSON] [share of drop shots]
// How often a simulated player (scripts/simPlayer.ts) beats the AI in badminton matches to 11, or in tennis
// matches to 2 games, for example:
//   npm run balance -- normal 0.09 96
//   npm run balance -- badminton normal 0.09 96 '{"smash":0.4}' 0.2
//   npm run balance -- items normal usual 96        (badminton with items)
//   npm run balance -- tennis normal 0.09 48
//   npm run balance -- tennis2v2 normal 0.09 48
// With `usual` for the timing error, the player is like the people in the stored matches.
import type { Difficulty, GameRules } from '../src/core/game.ts';
import { B_AI } from '../src/games/badminton/ai.ts';
import { badmintonRules } from '../src/games/badminton/index.ts';
import { AI } from '../src/games/tennis/ai.ts';
import { tennisRules } from '../src/games/tennis/index.ts';
import { USUAL, simulateMatch, steady } from './simPlayer.ts';

const GAMES: Record<string, { rules: GameRules; length: number; ai: Record<string, object>; pair: boolean; special?: true }> = {
  badminton: { rules: badmintonRules, length: 11, ai: B_AI, pair: false },
  items: { rules: badmintonRules, length: 11, ai: B_AI, pair: false, special: true },
  tennis: { rules: tennisRules, length: 2, ai: AI, pair: false },
  tennis2v2: { rules: tennisRules, length: 2, ai: AI, pair: true },
};

const args = process.argv.slice(2);
const name = args[0] !== undefined && args[0] in GAMES ? args.shift()! : 'badminton';
const { rules, length, ai, pair, special } = GAMES[name]!;
const [level = 'normal', timing = '0.09', matches = '48', changes = '{}', drops = '0'] = args;
const error = timing === 'recorded' ? 'usual' : timing; // its old name
if (!(level in ai) || !(error === 'usual' || Number(error) >= 0) || !(Number(matches) >= 1) || !(Number(drops) >= 0)) {
  console.error('Usage: npm run balance -- [badminton|items|tennis|tennis2v2] [easy|normal|hard] [timing error, s, or usual] [matches] [AI changes as JSON] [share of drop shots]');
  process.exit(1);
}
Object.assign(ai[level]!, JSON.parse(changes));

const player = error === 'usual' ? USUAL : steady(Number(error));
let won = 0;
let played = 0;
let hits = 0;
const points = [0, 0];
for (let seed = 1; seed <= Number(matches); seed++) {
  const r = simulateMatch({ game: rules, length, difficulty: level as Difficulty, pair, player, drops: Number(drops), seed, special, ...(special ? { uses: 'mix' as const } : {}) });
  if (!r) continue;
  played++;
  if (r.view.winner === 0) won++;
  hits += r.hits;
  r.points.forEach((p, team) => (points[team]! += p));
}
const share = won / played;
const margin = 1.96 * Math.sqrt((share * (1 - share)) / played);
console.log(
  `${name} ${level.padEnd(6)} ${error === 'usual' ? 'usual player' : `player \u00b1${error} s`}, ${Math.round(Number(drops) * 100)}% drops: won ${won}/${played} (${Math.round(share * 100)}% \u00b1${Math.round(margin * 100)}), ` +
  `points ${(points[0]! / played).toFixed(1)}\u2013${(points[1]! / played).toFixed(1)} (${Math.round((100 * points[0]!) / (points[0]! + points[1]!))}%), ${(hits / (points[0]! + points[1]!)).toFixed(1)} hits each` +
  `${played < Number(matches) ? `, ${Number(matches) - played} never ended` : ''}${changes === '{}' ? '' : `  with ${changes}`}`,
);
