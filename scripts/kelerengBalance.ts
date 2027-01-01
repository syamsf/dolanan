// How hard the levels of kelereng are for a pretend person with a phone among three computers: node --experimental-transform-types scripts/kelerengBalance.ts [matches]
import { play, setup } from '../tests/games/kelereng/play.ts';

const N = Number(process.argv[2] ?? 40);
/** How far off each aims, rad: a hand of half a degree, of one that plays now and then, and of somebody new. */
for (const [who, off] of [['good', 0.07], ['usual', 0.14], ['new', 0.25], ['careless', 0.45]] as const) {
  const row = (['easy', 'normal', 'hard'] as const).map((difficulty) => {
    let [won, own, sec, steals, robbed] = [0, 0, 0, 0, 0];
    for (let seed = 1; seed <= N; seed++) {
      const r = play(setup({ difficulty, seed }), off);
      if (r.m.view.winners!.includes(0)) won++;
      own += r.m.view.totals!.get(0)!;
      sec += r.sec;
      for (const e of r.events) if (e.type === 'moved' && e.move.what === 'out') { if (e.move.slot === 0) robbed++; else if (e.move.more!.by === 0) steals++; }
    }
    return `${difficulty} first ${Math.round((won / N) * 100)}% ${(own / N).toFixed(1)} marbles ${Math.round(sec / N)} s, hits ${(steals / N).toFixed(1)}, is hit ${(robbed / N).toFixed(1)}`;
  });
  console.log(who.padEnd(9), row.join('   '));
}
