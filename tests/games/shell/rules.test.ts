import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import {
  alive, deal, eject, FULL, ITEMS, loadGun, newTable, nextUp, shoot, startRound, take, takeable, use, whyNot,
  type ItemKind, type No, type Round, type Seat, type Shell, type ShellKind, type Table, type Thing,
} from '../../../src/games/shell/rules.ts';

let ids = 1000;
const shells = (...kinds: ShellKind[]): Shell[] => kinds.map((kind) => ({ id: ++ids, kind, turned: false }));
const things = (...kinds: ItemKind[]): Thing[] => kinds.map((kind) => ({ id: ++ids, kind }));
const NONE = new Set<number>();
const L: ShellKind = 'live';
const B: ShellKind = 'blank';
/** Slot 0 has `mine`, slot 2 `his`. */
function table(o: Partial<Table> & { mine?: ItemKind[]; his?: ItemKind[]; me?: Partial<Seat>; him?: Partial<Seat> } = {}): Table {
  const { mine = [], his = [], me, him, ...over } = o;
  const t = { ...newTable([0, 2], over.round ?? 2), ...over };
  t.seats = [{ ...t.seats[0]!, items: things(...mine), ...me }, { ...t.seats[1]!, items: things(...his), ...him }];
  return t;
}
const count = (all: readonly Shell[], kind: ShellKind): number => all.filter((s) => s.kind === kind).length;

describe('loads', () => {
  const loads = (round: Round, n: number, seed: number): Table[] => {
    const t = newTable([0, 2], round);
    const rng = createRng(seed);
    return Array.from({ length: n }, () => { loadGun(t, rng); return structuredClone(t); });
  };
  it('as the round says, then by chance', () => {
    const sizes = new Set<number>();
    const odd = new Set<number>();
    const orders = new Set<string>();
    for (let seed = 0; seed < 700; seed++) {
      const one = loads(1, 3, seed);
      expect(one.slice(0, 2).map((t) => t.told)).toEqual([{ live: 1, blank: 2 }, { live: 3, blank: 2 }]);
      orders.add(one[0]!.shells.map((s) => s.kind).join());
      const two = loads(2, 2, seed);
      expect(two[0]!.told).toEqual({ live: 1, blank: 1 });
      for (const t of [one[2]!, two[1]!, ...loads(3, 2, seed)]) {
        const { live, blank } = t.told;
        sizes.add(live + blank);
        expect(Math.abs(live - blank)).toBeLessThanOrEqual(1);
        if (live !== blank) odd.add(live - blank);
      }
      for (const t of [...one, ...two]) expect([count(t.shells, L), count(t.shells, B)]).toEqual([t.told.live, t.told.blank]);
    }
    expect([...sizes].sort()).toEqual([2, 3, 4, 5, 6, 7, 8]);
    expect(odd.size).toBe(2);
    expect(orders.size).toBe(3);
  });
  it('clears the table, makes the barrel whole and takes the cuffs off', () => {
    const t = table({ spent: shells(L), sawn: true, me: { tied: 'freed' }, him: { tied: 'tied' } });
    loadGun(t, createRng(1));
    expect([t.spent, t.sawn, t.seats.map((s) => s.tied), t.loads]).toEqual([[], false, [null, null], 1]);
  });
  it('tells the same numbers whatever becomes of the shells', () => {
    const t = table({ mine: ['coin'] });
    loadGun(t, createRng(1));
    const told = { ...t.told };
    use(t, 0, t.seats[0]!.items[0]!.id, NONE, createRng(1));
    eject(t, true);
    expect(t.told).toEqual(told);
  });
});

