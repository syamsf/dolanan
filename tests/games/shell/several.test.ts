import { describe, expect, it } from 'vitest';
import { createRng, type Rng } from '../../../src/core/rng.ts';
import { FriendsCourse } from '../../../src/games/shell/course.ts';
import { decide, LEVELS, sightOf } from '../../../src/games/shell/dealer.ts';
import { learns, Memory, settled } from '../../../src/games/shell/mind.ts';
import {
  alive, asks, beginner, cuffable, deal, eject, FULL, ITEMS, left, loadGun, newTable, nextUp, NINE, NORMAL, others, shoot, startRound, take, takeable, TEN, use, whyNot,
  type ItemKind, type Seat, type Shell, type ShellKind, type Table,
} from '../../../src/games/shell/rules.ts';
import { burst, crackerOf, doll } from '../../../src/games/shell/tricks.ts';

const NONE: ReadonlySet<number> = new Set();
const ids = (() => { let n = 100; return () => ++n; })();
const shells = (...kinds: ShellKind[]): Shell[] => kinds.map((kind) => ({ id: ids(), kind, turned: false, spare: null, sort: null }));
interface Setup { n?: 3 | 4; seats?: (Partial<Omit<Seat, 'items'>> & { items?: ItemKind[] })[]; load?: ShellKind[]; way?: 1 | -1 }
function table({ n = 4, seats = [], load = ['live', 'blank', 'live'], way = 1 }: Setup = {}): Table {
  const t = newTable(Array.from({ length: n }, (_, i) => i), { ...NORMAL[3], kinds: TEN });
  t.way = way;
  t.shells = shells(...load);
  seats.forEach(({ items, ...s }, i) => Object.assign(t.seats[i]!, s, items ? { items: items.map((kind) => ({ id: ids(), kind })) } : {}));
  return t;
}
const OUT = { lamps: 0, dark: false };
const TIED = { tied: 'tied' as const };

describe('the order of turns', () => {
  it.each<[string, Setup, number, number]>([
    ['to the right', {}, 0, 1], ['and round', {}, 3, 0], ['with the bell to the left', { way: -1 }, 0, 3], ['and round', { way: -1 }, 1, 0],
    ['past one who is out', { seats: [{}, OUT] }, 0, 2], ['past two', { seats: [{}, OUT, OUT] }, 0, 3], ['past one who is cuffed', { seats: [{}, TIED] }, 0, 2],
    ['past a cuffed one and one who is out', { seats: [{}, TIED, OUT] }, 0, 3], ['all others are cuffed', { seats: [{}, TIED, TIED, TIED] }, 0, 0],
    ['whoever shot themselves out', { seats: [OUT] }, 0, 1], ['... and the next one is cuffed', { seats: [OUT, TIED] }, 0, 2],
    ['... and everybody is: the first of them all the same', { seats: [OUT, TIED, TIED, TIED] }, 0, 1], ['of three', { n: 3 }, 2, 0], ['the other way', { n: 3, way: -1 }, 0, 2],
  ])('%s', (_, o, by, next) => {
    const t = table(o);
    expect(nextUp(t, by)).toBe(next);
    expect(alive(t.seats[next]!)).toBe(true);
    expect(t.seats[next]!.tied, 'they are free now').toBeNull();
  });
  it('who was passed over is not to be cuffed again before their next turn, and then is', () => {
    const t = table({ seats: [{ items: ['cuffs'] }, TIED] });
    expect(nextUp(t, 0)).toBe(2);
    expect(t.seats[1]!.tied).toBe('freed');
    expect(cuffable(t, 2).map((s) => s.slot)).toEqual([3, 0]);
    expect([nextUp(t, 2), nextUp(t, 3), nextUp(t, 0)]).toEqual([3, 0, 1]);
    expect(cuffable(t, 0).map((s) => s.slot)).toEqual([1, 2, 3]);
  });
  it('those still in come in the order in which their turns come', () => {
    expect(others(table({ seats: [{}, OUT] }), 0).map((s) => s.slot)).toEqual([2, 3]);
    expect(others(table({ way: -1 }), 1).map((s) => s.slot)).toEqual([0, 3, 2]);
  });
});

