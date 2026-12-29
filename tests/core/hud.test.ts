import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SideItems } from '../../src/core/game.ts';
import { Hud, type Chip } from '../../src/core/ui.ts';
import { Box, page } from '../games/shell/page.ts';

beforeEach(() => { page(); vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const chips: Chip[] = [
  { name: 'Ann', team: 0, latency: 'green', connected: true, ping: 48 },
  { name: 'Budi', team: 1, latency: 'yellow', connected: true, ping: 112, note: 'Slow Wi-Fi' },
  { name: 'Keyboard', team: 1, latency: 'none', connected: true },
];
const read = (h: Hud): string[] => (h.root as unknown as Box).all('chips')[0]!.children.map((c) => c.texts().join(' '));

describe('the names in the corner of a match', () => {
  it('stand there with fps and ping', () => {
    const h = new Hud();
    h.setFps(59);
    h.setChips(chips);
    expect(read(h)).toEqual(['59 fps', 'Ann 48 ms', 'Budi 112 ms \u00b7 Slow Wi-Fi', 'Keyboard']);
    h.setFps(8);
    expect(read(h)[0]).toBe('8 fps');
    expect((h.root as unknown as Box).all('dot-red')).toHaveLength(1);
  });

  it('say who is on a direct line, only with the ping', () => {
    const h = new Hud();
    h.setFps(59);
    h.setChips([{ ...chips[0]!, ping: 9, direct: true }]);
    expect(read(h)).toEqual(['59 fps', 'Ann 9 ms direct']);
    h.setFps(null);
    h.setChips([{ ...chips[0]!, ping: 9, direct: true }]);
    expect(read(h)).toEqual(['Ann']);
  });

  it('stand there without them when they are turned off, and before there is a count', () => {
    const h = new Hud();
    h.setFps(null);
    h.setChips(chips);
    expect(read(h)).toEqual(['Ann', 'Budi \u00b7 Slow Wi-Fi', 'Keyboard']);
    h.setFps(59);
    h.setChips(chips);
    expect(read(h)).toHaveLength(4);
    h.setFps(null);
    h.setChips(chips);
    expect(read(h)).toHaveLength(3);
  });

  it('are left alone as long as nothing changes', () => {
    const h = new Hud();
    const row = (): Box => (h.root as unknown as Box).all('chips')[0]!;
    h.setChips(chips);
    const [one] = row().children;
    h.setChips(chips.map((c) => ({ ...c, ping: 200 })));
    expect(row().children[0], 'a ping that nobody sees').toBe(one);
  });
});

describe('the place for an item beside the points', () => {
  const score = (items?: [SideItems, SideItems]) => ({ games: null, points: ['3', '4'] as [string, string], serving: 0 as const, ...(items ? { items } : {}) });
  const places = (h: Hud): string[] => (h.root as unknown as Box).all('item').map((e) => `${e.className}|${e.attributes['aria-label'] ?? ''}`);
  it('is there only in a match with items, and shows what a side holds', () => {
    const h = new Hud();
    h.setScore(['Ann', 'Ben'], score());
    expect(places(h)).toEqual([]);
    const none = { held: [], power: 0 };
    h.setScore(['Ann', 'Ben'], score([none, none]));
    expect(places(h)).toEqual(['item|', 'item|', 'item|', 'item|']);
    h.setScore(['Ann', 'Ben'], score([{ held: ['fire'], power: 0 }, none]));
    expect(places(h)).toEqual(['item item-fire fresh|Fire', 'item|', 'item|', 'item|']);
    h.setScore(['Ann', 'Ben'], { ...score([{ held: ['fire'], power: 0 }, none]), points: ['4', '4'] });
    expect(places(h).slice(0, 2), 'it is still the same one').toEqual(['item item-fire|Fire', 'item|']);
    h.setScore(['Ann', 'Ben'], score([{ held: ['fire', 'glue'], set: true, power: 0 }, none]));
    expect(places(h).slice(0, 2), 'set for the next hit').toEqual(['item item-fire set|Fire', 'item item-glue fresh set|Glue']);
    const meters = (): string[] => (h.root as unknown as Box).all('meter').map((e) => `${e.className} ${(e.style as unknown as { width: string }).width}`);
    h.setScore(['Ann', 'Ben'], score([{ held: [], power: 40 }, { held: [], power: 100, great: true }]));
    expect(meters()).toEqual(['meter 40%', 'meter full set 100%']);
    h.setScore(['Ann', 'Ben'], score());
    expect(meters()).toEqual([]);
  });
});

it('says something at the bottom for four seconds', () => {
  const h = new Hud();
  const box = (h.root as unknown as Box).all('notice')[0]!;
  expect(box.hidden).toBe(true);
  h.notice('The picture is now simpler');
  expect([box.hidden, box.texts()]).toEqual([false, ['The picture is now simpler']]);
  vi.advanceTimersByTime(3900);
  expect(box.hidden).toBe(false);
  vi.advanceTimersByTime(200);
  expect(box.hidden).toBe(true);
});