describe('a hand-out', () => {
  it('is 0, 2 or 4 things of the round, two of a kind at most', () => {
    const seen: Record<Round, Set<ItemKind>> = { 1: new Set(), 2: new Set(), 3: new Set() };
    for (let seed = 0; seed < 500; seed++) for (const round of [1, 2, 3] as const) {
      const t = newTable([0, 2], round);
      for (const { got, lost } of deal(t, createRng(seed))) {
        expect([got.length, lost]).toEqual([[0, 2, 4][round - 1], 0]);
        for (const { kind } of got) {
          seen[round].add(kind);
          expect(got.filter((x) => x.kind === kind).length).toBeLessThanOrEqual(2);
        }
      }
    }
    expect([...seen[2]].sort()).toEqual([...ITEMS.slice(0, 5)].sort());
    expect(seen[3].size).toBe(9);
  });
  it('stops at 20, and says how many did not fit', () => {
    const t = table({ round: 3, mine: Array<ItemKind>(19).fill('tea') });
    const [mine, his] = deal(t, createRng(1));
    expect([mine!.got.length, mine!.lost, t.seats[0]!.items.length]).toEqual([1, 3, FULL]);
    expect([his!.got.length, his!.lost]).toEqual([4, 0]);
  });
  it('is kept over a load, not over a round', () => {
    const t = newTable([0, 2], 2);
    deal(t, createRng(1));
    loadGun(t, createRng(1));
    deal(t, createRng(2));
    expect(t.seats.map((s) => s.items.length)).toEqual([4, 4]);
    expect(new Set(t.seats.flatMap((s) => s.items.map((x) => x.id))).size).toBe(8);
    startRound(t, 3);
    expect([t.round, t.loads, t.seats.map((s) => [s.lamps, s.max, s.items.length])]).toEqual([3, 0, [[4, 4, 0], [4, 4, 0]]]);
  });
  it('begins with 2, 4 and 4 lamps', () => {
    expect(([1, 2, 3] as const).map((r) => newTable([0, 2], r).seats[0]!.lamps)).toEqual([2, 4, 4]);
  });
});

describe('a shot', () => {
  // sawn, shell, at whom -> lost, again
  it.each([
    [false, L, 2, 1, false], [false, B, 2, 0, false], [false, L, 0, 1, false], [false, B, 0, 0, true],
    [true, L, 2, 2, false], [true, B, 0, 0, true],
  ] as const)('sawn %s, %s, at %i', (sawn, kind, at, lost, again) => {
    const t = table({ shells: shells(kind), sawn });
    expect(shoot(t, 0, at)).toEqual({ kind, lost, again, out: false });
    expect(t.seats.find((s) => s.slot === at)!.lamps).toBe(4 - lost);
    expect(eject(t, true).kind).toBe(kind);
    expect([t.shells, t.spent.map((s) => s.kind), t.sawn]).toEqual([[], [kind], false]);
  });
  it.each([[1, true], [2, true], [3, false]] as const)('at the last lamp in round %i: out is %s', (round, out) => {
    const t = table({ round, shells: shells(L), sawn: true, him: { lamps: 1 } });
    expect(shoot(t, 0, 2)).toEqual({ kind: L, lost: 1, again: false, out });
    expect([t.seats[1]!.lamps, t.seats[1]!.dark, alive(t.seats[1]!)]).toEqual([0, !out, !out]);
  });
  it('in the dark ends it, but only a live one', () => {
    const t = table({ round: 3, shells: shells(B, L), him: { lamps: 0, dark: true } });
    expect(shoot(t, 0, 2)).toMatchObject({ lost: 0, out: false });
    eject(t, true);
    expect(shoot(t, 0, 2)).toMatchObject({ lost: 0, out: true });
    expect(alive(t.seats[1]!)).toBe(false);
  });
  it('is not to be had from an empty gun', () => {
    const t = table({ shells: shells(L), sawn: true });
    eject(t, false);
    expect(t.shells).toEqual([]);
    expect(() => shoot(t, 0, 2)).toThrow('the gun is empty');
  });
});