describe('the bell', () => {
  const ring = (t: Table, by: number): unknown => { const at = t.seats[by]!.items.push({ id: ids(), kind: 'bell' }) - 1; return use(t, by, t.seats[by]!.items[at]!.id, NONE, createRng(1)); };
  it('turns the order round, and twice is as if never', () => {
    const t = table();
    expect(ring(t, 0)).toEqual({ kind: 'bell', way: -1 });
    expect([t.way, nextUp(t, 0)]).toEqual([-1, 3]);
    expect(ring(t, 3)).toEqual({ kind: 'bell', way: 1 });
    expect(nextUp(t, 3)).toBe(0);
  });
  it('is of no use between two, and forgotten in the next round', () => {
    const t = table({ seats: [{}, OUT, OUT] });
    expect(whyNot(t, 0, 'bell', NONE)).toBe('no_bell');
    expect(whyNot(table({ n: 3, seats: [{}, OUT] }), 0, 'bell', NONE)).toBe('no_bell');
    expect(whyNot(table({ n: 3 }), 0, 'bell', NONE)).toBeNull();
    t.way = -1;
    startRound(t, NORMAL[3]);
    expect(t.way).toBe(1);
  });
  it('is dealt only where it is among the kinds: never in the match against Dalang, nor in a run', () => {
    expect(TEN).toEqual([...NINE, 'bell']);
    expect((ITEMS as readonly ItemKind[]).includes('bell')).toBe(false);
    for (const r of [1, 2, 3] as const) expect(NORMAL[r].kinds).not.toContain('bell');
  });
});

describe('whom', () => {
  it('handcuffs ask when there is a choice, and strike whom they are told', () => {
    const t = table({ seats: [{ items: ['cuffs', 'cuffs'] }, TIED] });
    const [a, b] = t.seats[0]!.items;
    expect([asks('cuffs', null, true), asks('cuffs', null, false)]).toEqual(['whom', null]);
    expect(use(t, 0, a!.id, NONE, createRng(1)), 'not without a word').toBeNull();
    expect(use(t, 0, a!.id, NONE, createRng(1), { at: 1 }), 'cuffed already').toBeNull();
    expect(use(t, 0, a!.id, NONE, createRng(1), { at: 0 }), 'themselves').toBeNull();
    expect(t.seats[0]!.items).toHaveLength(2);
    expect(use(t, 0, a!.id, NONE, createRng(1), { at: 3 })).toEqual({ kind: 'cuffs', at: 3 });
    expect(use(t, 0, b!.id, NONE, createRng(1)), 'only one is left: no question').toEqual({ kind: 'cuffs', at: 2 });
    expect(whyNot(t, 0, 'cuffs', NONE)).toBe('no_tied');
  });
  it('a glove takes from anyone who is still in, and from nobody who is out', () => {
    const t = table({ seats: [{ items: ['glove'] }, { ...OUT, items: ['saw'] }, { items: ['tea'] }, { items: ['coin', 'glove'] }] });
    expect(takeable(t, 0, NONE).map((x) => x.kind)).toEqual(['tea', 'coin']);
    const saw = t.seats[1]!.items[0]!;
    const coin = t.seats[3]!.items[0]!;
    expect(take(t, 0, t.seats[0]!.items[0]!.id, saw.id, NONE)).toBeNull();
    expect(take(t, 0, t.seats[0]!.items[0]!.id, coin.id, NONE)).toBe(coin);
    expect(t.seats.map((s) => s.items.map((x) => x.kind))).toEqual([['coin'], ['saw'], ['tea'], ['glove']]);
  });
  it('a stolen pair of handcuffs asks as well', () => {
    const t = table({ seats: [{ items: ['glove'] }, { items: ['cuffs'] }] });
    const cuffs = t.seats[1]!.items[0]!;
    expect(take(t, 0, t.seats[0]!.items[0]!.id, cuffs.id, NONE)).toBe(cuffs);
    expect(use(t, 0, cuffs.id, NONE, createRng(1), { at: 2 })).toEqual({ kind: 'cuffs', at: 2 });
  });
});

it('12 things lie before each of three or four, 20 before each of two', () => {
  expect([newTable([0, 2]).full, newTable([0, 1, 2]).full, newTable([0, 1, 2, 3]).full]).toEqual([FULL, 12, 12]);
  const t = table();
  let lost = 0;
  for (let i = 0; i < 4; i++) lost += deal(t, createRng(i)).reduce((n, d) => n + d.lost, 0);
  expect(t.seats.map((s) => s.items.length)).toEqual([12, 12, 12, 12]);
  expect(lost).toBe(16);
});

