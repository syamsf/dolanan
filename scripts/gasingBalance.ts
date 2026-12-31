// How hard the levels of gasing are for a pretend person among three computers: node --experimental-transform-types scripts/gasingBalance.ts [matches]
import { play, setup } from '../tests/games/gasing/play.ts';

const N = Number(process.argv[2] ?? 40);
for (const [who, o] of [['good', { rate: 2, off: 0.08, sharp: 0.9 }], ['usual', { rate: 1.6, off: 0.18, sharp: 0.65 }], ['new', { rate: 1, off: 0.32, sharp: 0.3 }], ['idle', { rate: 0, off: 0, sharp: 0 }]] as const) {
  const row = (['easy', 'normal', 'hard'] as const).map((difficulty) => {
    let [won, own, sec] = [0, 0, 0];
    const ends: Record<string, number> = { out: 0, burst: 0, stop: 0 };
    for (let seed = 1; seed <= N; seed++) {
      const r = play(setup({ difficulty, seed }), o);
      if (r.m.view.winners!.includes(0)) won++;
      own += r.m.view.totals!.get(0)!;
      sec += r.sec;
      for (const e of r.events) if (e.type === 'fx' && e.name in ends) ends[e.name]!++;
    }
    return `${difficulty} first ${Math.round((won / N) * 100)}% ${(own / N).toFixed(1)} points ${Math.round(sec / N)} s, out ${(ends.out! / N).toFixed(1)} burst ${(ends.burst! / N).toFixed(1)} stop ${(ends.stop! / N).toFixed(1)}`;
  });
  console.log(who.padEnd(6), row.join('   '));
}
