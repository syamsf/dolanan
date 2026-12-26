import type { Difficulty, GameRules } from '../../src/core/game.ts';
import { simulateMatch, type SimPlayer } from '../../scripts/simPlayer.ts';

/** The share of the points a simulated player wins against the computer. */
export function share(game: GameRules, length: number, difficulty: Difficulty, player: SimPlayer, matches: number, pair = false): number {
  const points = [0, 0];
  for (let seed = 1; seed <= matches; seed++) {
    simulateMatch({ game, length, difficulty, pair, player, drops: 0, seed })!.points.forEach((p, team) => (points[team]! += p));
  }
  return points[0]! / (points[0]! + points[1]!);
}