describe('each thing', () => {
  const uses = (t: Table, seen: ReadonlySet<number> = NONE, seed = 1) => use(t, 0, t.seats[0]!.items[0]!.id, seen, createRng(seed));
  it.each([L, B])('magnifier: shows a %s shell in the chamber', (kind) => {
    const t = table({ mine: ['magnifier'], shells: shells(kind, L, B) });
    expect(uses(t)).toEqual({ kind: 'magnifier', shell: t.shells[0] });
    expect([t.shells.length, t.seats[0]!.items]).toEqual([3, []]);
  });
  it.each([[1, 2, 1], [4, 4, 0]])('matches: from %i lamps to %i', (from, to, lit) => {
    const t = table({ mine: ['matches'], me: { lamps: from } });
    expect(uses(t)).toEqual({ kind: 'matches', lit });
    expect([t.seats[0]!.lamps, t.seats[0]!.items]).toEqual([to, []]);
  });
  it('saw, once on a barrel', () => {
    const t = table({ mine: ['saw', 'saw'], shells: shells(L) });
    expect(uses(t)).toEqual({ kind: 'saw' });
    expect(t.sawn).toBe(true);
    expect(uses(t)).toBeNull();
    expect(t.seats[0]!.items).toHaveLength(1);
  });
  it.each([[L, B], [B, L]])('coin: turns %s to %s, and back', (from, to) => {
    const t = table({ mine: ['coin', 'coin'], shells: shells(from, L) });
    uses(t);
    expect(t.shells[0]).toMatchObject({ kind: to, turned: true });
    uses(t);
    expect(t.shells[0]).toMatchObject({ kind: from, turned: false });
  });
  it('tea: nothing yet, the shell comes out with the pump, and the saw stays on', () => {
    const t = table({ mine: ['tea'], shells: shells(L, B), sawn: true });
    expect(uses(t)).toEqual({ kind: 'tea' });
    expect(t.shells).toHaveLength(2);
    expect([eject(t, false).kind, t.sawn, t.shells.length]).toEqual([L, true, 1]);
  });
  it('card: tells a later shell that was not seen', () => {
    const places = new Set<number>();
    for (let seed = 0; seed < 100; seed++) {
      const t = table({ mine: ['card'], shells: shells(L, B, L, B) });
      const got = uses(t, new Set([t.shells[2]!.id]), seed);
      if (got?.kind !== 'card') throw new Error('no card');
      expect(got.shell).toBe(t.shells[got.place - 1]);
      places.add(got.place);
    }
    expect([...places].sort()).toEqual([2, 4]);
  });
  it('remedy: half the time two lamps, half the time one less', () => {
    const got = Array.from({ length: 1000 }, (_, seed) => {
      const t = table({ mine: ['remedy'], me: { lamps: 2 } });
      const u = uses(t, NONE, seed);
      if (u?.kind !== 'remedy') throw new Error('no remedy');
      expect([t.seats[0]!.lamps, u.out]).toEqual([2 + u.lamps, false]);
      return u.lamps;
    });
    expect(new Set(got)).toEqual(new Set([2, -1]));
    expect(Math.abs(got.filter((n) => n === 2).length - 500)).toBeLessThan(50);
  });
  it.each([[2, 3, new Set([1, -1]), false], [2, 4, new Set([0, -1]), false], [2, 1, new Set([2, -1]), true], [3, 1, new Set([2, -1]), false]] as const)(
    'remedy: in round %i with %i lamps', (round, lamps, may, out) => {
      const got = new Set<number>();
      for (let seed = 0; seed < 40; seed++) {
        const t = table({ round, mine: ['remedy'], me: { lamps } });
        const u = uses(t, NONE, seed);
        if (u?.kind !== 'remedy') throw new Error('no remedy');
        got.add(u.lamps);
        const last = t.seats[0]!.lamps === 0;
        expect([u.out, t.seats[0]!.dark]).toEqual([last && out, last && !out]);
      }
      expect(got).toEqual(may);
    });
  it('is nobody else\u2019s', () => {
    const t = table({ his: ['saw'], shells: shells(L) });
    expect(use(t, 0, t.seats[1]!.items[0]!.id, NONE, createRng(1))).toBeNull();
    expect([t.sawn, t.seats[1]!.items.length]).toEqual([false, 1]);
  });
});

describe('cannot be used', () => {
  const two = shells(L, B);
  it.each<[No, ItemKind, Parameters<typeof table>[0], number[]?]>([
    ['sawn_already', 'saw', { sawn: true }],
    ['no_tied', 'cuffs', { him: { tied: 'tied' } }],
    ['no_freed', 'cuffs', { him: { tied: 'freed' } }],
    ['no_last', 'card', { shells: shells(L) }],
    ['no_known', 'card', { shells: two }, [two[1]!.id]],
    ['no_dark', 'matches', { round: 3, me: { lamps: 0, dark: true } }],
    ['no_dark', 'remedy', { round: 3, me: { lamps: 0, dark: true } }],
    ['no_steal', 'glove', {}],
    ['no_steal', 'glove', { his: ['glove'] }],
  ])('%s: %s', (no, kind, over, seen = []) => {
    const t = table({ shells: shells(L, B), ...over });
    t.seats[0]!.items = things(kind);
    const before = structuredClone(t);
    expect(whyNot(t, 0, kind, new Set(seen))).toBe(no);
    expect(use(t, 0, t.seats[0]!.items[0]!.id, new Set(seen), createRng(1))).toBeNull();
    expect(t).toEqual(before);
  });
  it.each(ITEMS)('nothing stands in the way of %s otherwise', (kind) => {
    expect(whyNot(table({ shells: shells(L, B), his: ['tea'] }), 0, kind, NONE)).toBeNull();
  });
});

