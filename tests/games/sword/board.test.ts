import { expect, it } from 'vitest';
import { timeText } from '../../../src/games/sword/board.ts';

it('writes the time of a round in minutes and whole seconds', () => {
  expect([0, 0.99, 9.2, 45, 60, 71.9].map(timeText)).toEqual(['0:00', '0:00', '0:09', '0:45', '1:00', '1:11']);
});