/** A round without time, each playing as the computer does; who was out, first to last, and who is left. `check` after each step. */
function round(t: Table, rng: Rng, level: 'normal' | 'hard', check: (t: Table) => void = () => {}): { out: number[]; by: number } {
  const minds = new Map(t.seats.map(({ slot }) => [slot, new Memory(1, rng)]));
  const gone: number[] = [];
  const at = (slot: number): number => t.seats.findIndex((s) => s.slot === slot);
  let up = beginner(t);
  for (let n = 0; left(t).length > 1; n++) {
    if (n > 3000) throw new Error('it never ends');
    if (t.shells.length === 0) {
      deal(t, rng);
      loadGun(t, rng);
      for (const m of minds.values()) m.newLoad(t.told);
    }
    expect(alive(t.seats[at(up)]!), 'whoever has the turn is still in').toBe(true);
    const was = left(t).map((s) => s.slot);
    const mine = minds.get(up)!;
    const { act } = decide(sightOf(t, up, mine), LEVELS[level], rng);
    const out = (fired: boolean): void => { const s = eject(t, fired); for (const m of minds.values()) m.out(s); };
    if (act.do === 'shoot') {
      expect(was).toContain(act.at);
      const s = shoot(t, up, act.at, rng);
      out(true);
      if (!s.again) up = nextUp(t, up);
    } else {
      const id = act.take === undefined ? act.id : take(t, up, act.id, act.take, mine.ids)!.id;
      const u = use(t, up, id, mine.ids, rng, act.answer, settled(t.shells, minds.values()));
      if (!u) throw new Error(`that cannot be used: ${JSON.stringify(act)}`);
      learns(u, up, minds);
      if (u.kind === 'tea') out(false);
      if (!alive(t.seats[at(up)]!)) up = nextUp(t, up); // an old remedy
    }
    gone.push(...was.filter((s) => !left(t).some((x) => x.slot === s)).map(at));
    check(t);
  }
  return { out: gone, by: at(left(t)[0]!.slot) };
}

it('3000 rounds of three and four: lamps, shells and things add up, and one is left', () => {
  for (let seed = 1; seed <= 3000; seed++) {
    const n = 3 + (seed % 2);
    const rng = createRng(seed);
    const t = newTable(Array.from({ length: n }, (_, i) => i));
    startRound(t, { ...NORMAL[(1 + (seed % 3)) as 1 | 2 | 3], ...(seed % 3 === 2 ? { kinds: TEN } : {}) }, {}, seed % n);
    const { out } = round(t, rng, seed % 5 ? 'normal' : 'hard', () => {
      for (const s of t.seats) if (s.lamps < 0 || s.lamps > s.max || s.items.length > t.full) throw new Error('that does not add up');
      if (t.shells.length + t.spent.length !== t.told.live + t.told.blank) throw new Error('a shell is lost');
    });
    expect(new Set(out).size).toBe(n - 1);
  }
}, 60_000);

