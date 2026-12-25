import { expect, it } from 'vitest';
import { noteOn } from '../../../src/games/bowling/notes.ts';

const FULL = Array<boolean>(10).fill(true);
const only = (...pins: number[]): boolean[] => FULL.map((_, i) => pins.includes(i + 1));

it('says of the first ball where it met the pins', () => {
  const note = (met: number, left = only(7), curve = 0): string | null => noteOn({ stood: FULL, left, fresh: true, met, curve });
  expect(note(0.01)).toBe('Dead centre: step a little to the side');
  expect(note(-0.07)).toBe('So close');
  expect(note(0.2)).toBe('Too far right');
  expect(note(-0.6, FULL)).toBe('Too far left');
  expect(note(0.07, only())).toBe('Perfect line');
  expect(note(0.07, only(), 0.8)).toBe('Big curve');
  expect(note(0.07, only(), -0.8)).toBe('Big curve');
});

it('says of the second only which way it missed, from the nearest pin', () => {
  const note = (stood: boolean[], left: boolean[], met: number): string | null => noteOn({ stood, left, fresh: false, met, curve: 0 });
  expect(note(only(7, 10), only(7, 10), 0.2)).toBe('Too far left'); // of the right one
  expect(note(only(7), only(7), 0)).toBe('Too far right');
  expect(note(only(7, 10), only(7), 0.45)).toBeNull();
  expect(note(only(7), only(), -0.45)).toBeNull();
});
