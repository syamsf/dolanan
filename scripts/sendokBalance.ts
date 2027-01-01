// How hard the levels of balap kelereng are for a pretend person with a phone: node --experimental-transform-types scripts/sendokBalance.ts [matches]
import { HANDS, play, RELAY, setup } from '../tests/games/sendok/play.ts';

const N = Number(process.argv[2] ?? 40);
for (const relay of [false, true]) for (const [who, hand] of Object.entries(HANDS)) {
  const row = (['easy', 'normal', 'hard'] as const).map((difficulty) => {
    let [won, sec, drops] = [0, 0, 0];
    for (let seed = 1; seed <= N; seed++) {
      const r = play(setup({ difficulty, seed, ...(relay ? RELAY : {}) }), hand);
      if (r.m.view.winners!.includes(0)) won++;
      sec += r.sec;
      for (const e of r.events) if (e.type === 'moved' && e.move.came === 'drop' && !e.move.ai) drops++;
    }
    return `${difficulty} ${Math.round((won / N) * 100)}% ${Math.round(sec / N)} s, drops ${(drops / N).toFixed(1)}`;
  });
  console.log(relay ? 'relay  ' : '3 heats', who.padEnd(9), row.join('   '));
}
