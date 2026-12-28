import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../../src/core/game.ts';
import { tell, type Say } from '../../../src/core/lang.ts';
import { createRng, type Rng } from '../../../src/core/rng.ts';
import { FriendsCourse } from '../../../src/games/shell/course.ts';
import { ShellMatch, type ShellView } from '../../../src/games/shell/match.ts';
import { byItself } from '../../../src/games/shell/moves.ts';
import { beginner, newTable, NORMAL, startRound, type ItemKind, type Look, type Round, type Seat, type ShellKind, type Table } from '../../../src/games/shell/rules.ts';
import { WORDS, type Key } from '../../../src/games/shell/words.ts';
import type { TableState } from '../../../src/shared/protocol.ts';
import { fx, see, until } from './play.ts';

describe('who wins between two', () => {
  const course = (seed = 1): FriendsCourse => new FriendsCourse(createRng(seed), ['Ann', 'Budi']);
  it('two to nothing ends it after round 2', () => {
    const c = course();
    expect(c.begin()).toMatchObject({ rules: NORMAL[1], call: { key: 'roundCall', parts: { r: 1 } }, say: { key: 'f_begins' } });
    expect(c.called(1)).toEqual({ key: 'f_round', parts: { name: 'Budi' }, last: false });
    expect([c.end(1, 2, 0), c.next(1), c.round, c.wins]).toEqual([null, 'round', 2, [0, 1]]);
    expect(c.begin().rules).toBe(NORMAL[2]);
    expect(c.called(1)).toEqual({ key: 'f_match', parts: { name: 'Budi' }, last: true });
    expect([c.next(1), c.wins]).toEqual(['over', [0, 2]]);
    expect(c.ending(1).ending).toEqual({ title: { key: 'f_match', parts: { name: 'Budi' } }, lines: [{ key: 'f_score', parts: { name: 'Budi', n: 2, name2: 'Ann', m: 0 } }] });
    expect([0, 1].map((i) => c.farewell(i))).toEqual([{ key: 'f_endLose', parts: { n: 0, m: 2 } }, { key: 'f_endWin', parts: { n: 2, m: 0 } }]);
  });
  it('at one each the third round decides, with the dark', () => {
    const c = course();
    c.begin();
    c.next(0);
    c.begin();
    expect([c.called(1).last, c.next(1), c.round]).toEqual([false, 'round', 3]);
    expect(c.begin().rules).toMatchObject({ dark: true });
    expect([c.called(0).last, c.next(0), c.wins]).toEqual([true, 'over', [2, 1]]);
  });
  it('round 1 begins by lot, each as often, and then whoever lost the last one', () => {
    const first = Array.from({ length: 2000 }, (_, seed) => course(seed).begin().first!);
    const share = first.filter((x) => x === 0).length / 2000;
    expect(share).toBeGreaterThan(0.45);
    expect(share).toBeLessThan(0.55);
    for (const by of [0, 1]) {
      const c = course();
      c.begin();
      c.next(by);
      expect(c.begin()).toMatchObject({ first: 1 - by, say: { key: 'f_begins', parts: { name: ['Ann', 'Budi'][1 - by] } } });
    }
  });
  it('counts no points', () => {
    const c = course();
    expect([c.points, c.shot({} as never), c.tipped({} as never), c.charms, c.more]).toEqual([0, null, null, [], []]);
  });
});

it('who begins a load is the first seat, unless a round says otherwise', () => {
  const t = newTable([0, 2]);
  expect(beginner(t)).toBe(0);
  startRound(t, NORMAL[2], {}, 1);
  expect(beginner(t)).toBe(2);
  startRound(t, NORMAL[2]);
  expect(beginner(t)).toBe(0);
});

