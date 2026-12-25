import { expect, it } from 'vitest';
import { boardRows, isTen, windText } from '../../../src/games/archery/board.ts';
import type { ArcheryView } from '../../../src/games/archery/match.ts';

const NAMES = new Map([[0, 'Ann'], [2, 'Computer']]);
type Part = Pick<ArcheryView, 'phase' | 'slot' | 'slots' | 'target' | 'targetCount' | 'arrow' | 'scores'>;
const view = (o: Partial<Part> = {}): Part => ({
  phase: 'aim', slot: 2, slots: [0, 2], target: 1, targetCount: 3, arrow: 1, scores: new Map([[0, [[10, 0, 7], [9, 8, 10], []]], [2, [[5, 5, 5], [10], []]]]), ...o,
});

it('shows this target\u2019s arrows and the total of all, in the order of the players', () => {
  expect(boardRows(view(), NAMES)).toEqual([
    { slot: 0, name: 'Ann', up: false, arrows: ['9', '8', '10'], next: -1, golden: false, total: '44' },
    { slot: 2, name: 'Computer', up: true, arrows: ['10', '', ''], next: 1, golden: false, total: '25' },
  ]);
});

it('writes a miss as a miss, and has nobody up once it is over', () => {
  const rows = boardRows(view({ phase: 'over', target: 0 }), NAMES);
  expect(rows[0]!.arrows).toEqual(['10', 'M', '7']);
  expect(rows.some((r) => r.up || r.next >= 0)).toBe(false);
});

it('marks the last arrow at the last target as the golden one', () => {
  expect(boardRows(view({ target: 2 }), NAMES).map((r) => r.golden)).toEqual([true, true]);
  expect([0, 1, 2].map((i) => isTen({ arrows: ['10', '20', '20'], golden: true }, i))).toEqual([true, false, true]);
  expect(isTen({ arrows: ['', '', '10'], golden: true }, 2)).toBe(false);
  expect(isTen({ arrows: ['', '', '10'], golden: false }, 2)).toBe(true);
});

it('has words for the wind', () => {
  expect(windText(0)).toBe('No wind');
  expect(windText(2.4)).toBe('2.4 m/s');
  expect(windText(-3)).toBe('3.0 m/s');
});
