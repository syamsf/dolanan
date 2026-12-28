import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import { decide, LEVELS, odds, sightOf, type Act, type Level, type Way } from '../../../src/games/shell/dealer.ts';
import { Memory } from '../../../src/games/shell/mind.ts';
import { eject, NINE, MASKS, newTable, NORMAL, shoot, shuffle, use, whyNot, type ItemKind, type RoundRules, type Seat, type ShellKind, type Table } from '../../../src/games/shell/rules.ts';
import { make, phase, run, see, turnOf, until } from './play.ts';
import { CLEVER } from './pretend.ts';

const L: ShellKind = 'live';
const B: ShellKind = 'blank';
interface At { shells: ShellKind[]; his?: ItemKind[]; mine?: ItemKind[]; him?: Partial<Seat>; me?: Partial<Seat>; sees?: number[]; sawn?: boolean; rules?: Partial<RoundRules> }
/** Dalang, in slot 2, has `his` things. */
function at(o: At): { t: Table; memory: Memory } {
  const t = newTable([0, 2], { ...NORMAL[3], ...o.rules });
  let id = 0;
  t.shells = o.shells.map((kind) => ({ id: ++id, kind, turned: false, spare: null }));
  t.told = { live: o.shells.filter((k) => k === L).length, blank: o.shells.filter((k) => k === B).length };
  t.sawn = o.sawn ?? false;
  t.thunder = t.rules.mask === 'thunder';
  const give = (all: ItemKind[] = []) => all.map((kind) => ({ id: ++id, kind }));
  Object.assign(t.seats[0]!, { items: give(o.mine) }, o.me);
  Object.assign(t.seats[1]!, { items: give(o.his) }, o.him);
  const memory = new Memory(1, createRng(1));
  memory.newLoad(t.rules.mask === 'fog' ? { all: o.shells.length } : t.told);
  for (const place of o.sees ?? []) memory.sees(place, t.shells[place - 1]!);
  return { t, memory };
}
/** What he does, in words. */
function does(o: At, way: Way = CLEVER, seed = 1): string {
  const { t, memory } = at(o);
  const { act } = decide(sightOf(t, 2, memory), way, createRng(seed));
  return named(t, act);
}
const named = (t: Table, act: Act): string => {
  const kind = (id: number): string => t.seats.flatMap((s) => s.items).find((x) => x.id === id)!.kind;
  if (act.do === 'shoot') return act.at === 2 ? 'himself' : 'you';
  return act.take === undefined ? kind(act.id) : `${kind(act.id)} ${kind(act.take)}`;
};

describe('the clear things', () => {
  it.each<[string, At]>([
    ['matches', { shells: [L, B], his: ['tea', 'matches'], him: { lamps: 3 } }],
    ['cuffs', { shells: [L, L, B], his: ['cuffs'] }],
    ['magnifier', { shells: [L, B], his: ['magnifier'] }],
    ['saw', { shells: [L, B], his: ['saw'], sees: [1] }],
    ['you', { shells: [L, B], his: ['coin'], sees: [1] }],
    ['coin', { shells: [B, L], his: ['coin', 'saw'], sees: [1] }],
    ['himself', { shells: [B, L], his: ['saw'], sees: [1] }],
    ['you', { shells: [L], his: ['cuffs', 'magnifier'] }],
    ['glove saw', { shells: [L, B], his: ['glove'], mine: ['tea', 'saw'], sees: [1] }],
  ])('%s', (what, o) => { expect(does(o)).toBe(what); });
  it('leave no saw to a blank, nor to someone on the last lamp', () => {
    expect(does({ shells: [B, L], his: ['saw'], sees: [1] })).toBe('himself');
    expect(does({ shells: [L, B], his: ['saw'], sees: [1], me: { lamps: 1 } })).toBe('you');
  });
});

