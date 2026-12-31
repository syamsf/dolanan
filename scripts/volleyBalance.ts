// `played`: about as the first person who played it did, by the moves that were stored (2026-12-31).
// How hard the levels of volleyball are for a pretend person: node --experimental-transform-types scripts/volleyBalance.ts [matches]
import { play, setup } from '../tests/games/volley/play.ts';

const N = Number(process.argv[2] ?? 40);
for (const [who, off, skips] of [['good', 0.09, 0.02], ['usual', 0.15, 0.06], ['played', 0.19, 0.14], ['new', 0.22, 0.15]] as const) {
  const row = (['easy', 'normal', 'hard'] as const).map((difficulty) => {
    let [won, sec, hits, points] = [0, 0, 0, 0];
    for (let seed = 1; seed <= N; seed++) {
      const r = play(setup({ difficulty, seed }), { off, skips });
      if (r.m.view.winner === 0) won++;
      if (r.m.view.winner === null) console.log('not over', difficulty, seed);
      sec += r.sec; hits += r.events.filter((e) => e.type === 'hit').length; points += r.events.filter((e) => e.type === 'point').length;
    }
    return `${difficulty} ${Math.round((won / N) * 100)}% ${Math.round(sec / N)} s ${(hits / points).toFixed(1)} hits`;
  });
  console.log(who.padEnd(6), row.join('   '));
}
