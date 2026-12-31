// How hard the levels of golf are for a pretend person: node --experimental-transform-types scripts/golfBalance.ts [matches]
import { holes, pins, play } from '../tests/games/golf/play.ts';

const N = Number(process.argv[2] ?? 30);
for (const [way, cfg] of [['pins', pins], ['holes', holes]] as const) {
  for (const [who, o] of [['good', { off: 0.7, wind: 0.9 }], ['usual', { off: 1.5, wind: 0.6 }], ['new', { off: 2.8, wind: 0.2 }]] as const) {
    const row = (['easy', 'normal', 'hard'] as const).map((difficulty) => {
      let [won, own, others, sec] = [0, 0, 0, 0];
      for (let seed = 1; seed <= N; seed++) {
        const r = play(cfg({ difficulty, seed }), o);
        if (r.m.view.winners!.includes(0)) won++;
        const all = [...r.m.view.totals!];
        own += all.find(([s]) => s === 0)![1];
        others += Math.max(...all.filter(([s]) => s).map(([, p]) => p));
        sec += r.sec;
      }
      return `${difficulty} first ${Math.round((won / N) * 100)}% ${(own / N).toFixed(1)} to ${(others / N).toFixed(1)}, ${Math.round(sec / N)} s`;
    });
    console.log(way.padEnd(6), who.padEnd(6), row.join('   '));
  }
}
