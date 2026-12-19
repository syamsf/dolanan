import type { GameRules } from '../../core/game.ts';
import { BadmintonMatch } from './match.ts';

/** Everything but the scene. `cfg.length` is the points to win (rally scoring, win by 2). */
export const badmintonRules: GameRules = {
  id: 'badminton',
  name: 'Badminton',
  lengths: [{ value: 11, label: '11 points' }, { value: 15, label: '15 points' }, { value: 21, label: '21 points' }],
  defaultLength: 21,
  lengthTitle: 'Points',
  serve: 'swing',
  createMatch: (c) => new BadmintonMatch(c),
};
