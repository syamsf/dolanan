// How hard the levels of the shoot-out are for a pretend person among three computers: node --experimental-transform-types scripts/hoopsBalance.ts [matches]
import { play, setup } from '../tests/games/hoops/play.ts';

const N = Number(process.argv[2] ?? 40);
for (const [who, o] of [['good', { off: 0.09, slow: 0.2 }], ['usual', { off: 0.18, slow: 0.35 }], ['new', { off: 0.34, slow: 0.6 }]] as const) {
  const row = (['easy', 'normal', 'hard'] as const).map((difficulty) => {
    let [won, own, best] = [0, 0, 0];
    for (let seed = 1; seed <= N; seed++) {
      const { m } = play(setup({ difficulty, seed }), o);
      if (m.view.winners!.includes(0)) won++;
      own += m.view.totals!.get(0)!;
      best += Math.max(...[1, 2, 3].map((s) => m.view.totals!.get(s)!));
    }
    return `${difficulty} first ${Math.round((won / N) * 100)}% ${(own / N).toFixed(1)} points, the best computer ${(best / N).toFixed(1)}`;
  });
  console.log(who.padEnd(6), row.join('   '));
}