describe('the glove', () => {
  it('takes what can be used now, never a glove', () => {
    const t = table({ mine: ['glove'], his: ['glove', 'cuffs', 'saw', 'tea'], shells: shells(L, B) });
    expect(takeable(t, 0, NONE).map((x) => x.kind)).toEqual(['cuffs', 'saw', 'tea']);
    t.sawn = true;
    t.seats[1]!.tied = 'tied';
    expect(takeable(t, 0, NONE).map((x) => x.kind)).toEqual(['tea']);
  });
  it('is gone, and what it took is theirs', () => {
    const t = table({ mine: ['glove'], his: ['glove', 'saw'], shells: shells(L, B) });
    const [glove, [other, saw]] = [t.seats[0]!.items[0]!.id, t.seats[1]!.items.map((x) => x.id)] as [number, [number, number]];
    expect(take(t, 0, glove, other, NONE)).toBeNull();
    expect(take(t, 0, glove, saw, NONE)).toMatchObject({ id: saw, kind: 'saw' });
    expect(t.seats.map((s) => s.items.map((x) => x.kind))).toEqual([['saw'], ['glove']]);
    expect(use(t, 0, saw, NONE, createRng(1))).toEqual({ kind: 'saw' });
  });
});

describe('whose turn it is', () => {
  it('goes from one to the other', () => {
    const t = table();
    expect([nextUp(t, 0), nextUp(t, 2)]).toEqual([2, 0]);
  });
  it('passes over the one with handcuffs, once', () => {
    const t = table({ mine: ['cuffs', 'cuffs'], shells: shells(L, B) });
    const [first, second] = t.seats[0]!.items.map((x) => x.id) as [number, number];
    expect(use(t, 0, first, NONE, createRng(1))).toEqual({ kind: 'cuffs', at: 2 });
    expect(t.seats[1]!.tied).toBe('tied');
    expect(nextUp(t, 0)).toBe(0);
    expect(t.seats[1]!.tied).toBe('freed');
    expect(use(t, 0, second, NONE, createRng(1))).toBeNull();
    expect(nextUp(t, 0)).toBe(2);
    expect(t.seats[1]!.tied).toBeNull();
    expect(nextUp(t, 2)).toBe(0);
  });
});

it('always adds up, whatever is done', () => {
  for (let seed = 0; seed < 3000; seed++) {
    const rng = createRng(seed);
    const pick = <T>(of: readonly T[]): T => of[Math.floor(rng() * of.length)]!;
    const t = newTable([0, 2], pick([1, 2, 3] as const));
    let up = 0;
    let acts = 0;
    while (t.seats.every(alive)) {
      expect(++acts, `seed ${seed}`).toBeLessThan(400);
      if (t.shells.length === 0) {
        deal(t, rng);
        loadGun(t, rng);
        up = 0;
      }
      const me = t.seats.find((s) => s.slot === up)!;
      const can = me.items.filter((x) => whyNot(t, up, x.kind, NONE) === null);
      if (can.length > 0 && rng() < 0.6) {
        let thing = pick(can);
        if (thing.kind === 'glove') thing = take(t, up, thing.id, pick(takeable(t, up, NONE)).id, NONE)!;
        expect(use(t, up, thing.id, NONE, rng)).not.toBeNull();
        if (thing.kind === 'tea') eject(t, false);
      } else {
        const { again } = shoot(t, up, pick([0, 2]));
        eject(t, true);
        if (!again) up = nextUp(t, up);
      }
      expect(t.shells.length + t.spent.length).toBe(t.told.live + t.told.blank);
      const loaded = [...t.shells, ...t.spent].filter((s) => (s.kind === L) !== s.turned).length;
      expect(loaded).toBe(t.told.live);
      const all = t.seats.flatMap((s) => s.items.map((x) => x.id));
      expect(new Set(all).size).toBe(all.length);
      for (const s of t.seats) {
        expect(s.items.length).toBeLessThanOrEqual(FULL);
        expect(s.lamps).toBeGreaterThanOrEqual(0);
        expect(s.lamps).toBeLessThanOrEqual(s.max);
      }
    }
  }
});
