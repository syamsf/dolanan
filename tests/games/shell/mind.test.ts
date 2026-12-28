import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import { chance, learns, Memory, type Mind } from '../../../src/games/shell/mind.ts';
import type { ShellKind } from '../../../src/games/shell/rules.ts';

const L: ShellKind = 'live';
const B: ShellKind = 'blank';
const REST = { turned: new Set<number>(), more: { live: 0, blank: 0, either: 0 }, theirs: false, salt: false, own: null, ownAt: null, blind: false };
const TURNED = new Set([0]);
const mind = (o: Partial<Mind> & { live: number; blank: number }): Mind => {
  const { live, blank, ...over } = o;
  const gone = over.gone?.length ?? 0;
  return { told: { live, blank }, gone: [], seen: new Map(), left: live + blank - gone, ...REST, ...over };
};
const shell = (id: number, kind: ShellKind, turned = false) => ({ id, kind, turned });

describe('the chance that the chamber is live', () => {
  it.each<[string, Mind, number]>([
    ['as told', mind({ live: 3, blank: 2 }), 0.6],
    ['after a live one', mind({ live: 3, blank: 2, gone: [L] }), 0.5],
    ['seen', mind({ live: 3, blank: 2, seen: new Map([[0, L]]) }), 1],
    ['turned unseen', mind({ live: 3, blank: 2, turned: TURNED }), 0.4],
    ['with the only live one seen further back', mind({ live: 1, blank: 1, seen: new Map([[1, L]]) }), 0],
    ['with a live one forgotten', mind({ live: 3, blank: 2, left: 4 }), 0.6],
  ])('%s', (_, m, p) => { expect(chance(m)).toBeCloseTo(p); });
});

describe('in fog', () => {
  const fog = (all: number, o: Partial<Mind> = {}): Mind => ({ told: { all }, gone: [], seen: new Map(), left: all - (o.gone?.length ?? 0), ...REST, ...o });
  it.each<[string, Mind, number]>([
    ['four', fog(4), 1 / 2],
    ['four, a live one gone', fog(4, { gone: [L] }), 1 / 3],
    ['four, both live ones gone', fog(4, { gone: [L, L] }), 0],
    ['three', fog(3), 1 / 2],
    ['three, a live one gone', fog(3, { gone: [L] }), 1 / 3], // it was 2 and 1, or 1 and 2: now 2/3 and 1/3 likely, so 2/3 x 1/2
    ['three, a live one seen further back', fog(3, { seen: new Map([[1, L]]) }), 1 / 3],
    ['three, a live and a blank one gone', fog(3, { gone: [L, B] }), 1 / 2],
    ['three, two live ones gone', fog(3, { gone: [L, L] }), 0],
    ['three, a live one gone, and the chamber turned', fog(3, { gone: [L], turned: TURNED }), 2 / 3],
    ['the chamber was seen', fog(3, { seen: new Map([[0, L]]) }), 1],
  ])('%s', (_, m, p) => { expect(chance(m)).toBeCloseTo(p, 9); });
  it('is remembered like any other load', () => {
    const m = new Memory(1, createRng(1));
    m.newLoad({ all: 4 });
    expect(m.mind).toMatchObject({ told: { all: 4 }, left: 4 });
    m.out(shell(1, L));
    expect([m.mind.left, m.mind.gone]).toEqual([3, [L]]);
  });
});

