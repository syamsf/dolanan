import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import { chanceLive, eject, loadGun, newTable, sawOff, shoot, type ShellKind } from '../../../src/games/shell/rules.ts';

const table = (over: Partial<ReturnType<typeof newTable>> = {}) => ({ ...newTable([0, 2]), ...over });
const saw = (id: number) => ({ id, kind: 'saw' as const });

describe('loading', () => {
  it('loads five, two or three of them live, in any order', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 400; seed++) {
      const t = newTable([0, 2]);
      loadGun(t, createRng(seed));
      expect(t.shells).toHaveLength(5);
      expect([2, 3]).toContain(t.shells.filter((s) => s === 'live').length);
      seen.add(t.shells.join());
    }
    expect(seen.size).toBe(20); // 10 orders of each
  });
  it('gives the player a saw when they have none, and Dalang nothing', () => {
    const t = newTable([0, 2]);
    loadGun(t, createRng(1));
    expect(t.seats.map((s) => s.items.length)).toEqual([1, 0]);
    const first = t.seats[0]!.items[0]!.id;
    loadGun(t, createRng(2));
    expect(t.seats[0]!.items).toEqual([saw(first)]);
    sawOff(t, 0, first);
    loadGun(t, createRng(3));
    expect(t.seats[0]!.items).toHaveLength(1);
    expect(t.seats[0]!.items[0]!.id).not.toBe(first);
  });
  it('clears the table and makes the barrel whole', () => {
    const t = table({ spent: ['live'], sawn: true });
    loadGun(t, createRng(1));
    expect([t.spent, t.sawn]).toEqual([[], false]);
  });
});

describe('a shot', () => {
  // sawn, shell, at whom -> lost, again
  it.each([
    [false, 'live', 2, 1, false], [false, 'blank', 2, 0, false], [false, 'live', 0, 1, false], [false, 'blank', 0, 0, true],
    [true, 'live', 2, 2, false], [true, 'blank', 0, 0, true],
  ] as const)('sawn %s, %s, at %i', (sawn, kind, at, lost, again) => {
    const t = table({ shells: [kind], sawn });
    expect(shoot(t, 0, at)).toEqual({ kind, lost, again, out: false });
    expect(t.seats.find((s) => s.slot === at)!.lamps).toBe(3 - lost);
    expect(eject(t)).toBe(kind);
    expect([t.shells, t.spent, t.sawn]).toEqual([[], [kind], false]);
  });
  it('takes no more lamps than there are, and says who is out', () => {
    const t = table({ shells: ['live'], sawn: true });
    t.seats[1]!.lamps = 1;
    expect(shoot(t, 0, 2)).toEqual({ kind: 'live', lost: 1, again: false, out: true });
    expect(t.seats[1]!.lamps).toBe(0);
  });
});

describe('the saw', () => {
  it('is used once, and a second one not on the same barrel', () => {
    const t = table({ shells: ['live'] });
    t.seats[0]!.items = [saw(1), saw(2)];
    expect(sawOff(t, 0, 1)).toBe(true);
    expect([t.sawn, t.seats[0]!.items]).toEqual([true, [saw(2)]]);
    expect(sawOff(t, 0, 2)).toBe(false);
    expect(t.seats[0]!.items).toEqual([saw(2)]);
  });
  it('has to be theirs', () => {
    const t = table({ shells: ['live'] });
    t.seats[0]!.items = [saw(1)];
    expect(sawOff(t, 2, 1)).toBe(false);
    expect([t.sawn, t.seats[0]!.items]).toEqual([false, [saw(1)]]);
  });
});

it('knows the chance from what was loaded and what was fired', () => {
  const t = table({ shells: ['live', 'blank', 'live', 'blank', 'live'] as ShellKind[] });
  expect(chanceLive(t)).toBeCloseTo(0.6);
  eject(t);
  expect(chanceLive(t)).toBeCloseTo(0.5);
  expect(chanceLive(table({ shells: ['blank'] }))).toBe(0);
});
