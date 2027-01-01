// How hard the levels of basketball are for a pretend person with a computer beside them: node --experimental-transform-types scripts/basketBalance.ts [matches]
import { play, see, setup } from '../tests/games/basket/play.ts';

const N = Number(process.argv[2] ?? 40);
for (const [who, o] of [['good', { off: 0.09, sees: 0.85 }], ['usual', { off: 0.18, sees: 0.6 }], ['new', { off: 0.34, sees: 0.35 }], ['played', { off: 0.6, sees: 0.14 }], ['idle', { off: 0, sees: 0 }]] as const) {
  const row = (['easy', 'normal', 'hard'] as const).map((difficulty) => {
    let [won, a, b, sec] = [0, 0, 0, 0];
    for (let seed = 1; seed <= N; seed++) {
      const r = play(setup({ difficulty, seed }), o);
      if (r.m.view.winner === 0) won++;
      a += see(r.m).points[0];
      b += see(r.m).points[1];
      sec += r.sec;
    }
    return `${difficulty} ${Math.round((won / N) * 100)}% ${(a / N).toFixed(1)}-${(b / N).toFixed(1)} ${Math.round(sec / N)} s`;
  });
  console.log(who.padEnd(6), row.join('   '));
}
