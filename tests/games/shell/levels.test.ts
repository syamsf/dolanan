import { expect, it } from 'vitest';
import { LEVELS } from '../../../src/games/shell/dealer.ts';
import { ITEMS } from '../../../src/games/shell/rules.ts';
import { share } from './pretend.ts';

it.each([['easy', 0.7], ['normal', 0.5], ['hard', 0.35]] as const)('a player who counts and uses the clear things wins on %s about %f', (level, wins) => {
  const got = share(LEVELS[level], 2000);
  expect(got).toBeGreaterThan(wins - 0.04);
  expect(got).toBeLessThan(wins + 0.04);
}, 30_000);

// Beginning every load is worth a lot: two equals share 73 to 27. So whoever uses all nine well should win more often than not, on every level.
it('a player who uses all nine well wins more, and still less from level to level', () => {
  const [easy, normal, hard] = (['easy', 'normal', 'hard'] as const).map((l) => share(LEVELS[l], 2000, ITEMS)) as [number, number, number];
  expect(easy).toBeGreaterThan(normal + 0.05);
  expect(normal).toBeGreaterThan(hard + 0.05);
  expect(hard).toBeGreaterThan(0.45);
}, 30_000);
