import { describe, expect, it } from 'vitest';
import { Bags, rivalsOf, toldOf } from '../../src/core/bags.ts';
import type { ItemKind } from '../../src/core/game.ts';

const NOW = { behind: false, last: false };
/** Until they hold just these. */
function holding(want: readonly ItemKind[], slots = [0, 2]): Bags {
  for (let seed = 1; seed < 500; seed++) {
    const b = new Bags(slots, seed);
    for (const _ of want) b.win(0, NOW);
    if (b.holds(0).join() === want.join()) return b;
  }
  throw new Error(`never ${want.join()}`);
}

describe('what a player holds', () => {
  it('is two at most', () => {
    const b = new Bags([0, 2], 1);
    expect(b.win(0, NOW)).not.toBeNull();
    expect(b.win(0, NOW)).not.toBeNull();
    expect(b.win(0, NOW)).toBeNull();
    expect(b.holds(0)).toHaveLength(2);
    expect(b.holds(2)).toEqual([]);
  });

  it('goes only when it was said, and that can be taken back', () => {
    const b = holding(['fire']);
    expect(b.spend(0, [2])).toBeNull();
    b.press(0);
    b.press(0);
    expect(b.spend(0, [2])).toBeNull();
    b.press(0);
    expect(b.view.get(0)).toEqual({ held: ['fire'], power: 0, set: true });
    expect(b.spend(0, [2])).toEqual({ items: ['fire'], great: false, to: null });
    expect(b.view.get(0)).toEqual({ held: [], power: 0 });
    expect(b.meet(2)).toEqual([]);
  });

  it('cannot be set when there is nothing', () => {
    const b = new Bags([0, 2], 1);
    b.press(0);
    expect(b.isSet(0)).toBe(false);
  });

  it('goes to the first of the rivals if it is for one, once', () => {
    const b = holding(['wind', 'fire'], [0, 1, 2]);
    b.press(0);
    expect(b.spend(0, [2, 1])).toEqual({ items: ['wind', 'fire'], great: false, to: 2 });
    expect(b.meet(1)).toEqual([]);
    expect(b.meet(2)).toEqual([{ kind: 'wind', from: 0 }]);
    expect(b.meet(2)).toEqual([]);
  });

  it('stays when it is for a rival and none has a turn left', () => {
    const b = holding(['glue', 'twin']);
    b.press(0);
    expect(b.spend(0, [])).toEqual({ items: ['twin'], great: false, to: null });
    expect(b.holds(0)).toEqual(['glue']);
    b.press(0);
    expect(b.spend(0, [])).toBeNull();
    expect(b.holds(0)).toEqual(['glue']);
  });

  it('comes to nobody more than twice over', () => {
    const b = new Bags([0, 1, 2, 3], 5);
    for (let i = 0; i < 40; i++) for (const s of [0, 1, 3]) {
      b.win(s, NOW);
      b.press(s);
      b.spend(s, [2]);
    }
    const all = b.meet(2);
    expect(all.filter((c) => c.kind === 'wind')).toHaveLength(2);
    expect(all.filter((c) => c.kind === 'glue')).toHaveLength(2);
  });
});

describe('who gets what', () => {
  const send = (b: Bags, from: number, items: ItemKind[], rivals: number[]): number | null | undefined => {
    (b as any).of(from).held = items;
    (b as any).of(from).set = true;
    return b.spend(from, rivals)?.to;
  };
  it('never takes an item from somebody without giving it to a rival: who has enough of it already is passed over', () => {
    const b = new Bags([0, 1, 2, 3], 1);
    expect([send(b, 0, ['wind'], [3, 2]), send(b, 1, ['wind'], [3, 2]), send(b, 2, ['wind'], [3, 0])]).toEqual([3, 3, 0]);
    expect(send(b, 1, ['wind'], [3])).toBeUndefined();
    expect(b.holds(1)).toEqual(['wind']);
    expect(send(b, 1, ['fire', 'wind'], [3])).toBeNull(); // one's own goes all the same
    expect(b.holds(1)).toEqual(['wind']);
  });
  it('tells all who sent something, each once', () => {
    expect(toldOf(3, [{ kind: 'wind', from: 0 }, { kind: 'glue', from: 1 }, { kind: 'wind', from: 0 }], -1)).toEqual({ slot: 3, from: [0, 1], items: ['wind', 'glue', 'wind'], blows: -1 });
    expect(toldOf(3, [], 0)).toBeNull();
  });
});

describe('the box', () => {
  const share = (o: { behind: boolean; last: boolean }): number => {
    let own = 0;
    for (let seed = 0; seed < 1000; seed++) if (['fire', 'twin'].includes(new Bags([0, 2], seed * 7919).win(0, o)!)) own++;
    return own / 1000;
  };
  it('has as much for a rival as for oneself, and more for oneself when well behind', () => {
    expect(share(NOW)).toBeCloseTo(0.5, 1);
    expect(share({ behind: true, last: false })).toBeCloseTo(0.75, 1);
  });
  it('has nothing for a rival once none has a turn left', () => {
    expect(share({ behind: false, last: true })).toBe(1);
  });
});

describe('the bar', () => {
  it('says once that it is full, and makes the next one great without using the items', () => {
    const b = holding(['fire']);
    b.press(0);
    expect(b.raise(0)).toBe(false);
    expect(b.fill(0, 60)).toBe(false);
    expect(b.fill(0, 60)).toBe(true);
    expect(b.fill(0, 60)).toBe(false);
    expect(b.view.get(0)!.power).toBe(100);
    expect(b.raise(0)).toBe(true);
    expect(b.raise(0)).toBe(false);
    expect(b.spend(0, [2])).toEqual({ items: [], great: true, to: null });
    expect(b.view.get(0)).toEqual({ held: ['fire'], power: 0, set: true });
  });
});

describe('who is hit', () => {
  const points: Record<number, number> = { 0: 30, 1: 50, 2: 40, 3: 40 };
  const who = (slot: number, may: (s: number) => boolean = () => true): number[] => rivalsOf(slot, [0, 1, 2, 3], (s) => points[s]!, may);
  it('is whoever is in front, or the next one if that is oneself', () => {
    expect(who(0)[0]).toBe(1);
    expect(who(1)[0]).toBe(2);
    expect(who(3)).toEqual([1, 2, 0]);
  });
  it('is never one without a turn left', () => {
    expect(who(0, (s) => s === 3)).toEqual([3]);
    expect(who(0, () => false)).toEqual([]);
  });
  it('is the one whose turn is sooner when they are level', () => {
    expect(rivalsOf(2, [0, 1, 2, 3], () => 0, () => true)).toEqual([3, 0, 1]);
  });
});
