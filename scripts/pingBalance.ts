// `played`: about as the first person who played it did, by the moves that were stored (2026-12-31).
// How hard the levels of table tennis are for a pretend person: node --experimental-transform-types scripts/pingBalance.ts [matches]
import { play, setup } from '../tests/games/ping/play.ts';

const N = Number(process.argv[2] ?? 40);
for (const [who, off, wrong] of [['good', 0.06, 0.05], ['usual', 0.12, 0.2], ['played', 0.16, 0.45], ['new', 0.18, 0.5]] as const) {
  const row = (['easy', 'normal', 'hard'] as const).map((difficulty) => {
    let [won, sec, hits, points] = [0, 0, 0, 0];
    for (let seed = 1; seed <= N; seed++) {
      const r = play(setup({ difficulty, seed }), { off, wrong });
      if (r.m.view.winner === 0) won++;
      sec += r.sec; hits += r.events.filter((e) => e.type === 'hit').length; points += r.events.filter((e) => e.type === 'point').length;
    }
    return `${difficulty} ${Math.round((won / N) * 100)}% ${Math.round(sec / N)} s ${(hits / points).toFixed(1)} hits`;
  });
  console.log(who.padEnd(6), row.join('   '));
}
