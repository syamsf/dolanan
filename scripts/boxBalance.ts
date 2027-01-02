// How hard the levels of boxing are for a pretend person: [FOE=sari|bima|rani|all] node --experimental-transform-types scripts/boxBalance.ts [matches] [who...]
import { play, setup } from '../tests/games/boxing/play.ts';

const N = Number(process.argv[2] ?? 40), ONLY = process.argv.slice(3), { FOE } = process.env;
for (const [who, o] of Object.entries({ good: { sees: 0.8, reads: 0.85, rate: 0.95 }, usual: { sees: 0.45, reads: 0.7, rate: 0.62, rash: true as const }, new: { sees: 0.2, reads: 0.3, rate: 0.5, rash: true as const }, hooks: { sees: 0.4, reads: 1, rate: 0.7, hooks: true as const }, syams: { sees: 0.6, reads: 1, rate: 0.85, hooks: true as const, rash: true as const, tireless: true as const }, holds: { sees: 0.45, reads: 0.7, rate: 0.85, holds: true as const }, mashes: { sees: 0.45, reads: 0.7, rate: 0.85, rash: true as const, tireless: true as const }, wild: { sees: 0, reads: 0.25, rate: 1.8 }, idle: { sees: 0, reads: 0, rate: 0 } })) {
  if (ONLY.length && !ONLY.includes(who)) continue;
  const row = (['easy', 'normal', 'hard'] as const).map((difficulty) => {
    let [won, sec, out] = [0, 0, 0];
    for (let seed = 1; seed <= N; seed++) {
      const r = play(setup({ difficulty, seed, ...(FOE === 'all' ? { challenge: true as const } : FOE ? { foe: FOE } : {}) }), o);
      if (r.m.view.winner === 0) won++;
      if (r.events.some((e) => e.type === 'toast' && e.text === 'Knockout!')) out++;
      sec += r.sec;
    }
    return `${difficulty} ${Math.round((won / N) * 100)}% ${Math.round(sec / N)} s ${Math.round((out / N) * 100)}% knocked out`;
  });
  console.log(who.padEnd(6), row.join('   '));
}
