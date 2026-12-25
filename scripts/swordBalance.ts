// How often a pretend player beats the computer with a sword, and whether one trick alone does:
//   npm run balance:sword -- normal 300 '{"attacks":0.8}'
//   npm run balance:sword -- normal 100 '{}' 'only stabs'
import type { Difficulty } from '../src/core/game.ts';
import { SWORD_AI } from '../src/games/sword/ai.ts';
import { likeTheUser, play, TRICKS, whoLearned } from '../tests/games/sword/players.ts';

const LEARNED = 'has learned';
const [level = 'normal', games = '300', changes = '{}', trick] = process.argv.slice(2);
if (!(level in SWORD_AI) || (trick !== undefined && trick !== LEARNED && !(trick in TRICKS))) {
  console.error(`Usage: npm run balance:sword -- [easy|normal|hard] [matches] [changes as JSON] [${[LEARNED, ...Object.keys(TRICKS)].join('|')}]`);
  process.exit(1);
}
const at = level as Difficulty;
const all = Array.from({ length: Number(games) }, (_, i) => play(trick === LEARNED ? (rng) => whoLearned(rng, at) : trick ? TRICKS[trick]! : (rng) => likeTheUser(rng, at), at, 100 + i, 900, JSON.parse(changes) as object));
const sum = (of: (p: (typeof all)[number]) => number): number => all.reduce((a, p) => a + of(p), 0);
const rounds = sum((p) => p.rounds);
console.log(`${level}, ${trick ?? 'like the user'}: wins ${((100 * sum((p) => Number(p.won))) / all.length).toFixed(0)}%, ${(sum((p) => p.sec) / rounds).toFixed(0)} s a round`);
const words: Record<string, number> = {};
for (const p of all) for (const [w, n] of Object.entries(p.words)) words[w] = (words[w] ?? 0) + n;
console.log('  a round:', Object.entries(words).filter(([w]) => !/ROUND|FIGHT/.test(w)).sort((a, b) => b[1] - a[1]).map(([w, n]) => `${w} ${(n / rounds).toFixed(1)}`).join(', '));
