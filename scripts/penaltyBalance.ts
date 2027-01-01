// How hard the levels of the penalty shoot-out are for a pretend person with a phone: node --experimental-transform-types scripts/penaltyBalance.ts [matches]
import { play, setup, SKILLS } from '../tests/games/penalty/play.ts';

const N = Number(process.argv[2] ?? 40);
for (const [who, skill] of Object.entries(SKILLS)) {
  const row = (['easy', 'normal', 'hard'] as const).map((difficulty) => {
    let [won, sec, shots, goals, faced, kept] = [0, 0, 0, 0, 0, 0];
    for (let seed = 1; seed <= N; seed++) {
      const r = play(setup({ difficulty, seed }), skill);
      if (r.m.view.winner === 0) won++;
      sec += r.sec;
      for (const e of r.events) if (e.type === 'moved' && e.move.what === 'kick') { if (e.move.slot === 0) { shots++; if (e.move.came === 'goal') goals++; } else { faced++; if (e.move.came !== 'goal') kept++; } }
    }
    return `${difficulty} ${Math.round((won / N) * 100)}% ${Math.round(sec / N)} s, scores ${Math.round((goals / shots) * 100)}%, keeps out ${Math.round((kept / faced) * 100)}%`;
  });
  console.log(who.padEnd(9), row.join('   '));
}
