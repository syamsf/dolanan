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
    h.setChips([{ ...chips[0]!, ping: 9, way: 'direct' }]);
    expect(read(h)).toEqual(['59 fps', 'Ann 9 ms direct']);
    h.setFps(60, { way: 'relay' });
    h.setChips([{ ...chips[0]!, ping: 95, way: 'relay' }]);
    expect(read(h)).toEqual(['60 fps relay', 'Ann 95 ms relay']);
    h.setFps(null);
    h.setChips([{ ...chips[0]!, ping: 9, way: 'direct' }]);
    expect(read(h)).toEqual(['Ann']);
  });

  it('say how long this computer\u2019s own way takes, and by the dot when that is unsteady', () => {
    const h = new Hud();
    h.setFps(60, { ms: 31 });
    h.setChips([]);
    expect(read(h)).toEqual(['60 fps \u00b7 31 ms']);
    expect((h.root as unknown as Box).all('dot-green')).toHaveLength(1);
    h.setFps(60, { way: 'direct', ms: 31, unsteady: true });
    expect(read(h)).toEqual(['60 fps direct \u00b7 31 ms']);
    expect((h.root as unknown as Box).all('dot-yellow')).toHaveLength(1);
    h.setFps(60, { way: 'direct', ms: 31 });
    expect((h.root as unknown as Box).all('dot-yellow'), 'the same words, but steady again').toHaveLength(0);
    h.setFps(8, { ms: 31, unsteady: true });
    expect((h.root as unknown as Box).all('dot-red'), 'slower is worse').toHaveLength(1);
  });

  it('hint at what is wrong with a phone only beside its ping, and not beside something more urgent', () => {
    const h = new Hud();
    h.setFps(60);
    h.setChips([{ ...chips[0]!, hint: 'Old app' }, { ...chips[1]!, hint: 'Old app' }]);
    expect(read(h).slice(1)).toEqual(['Ann 48 ms \u00b7 Old app', 'Budi 112 ms \u00b7 Slow Wi-Fi']);
    expect((h.root as unknown as Box).all('noted'), 'such a chip would stand there without fps and ping too').toHaveLength(1);
    h.setFps(null);
    h.setChips([{ ...chips[0]!, hint: 'Old app' }]);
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

describe('a tip in a match with items', () => {
  const tip = (look: 'fire' | 'great', gold?: true) => ({ look, title: { key: 'tipTheirs', parts: { item: 'fire' } }, more: { key: 'fireAnswer' }, ...(gold ? { gold } : {}) });
  it('stands in its half until there is another or none, and is not there when the match has gone', () => {
    const h = new Hud();
    const [left, right] = (h.root as unknown as Box).all('tip') as [Box, Box];
    expect([left.hidden, right.hidden]).toEqual([true, true]);
    const fire = tip('fire');
    h.setTip(1, fire);
    expect([left.hidden, right.hidden, right.texts()]).toEqual([true, false, ['Fire from your opponent!', 'Swing earlier']]);
    expect(right.all('item-fire')).toHaveLength(1);
    const [card] = right.children;
    h.setTip(1, fire);
    expect(right.children[0], 'left alone while it is the same').toBe(card);
    h.setTip(1, tip('great', true));
    expect([right.all('gold').length, right.all('tip-great').length]).toEqual([1, 1]);
    h.hide();
    expect(right.hidden).toBe(true);
  });
  it('lets one see what is behind it', () => {
    const h = new Hud();
    h.setTip(0, tip('fire'));
    const box = (h.root as unknown as Box).all('tip')[0]!;
    Object.assign(box.children[0]!, { getBoundingClientRect: () => ({ left: 400, right: 800, top: 600, bottom: 680, width: 400, height: 80 }) });
    h.tipSeeThrough(0, [{ x: 600, y: 640 }]);
    expect(box.classList.contains('behind')).toBe(true);
    h.tipSeeThrough(0, [{ x: 600, y: 300 }]);
    expect(box.classList.contains('behind')).toBe(false);
  });
});
