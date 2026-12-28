import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import { chance, Memory } from '../../../src/games/shell/mind.ts';
import {
  eject, FULL, HOLDS, ITEMS, loadGun, newTable, nextUp, shoot, sortOf, startRound, use, whyNot, type ItemKind, type RoundRules, type Seat, type Shell, type ShellKind, type Sort, type Special, type Table,
} from '../../../src/games/shell/rules.ts';
import { throwsBack } from '../../../src/games/shell/tricks.ts';

const L: ShellKind = 'live';
const B: ShellKind = 'blank';
const NONE = new Set<number>();
const RULES: RoundRules = { lamps: 4, given: 0, kinds: ITEMS, loads: [], dark: false, masks: [], wants: null, keep: true, gold: false };
let ids = 1000;
const LOADED: Record<Sort, ShellKind> = { gold: L, salt: L, honey: B, echo: B };
const shell = (what: Sort | ShellKind, turned = false): Shell => {
  const sort = what === L || what === B ? null : what as Sort;
  const kind = sort ? LOADED[sort] : what as ShellKind;
  return { id: ++ids, kind: turned ? (kind === L ? B : L) : kind, turned, spare: null, sort };
};
interface Setup { shells: Shell[]; mine?: number; his?: number; me?: Partial<Seat>; him?: Partial<Seat>; over?: Partial<Table> }
function table({ shells, mine = 3, his = 3, me, him, over }: Setup): Table {
  const t = newTable([0, 2], RULES);
  const things = (n: number) => Array.from({ length: n }, () => ({ id: ++ids, kind: 'tea' as ItemKind }));
  Object.assign(t.seats[0]!, { items: things(mine) }, me);
  Object.assign(t.seats[1]!, { items: things(his) }, him);
  return Object.assign(t, { shells }, over);
}
const fire = (t: Table, by: number, at: number) => { const s = shoot(t, by, at, createRng(7)); eject(t, true); return s; };
const lamps = (t: Table): number[] => t.seats.map((s) => s.lamps);
const things = (t: Table): number[] => t.seats.map((s) => s.items.length);

describe('what is special about a shell', () => {
  it.each(Object.keys(LOADED) as Sort[])('%s: gone while it is turned, back when it is turned twice', (sort) => {
    const t = table({ shells: [shell(sort), shell(L)], me: { items: [{ id: 1, kind: 'coin' }, { id: 2, kind: 'coin' }] } });
    expect(sortOf(t.shells[0]!)).toBe(sort);
    use(t, 0, 1, NONE, createRng(1));
    expect([sortOf(t.shells[0]!), t.shells[0]!.kind]).toEqual([null, LOADED[sort] === L ? B : L]);
    use(t, 0, 2, NONE, createRng(1));
    expect([sortOf(t.shells[0]!), t.shells[0]!.kind]).toEqual([sort, LOADED[sort]]);
  });
  it.each([['gold', 0], ['salt', 0], ['honey', 1], ['echo', 1]] as const)('%s, turned, is an ordinary one', (sort, lost) => {
    const t = table({ shells: [shell(sort, true)], him: { lamps: 3 } });
    expect(shoot(t, 0, 2, createRng(1))).toEqual({ kind: lost ? L : B, sort: null, echoed: false, lost, lit: 0, items: [], out: false, saved: false, again: false });
    expect([t.echo, things(t)]).toEqual([false, [3, 3]]);
  });
});

describe('a gold shell', () => {
  const lost = (over: Partial<Table>, him: Partial<Seat> = {}, sort: Sort | ShellKind = 'gold'): number[] => {
    const t = table({ shells: [shell(sort)], him: { lamps: 9, max: 9, ...him }, over });
    const s = fire(t, 0, 2);
    return [s.lost, t.seats[1]!.lamps];
  };
  it.each<[Partial<Table>, number]>([[{}, 2], [{ sawn: true }, 3], [{ thunder: true }, 3], [{ sawn: true, thunder: true }, 4], [{ echo: true }, 4], [{ sawn: true, thunder: true, echo: true }, 8]])('takes with %j: %i', (over, n) => {
    expect(lost(over)).toEqual([n, 9 - n]);
  });
  it('takes no more than there are, and the round ends once', () => {
    const t = table({ shells: [shell('gold')], over: { sawn: true, thunder: true, echo: true } });
    expect(fire(t, 0, 2)).toMatchObject({ lost: 4, out: true, echoed: true, sort: 'gold' });
    expect(lamps(t)).toEqual([4, 0]);
  });
  it('and one stays lit under an umbrella', () => {
    expect(lost({ sawn: true, thunder: true, echo: true }, { lamps: 4, umbrella: true })).toEqual([3, 1]);
    expect(lost({}, { lamps: 1, umbrella: true })).toEqual([0, 1]);
  });
  it('an ordinary live one takes one, twice that after an echo', () => {
    expect([lost({}, {}, L), lost({ echo: true }, {}, L), lost({ echo: true, sawn: true }, {}, L)]).toEqual([[1, 8], [2, 7], [4, 5]]);
  });
  it('is thrown back as one lamp', () => {
    const t = table({ shells: [shell('gold')], him: { trap: 'mirror' } });
    expect(throwsBack(t, shoot(t, 0, 2, createRng(1)), 0, 2)).toMatchObject({ lost: 1 });
    expect(lamps(t)).toEqual([3, 2]);
  });
});