describe('who wins', () => {
  const NAMES = ['Ann', 'Budi', 'Cy', 'Dewi'];
  const course = (n: number, seed = 1): FriendsCourse => new FriendsCourse(createRng(seed), NAMES.slice(0, n));
  /** Rounds won by these, with who was out in which order; what came after each. */
  const play = (c: FriendsCourse, rounds: [by: number, out: number[]][]): string[] => rounds.map(([by, out]) => { c.begin(); c.out(out); return c.next(by); });
  it('three rounds are played, and the most won wins', () => {
    const c = course(3);
    expect(play(c, [[1, [0, 2]], [1, [2, 0]], [0, [1, 2]]])).toEqual(['round', 'round', 'over']);
    expect(c.wins).toEqual([1, 2, 0]);
    expect(c.ending().ending).toEqual({ title: { key: 'f_match', parts: { name: 'Budi' } }, lines: [{ key: 'f_rounds', parts: { name: 'Budi', n: 2 } }, { key: 'f_rounds', parts: { name: 'Ann', n: 1 } }, { key: 'f_rounds', parts: { name: 'Cy', n: 0 } }] });
    expect([0, 1, 2].map((i) => c.farewell(i))).toEqual([{ key: 'f_lost', parts: { name: 'Budi', n: 1 } }, { key: 'f_won', parts: { n: 2 } }, { key: 'f_lost', parts: { name: 'Budi', n: 0 } }]);
  });
  it('the ones who are level play one more, without the others, and that decides', () => {
    const c = course(4);
    expect(play(c, [[3, [0, 1, 2]], [1, [2, 3, 0]], [0, [1, 2, 3]]])).toEqual(['round', 'round', 'round']);
    const extra = c.begin();
    expect(extra).toMatchObject({ seats: [0, 1, 3], first: 1, say: { key: 'f_extra' }, rules: { dark: true } });
    c.out([1, 0]);
    expect([c.called(3).key, c.called(3).last, c.next(3), c.wins]).toEqual(['f_match', true, 'over', [1, 1, 0, 2]]);
  });
  it('in every way three rounds can end, it is over after three or four', () => {
    for (const n of [3, 4]) for (let k = 0; k < n ** 3; k++) {
      const c = course(n);
      let came = '';
      let played = 0;
      for (const by of [k % n, Math.floor(k / n) % n, Math.floor(k / n / n)]) { c.begin(); c.out([(by + 1) % n]); came = c.next(by); played++; }
      if (came === 'round') { const { seats } = c.begin(); expect(seats!.length).toBeGreaterThan(1); c.out([seats![1]!]); came = c.next(seats![0]!); played++; }
      expect([came, played <= 4]).toEqual(['over', true]);
      expect(c.wins.filter((w) => w === Math.max(...c.wins))).toHaveLength(1);
    }
  });
  it('whoever was out first begins the next round, among those who play it', () => {
    const c = course(4);
    c.begin();
    c.out([2, 0, 1]);
    c.next(3);
    expect(c.begin()).toMatchObject({ first: 2, say: { key: 'f_begins', parts: { name: 'Cy' } } });
  });
  it('the bell is among the things from round 3 on, for three and four', () => {
    const c = course(3);
    expect(c.begin().rules.kinds).not.toContain('bell');
    c.next(0);
    expect(c.begin().rules.kinds).not.toContain('bell');
    c.next(1);
    expect(c.begin().rules.kinds).toEqual(TEN);
    const two = course(2);
    for (const by of [0, 1]) { two.begin(); two.next(by); }
    expect(two.begin().rules).toBe(NORMAL[3]);
  });
  it('no seat is better than another', () => {
    for (const n of [3, 4]) {
      const won = Array<number>(n).fill(0);
      const N = 2000;
      for (let seed = 1; seed <= N; seed++) {
        const [c, rng, t] = [course(n, seed), createRng(seed * 31), newTable(Array.from({ length: n }, (_, i) => i))];
        for (;;) {
          const b = c.begin();
          startRound(t, b.rules, b.more, b.first, b.seats);
          const { out, by } = round(t, rng, 'normal');
          c.out(out);
          if (c.next(by) === 'over') break;
        }
        won[c.wins.indexOf(Math.max(...c.wins))]!++;
      }
      for (const w of won) expect(Math.abs(w / N - 1 / n), won.join(' ')).toBeLessThan(0.05);
    }
  }, 60_000);
});