describe('the levels', () => {
  it('Easy uses anything that is not useless', () => {
    const got = new Set<string>();
    for (let seed = 0; seed < 500; seed++) got.add(does({ shells: [L, B, L, B], his: [...NINE], mine: ['tea'] }, LEVELS.easy, seed));
    expect([...got].map((k) => k.split(' ')[0]).filter((k) => k !== 'you' && k !== 'himself').sort()).toEqual(['card', 'coin', 'cuffs', 'glove', 'magnifier', 'saw', 'tea']);
  });
  it('Hard looks ahead', () => {
    expect(['cuffs', 'saw']).toContain(does({ shells: [L, L, B, L], his: ['saw', 'cuffs'], sees: [1], me: { lamps: 3 } }, LEVELS.hard));
    expect(does({ shells: [L, L, B, L], his: ['tea', 'magnifier', 'matches'], sees: [1], me: { lamps: 0, dark: true } }, LEVELS.hard)).toBe('you');
  });
  it('have him remember as designed', () => {
    expect([LEVELS.easy.keeps, LEVELS.normal.keeps, LEVELS.hard.keeps]).toEqual([0.6, 0.9, 1]);
  });
  it.each([['easy', 0], ['normal', 0.2], ['hard', 0.4]] as const)('show the wrong face on %s in %f', (level, wrong) => {
    let n = 0;
    for (let seed = 0; seed < 2000; seed++) {
      const { t, memory } = at({ shells: [L] });
      if (decide(sightOf(t, 2, memory), LEVELS[level], createRng(seed)).mood === 'think') n++;
    }
    expect(Math.abs(n / 2000 - wrong)).toBeLessThan(0.03);
  });
});

describe('in a round of a run', () => {
  const LEVEL = ['easy', 'normal', 'hard'] as const;
  it.each(MASKS)('he can do what he decides, on every level: %s', (mask) => {
    for (const level of LEVEL) for (let seed = 0; seed < 150; seed++) {
      const rng = createRng(seed);
      const kinds = <T>(of: readonly T[], n: number): T[] => Array.from({ length: n }, () => of[Math.floor(rng() * of.length)]!);
      const { t, memory } = at({ shells: [L, B, ...kinds([L, B], 4)], his: kinds(NINE, 5), mine: kinds(NINE, 3), him: { lamps: 1 + Math.floor(rng() * 4) }, rules: { mask, dark: false } });
      const { act } = decide(sightOf(t, 2, memory), LEVELS[level], rng);
      if (act.do === 'shoot') { shoot(t, 2, act.at); eject(t, true); continue; }
      const thing = t.seats[1]!.items.find((x) => x.id === act.id)!;
      expect(whyNot(t, 2, thing.kind, memory.ids)).toBeNull();
      if (act.take !== undefined) continue;
      expect(use(t, 2, act.id, memory.ids, rng)).not.toBeNull();
      if (mask === 'quiet') expect(decide(sightOf(t, 2, memory), LEVELS[level], rng).act.do).toBe('shoot');
    }
  });
  it('in fog he is not told how many are live', () => {
    const told = (shells: ShellKind[]): string => {
      const { t, memory } = at({ shells, his: ['tea', 'saw'], rules: { mask: 'fog', dark: false } });
      return JSON.stringify(sightOf(t, 2, memory), (_, v: unknown) => (v instanceof Map ? [...v] : v));
    };
    expect(told([L, L, B])).toBe(told([B, L, B]));
  });
  // Two lamps each, a load that is even, and the other one shoots next: with thunder that shot takes both.
  it('Hard counts thunder', () => {
    const o: At = { shells: [B, L, L, B], sees: [1, 2], his: ['tea'], me: { lamps: 2 }, him: { lamps: 2 } };
    expect(does({ ...o, sees: [1, 2], rules: { mask: 'thunder', dark: false } }, LEVELS.hard)).toBe('himself');
    expect(does({ shells: [L, L, B], sees: [1], his: ['saw'], me: { lamps: 2 }, rules: { mask: 'thunder', dark: false } }, LEVELS.hard)).toBe('you'); // no saw is needed
    expect(does({ shells: [L, L, B], sees: [1], his: ['saw'], me: { lamps: 2 }, rules: { dark: false } }, LEVELS.hard)).toBe('saw');
  });
  it('Hard does not take a remedy on his last lamp where that would be the end', () => {
    const o: At = { shells: [L, B, B, B], his: ['remedy'], him: { lamps: 1 }, me: { lamps: 4 } };
    expect(does({ ...o, rules: { dark: false } }, LEVELS.hard)).not.toBe('remedy');
  });
});