describe('a salt shell', () => {
  it.each([[0, 2, false, [4, 2]], [0, 2, true, [5, 1]], [0, 0, false, [2, 4]], [0, 0, true, [1, 5]], [2, 0, false, [2, 4]], [2, 2, true, [5, 1]]] as const)('slot %i at %i, echo %s: things %j', (by, at, echo, want) => {
    const t = table({ shells: [shell('salt')], over: { echo } });
    const before = t.seats.flatMap((s) => s.items);
    const s = fire(t, by, at);
    expect(s).toMatchObject({ kind: L, sort: 'salt', echoed: echo, lost: 0, out: false, saved: false, again: false });
    expect(s.items).toHaveLength(echo ? 2 : 1);
    const got = t.seats.find((x) => x.slot !== at)!.items;
    for (const x of s.items) expect([before.includes(x), got.includes(x)]).toEqual([true, true]);
    expect([things(t), lamps(t)]).toEqual([want, [4, 4]]);
  });
  it('takes what there is, by chance', () => {
    const t = table({ shells: [shell('salt'), shell('salt')], his: 1, over: { echo: true } });
    expect(fire(t, 0, 2).items).toHaveLength(1);
    expect(fire(t, 0, 2).items).toEqual([]);
    const which = new Set(Array.from({ length: 60 }, (_, seed) => {
      const u = table({ shells: [shell('salt')] });
      const before = [...u.seats[1]!.items];
      return before.indexOf(shoot(u, 0, 2, createRng(seed)).items[0]!);
    }));
    expect([...which].sort()).toEqual([0, 1, 2]);
  });
  it('is gone when there is no room for it', () => {
    const t = table({ shells: [shell('salt')], mine: FULL - 1, over: { echo: true } });
    expect(fire(t, 0, 2).items).toHaveLength(2);
    expect(things(t)).toEqual([FULL, 1]);
  });
  it('leaves Thunder and the umbrella, sets off no mirror, kills nobody, and the barrel is whole again', () => {
    const t = table({ shells: [shell('salt'), shell(L)], him: { trap: 'mirror', umbrella: true, lamps: 1 }, over: { sawn: true, thunder: true } });
    const s = shoot(t, 0, 2, createRng(1));
    expect(throwsBack(t, s, 0, 2)).toBeNull();
    eject(t, true);
    expect([t.thunder, t.sawn, t.seats[1]!.umbrella, t.seats[1]!.trap, lamps(t)]).toEqual([true, false, true, 'mirror', [4, 1]]);
  });
});

describe('a honey shell', () => {
  it.each([[2, 2, false, 3, 1], [2, 2, true, 4, 2], [2, 3, true, 4, 1], [2, 4, false, 4, 0], [0, 1, false, 2, 1]] as const)('at slot %i with %i lamps, echo %s: %i', (at, has, echo, then, lit) => {
    const t = table({ shells: [shell('honey')], me: at === 0 ? { lamps: has } : {}, him: at === 2 ? { lamps: has } : {}, over: { echo } });
    expect(fire(t, 0, at)).toMatchObject({ kind: B, sort: 'honey', lit, lost: 0, again: at === 0 });
    expect(t.seats.find((s) => s.slot === at)!.lamps).toBe(then);
  });
});

it('in the wind honey lights nothing, at anybody', () => {
  for (const at of [0, 2]) {
    const t = table({ shells: [shell('honey')], me: { lamps: 2 }, him: { lamps: 2 }, over: { rules: { ...RULES, masks: ['wind'] }, echo: true } });
    expect(fire(t, 0, at)).toMatchObject({ sort: 'honey', lit: 0, again: at === 0 });
    expect(lamps(t)).toEqual([2, 2]);
  }
});