describe('the later things among several', () => {
  const by3 = (seats: Setup['seats'], load?: ShellKind[]): Table => table({ n: 3, seats, ...(load ? { load } : {}) });
  it('chili asks whom, and burns only their eyes', () => {
    const t = by3([{ items: ['chili', 'chili', 'chili'] }]);
    expect(asks('chili', null, true)).toBe('whom');
    expect(asks('chili', null)).toBeNull();
    const [a, b, c] = t.seats[0]!.items.map((x) => x.id);
    expect(use(t, 0, a!, NONE, createRng(1))).toBeNull();
    expect(use(t, 0, a!, NONE, createRng(1), { at: 2 })).toMatchObject({ kind: 'chili', at: 2 });
    expect(t.seats.map((s) => s.blind)).toEqual([false, false, true]);
    expect(use(t, 0, b!, NONE, createRng(1), { at: 2 }), 'they burn already').toBeNull();
    expect(use(t, 0, b!, NONE, createRng(1)), 'only one is left whom it could be for').toMatchObject({ at: 1 });
    expect(whyNot(t, 0, 'chili', NONE)).toBe('no_chili');
    expect(use(t, 0, c!, NONE, createRng(1), { at: 1 })).toBeNull();
  });
  it('only whoever has it in their eyes forgets', () => {
    const minds = new Map([0, 1, 2].map((s) => [s, new Memory(1, createRng(s))]));
    const [shell] = shells('live');
    for (const m of minds.values()) { m.newLoad({ live: 1, blank: 1 }); m.sees(1, shell!); }
    learns({ kind: 'chili', at: 2 }, 0, minds);
    expect([0, 1, 2].map((s) => minds.get(s)!.mind.blind)).toEqual([false, false, true]);
  });
  it.each<[string, Setup['seats'], number | null]>([
    ['the one whose turn comes next', [{}, { trap: 'cracker' }, { trap: 'cracker' }], 1], ['the only one who has one', [{}, { trap: 'mirror' }, { trap: 'cracker' }], 2],
    ['not that of somebody who is out', [{}, { trap: 'cracker', ...OUT }, {}], null], ['not their own', [{ trap: 'cracker' }, {}, {}], null],
  ])('a firecracker goes off: %s', (_, seats, whose) => {
    const t = by3(seats!.map((s, i) => (i ? s : { ...s, items: ['saw'] as ItemKind[] })));
    expect(crackerOf(t, 0)?.slot ?? null).toBe(whose);
    const { id } = t.seats[0]!.items[0]!;
    expect(burst(t, 0, id)).toEqual(whose === null ? null : { id, kind: 'saw' });
    if (whose !== null) expect(t.seats[whose]!.trap).toBeNull();
    expect(t.seats[0]!.items).toHaveLength(whose === null ? 1 : 0);
  });
  it('a doll does it for its owner; of two the one whose turn comes next, if it can', () => {
    const seen = (): ReadonlySet<number> => NONE;
    const t = by3([{}, { doll: true, lamps: 4 }, { doll: true, lamps: 1 }]);
    for (const s of t.seats) s.max = 4;
    expect(doll(t, { kind: 'matches' }, 0, createRng(1), seen), 'the first has all lamps lit').toMatchObject({ owner: 2, did: { kind: 'matches', lit: 1 } });
    expect(t.seats.map((s) => s.doll)).toEqual([false, true, false]);
    expect(doll(t, { kind: 'cuffs', at: 2 }, 0, createRng(1), seen), 'and strikes whoever used it').toMatchObject({ owner: 1, did: { kind: 'cuffs', at: 0 } });
    expect(t.seats[0]!.tied).toBe('tied');
    expect(doll(t, { kind: 'magnifier' } as never, 0, createRng(1), seen)).toBeNull();
    const out = by3([{}, { doll: true, ...OUT }, {}]);
    expect(doll(out, { kind: 'bag' } as never, 0, createRng(1), seen)).toBeNull();
  });
  it('the dice show the next one what is in the chamber, where there is no such shell', () => {
    for (const way of [1, -1] as const) for (let seed = 1; seed < 30; seed++) {
      const t = table({ n: 3, way, load: ['live'], seats: [{ items: ['dice'] }] });
      const got = use(t, 0, t.seats[0]!.items[0]!.id, NONE, createRng(seed));
      if (got?.kind !== 'dice') throw new Error('no dice');
      expect(got.by).toBe(got.n === 1 ? 0 : way === 1 ? 1 : 2);
    }
  });
  it('the computer that stands in for somebody uses all of them, and only as it may', () => {
    const rng = createRng(5);
    const used = new Set<string>();
    for (let i = 0; i < 3000; i++) {
      const kinds = [...ITEMS, 'bell'] as ItemKind[];
      const t = table({ n: i % 2 ? 3 : 4, load: Array.from({ length: 1 + Math.floor(rng() * 7) }, () => (rng() < 0.5 ? 'live' : 'blank')), seats: Array.from({ length: 4 - (i % 2) }, () => ({ lamps: 1 + Math.floor(rng() * 4), max: 4, items: Array.from({ length: 5 }, () => kinds[Math.floor(rng() * 22)]!) })) });
      const m = new Memory(1, createRng(i));
      const live = t.shells.filter((s) => s.kind === 'live').length;
      m.newLoad({ live, blank: t.shells.length - live });
      t.last = 'chili';
      const { act } = decide(sightOf(t, 0, m), LEVELS.normal, rng);
      if (act.do !== 'use') continue;
      const thing = act.take === undefined ? t.seats[0]!.items.find((x) => x.id === act.id)! : take(t, 0, act.id, act.take, m.ids)!;
      const did = use(t, 0, thing.id, m.ids, rng, act.answer ?? {});
      expect(did, JSON.stringify([thing, act])).not.toBeNull();
      used.add(did!.kind);
    }
    expect(used.size).toBeGreaterThan(15);
  });
});