const L: ShellKind = 'live';
const B: ShellKind = 'blank';
const NAMES = { 0: 'Ann', 2: 'Budi' };
type Setup = { seed?: number; round?: Round; lamps?: number; load?: Look[][]; things?: [ItemKind[], ItemKind[]][]; seats?: Partial<Seat>[]; names?: Record<number, string>; keys?: number[] };
const turns = <T>(all: readonly T[]): (() => T) => { let i = 0; return () => all[Math.min(i++, all.length - 1)]!; };
function two({ seed = 1, names = NAMES, keys, load, things, ...own }: Setup = {}): ShellMatch {
  const [l, t] = [load && turns(load), things && turns([...things, [[], []] as [ItemKind[], ItemKind[]]])];
  return new ShellMatch({ mode: 'singles', length: 1, controllers: { 0: 'human', 2: 'human' }, difficulty: 'normal', seed, names, ...(keys ? { keys } : {}) },
    { ...own, ...(l ? { load: () => [...l()] } : {}), ...(t ? { things: () => t() } : {}) });
}
const phoneOf = (m: ShellMatch, slot: number): TableState => m.view.phones!.get(slot)!;
const does = (m: ShellMatch, slot: number, what: string): void => m.input(slot, { kind: 'choose', what });
/** Somebody at a phone, who knows only what it shows. */
function hand(m: ShellMatch, slot: 0 | 2, rng: Rng, fps = 120): () => void {
  let [part, t, wait]: [string | null, number, number] = [null, 0, 0];
  return () => {
    const p = phoneOf(m, slot);
    if (!p || p.do === 'watch') return;
    if (p.do === 'move') {
      const now = (see(m).move!).part;
      if (now !== part) [part, t] = [now, 0];
      return m.input(slot, { kind: 'reach', along: byItself(now, Math.max(0, (t += 1 / fps) - 0.5)) });
    }
    part = null;
    if ((wait += 1 / fps) < 1) return;
    wait = 0;
    if (p.do === 'take') return does(m, slot, `take:${p.others![Math.floor(rng() * p.others!.length)]!.id}`);
    const free = p.items.filter((x) => !x.no);
    if (free.length > 0 && rng() < 0.6) {
      does(m, slot, `item:${free[Math.floor(rng() * free.length)]!.id}`);
      return does(m, slot, 'use');
    }
    does(m, slot, `at:${p.aims[Math.floor(rng() * p.aims.length)]}`);
  };
}
const both = (m: ShellMatch, seed: number, fps = 120): (() => void) => { const all = ([0, 2] as const).map((s) => hand(m, s, createRng(seed * 7 + s), fps)); return () => all.forEach((f) => f()); };
/** To its end; everything that was told. */
function played(m: ShellMatch, each: () => void, fps = 120, most = 3600): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < most * fps && m.view.winner === null; i++) { each(); all.push(...m.step(1 / fps)); }
  expect(m.view.winner, 'it came to an end').not.toBeNull();
  return all;
}
const anyTurn = (v: ShellView): boolean => v.phase.name === 'turn' && !v.move && !v.taking;
const words = (m: ShellMatch): Say[] => { const v = see(m); return [v.say, ...(v.call ? [v.call] : []), ...[0, 2].flatMap((s) => { const p = m.view.phones!.get(s); return p?.say ? [p.say] : []; })]; };

describe('a match of two people', () => {
  it('comes to its end, first to two, and every sentence is about somebody', () => {
    const about = new Set<string>();
    for (let seed = 1; seed <= 16; seed++) {
      const m = two({ seed });
      const [step, fps] = [both(m, seed, 60), 60];
      let i = 0;
      const all = played(m, () => { step(); if (i++ % 8 === 0) for (const s of words(m)) about.add(s.key); }, fps);
      const { wins } = see(m).friends!;
      expect(Math.max(...wins)).toBe(2);
      expect(Math.min(...wins)).toBeLessThan(2);
      expect(fx(all, 'won')).toHaveLength(wins[0] + wins[1]);
      expect(m.view.winner).toBe(wins[0] === 2 ? 0 : 1);
      expect(m.view.ending!.title).toEqual({ key: 'f_match', parts: { name: wins[0] === 2 ? 'Ann' : 'Budi' } });
      expect([0, 2].map((s) => m.view.farewells!.get(s)!.key)).toEqual(wins[0] === 2 ? ['f_endWin', 'f_endLose'] : ['f_endLose', 'f_endWin']);
    }
    // Who shakes them is Dalang.
    for (const lang of [0, 1] as const) for (const k of about) if (!k.startsWith('do_') && k !== 'shake') expect(WORDS[k as Key][lang], k).not.toMatch(/dalang|\bhe\b|\bhis\b|\bhim\b/i);
    for (const k of ['f_turn', 'f_aim', 'f_aimSelf', 'f_goesOn', 'f_skip', 'f_pump', 'f_lamps', 'f_dark', 'f_use', 'f_look', 'f_card', 'f_lit', 'f_cuffed', 'f_round', 'f_match']) expect([...about], k).toContain(k);
  }, 60_000);
  it('is the same at any frame rate', () => {
    const end = (fps: number): unknown => {
      const m = two({ seed: 5, load: [[L, B, L, B, B]], things: [[['saw'], ['tea']]] });
      const log: unknown[] = [];
      let last = '';
      for (let i = 0; i < 60 * fps; i++) {
        const v = see(m);
        if (anyTurn(v)) does(m, v.up, `at:${v.up === 0 ? 2 : 0}`);
        for (const e of m.step(1 / fps)) if (e.type === 'fx') log.push([e.name, e.data]);
        last = JSON.stringify(v.seats);
      }
      return [log.filter((x) => ['shot', 'won', 'lamp', 'open'].includes((x as [string])[0])), last];
    };
    expect(end(30)).toEqual(end(120));
    expect(end(144)).toEqual(end(120));
  });
  it('has no points, and shows the rounds instead', () => {
    const m = two();
    expect(see(m)).toMatchObject({ points: 0, charms: [], count: null, friends: { wins: [0, 0], names: ['Ann', 'Budi'] }, night: null, known: [], rest: null, mine: null });
  });
  it('against Dalang nothing of it is there', () => {
    const m = new ShellMatch({ mode: 'singles', length: 1, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1 });
    expect([see(m).friends, see(m).shows, m.view.farewells, m.view.phones!.get(0)!.names]).toEqual([null, null, undefined, undefined]);
  });
});