describe('an echo', () => {
  it('waits for the next shell that is fired, also over a tipped one and a new load', () => {
    const t = table({ shells: [shell('echo'), shell(L)] });
    expect(fire(t, 0, 0)).toMatchObject({ kind: B, sort: 'echo', echoed: false, lost: 0, again: true });
    eject(t, false);
    expect(t.echo).toBe(true);
    loadGun(t, createRng(1));
    nextUp(t, 0);
    expect(t.echo).toBe(true);
  });
  it('an ordinary blank uses it up, another echo starts it again', () => {
    const t = table({ shells: [shell(B), shell('echo')], over: { echo: true } });
    expect([fire(t, 0, 2), t.echo]).toMatchObject([{ echoed: true, lost: 0, lit: 0, items: [] }, false]);
    t.echo = true;
    expect([fire(t, 0, 0), t.echo]).toMatchObject([{ echoed: true, sort: 'echo' }, true]);
  });
  it.each([[0, 0, null, true], [0, 2, null, false], [0, 2, 'tied', true], [2, 0, null, true], [2, 2, null, false], [2, 0, 'tied', false]] as const)('is only for the player: slot %i at %i, the other one %s: %s', (by, at, tied, on) => {
    const t = table({ shells: [shell('echo'), shell(L)], ...(by === 0 ? { him: { tied } } : { me: { tied } }) });
    fire(t, by, at);
    expect(t.echo).toBe(on);
  });
  it('ends with the round', () => {
    const t = table({ shells: [shell(B)], over: { echo: true, own: 'salt' } });
    startRound(t, RULES);
    expect([t.echo, t.own]).toEqual([false, null]);
  });
});

describe('a load', () => {
  const load = (o: { gold?: boolean; own?: Special | null; told?: { live: number; blank: number } }, seed: number): Table => {
    const t = newTable([0, 2], { ...RULES, gold: o.gold ?? false, loads: o.told ? [o.told] : [] });
    t.own = o.own ?? null;
    loadGun(t, createRng(seed));
    return t;
  };
  it('has one live shell of gold where the round says so, anywhere', () => {
    const at = new Set<number>();
    for (let seed = 0; seed < 300; seed++) {
      const { shells, told } = load({ gold: true, told: { live: 2, blank: 2 } }, seed);
      const gold = shells.filter((s) => s.sort === 'gold');
      expect(gold.map((s) => s.kind)).toEqual([L]);
      expect([told, shells.length]).toEqual([{ live: 2, blank: 2 }, 4]);
      at.add(shells.indexOf(gold[0]!));
    }
    expect([...at].sort()).toEqual([0, 1, 2, 3]);
    expect(load({}, 1).shells.every((s) => s.sort === null)).toBe(true);
  });
  it.each(['salt', 'honey', 'echo'] as const)('has the own shell on top of the others, anywhere, and does not count it: %s', (own) => {
    const at = new Set<number>();
    for (let seed = 0; seed < 300; seed++) {
      const t = load({ own, gold: true, told: { live: 1, blank: 2 } }, seed);
      expect([t.told, t.shells.length, t.shells.filter((s) => s.sort === own).map((s) => s.kind)]).toEqual([{ live: 1, blank: 2 }, 4, [LOADED[own]]]);
      expect(t.shells.filter((s) => s.sort === 'gold')).toHaveLength(1);
      at.add(t.shells.findIndex((s) => s.sort === own));
    }
    expect(at.size).toBe(4);
  });
  it('of eight and one more fills the gun: no spare shell goes in', () => {
    const t = load({ own: 'honey', told: { live: 4, blank: 4 } }, 1);
    expect([t.shells.length, HOLDS, whyNot(t, 0, 'spare', NONE)]).toEqual([9, 9, 'no_tube']);
  });
  it('and both sides count it', () => {
    const p = (own: ShellKind, told: Parameters<Memory['newLoad']>[0] = { live: 2, blank: 2 }): number => {
      const m = new Memory(1, createRng(1));
      m.newLoad(told);
      m.adds(own);
      return chance(m.mind);
    };
    expect(p(L)).toBeCloseTo(3 / 5);
    expect(p(B)).toBeCloseTo(2 / 5);
    expect(p(L, { all: 4 })).toBeCloseTo(3 / 5);
    const m = new Memory(1, createRng(1));
    m.newLoad({ live: 2, blank: 2 });
    m.adds(L);
    m.out(shell('salt'));
    expect([chance(m.mind), m.rest]).toEqual([0.5, { live: 2, blank: 2 }]);
  });
});
