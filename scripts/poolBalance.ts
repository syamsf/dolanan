// How hard the levels of billiards are for a pretend person: node --experimental-transform-types scripts/poolBalance.ts [matches] [balls]
import { play, setup } from '../tests/games/pool/play.ts';

const N = Number(process.argv[2] ?? 40);
const length = Number(process.argv[3] ?? 4);
for (const [who, off] of [['good', 0.012], ['usual', 0.03], ['new', 0.07]] as const) {
  const row = (['easy', 'normal', 'hard'] as const).map((difficulty) => {
    let [won, sec, shots] = [0, 0, 0];
    for (let seed = 1; seed <= N; seed++) {
      const r = play(setup({ difficulty, seed, length }), { off });
      if (r.m.view.winner === 0) won++;
      shots += (r.m.view.scene as { shots: number }).shots;
      sec += r.sec;
    }
    return `${difficulty} ${Math.round((won / N) * 100)}% ${Math.round(sec / N)} s ${(shots / N).toFixed(1)} shots`;
  });
  console.log(who.padEnd(6), row.join('   '));
}