describe('whose turn it is over an empty gun', () => {
  /** What the last shell of a load does, by whom, at whom; who has the turn after the next load. */
  const after = (load: Look[], by: 0 | 2, at: 0 | 2, how: 'cuffed' | 'tea' | null = null): number => {
    for (let seed = 1; seed < 40; seed++) {
      const m = two({ seed, lamps: 4, load: [load, [L, B, L, B]], things: [[['tea'], ['tea']]] });
      until(m, anyTurn);
      if (see(m).up !== by) continue;
      if (how === 'cuffed') (m as unknown as { table: Table }).table.seats.find((s) => s.slot !== by)!.tied = 'tied';
      if (how === 'tea') {
        does(m, by, `item:${see(m).seats.find((s) => s.slot === by)!.items[0]!.id}`);
        does(m, by, 'use');
        until(m, (v) => v.load === 2 && anyTurn(v), 90, () => { const { move } = see(m); if (move) m.input(by, { kind: 'reach', along: byItself(move.part, move.age) }); });
      } else {
        does(m, by, `at:${at}`);
        until(m, (v) => v.load === 2 && anyTurn(v), 90);
      }
      return see(m).up;
    }
    throw new Error('they never began');
  };
  it.each([[0, 2], [2, 0]] as const)('%i shoots with the last shell', (by, other) => {
    expect(after([B], by, by), 'a blank at oneself: the same one').toBe(by);
    expect(after([B], by, other), 'a blank at the other one').toBe(other);
    expect(after([L], by, other), 'a live one').toBe(other);
    expect(after([L], by, by), 'a live one at oneself').toBe(other);
    expect(after([B], by, other, 'cuffed'), 'the other one is cuffed').toBe(by);
    expect(after([B], by, other, 'tea'), 'iced tea').toBe(by);
  });
});

describe('a secret', () => {
  /** All that is told but to `slot`, step by step, of a match in which they use `kind` at once, and then wait; `gone`: and then they leave. */
  const told = (row: Look[], kind: ItemKind, gone: boolean): [string, TableState['known']] => {
    const m = two({ seed: 3, round: 2, load: [row], things: [[[kind, 'tea'], [kind, 'tea']]] });
    const all: unknown[] = [];
    let known: TableState['known'];
    let used = false;
    let up = -1;
    for (let i = 0; i < 120 * 45; i++) {
      const v = see(m);
      if (!used && anyTurn(v)) {
        up = v.up;
        used = true;
        does(m, up, `item:${v.seats.find((s) => s.slot === up)!.items[0]!.id}`);
        does(m, up, 'use');
      }
      if (v.move && v.move.by === up) m.input(up, { kind: 'reach', along: byItself(v.move.part, v.move.age) });
      const events = m.step(1 / 120);
      if (gone && i === 120 * 45 - 30) m.setController(up, 'ai');
      const { phones, ...view } = m.view;
      all.push(events, view, phones!.get(2 - up));
      known = phones!.get(up)?.known ?? known;
    }
    expect(used).toBe(true);
    return [JSON.stringify(all), known];
  };
  it.each([['magnifier', [L, B, B, L], [B, L, B, L]], ['card', [B, L, L, L], [B, L, L, L].reverse()]] as [ItemKind, Look[], Look[]][])('of the %s is on its owner\u2019s phone, and nowhere else', (kind, one, other) => {
    const [[a, mine], [b, theirs]] = [told(one, kind, false), told(other, kind, false)];
    expect(mine).toHaveLength(1);
    expect(theirs).toHaveLength(1);
    expect(a === b, 'the other row looks the same').toBe(true);
    expect(told(one, kind, true)[0] === told(other, kind, true)[0], 'also when they leave').toBe(true);
  }, 30_000);
  it('of a player without a phone is on the screen, in their own turn only', () => {
    const m = two({ seed: 3, round: 2, keys: [0, 2], load: [[L, B, B, L]], things: [[['magnifier'], ['magnifier']]] });
    until(m, anyTurn);
    const { up } = see(m);
    expect(see(m).shows).toEqual({ slot: up, known: [] });
    does(m, up, `item:${see(m).seats.find((s) => s.slot === up)!.items[0]!.id}`);
    does(m, up, 'use');
    until(m, (v) => v.shows !== null && v.shows.known.length > 0, 30, () => { const { move } = see(m); if (move) m.input(up, { kind: 'reach', along: byItself(move.part, move.age) }); });
    expect(see(m).shows!.known).toEqual([{ place: 1, kind: L }]);
    until(m, anyTurn);
    does(m, up, `at:${2 - up}`);
    until(m, (v) => v.up !== up && anyTurn(v));
    expect(see(m).shows).toEqual({ slot: 2 - up, known: [] });
  });
});