describe('a memory', () => {
  const fresh = (keeps = 1): Memory => {
    const m = new Memory(keeps, createRng(1));
    m.newLoad({ live: 2, blank: 2 });
    return m;
  };
  it('keeps what it saw with the shell, not with the place', () => {
    const m = fresh();
    m.sees(3, { id: 13, kind: B });
    expect([...m.mind.seen]).toEqual([[2, B]]);
    m.out(shell(11, L));
    expect(m.mind).toMatchObject({ gone: [L], left: 3 });
    expect([...m.mind.seen]).toEqual([[1, B]]);
    expect([...m.ids]).toEqual([13]);
    m.out(shell(12, L));
    m.out(shell(13, B));
    expect([m.mind.seen.size, m.mind.left, m.ids.size]).toEqual([0, 1, 0]);
  });
  it('turns what it saw with the coin', () => {
    const m = fresh();
    m.sees(1, { id: 11, kind: L });
    m.turns();
    expect(chance(m.mind)).toBe(0);
    m.turns();
    expect(chance(m.mind)).toBe(1);
  });
  it('counts a turned shell as what it was loaded as', () => {
    const m = fresh();
    m.turns();
    m.out(shell(11, L, true));
    expect(m.mind).toMatchObject({ gone: [B], turned: new Set() });
  });
  it.each([0.6, 0.9, 1])('keeps %f of the spent ones', (keeps) => {
    const m = new Memory(keeps, createRng(5));
    let kept = 0;
    for (let i = 0; i < 1000; i++) {
      m.newLoad({ live: 3, blank: 2 });
      expect(m.mind.gone).toEqual([]);
      for (let n = 0; n < 5; n++) m.out(shell(n, L));
      kept += m.mind.gone.length;
    }
    expect(kept / 5000).toBeGreaterThanOrEqual(keeps - 0.02);
    expect(kept / 5000).toBeLessThanOrEqual(keeps + 0.02);
  });
});

describe('against every order there may be', () => {
  /** A row that is possible, and how likely it is. */
  interface Row { all: { kind: ShellKind; spare?: true }[]; p: number }
  const flip = (k: ShellKind): ShellKind => (k === L ? B : L);
  const orders = <T>(all: readonly T[]): T[][] => (all.length < 2 ? [[...all]] : all.flatMap((x, i) => orders([...all.slice(0, i), ...all.slice(i + 1)]).map((r) => [x, ...r])));
  const sum = (rows: readonly Row[]): number => rows.reduce((n, r) => n + r.p, 0);
  /** Plays by chance; how far off the memory was at each step, by what had been done. */
  function off(seed: number, does: readonly string[]): { far: number; done: string[] }[] {
    const rng = createRng(seed);
    const pick = <T>(of: readonly T[]): T => of[Math.floor(rng() * of.length)]!;
    const n = 2 + Math.floor(rng() * 4);
    const live = Math.floor(n / 2);
    let rows: Row[] = orders([...Array<ShellKind>(live).fill(L), ...Array<ShellKind>(n - live).fill(B)]).map((all) => ({ all: all.map((kind) => ({ kind })), p: 1 }));
    let real = pick(rows).all.map((x) => ({ ...x }));
    const m = new Memory(1, createRng(1));
    m.newLoad({ live, blank: n - live });
    const [seen, flipped] = [new Set<number>(), new Set<number>()]; // places
    const got: { far: number; done: string[] }[] = [];
    const done: string[] = [];
    const move = (f: (at: number) => number | null): void => { for (const set of [seen, flipped]) { const next = [...set].map(f).filter((x): x is number => x !== null); set.clear(); for (const x of next) set.add(x); } };
    for (let i = 0; i < 6 && real.length > 0; i++) {
      const what = pick(does);
      if (what === 'see') {
        const at = Math.floor(rng() * real.length);
        rows = rows.filter((r) => r.all[at]!.kind === real[at]!.kind);
        m.sees(at + 1, { id: 1, kind: real[at]!.kind });
        seen.add(at);
      } else if (what === 'out') {
        rows = rows.filter((r) => r.all[0]!.kind === real[0]!.kind).map((r) => ({ ...r, all: r.all.slice(1) }));
        m.out({ kind: real[0]!.kind, turned: false });
        real = real.slice(1);
        move((at) => (at > 0 ? at - 1 : null));
      } else if (what === 'coin') {
        rows = rows.map((r) => ({ ...r, all: [{ ...r.all[0]!, kind: flip(r.all[0]!.kind) }, ...r.all.slice(1)] }));
        real = [{ ...real[0]!, kind: flip(real[0]!.kind) }, ...real.slice(1)];
        m.turns();
        if (!flipped.delete(0)) flipped.add(0);
      } else if (what === 'driver' && real.length > 1) {
        rows = rows.map((r) => ({ ...r, all: [...r.all.slice(1), r.all[0]!] }));
        real = [...real.slice(1), real[0]!];
        m.moves();
        move((at) => (at > 0 ? at - 1 : real.length - 1));
      } else if (what === 'mine' || what === 'his') {
        if (real.length > 5 || (does.length < 4 && done.includes(what))) continue; // a second one: only nearly right
        const from = Math.max(-1, ...seen, ...flipped) + 1;
        const kinds = what === 'mine' ? [pick([L, B])] : [L, B];
        const places = Array.from({ length: real.length - from + 1 }, (_, k) => from + k);
        rows = rows.flatMap((r) => kinds.flatMap((kind) => places.map((at) => ({ all: [...r.all.slice(0, at), { kind }, ...r.all.slice(at)], p: r.p / kinds.length / places.length }))));
        const [kind, at] = [pick(kinds), pick(places)];
        real = [...real.slice(0, at), { kind }, ...real.slice(at)];
        m.adds(what === 'mine' ? kind : null);
      } else if (what === 'shaker' && real.length > 1 && rows.length < 60) {
        rows = rows.flatMap((r) => { const all = orders(r.all); return all.map((x) => ({ all: x, p: r.p / all.length })); });
        real = pick(orders(real));
        m.mixes();
        seen.clear();
        flipped.clear();
      } else continue;
      done.push(what);
      if (real.length === 0) break;
      const p = sum(rows.filter((r) => r.all[0]!.kind === L)) / sum(rows);
      expect(m.mind.left).toBe(real.length);
      got.push({ far: Math.abs(chance(m.mind) - p), done: [...done] });
    }
    return got;
  }
  it('is right about what was seen, shot, turned and moved to the back', () => {
    for (let seed = 0; seed < 1500; seed++) for (const { far, done } of off(seed, ['see', 'out', 'coin', 'driver'])) expect(far, `${seed}: ${done}`).toBeLessThan(1e-9);
  });
  it.each(['mine', 'his'])('is right about a shell that was added: %s', (whose) => {
    for (let seed = 0; seed < 1200; seed++) for (const { far, done } of off(seed, [whose, 'out', 'coin'])) expect(far, `${seed}: ${done}`).toBeLessThan(1e-9);
  });
  it('is nearly right once all of it comes together, on average', () => {
    const all = Array.from({ length: 900 }, (_, seed) => off(seed, ['see', 'out', 'coin', 'driver', 'mine', 'his', 'shaker'])).flat().map((x) => x.far).sort((a, b) => a - b);
    expect(all.length).toBeGreaterThan(3000);
    expect(all.reduce((a, b) => a + b, 0) / all.length).toBeLessThan(0.03);
    expect(all[Math.floor(all.length * 0.95)]).toBeLessThan(0.2);
  });
});

