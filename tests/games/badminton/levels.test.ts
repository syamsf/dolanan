import { describe, expect, it } from 'vitest';
import { badmintonRules } from '../../../src/games/badminton/index.ts';
import { simulateMatch, steady, USUAL } from '../../../scripts/simPlayer.ts';
import { share } from '../levels.ts';

/** Meant to be 60 to 68%, 45 to 50% and 10 to 16% of the points, and 40 to 65% for somebody quick: the rest is room for chance. */
describe('the badminton levels', () => {
  const of = (difficulty: 'easy' | 'normal' | 'hard', matches: number, player = USUAL): number => share(badmintonRules, 11, difficulty, player, matches);

  it('Easy is a win and Normal an even match for the people of the stored matches', () => {
    const [easy, normal] = [of('easy', 24), of('normal', 24)];
    expect(easy).toBeGreaterThan(0.57);
    expect(easy).toBeLessThan(0.72);
    expect(normal).toBeGreaterThan(0.42);
    expect(normal).toBeLessThan(0.55);
  }, 30_000);

  it('Hard is hard for them, and an even match for somebody quick and steady', () => {
    const [usual, quick] = [of('hard', 24), of('hard', 6, steady(0.09))];
    expect(usual).toBeGreaterThan(0.08);
    expect(usual).toBeLessThan(0.19);
    expect(quick).toBeGreaterThan(0.36);
    expect(quick).toBeLessThan(0.68);
  }, 30_000);

  it('a drop that fools the computer wins the point more often than one that does not', () => {
    const won = (difficulty: 'easy' | 'normal') => {
      const drops = { fooled: [0, 0], not: [0, 0] };
      let last: 'fooled' | 'not' | null = null; // the last hit, if it was the player's drop
      const createMatch: typeof badmintonRules.createMatch = (cfg) => {
        const m = badmintonRules.createMatch(cfg);
        const step = m.step.bind(m);
        m.step = (...args) => {
          const ev = step(...args);
          const fooled = ev.some((e) => e.type === 'fx' && e.name === 'fooled');
          for (const e of ev) {
            if (e.type === 'hit') {
              last = e.slot === 0 && e.kind === 'drop' ? (fooled ? 'fooled' : 'not') : null;
              if (last) drops[last][1]!++;
            } else if (e.type === 'point') {
              if (last && e.team === 0) drops[last][0]!++;
              last = null;
            }
          }
          return ev;
        };
        return m;
      };
      for (let seed = 1; seed <= 40; seed++) {
        simulateMatch({ game: { ...badmintonRules, createMatch }, length: 11, difficulty, pair: false, player: USUAL, drops: 0.3, seed });
      }
      const of = ([n, all]: number[]): number => n! / all!;
      return { fooled: of(drops.fooled), not: of(drops.not) };
    };
    const [easy, normal] = [won('easy'), won('normal')];
    expect(easy.fooled).toBeGreaterThan(easy.not + 0.2);
    expect(normal.fooled).toBeGreaterThan(normal.not + 0.03);
  }, 30_000);
});
