import { describe, expect, it } from 'vitest';
import { simulateMatch, steady } from '../../scripts/simPlayer.ts';
import type { GameRules } from '../../src/core/game.ts';
import type { MatchLog } from '../../src/core/matchlog.ts';
import { badmintonRules } from '../../src/games/badminton/index.ts';
import { tennisRules } from '../../src/games/tennis/index.ts';

/** What became of the swings of a player who sees everything `delay` s late, on a screen set to `set`. */
function swings(game: GameRules, delay: number, set: number, late: number): { counted: number; lost: number; timing: number } {
  const out = { counted: 0, lost: 0, timing: 0 };
  const quiet = (): void => {};
  const log: MatchLog = {
    faced: quiet, planned: quiet, struck: quiet, serveMissed: quiet, serveAgain: quiet, point: quiet,
    swung: (_slot, how, timing) => {
      if (how === 'lag') out.lost++;
      if (how !== 'counted') return;
      out.counted++;
      out.timing += timing!;
    },
  };
  const player = { ...steady(0.01), late, reaction: { mean: 0, warned: 0, spread: 0 } };
  for (let seed = 1; seed <= 3; seed++) {
    simulateMatch({ game, length: game.id === 'tennis' ? 1 : 5, difficulty: 'normal', pair: false, player, drops: 0, seed, screen: { delay, set }, log });
  }
  return { ...out, timing: out.timing / out.counted };
}

describe.each([badmintonRules, tennisRules])('a screen that is late ($id)', (game) => {
  it('is made up for, also for swings near the end of the window', () => {
    for (const late of [0, 0.2]) {
      const r = swings(game, 0.2, 0.2, late);
      expect(r.counted).toBeGreaterThan(10);
      expect(r.lost).toBe(0);
      expect(r.timing).toBeCloseTo(late, 1);
    }
  });

  it('makes every swing late when it is not set', () => {
    expect(swings(game, 0.1, 0, 0).timing).toBeGreaterThan(0.08);
  });
});
