import { describe, expect, it } from 'vitest';
import { halvesFor, calloutFor, Callouts, LONG_RALLY } from '../../src/core/callouts.ts';
import type { GameEvent } from '../../src/core/game.ts';

const hit: GameEvent = { type: 'hit', slot: 0, quality: 'good', label: '', hard: false, pos: { x: 0, y: 1, z: 0 } };
const point = (team: 0 | 1): GameEvent => ({ type: 'point', team });
const toast = (text: string): GameEvent => ({ type: 'toast', text });
/** A rally of `n` hits, one per frame. */
const rally = (n: number): Callouts => {
  const c = new Callouts();
  for (let i = 0; i < n; i++) c.take([hit], false, true);
  return c;
};

describe('Callouts', () => {
  it('names the winner of a point: from the player\'s side in solo, by team otherwise', () => {
    expect(rally(3).take([point(0)], false, true)).toEqual({ text: 'Your point!', team: 0 });
    expect(rally(3).take([point(1)], false, true)).toEqual({ text: 'Rival scores', team: 1 });
    expect(rally(3).take([point(0)], false, false)).toEqual({ text: 'Point, Team A', team: 0 });
    expect(rally(3).take([point(1)], false, false)).toEqual({ text: 'Point, Team B', team: 1 });
  });

  it('celebrates a rally of 8 hits or more instead, whoever won it', () => {
    expect(LONG_RALLY).toBe(8);
    expect(rally(7).take([point(1)], false, true)).toEqual({ text: 'Rival scores', team: 1 });
    expect(rally(8).take([point(1)], false, true)).toEqual({ text: '8-shot rally!', team: 1 });
    expect(rally(13).take([point(0)], false, false)).toEqual({ text: '13-shot rally!', team: 0 });
  });

  it('a fault, let or game message wins over the point, in either order', () => {
    expect(rally(1).take([point(1), toast('Double fault')], false, true)).toEqual({ text: 'Double fault', team: 1 });
    expect(rally(1).take([toast('Double fault'), point(1)], false, true)).toEqual({ text: 'Double fault', team: 1 });
  });

  it('keeps whose good news a message is', () => {
    expect(rally(0).take([{ type: 'toast', text: 'HIT!', team: 1 }], false, true)).toEqual({ text: 'HIT!', team: 1 });
    expect(rally(0).take([{ type: 'toast', text: 'SPLASH!', team: 0 }, point(0)], false, true)).toEqual({ text: 'SPLASH!', team: 0 });
    expect(rally(0).take([{ type: 'toast', text: 'HIT!', team: 1 }, toast('CLASH!')], false, true)).toEqual({ text: 'CLASH!', team: null });
  });

  it('says nothing when nothing happened', () => {
    expect(rally(0).take([], false, true)).toBeNull();
    expect(rally(2).take([hit], false, true)).toBeNull();
  });

  it('counts hits, keeps the count through the point, and starts over at the next serve', () => {
    const c = rally(5);
    expect(c.rally).toBe(5);
    c.take([point(0)], false, true);
    expect(c.rally).toBe(5);
    c.take([], true, true);
    expect(c.rally).toBe(0);
  });

  it('a faulted serve does not count towards the next one', () => {
    const c = new Callouts();
    c.take([hit], false, true);
    c.take([toast('Fault')], true, true);
    c.take([hit], false, true);
    expect(c.rally).toBe(1);
  });
});

it('keeps the small words below a message', () => {
  expect(new Callouts().take([{ type: 'toast', text: '8 pins', note: 'So close' }], false, true)).toEqual({ text: '8 pins', team: null, note: 'So close' });
  expect(new Callouts().take([{ type: 'toast', text: 'STRIKE!', big: true }], false, true)).toEqual({ text: 'STRIKE!', team: null, big: true });
});

it('keeps the words for the other side of a message', () => {
  const c = new Callouts();
  expect(c.take([{ type: 'toast', text: 'BLOCK! HIT NOW', team: 1, other: 'BLOCKED' }], false, false)).toEqual({ text: 'BLOCK! HIT NOW', team: 1, other: 'BLOCKED' });
  expect(calloutFor({ text: 'BLOCK! HIT NOW', team: 1, other: 'BLOCKED' }, [{ side: 0, camera: 'solo' }])).toBe('BLOCKED');
  expect(calloutFor({ text: 'BLOCK! HIT NOW', team: 1, other: 'BLOCKED' }, [{ side: 1, camera: 'solo' }])).toBe('BLOCK! HIT NOW');
  expect(calloutFor({ text: 'BLOCK! HIT NOW', team: 1, other: 'BLOCKED' }, [{ side: 0, camera: 'half' }, { side: 1, camera: 'half' }])).toBe('BLOCK! HIT NOW');
  expect(calloutFor({ text: 'HIT!', team: 1 }, [{ side: 0, camera: 'solo' }])).toBe('HIT!');
});

it('gives each half of a split screen its own words, where a game asks for that', () => {
  const both = [{ side: 0, camera: 'half' }, { side: 1, camera: 'half' }] as const;
  const c = new Callouts().take([{ type: 'toast', text: 'Down!', team: 1, other: 'Get up!', each: true }], false, false)!;
  expect(halvesFor(c, both)).toEqual(['Get up!', 'Down!']);
  expect(halvesFor(c, [{ side: 1, camera: 'solo' }])).toBeNull();
  expect(halvesFor({ text: 'BLOCK!', team: 1, other: 'BLOCKED' }, both)).toBeNull(); // the sword's stay as they are
});