describe('the one whose turn it is not', () => {
  it('changes nothing, whatever they do', () => {
    const run = (noise: boolean): string => {
      const m = two({ seed: 9, round: 2 });
      const [step, rng, all] = [both(m, 9), createRng(4), [] as unknown[]];
      for (let i = 0; i < 120 * 120; i++) {
        step();
        const v = see(m);
        const idle = v.phase.name === 'turn' ? 2 - v.up : v.aim ? 2 - v.aim.by : 0;
        if (noise && i % 7 === 0 && v.phase.name !== 'count') {
          const what = ['use', 'back', 'touch', 'skip', 'at:0', 'at:2', 'live', 'yes', ...v.seats.flatMap((s) => s.items.flatMap((x) => [`item:${x.id}`, `take:${x.id}`]))];
          does(m, idle, what[Math.floor(rng() * what.length)]!);
          m.input(idle, { kind: 'reach', along: rng() * 2 - 1 });
          m.input(idle, { kind: 'key', key: (['left', 'right', 'act', 'back', 'tab'] as const)[Math.floor(rng() * 5)]!, down: rng() < 0.5 });
        }
        all.push(m.step(1 / 120));
      }
      return JSON.stringify([all, see(m)]);
    };
    expect(run(true) === run(false)).toBe(true);
  }, 30_000);
});

describe('somebody drops out', () => {
  const at = (when: 'aim' | 'saw' | 'pump'): { m: ShellMatch; up: number } => {
    const m = two({ seed: 3, round: 2, load: [[B, L, B, L]], things: [[['saw'], ['saw']]] });
    until(m, anyTurn);
    const { up } = see(m);
    if (when === 'saw') {
      does(m, up, `item:${see(m).seats.find((s) => s.slot === up)!.items[0]!.id}`);
      does(m, up, 'use');
      until(m, (v) => v.move?.job === 'saw' && v.move.age > 0.8);
    } else {
      does(m, up, `at:${2 - up}`);
      until(m, when === 'aim' ? (v) => v.phase.name === 'aim' && v.phase.t > 1 : (v) => v.phase.name === 'pump' && v.phase.t > 0.2);
    }
    return { m, up };
  };
  it.each(['aim', 'saw', 'pump'] as const)('in the middle of %s: the computer goes on for them, and they may come back', (when) => {
    const { m, up } = at(when);
    m.setController(up, 'ai');
    expect(m.view.phones!.has(up)).toBe(false);
    until(m, (v) => v.phase.name === 'turn' && v.up !== up, 90);
    expect(m.view.atServeBoundary).toBe(true);
    m.setController(up, 'human');
    expect(phoneOf(m, up)).toMatchObject({ do: 'watch', names: [up === 0 ? 'Budi' : 'Ann'] });
    played(m, both(m, 2));
  });
  it('both: everything stands still until one is back', () => {
    const { m, up } = at('aim');
    m.setController(up, 'ai');
    m.setController(2 - up, 'ai');
    const before = JSON.stringify(see(m).phase);
    expect(m.step(5)).toEqual([]);
    expect([JSON.stringify(see(m).phase), see(m).say.key, m.view.atServeBoundary]).toEqual([before, 'away', true]);
    m.setController(2 - up, 'human');
    until(m, (v) => v.phase.name === 'turn', 90);
  });
});

it('a name is a name, whatever it is', () => {
  const m = two({ seed: 1, names: { 0: 'live', 2: 'live' } });
  expect(see(m).friends!.names).toEqual(['live', 'live 2']);
  until(m, anyTurn);
  const { up } = see(m);
  expect(tell(WORDS, see(m).say, 'id')).toBe(`Giliran ${up === 0 ? 'live' : 'live 2'}.`);
  expect(phoneOf(m, 2 - up).say).toEqual({ key: 'f_turn', parts: { name: up === 0 ? 'live' : 'live 2' } });
  expect(phoneOf(m, up).say).toEqual({ key: 'yourTurn' });
});
