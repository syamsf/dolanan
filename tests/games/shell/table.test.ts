import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../../src/core/game.ts';
import type { ShellMatch, ShellView } from '../../../src/games/shell/match.ts';
import { byItself } from '../../../src/games/shell/moves.ts';
import type { ItemKind, Look, Seat, Table } from '../../../src/games/shell/rules.ts';
import { PHONE_KEYS, WORDS, type Key } from '../../../src/games/shell/words.ts';
import type { TableState } from '../../../src/shared/protocol.ts';
import { seenFrom } from '../../../src/games/shell/views.ts';
import { all, does, phoneOf, played, table, two } from './pair.ts';
import { fx, see, until } from './play.ts';

const [L, B]: Look[] = ['live', 'blank'];
const anyTurn = (v: ShellView): boolean => v.phase.name === 'turn' && !v.move && !v.taking && !v.asking;
const seatOf = (m: ShellMatch, slot: number): ShellView['seats'][number] => see(m).seats.find((s) => s.slot === slot)!;
const alive = (s: Pick<Seat, 'lamps' | 'dark'>): boolean => s.lamps > 0 || s.dark;
const inside = (m: ShellMatch): Table => (m as unknown as { table: Table }).table;
/** They take up the first of their things of that kind. */
const uses = (m: ShellMatch, slot: number, kind: ItemKind): void => {
  does(m, slot, `item:${seatOf(m, slot).items.find((x) => x.kind === kind)!.id}`);
  does(m, slot, 'use');
};
/** Whoever has something in the hand does it well. */
const moves = (m: ShellMatch) => (): void => { const { move } = see(m); if (move) m.input(move.by, { kind: 'reach', along: byItself(move.part, move.age) }); };
/** Until the turn of any, everything in the hand done. */
const on = (m: ShellMatch, is: (v: ShellView) => boolean = anyTurn, sec = 90): GameEvent[] => until(m, is, sec, moves(m)) as unknown as GameEvent[];
/** One turn: `at` is shot at. */
const shoots = (m: ShellMatch, at: number): void => { does(m, see(m).up, `at:${at}`); m.step(1 / 120); on(m, (v) => anyTurn(v) || v.phase.name === 'won'); };

describe.each([3, 4] as const)('a match of %i', (n) => {
  it('comes to its end, and all that is said is about somebody', () => {
    const about = new Set<string>();
    const phones = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const m = table(n, { seed });
      const step = all(m, seed, 60);
      let i = 0;
      const heard = played(m, () => {
        step();
        if (i++ % 20) return;
        const { phones: all, scene } = m.view;
        const v = scene as ShellView;
        about.add(v.say.key);
        if (v.call) about.add(v.call.key);
        for (const p of all!.values()) phones.add(p.say!.key);
        expect(v.seats.length).toBe(n);
        for (const s of v.seats) expect(s.items.length).toBeLessThanOrEqual(12);
      }, 60, 7200);
      const { wins, names } = see(m).friends!;
      const most = Math.max(...wins);
      expect(wins.filter((w) => w === most)).toHaveLength(1);
      expect(fx(heard, 'won')).toHaveLength(wins.reduce((a, b) => a + b));
      const best = wins.indexOf(most);
      expect(m.view.winners).toEqual([best]);
      expect(m.view.ending!.title).toEqual({ key: 'f_match', parts: { name: names[best] } });
      expect([...m.view.farewells!.values()].map((x) => x.key)).toEqual(wins.map((_, s) => (s === best ? 'f_won' : 'f_lost')));
      expect(fx(heard, 'out').length).toBeGreaterThanOrEqual(3 * (n - 2)); // the last but one ends the round instead
    }
    for (const lang of [0, 1] as const) for (const k of about) if (k !== 'shake') expect(WORDS[k as Key][lang], k).not.toMatch(/dalang|\bhe\b|\bhis\b|\bhim\b/i);
    for (const k of ['f_out', 'f_steals', 'f_rings', 'f_cuffed', 'f_round', 'f_match']) expect([...about], k).toContain(k);
    for (const k of phones) expect(PHONE_KEYS, k).toContain(k);
    expect([...phones]).toEqual(expect.arrayContaining(['whom', 'yourTurn', 'f_turn', 'do_bell']));
  }, 120_000);
});

