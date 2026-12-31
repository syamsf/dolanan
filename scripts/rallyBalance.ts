// `played`: about as the first person who played it did, by the moves that were stored (2026-12-31).
// How hard the levels of pickleball and padel are for a pretend person: node --experimental-transform-types scripts/rallyBalance.ts [matches]
import { PADEL, PICKLE, play, setup } from '../tests/games/rally/play.ts';

const N = Number(process.argv[2] ?? 40);
for (const [name, court, length, mode] of [['pickle 1v1', PICKLE, 7, 'singles'], ['pickle 2v2', PICKLE, 7, 'doubles'], ['padel 1v1', PADEL, 5, 'singles'], ['padel 2v2', PADEL, 5, 'doubles']] as const) {
  for (const [who, off, wrong] of [['good', 0.07, 0.04], ['usual', 0.13, 0.12], ['played', 0.17, 0.2], ['new', 0.2, 0.25]] as const) {
    const row = (['easy', 'normal', 'hard'] as const).map((difficulty) => {
      let [won, sec, hits, points] = [0, 0, 0, 0];
      for (let seed = 1; seed <= N; seed++) {
        const r = play(court, setup({ difficulty, length, seed, mode }), { off, wrong });
        if (r.m.view.winner === 0) won++;
        if (r.m.view.winner === null) console.log('not over', name, seed);
        sec += r.sec; hits += r.hits; points += r.events.filter((e) => e.type === 'point').length;
      }
      return `${difficulty} ${Math.round((won / N) * 100)}% ${Math.round(sec / N)} s ${(hits / points).toFixed(1)} hits`;
    });
    console.log(name.padEnd(10), who.padEnd(6), row.join('   '));
  }
}