describe('what the twelve do to a memory', () => {
  const both = (): Map<number, Memory> => new Map([0, 2].map((slot) => { const m = new Memory(1, createRng(1)); m.newLoad({ live: 2, blank: 2 }); return [slot, m]; }));
  const row = [shell(1, L), shell(2, B), shell(3, B), shell(4, L)].map((s) => ({ ...s, spare: null, sort: null }));
  it('chili: they know nothing until the next load, whatever they look at', () => {
    const minds = both();
    learns({ kind: 'magnifier', shell: row[0]! }, 2, minds);
    learns({ kind: 'chili', at: 2 }, 0, minds);
    const his = minds.get(2)!;
    expect([chance(his.mind), his.mind.seen.size, his.ids.size, chance(minds.get(0)!.mind)]).toEqual([0.5, 0, 0, 0.5]);
    learns({ kind: 'oil', shells: row }, 2, minds);
    his.out(row[0]!);
    expect([chance(his.mind), his.mind.seen.size, his.mind.blind]).toEqual([0.5, 0, true]);
    his.newLoad({ live: 1, blank: 3 });
    expect([chance(his.mind), his.mind.blind]).toEqual([0.25, false]);
  });
  it('dice and oil show it to one, and the other knows that they looked', () => {
    const minds = both();
    learns({ kind: 'dice', n: 6, shell: row[0]!, place: 1, by: 2 }, 0, minds);
    expect([...minds.values()].map((m) => [m.mind.seen.get(0), m.mind.theirs])).toEqual([[undefined, true], [L, false]]);
    learns({ kind: 'oil', shells: row }, 0, minds);
    expect([...minds.get(0)!.mind.seen.values()]).toEqual([L, B, B, L]);
    learns({ kind: 'shaker' }, 0, minds);
    expect([...minds.values()].map((m) => [m.mind.seen.size, m.mind.theirs, Math.round(chance(m.mind) * 1e9) / 1e9])).toEqual([[0, false, 0.5], [0, false, 0.5]]);
  });
  it('what is left cannot be counted once a turned shell, or one of somebody else, was mixed with the others, however round the average is', () => {
    const two = (does: (m: Memory) => void) => { const m = new Memory(1, createRng(1)); m.newLoad({ live: 2, blank: 2 }); does(m); return m.rest; };
    expect(two((m) => m.mixes())).toEqual({ live: 2, blank: 2 });
    expect(two((m) => { m.turns(); m.mixes(); })).toBeNull();
    expect(two((m) => { m.adds(null); m.adds(null); m.mixes(); })).toBeNull();
    expect(two((m) => { m.turns(); m.mixes(); m.mixes(); })).toBeNull();
    expect(two((m) => { m.turns(); m.turns(); m.mixes(); }), 'turned twice is not turned').toEqual({ live: 2, blank: 2 });
    expect(two((m) => { m.sees(1, shell(1, L)); m.turns(); m.mixes(); }), 'they know which it was').toEqual({ live: 1, blank: 3 });
    expect(two((m) => { m.adds('live'); m.mixes(); })).toEqual({ live: 3, blank: 2 });
    expect(two((m) => { m.turns(); m.mixes(); m.newLoad({ live: 1, blank: 1 }); })).toEqual({ live: 1, blank: 1 });
  });
  it('an own shell that is spent is not counted as one that is still in there, when a spare one comes', () => {
    const m = new Memory(1, createRng(1));
    m.newLoad({ live: 1, blank: 2 });
    m.adds(L); // salt
    for (const kind of [L, L]) m.out({ kind, turned: false });
    m.adds(B);
    expect([chance(m.mind), m.rest]).toEqual([0, { live: 0, blank: 3 }]);
    m.adds(null);
    expect(chance(m.mind)).toBeCloseTo(0.5 / 4);
    const n = new Memory(1, createRng(1));
    n.newLoad({ live: 2, blank: 1 });
    n.adds(B); // honey
    for (const kind of [B, B]) n.out({ kind, turned: false });
    n.adds(L);
    expect([chance(n.mind), n.rest]).toEqual([1, { live: 3, blank: 0 }]);
  });
  it('in fog too, and there nobody can say what is left', () => {
    const m = new Memory(1, createRng(1));
    m.newLoad({ all: 2 });
    m.adds(L); // salt
    for (const kind of [L, L]) m.out({ kind, turned: false });
    m.adds(B);
    expect(chance(m.mind)).toBeCloseTo(0);
    expect(m.rest).toBeNull();
    m.newLoad({ all: 4 });
    m.mixes();
    expect(m.rest, 'mixed').toBeNull();
  });
  it('a spare shell: whoever added it knows which, the other one does not', () => {
    const minds = both();
    learns({ kind: 'spare', shell: { ...row[0]!, spare: 0 }, place: 2 }, 0, minds);
    expect([...minds.values()].map((m) => chance(m.mind))).toEqual([3 / 5, 1 / 2]);
    expect(minds.get(2)!.mind.more).toEqual({ live: 0, blank: 0, either: 1 });
  });
});
it('in fog a spare shell is one more that may be either', () => {
  const m = new Memory(1, createRng(1));
  m.newLoad({ all: 3 });
  m.out(shell(1, L));
  const p = chance(m.mind);
  m.adds('live');
  expect(chance(m.mind)).toBeCloseTo((p * 2 + 1) / 3);
});