it.each(['easy', 'normal', 'hard'] as const)('never cheats on %s: unseen shells in another order, and he does the same', (level: Level) => {
  const did = new Set<string>();
  for (let seed = 0; seed < 400; seed++) {
    const rng = createRng(seed);
    const kinds = <T>(of: readonly T[], n: number): T[] => Array.from({ length: n }, () => of[Math.floor(rng() * of.length)]!);
    const n = 2 + Math.floor(rng() * 7);
    const sees = [1, 2, 3].filter((p) => p <= n && rng() < 0.25);
    const shells = [L, B, ...kinds([L, B], n - 2)];
    const o: At = { shells, his: kinds(NINE, 4), mine: kinds(NINE, 4), sees, him: { lamps: 1 + Math.floor(rng() * 4) } };
    const free = shells.map((_, i) => i).filter((i) => !sees.includes(i + 1));
    const mixed = shuffle(free.map((i) => shells[i]!), rng);
    const other = [...shells];
    free.forEach((i, k) => { other[i] = mixed[k]!; });
    const plays = (all: ShellKind[]): string => {
      const { t, memory } = at({ ...o, shells: all });
      return JSON.stringify(decide(sightOf(t, 2, memory), LEVELS[level], createRng(seed + 7)));
    };
    const a = plays(shells);
    expect(plays(other)).toBe(a);
    did.add(a);
  }
  expect(did.size).toBeGreaterThan(20);
});

describe('Dalang', () => {
  it('shoots where it is most likely to be good for him', () => {
    expect([odds(0.6, 0).self, odds(0.4, 0).self, odds(1, 0.9).self, odds(0, 0).self]).toEqual([false, true, false, true]);
  });
  it('tosses a coin at even odds', () => {
    expect(odds(0.5, 0.2).self).not.toBe(odds(0.5, 0.8).self);
  });
  it('waits longer the less sure he is, and it shows', () => {
    const secs = [1, 0.8, 0.6, 0.5].map((p) => odds(p, 0).sec);
    expect(secs[0]).toBeCloseTo(1.2);
    expect(secs[3]).toBeCloseTo(2.5);
    expect([...secs].sort((a, b) => a - b)).toEqual(secs);
    expect([odds(0, 0), odds(1, 0), odds(0.75, 0), odds(0.6, 0), odds(0.5, 0)].map((d) => d.mood)).toEqual(['sure', 'sure', 'sure', 'think', 'think']);
  });
  it('does not know what he cannot know: with the unseen shells in another order he does the same', () => {
    // The first shell is fired at him; what is left of the same shells lies in another order.
    const plays = (rest: ('live' | 'blank')[], seed: number): string => {
      const m = make({ seed, load: [['blank', ...rest]] });
      until(m, turnOf(0));
      m.input(0, { kind: 'choose', what: 'at:2' });
      until(m, turnOf(2));
      const moods: string[] = [];
      let sec = 0;
      while (phase('turn')(see(m))) { m.step(1 / 60); sec++; moods.push(see(m).mood, see(m).say.key); }
      return JSON.stringify([see(m).aim, sec, moods]);
    };
    const asked = new Set<string>();
    for (let seed = 0; seed < 60; seed++) {
      const a = plays(['live', 'live', 'blank', 'blank'], seed);
      expect(plays(['blank', 'blank', 'live', 'live'], seed)).toBe(a);
      asked.add(JSON.stringify(JSON.parse(a)[0]));
    }
    expect(asked.size).toBe(2); // sometimes himself, sometimes you
  }, 30_000);
  it('does not hang on to the gun', () => {
    const m = make({ load: [['blank', 'live', 'live', 'blank', 'live']] });
    until(m, turnOf(0));
    m.input(0, { kind: 'choose', what: 'at:2' });
    until(m, turnOf(2));
    run(m, 2.6);
    expect(phase('turn')(see(m))).toBe(false);
  });
});
