// How hard the levels of tarik tambang are for a pretend person with a phone: node --experimental-transform-types scripts/tambangBalance.ts [matches]
import { HANDS, PAIR, play, setup } from '../tests/games/tambang/play.ts';

const N = Number(process.argv[2] ?? 40);
for (const pair of [true, false]) for (const [who, hand] of Object.entries(HANDS)) {
  const row = (['easy', 'normal', 'hard'] as const).map((difficulty) => {
    let [won, sec] = [0, 0];
    for (let seed = 1; seed <= N; seed++) {
      const r = play(setup({ difficulty, seed, ...(pair ? PAIR : {}) }), hand);
      if (r.m.view.winner === 0) won++;
      sec += r.sec;
    }
    return `${difficulty} ${Math.round((won / N) * 100)}% ${Math.round(sec / N)} s`;
  });
  console.log(pair ? '2v2' : '1v1', who.padEnd(9), row.join('   '));
}