describe('whom', () => {
  const cuffs = (n: 2 | 3 | 4, o: Parameters<typeof table>[1] = {}): { m: ShellMatch; up: number } => {
    const m = table(n, { seed: 3, round: 2, lamps: 3, load: [[B, L, B, L, B, L]], things: [Array.from({ length: n }, () => ['cuffs', 'saw'] as ItemKind[])], ...o });
    on(m);
    return { m, up: see(m).up };
  };
  it('a shot may be at anyone who is still in, the others first', () => {
    const { m, up } = cuffs(4);
    const others = [0, 1, 2, 3].filter((s) => s !== up);
    expect(phoneOf(m, up)).toMatchObject({ do: 'choose', aims: [...others, up], names: others.map((s) => ['Ann', 'Budi', 'Cici', 'Dedi'][s]), who: others });
    does(m, up, `at:${others[2]}`);
    expect([see(m).aim, see(m).say]).toEqual([{ by: up, at: others[2] }, { key: 'f_aim', parts: { name: see(m).friends!.names[up], name2: see(m).friends!.names[others[2]!] } }]);
  });
  it('handcuffs ask it once they are tapped, before the movement', () => {
    const { m, up } = cuffs(3);
    const others = [0, 1, 2].filter((s) => s !== up);
    uses(m, up, 'cuffs');
    expect(phoneOf(m, up)).toMatchObject({ do: 'whom', aims: others, about: 'cuffs', say: { key: 'whom' } });
    expect(see(m)).toMatchObject({ move: null, asking: { by: up, what: 'whom', kind: 'cuffs' } });
    does(m, up, `at:${up}`);
    does(m, up, 'at:3');
    expect(phoneOf(m, up).do, 'not themselves, and nobody who is not there').toBe('whom');
    does(m, up, `at:${others[1]}`);
    expect(see(m).move).toMatchObject({ job: 'cuffs', at: others[1] });
    on(m);
    expect(see(m).seats.map((s) => s.tied)).toEqual([0, 1, 2].map((s) => (s === others[1] ? 'tied' : null)));
  });
  it('and not when there is only one it could be', () => {
    const { m, up } = cuffs(2);
    uses(m, up, 'cuffs');
    expect(see(m).move).toMatchObject({ job: 'cuffs', at: 1 - up });
    const three = cuffs(3);
    inside(three.m).seats[(three.up + 1) % 3]!.tied = 'tied';
    uses(three.m, three.up, 'cuffs');
    expect(see(three.m).move).toMatchObject({ job: 'cuffs', at: (three.up + 2) % 3 });
  });
  it('they may be put back', () => {
    const { m, up } = cuffs(3);
    uses(m, up, 'cuffs');
    does(m, up, 'back');
    expect(phoneOf(m, up)).toMatchObject({ do: 'choose', items: [{ kind: 'cuffs' }, { kind: 'saw' }] });
  });
  it('by keys: along those it could be, and done', () => {
    const { m, up } = cuffs(3, { keys: [0, 1, 2] });
    uses(m, up, 'cuffs');
    const others = [0, 1, 2].filter((s) => s !== up);
    m.input(up, { kind: 'key', key: 'right', down: true });
    expect(see(m).focus).toBe(`at:${others[0]}`);
    m.input(up, { kind: 'key', key: 'right', down: true });
    m.input(up, { kind: 'key', key: 'act', down: true });
    expect(see(m).move).toMatchObject({ job: 'cuffs', at: others[1] });
  });
  it('nobody answers: the computer plays that turn, and so it does when their phone drops out', () => {
    for (const gone of [false, true]) {
      const { m, up } = cuffs(3);
      uses(m, up, 'cuffs');
      if (gone) m.setController(up, 'ai');
      on(m, (v) => v.asking === null && (v.move !== null || v.aim !== null), gone ? 10 : 70);
      on(m, (v) => anyTurn(v) && v.up !== up, 120);
    }
  });
  it('a glove shows whose each thing is, and what it takes is named', () => {
    const m = table(3, { seed: 3, round: 2, load: [[B, L, B, L, B]], things: [[['glove', 'tea'], ['saw', 'glove'], ['tea']]].map((x) => [x[0]!, x[1]!, x[2]!] as ItemKind[][]) });
    on(m, (v) => anyTurn(v));
    while (see(m).up !== 0) shoots(m, see(m).up); // a blank or not, it comes to them
    uses(m, 0, 'glove');
    const { others } = phoneOf(m, 0);
    expect(others!.map((x) => [x.kind, x.of])).toEqual(expect.arrayContaining([['saw', 0]]));
    does(m, 0, `take:${others!.find((x) => x.kind === 'saw')!.id}`);
    on(m, (v) => v.say.key === 'f_steals', 20);
    expect(see(m).say.parts).toEqual({ name: 'Ann', name2: 'Budi', i: 'saw' });
    on(m, (v) => v.used?.kind === 'saw', 20);
  });
  it('a stolen pair of handcuffs asks as well', () => {
    const m = table(3, { seed: 3, round: 2, lamps: 4, load: [[B, L, B, L, B]], things: [[['glove'], ['cuffs', 'glove'], ['cuffs', 'glove']]] });
    on(m);
    const { up } = see(m);
    uses(m, up, 'glove');
    does(m, up, `take:${phoneOf(m, up).others![0]!.id}`);
    expect(phoneOf(m, up)).toMatchObject({ do: 'whom', aims: [0, 1, 2].filter((s) => s !== up) });
    does(m, up, `at:${(up + 2) % 3}`);
    on(m);
    expect(seatOf(m, (up + 2) % 3).tied).toBe('tied');
  });
});

