// How hard the levels of baseball are for a pretend person with a phone: node --experimental-transform-types scripts/battingBalance.ts [matches]
import { play, setup, SKILLS } from '../tests/games/batting/play.ts';

const N = Number(process.argv[2] ?? 40);
for (const special of [false, true]) for (const [who, skill] of Object.entries(SKILLS)) {
  const row = (['easy', 'normal', 'hard'] as const).map((difficulty) => {
    let [won, sec, own, theirs] = [0, 0, 0, 0];
    for (let seed = 1; seed <= N; seed++) {
      const r = play(setup({ difficulty, seed, ...(special ? { special, length: 1 } : {}) }), skill);
      if (r.m.view.winner === 0) won++;
      sec += r.sec;
      const [a, b] = r.m.view.hudScore.points;
      own += Number(a);
      theirs += Number(b);
    }
    return `${difficulty} ${Math.round((won / N) * 100)}% ${Math.round(sec / N)} s, ${(own / N).toFixed(1)} to ${(theirs / N).toFixed(1)}`;
  });
  console.log(special ? 'ten pitches' : '2 innings  ', who.padEnd(9), row.join('   '));
}
