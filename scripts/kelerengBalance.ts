// How hard the levels of kelereng are for a pretend person with a phone among three computers: node --experimental-transform-types scripts/kelerengBalance.ts [matches] [who]
import { play, setup } from '../tests/games/kelereng/play.ts';

const N = Number(process.argv[2] ?? 40);
/** Only that one, so that several can be measured beside each other. */
const only = process.argv[3];
/** How far off each aims, rad: a hand of half a degree, of one that plays now and then, and of somebody new. */
for (const [who, off, times] of [['good', 0.04, 0.06], ['usual', 0.08, 0.11], ['new', 0.16, 0.17], ['careless', 0.35, 0.3]] as const) if (!only || only === who) {
  const row = (['easy', 'normal', 'hard'] as const).map((difficulty) => {
    let [won, own, sec, steals, robbed] = [0, 0, 0, 0, 0];
    for (let seed = 1; seed <= N; seed++) {
      const r = play(setup({ difficulty, seed }), off, times);
      if (r.m.view.winners!.includes(0)) won++;
      own += r.m.view.totals!.get(0)!;
      sec += r.sec;
      for (const e of r.events) if (e.type === 'moved' && e.move.what === 'out') { if (e.move.slot === 0) robbed++; else if (e.move.more!.by === 0) steals++; }
    }
    return `${difficulty} first ${Math.round((won / N) * 100)}% ${(own / N).toFixed(1)} marbles ${Math.round(sec / N)} s, hits ${(steals / N).toFixed(1)}, is hit ${(robbed / N).toFixed(1)}`;
  });
  console.log(who.padEnd(9), row.join('   '));
}