describe('the bell', () => {
  it('turns the order round for all to see', () => {
    const m = table(4, { seed: 3, round: 3, load: [[B, B, B, B, L, L, L, L]], things: [Array.from({ length: 4 }, () => ['bell'] as ItemKind[])] });
    on(m);
    const { up } = see(m);
    expect(see(m).way).toBe(1);
    uses(m, up, 'bell');
    const heard = on(m);
    expect(fx(heard, 'stroke').filter((x) => x.job === 'bell').length).toBeGreaterThanOrEqual(3); // and once more when it is done
    expect([see(m).way, see(m).say.key]).toEqual([-1, 'f_rings']);
    shoots(m, (up + 1) % 4);
    expect(see(m).up).toBe((up + 3) % 4);
  });
});

describe('whoever is out', () => {
  it('watches until the next round, and their things lie there', () => {
    const m = table(3, { seed: 3, lamps: 1, load: [[L, B, B, B]], things: [[['tea'], ['tea'], ['tea']]] });
    on(m);
    const { up } = see(m);
    const gone = (up + 1) % 3;
    does(m, up, `at:${gone}`);
    const heard = on(m, (v) => v.phase.name === 'pump');
    expect(fx(heard, 'out')).toEqual([{ slot: gone }]);
    expect(see(m).say).toEqual({ key: 'f_pump', parts: { name: see(m).friends!.names[up] } });
    on(m);
    expect(see(m).up, 'their turn is passed over').toBe((up + 2) % 3);
    expect(see(m).friends).toMatchObject({ out: [gone], in: [0, 1, 2], wins: [0, 0, 0] });
    expect(phoneOf(m, gone)).toMatchObject({ do: 'watch', out: true, aims: [], items: [{ kind: 'tea' }] });
    expect(phoneOf(m, up)).not.toHaveProperty('out');
    expect(phoneOf(m, (up + 2) % 3).aims).toEqual([up, (up + 2) % 3]);
    does(m, gone, `at:${up}`);
    uses(m, gone, 'tea');
    expect(see(m)).toMatchObject({ aim: null, move: null });
  });
  it('is named, in the place of their lamps', () => {
    const m = table(3, { seed: 3, lamps: 1, load: [[L, B, B, B]] });
    on(m);
    const gone = (see(m).up + 1) % 3;
    does(m, see(m).up, `at:${gone}`);
    on(m, (v) => v.say.key === 'f_out');
    expect(see(m).say.parts).toEqual({ name: see(m).friends!.names[gone] });
  });
  it('begins the next round, if they were the first', () => {
    const m = table(3, { seed: 3, lamps: 1, load: [[L, L, B, B]] });
    on(m);
    const [a] = [see(m).up];
    shoots(m, (a + 1) % 3);
    shoots(m, a); // the last one but one is out: that ends it
    on(m, (v) => v.round === 2 && anyTurn(v));
    expect(see(m).up).toBe((a + 1) % 3);
    expect(see(m).friends!.out).toEqual([]);
    expect(see(m).seats.every((s) => s.lamps === 1)).toBe(true);
  });
  it.each<[string, Look[], (up: number) => number]>([
    ['by their own shot', [L, B, B], (up) => up],
    ['with the last shell', [L], (up) => (up + 1) % 3],
    ['by their own shot with the last shell', [L], (up) => up],
  ])('%s: the round goes on with the next one', (_, load, at) => {
    const m = table(3, { seed: 3, lamps: 1, load: [load, [B, B, B, L]] });
    on(m);
    const { up } = see(m);
    const gone = at(up);
    does(m, up, `at:${gone}`);
    m.step(1 / 120);
    const heard = on(m, anyTurn);
    expect(fx(heard, 'won')).toEqual([]);
    expect(see(m).up).toBe([1, 2].map((i) => (up + i) % 3).find((s) => s !== gone));
  });
  it('by an old remedy in their own turn, without a shot', () => {
    let tried = 0;
    for (let seed = 1; seed < 30 && tried < 2; seed++) {
      const m = table(3, { seed, round: 2, lamps: 1, load: [[B, B, B, L]], things: [[['remedy'], ['remedy'], ['remedy']]] });
      on(m);
      const { up } = see(m);
      uses(m, up, 'remedy');
      on(m, (v) => v.used?.kind === 'remedy');
      if (alive(seatOf(m, up))) continue;
      tried++;
      on(m, anyTurn);
      expect(see(m)).toMatchObject({ up: (up + 1) % 3, friends: { out: [up] } });
    }
    expect(tried).toBe(2);
  });
});

