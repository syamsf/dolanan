// How often a pretend player beats the computer with a sword, and whether one trick alone does:
//   npm run balance:sword -- normal 300 '{"attacks":0.8}'
//   npm run balance:sword -- normal 100 '{}' 'only stabs'
//   npm run balance:sword -- normal 100 '{}' 'has learned' challenge
import type { Difficulty } from '../src/core/game.ts';
import type { Rng } from '../src/core/rng.ts';
import { SWORD_AI } from '../src/games/sword/ai.ts';
import { RIVALS } from '../src/games/sword/challenge.ts';
import { climb, likeTheUser, play, TRICKS, whoLearned } from '../tests/games/sword/players.ts';

const [LEARNED, USER] = ['has learned', 'like the user'];
const [level = 'normal', games = '300', changes = '{}', trick = USER, challenge] = process.argv.slice(2);
if (!(level in SWORD_AI) || (trick !== USER && trick !== LEARNED && !(trick in TRICKS)) || (challenge !== undefined && challenge !== 'challenge')) {
  console.error(`Usage: npm run balance:sword -- [easy|normal|hard] [matches] [changes as JSON] [${[USER, LEARNED, ...Object.keys(TRICKS)].join('|')}] [challenge]`);
  process.exit(1);
}
const at = level as Difficulty;
const who = trick === LEARNED ? (rng: Rng) => whoLearned(rng, at) : trick === USER ? (rng: Rng) => likeTheUser(rng, at) : TRICKS[trick]!;
if (challenge) {
  const runs = Array.from({ length: Number(games) }, (_, i) => climb(who, at, 100 + i));
  const mean = (of: (r: (typeof runs)[number]) => number): number => runs.reduce((a, r) => a + of(r), 0) / runs.length;
  console.log(`${level}, ${trick}: beats ${mean((r) => r.beaten).toFixed(1)} of ${RIVALS.length}, all of them in ${(100 * mean((r) => Number(r.beaten === RIVALS.length))).toFixed(0)}%, ${(mean((r) => r.sec) / 60).toFixed(1)} minutes`);
  console.log('  rounds won:', RIVALS.map(({ name }, i) => `${name} ${((100 * mean((r) => r.won[i]!)) / (mean((r) => r.rounds[i]!) || 1)).toFixed(0)}%`).join(', '));
  process.exit(0);
}
const all = Array.from({ length: Number(games) }, (_, i) => play(who, at, 100 + i, 900, JSON.parse(changes) as object));
const sum = (of: (p: (typeof all)[number]) => number): number => all.reduce((a, p) => a + of(p), 0);
const rounds = sum((p) => p.rounds);
console.log(`${level}, ${trick}: wins ${((100 * sum((p) => Number(p.won))) / all.length).toFixed(0)}%, ${(sum((p) => p.sec) / rounds).toFixed(0)} s a round`);
const words: Record<string, number> = {};
for (const p of all) for (const [w, n] of Object.entries(p.words)) words[w] = (words[w] ?? 0) + n;
console.log('  a round:', Object.entries(words).filter(([w]) => !/ROUND|FIGHT/.test(w)).sort((a, b) => b[1] - a[1]).map(([w, n]) => `${w} ${(n / rounds).toFixed(1)}`).join(', '));
