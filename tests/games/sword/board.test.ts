import { expect, it } from 'vitest';
import { hintFor, timeText } from '../../../src/games/sword/board.ts';
import type { SwordView } from '../../../src/games/sword/match.ts';

it('writes the time of a round in minutes and whole seconds', () => {
  expect([0, 0.99, 9.2, 45, 60, 71.9].map(timeText)).toEqual(['0:00', '0:00', '0:09', '0:45', '1:00', '1:11']);
});

it('tells those who hold a phone what to do before a round', () => {
  const at = (o: { live?: boolean; aimed?: boolean; round?: number; phase?: string; human?: boolean }): string => hintFor({
    phase: o.phase ?? 'salute', round: o.round ?? 1,
    fighters: [{ live: o.live ?? true, aimed: o.aimed ?? false, human: true }, { live: false, aimed: true, human: o.human ?? false }],
  } as unknown as SwordView);
  expect(at({})).toBe('Point your sword at the other one\nHold on tight. Keep two big steps away from everyone.');
  expect(at({ human: true })).toContain('away from each other.');
  expect(at({ round: 2 })).toBe('Point your sword at the other one');
  expect(at({ round: 2, aimed: true })).toBe('Ready!');
  expect(at({ live: false })).toBe('');
  expect(at({ phase: 'fight' })).toBe('');
});