describe('what is said is true of three, too', () => {
  it('in the dark one more hit puts only that one out', () => {
    const m = table(3, { seed: 3, round: 3, lamps: 1, load: [[L, L, B, B]] });
    on(m);
    const { up } = see(m);
    const at = (up + 1) % 3;
    does(m, up, `at:${at}`);
    on(m, (v) => v.say.key === 'f_darkOne');
    expect(see(m).say.parts).toEqual({ name: see(m).friends!.names[at] });
    expect(WORDS.f_darkOne[0]).toBe('{name}\u2019s last lamp is out. One more hit, and {name} is out.');
  });
  it('both others are cuffed: both are meant', () => {
    const m = table(3, { seed: 3, round: 2, lamps: 4, load: [[B, L, B, L, B]], things: [Array.from({ length: 3 }, () => ['cuffs', 'cuffs'] as ItemKind[])] });
    on(m);
    const { up } = see(m);
    for (const s of [1, 2]) {
      uses(m, up, 'cuffs');
      if (see(m).asking) does(m, up, `at:${(up + s) % 3}`);
      on(m);
    }
    const names = see(m).friends!.names;
    does(m, up, `at:${(up + 1) % 3}`);
    m.step(1 / 120);
    const heard = on(m);
    expect(see(m)).toMatchObject({ up, say: { key: 'f_skipAll', parts: { name: names[up] } } });
    expect(fx(heard, 'skip').map((x) => x.slot).sort()).toEqual([1, 2].map((s) => (up + s) % 3).sort());
  });
  it('whoever is out reads it too when somebody does nothing', () => {
    const m = table(3, { seed: 3, lamps: 1, load: [[L, B, B, B]] });
    on(m);
    const gone = (see(m).up + 1) % 3;
    does(m, see(m).up, `at:${gone}`);
    m.step(1 / 120);
    on(m);
    on(m, (v) => v.say.key === 'f_still', 60);
    expect(phoneOf(m, gone).say!.key).toBe('f_still');
    for (const k of ['f_still', 'f_darkOne', 'f_skipAll'] as const) expect(PHONE_KEYS).toContain(k);
  });
});

