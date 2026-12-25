import { expect, it } from 'vitest';
import { sheetRows } from '../../../src/games/bowling/board.ts';
import type { BowlingView } from '../../../src/games/bowling/match.ts';
import { frames } from '../../../src/games/bowling/scoring.ts';

const NAMES = new Map([[0, 'Ann'], [2, 'Computer']]);
const view = (a: number[], b: number[], o: Partial<BowlingView> = {}): BowlingView => ({
  phase: 'aim', t: 0, slot: 0, slots: [0, 2], frame: 1, ball: 0, frameCount: 3, aim: { x: 0, angle: 0 }, throwing: null, rolling: null, pins: [], standing: [],
  sheets: new Map([[0, frames(a, 3)], [2, frames(b, 3)]]), result: null, quick: false, hit: false, tense: null, replay: null, winners: null, course: null, ...o,
});

it('writes a strike in the second box, and leaves a total open while a bonus is to come', () => {
  const [ann, computer] = sheetRows(view([10], [3, 4]), NAMES);
  expect(ann).toMatchObject({ name: 'Ann', up: true, total: '0' });
  expect(ann!.frames).toEqual([
    { boxes: ['', 'X'], total: '', now: false }, { boxes: ['', ''], total: '', now: true }, { boxes: ['', '', ''], total: '', now: false },
  ]);
  expect(computer).toMatchObject({ name: 'Computer', up: false, total: '7' });
  expect(computer!.frames[0]).toEqual({ boxes: ['3', '4'], total: '7', now: false });
});

it('has three boxes in the last frame, and nobody up once it is over', () => {
  const [ann] = sheetRows(view([1, 2, 3, 4, 10, 10, 9], [], { frame: 2, phase: 'over' }), NAMES);
  expect(ann!.frames[2]).toEqual({ boxes: ['X', 'X', '9'], total: '39', now: false });
  expect(ann!.up).toBe(false);
});