describe('a round that decides between those who are level', () => {
  /** Rounds 1 to 3 won by these seats; then the next one begins. */
  const after = (n: 3 | 4, by: readonly number[]): ShellMatch => {
    const m = table(n, { seed: 5, lamps: 1, load: [[L, L, L, L, L, L, L, L]] });
    for (const w of by) {
      on(m);
      while (see(m).phase.name === 'turn') {
        const { up } = see(m);
        const at = see(m).seats.map((s) => s.slot).filter((s) => s !== w && alive(seatOf(m, s)));
        shoots(m, up === w ? at[0]! : at.find((s) => s !== up) ?? up);
      }
      on(m, (v) => v.phase.name === 'round' || v.phase.name === 'over');
    }
    return m;
  };
  it('only they play it, and the others see it', () => {
    const m = after(4, [0, 2, 1]);
    expect(see(m)).toMatchObject({ phase: { name: 'round' }, say: { key: 'f_extra' }, call: { key: 'roundCall', parts: { r: 4 } }, friends: { wins: [1, 1, 1, 0], in: [0, 1, 2], out: [] } });
    expect(phoneOf(m, 3)).toMatchObject({ do: 'watch', out: true, lamps: [[0, 0], [1, 1], [1, 1], [1, 1]] });
    m.setController(3, 'ai');
    on(m);
    expect(see(m).up).not.toBe(3);
    m.setController(3, 'human');
    expect(phoneOf(m, 3)).toMatchObject({ do: 'watch', out: true });
    expect(phoneOf(m, see(m).up).aims).not.toContain(3);
    const step = all(m, 5);
    played(m, step);
    expect(see(m).friends!.wins.reduce((a, b) => a + b)).toBe(4);
    expect(m.view.winners).not.toEqual([3]);
  });
  it('and it is not needed when somebody has two', () => {
    const m = after(3, [1, 0, 1]);
    expect(see(m)).toMatchObject({ phase: { name: 'over' }, friends: { wins: [1, 2, 0] } });
    expect(m.view.winner).not.toBeNull();
  });
});

describe('a secret at a table of four', () => {
  const told = (row: Look[], kind: ItemKind, leaves: boolean): [string, TableState['known']] => {
    const m = table(4, { seed: 3, round: 2, load: [row], things: [Array.from({ length: 4 }, () => [kind, 'tea'] as ItemKind[])] });
    const seen: unknown[] = [];
    let [known, up]: [TableState['known'], number] = [undefined, -1];
    for (let i = 0; i < 120 * 45; i++) {
      const v = see(m);
      if (up < 0 && anyTurn(v)) uses(m, up = v.up, kind);
      moves(m)();
      const events = m.step(1 / 120);
      if (leaves && i === 120 * 45 - 30) m.setController(up, 'ai');
      const { phones, ...view } = m.view;
      seen.push(events, view, [0, 1, 2, 3].filter((s) => s !== up).map((s) => phones!.get(s)));
      known = phones!.get(up)?.known ?? known;
    }
    return [JSON.stringify(seen), known];
  };
  it.each([['magnifier', [L, B, B, L], [B, L, B, L]], ['card', [B, L, L, L], [L, L, L, B]]] as [ItemKind, Look[], Look[]][])('of the %s is on its owner’s phone, and on none of the other three', (kind, one, other) => {
    const [[a, mine], [b, theirs]] = [told(one, kind, false), told(other, kind, false)];
    expect([mine!.length, theirs!.length]).toEqual([1, 1]);
    expect(a === b).toBe(true);
    expect(told(one, kind, true)[0] === told(other, kind, true)[0], 'also when they leave').toBe(true);
  }, 60_000);
  it('of one who plays by keyboard is only at the first screen', () => {
    const m = table(4, { seed: 3, round: 2, keys: [0, 1, 2, 3], load: [[L, B, B, L]], things: [Array.from({ length: 4 }, () => ['magnifier'] as ItemKind[])] });
    on(m);
    uses(m, see(m).up, 'magnifier');
    on(m, (v) => (v.shows?.known.length ?? 0) > 0);
    expect(see(m).shows).toEqual({ slot: see(m).up, known: [{ place: 1, kind: L }] });
    expect((m.view.elsewhere as ShellView).shows).toBeNull();
  });
});

describe('phones that drop out', () => {
  it('one, two or all four, whenever it is: it goes on, or waits for the last one', () => {
    const phases = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const m = table(4, { seed });
      const step = all(m, seed, 60);
      const [at, n] = [20 + seed * 7, 1 + (seed % 4)];
      const heard: GameEvent[] = [];
      for (let i = 0; i < at * 60; i++) { step(); heard.push(...m.step(1 / 60)); }
      if (m.view.winner !== null) continue;
      phases.add(see(m).phase.name);
      const gone = [0, 1, 2, 3].slice(0, n);
      for (const s of gone) m.setController(s, 'ai');
      const before = JSON.stringify(see(m).phase);
      for (let i = 0; i < 60 * 60; i++) { step(); heard.push(...m.step(1 / 60)); }
      if (n === 4) expect([JSON.stringify(see(m).phase), see(m).say.key]).toEqual([before, 'away']);
      else expect(JSON.stringify(see(m).phase)).not.toBe(before);
      for (const s of gone) m.setController(s, 'human');
      heard.push(...played(m, step, 60, 7200));
    }
    expect(phases.size).toBeGreaterThan(5);
  }, 120_000);
});

it('is seen from the own place by whoever is alone in front of a screen, the others as they sit round the table', () => {
  const v = see(table(4, { seed: 2 }));
  const from = (slot: number): ShellView => seenFrom(v, { side: slot < 2 ? 0 : 1, camera: 'solo', slot });
  expect(from(0)).toBe(v);
  expect(from(2).seats.map((s) => s.slot)).toEqual([2, 3, 0, 1]);
  expect(from(2).friends!.names).toEqual(['Cici', 'Dedi', 'Ann', 'Budi']);
  expect([from(3).seats[0]!.slot, from(3).way, from(3).friends!.in]).toEqual([3, 1, [0, 1, 2, 3]]);
  expect(seenFrom(v, { side: 0, camera: 'broadcast' })).toBe(v);
});

it('two in the first two places are the same as two', () => {
  const a = table(2, { seed: 9, round: 2 });
  const b = two({ seed: 9, round: 2, names: { 0: 'Ann', 2: 'Budi' } });
  const [x, y] = [a, b].map((m) => { on(m); shoots(m, see(m).seats.find((s) => s.slot !== see(m).up)!.slot); return [see(m).say, see(m).phase, see(m).seats.map((s) => [s.lamps, s.items.map((i) => i.kind)])]; });
  expect(x).toEqual(y);
  expect(phoneOf(a, 0)).not.toHaveProperty('who');
});
