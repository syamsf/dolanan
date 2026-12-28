import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../../src/core/game.ts';
import { TIMES, type ShellMatch, type ShellView } from '../../../src/games/shell/match.ts';
import { byItself } from '../../../src/games/shell/moves.ts';
import { ITEMS, type Look } from '../../../src/games/shell/rules.ts';
import { PHONE_KEYS, WORDS, type Key } from '../../../src/games/shell/words.ts';
import { does, phoneOf, table, type Setup } from './pair.ts';
import { choose, fx, key, night, run, see, turnOf, until, whole } from './play.ts';

/** What the review of the whole game found. */
const [L, B]: Look[] = ['live', 'blank'];
const free = (v: ShellView): boolean => v.phase.name === 'turn' && !v.move && !v.taking && !v.asking;
const hands = (m: ShellMatch) => (): void => { const { move } = see(m); if (move) m.input(move.by, { kind: 'reach', along: byItself(move.part, move.age) }); };
const on = (m: ShellMatch, is: (v: ShellView) => boolean = free, sec = 90): GameEvent[] => until(m, is, sec, hands(m));
/** `slot` begins. */
function begins(n: 2 | 3 | 4, slot: number, o: Setup): ShellMatch {
  for (let seed = 1; ; seed++) { const m = table(n, { ...o, seed }); if (see(m).up === slot) return m; }
}
const uses = (m: ShellMatch, slot: number, kind: string, ...then: string[]): GameEvent[] => {
  const { id } = see(m).seats.find((s) => s.slot === slot)!.items.find((x) => x.kind === kind)!;
  for (const what of [`item:${id}`, 'use', ...then]) does(m, slot, what);
  m.step(1 / 120);
  return on(m);
};

it('whoever a mirror puts out is out: said, told, what waited for them is gone, and they begin the next round', () => {
  const m = begins(3, 0, { special: true, lamps: 1, load: [[L, L, L, L]], seats: [{ doll: true, trap: 'cracker' }, { trap: 'mirror', max: 2, lamps: 2 }, {}], things: [[['chalk'], [], []]] });
  on(m);
  uses(m, 0, 'chalk', 'live');
  const had = see(m).seats.map((s) => s.items.length);
  does(m, 0, 'at:1');
  const told = until(m, (v) => free(v) && v.up !== 0, 60, hands(m));
  const v = see(m);
  expect(v.seats[0]).toMatchObject({ lamps: 0, cloth: false, doll: false });
  expect(v.friends!.out).toEqual([0]);
  expect(fx(told, 'out')).toEqual([{ slot: 0 }]);
  expect(v.seats[0]!.items.length, 'their chalk is worth nothing now').toBeLessThanOrEqual(had[0]!);
  // Then another one goes out, and Ann, who was out first, begins the next round.
  const last = v.up;
  does(m, last, `at:${last === 1 ? 2 : 1}`);
  on(m, (x) => free(x) || x.market !== null);
  if (!see(m).market) { does(m, see(m).up, `at:${see(m).up === 1 ? 2 : 1}`); on(m, (x) => x.market !== null); }
  run(m, 1);
  for (const s of [0, 1, 2]) does(m, s, 'leave');
  m.step(1 / 120);
  on(m, (x) => free(x) && x.market === null);
  expect([see(m).round, see(m).up]).toEqual([2, 0]);
});

describe('a phone that is laid down with a thing in the hand', () => {
  it.each([['of friends', 3], ['against Dalang', 0]] as const)('%s: they are asked, then it goes on by itself, and they may come back', (_, n) => {
    const m = n ? begins(n, 0, { round: 3, load: [[B, L, B, L]], things: [[['saw'], [], []]] }) : whole({ round: 3, load: [[B, L, B, L]], things: [[['saw'], []]] });
    on(m, turnOf(0));
    does(m, 0, `item:${see(m).seats[0]!.items[0]!.id}`);
    does(m, 0, 'use');
    run(m, 1);
    for (let i = 0; i < 6; i++) { m.input(0, { kind: 'reach', along: i % 2 ? 1 : -1 }); run(m, 0.3); }
    const { k } = see(m).move!;
    expect(k).toBeGreaterThan(0);
    run(m, TIMES.ask + 0.5);
    expect(see(m).say.key).toBe(n ? 'f_still' : 'still');
    expect(see(m).move!.k, 'nothing happens yet').toBe(k);
    until(m, (v) => v.move === null, TIMES.alone + 20);
    expect(see(m).sawn || see(m).phase.name !== 'turn').toBe(true);
    until(m, (v) => v.aim !== null, 30);
  });
  it('slow work is work: nobody is asked', () => {
    const m = begins(3, 0, { round: 3, load: [[B, L, B, L]], things: [[['saw'], [], []]] });
    on(m);
    does(m, 0, `item:${see(m).seats[0]!.items[0]!.id}`);
    does(m, 0, 'use');
    run(m, 1);
    for (let i = 0; i < 3 && see(m).move; i++) {
      for (const along of [1, -1]) { m.input(0, { kind: 'reach', along }); run(m, 0.3); }
      run(m, 20);
      expect(see(m).say.key).not.toBe('f_still');
    }
  });
  it('and once they were asked, going on is an answer', () => {
    const m = begins(3, 0, { round: 3, load: [[B, L, B, L]], things: [[['saw'], [], []]] });
    on(m);
    does(m, 0, `item:${see(m).seats[0]!.items[0]!.id}`);
    does(m, 0, 'use');
    run(m, TIMES.ask + 3);
    expect(see(m).say.key).toBe('f_still');
    for (const along of [1, -1, 1, -1]) { m.input(0, { kind: 'reach', along }); run(m, 0.3); }
    expect(see(m).say.key).toBe('f_turn');
  });
  it('but in the Challenge the table waits', () => {
    const m = night({ lamps: 4, load: [[L, B, L]], things: [[['saw'], []]] });
    until(m, turnOf(0));
    choose(m, `item:${see(m).seats[0]!.items[0]!.id}`);
    choose(m, 'use');
    run(m, 100);
    expect(see(m).move).toMatchObject({ job: 'saw', k: 0 });
  });
});

describe('what the things say', () => {
  const shown = [...ITEMS, 'bell'].flatMap((k) => [`${k}_`, `do_${k}`, `do_${k}_touch`] as Key[]).concat(['no_tied', 'no_freed', 'no_steal', 'no_chili', 'no_trap', 'no_doll', 'bought1', 'bought2', 'bought3', 'no_room', 'keranjang_', 'korek_'] as Key[]).filter((k) => k in WORDS);
  it('is true for one across the table and for three around it: nobody is "he", or "the other one"', () => {
    expect(shown.length).toBeGreaterThan(40);
    for (const k of shown) {
      expect(WORDS[k][0], k).not.toMatch(/\b(he|him|his|she|her)\b|other one/i);
      expect(WORDS[k][1], k).not.toMatch(/\bdia\b/i);
    }
  });
  it('gives no number of things that fit where it is another one for four', () => {
    for (const s of WORDS.no_room) expect(s).not.toMatch(/\d/);
  });
  it('counts the lamps that matches light with a lighter', () => {
    for (const [korek, key1, key2] of [[true, 'f_lit2', 'lit2'], [false, 'f_lit', 'lit']] as const) {
      const m = begins(3, 0, { special: true, round: 3, load: [[B, L, B]], seats: [{ lamps: 1, lighter: korek }, {}, {}], things: [[['matches'], [], []]] });
      on(m);
      uses(m, 0, 'matches');
      expect(see(m).say).toMatchObject({ key: key1 });
      expect(see(m).seats[0]!.lamps).toBe(korek ? 3 : 2);
      expect(PHONE_KEYS).toContain(key1);
      expect(key2 in WORDS).toBe(true);
    }
  });
});

it('"the others are cuffed" is said only when there are others: not when a doll has tied whoever cuffed', () => {
  const m = begins(2, 0, { round: 3, load: [[B, B, L, B, B]], seats: [{}, { doll: true }], things: [[['cuffs'], []]] });
  on(m);
  uses(m, 0, 'cuffs');
  expect(see(m).seats.map((s) => s.tied)).toEqual(['tied', 'tied']);
  run(m, 3); // the doll is done
  does(m, 0, 'at:1');
  m.step(1 / 120);
  const said = new Set<string>();
  until(m, (v) => { said.add(v.say.key); return free(v) && v.phase.t > 0.2; }, 60, hands(m));
  expect([see(m).up, [...said].includes('f_skip'), [...said].includes('f_skipAll')]).toEqual([0, true, false]);
  const n = night({ lamps: 4, load: [[B, B, L, B]], things: [[['cuffs'], []]] });
  until(n, turnOf(0));
  (n as unknown as { table: { seats: { doll: boolean }[] } }).table.seats[1]!.doll = true;
  choose(n, `item:${see(n).seats[0]!.items[0]!.id}`);
  choose(n, 'use');
  until(n, (v) => turnOf(0)(v) && v.seats[1]!.tied !== null && !v.move, 30, hands(n));
  run(n, 3);
  expect(see(n).seats.map((s) => s.tied)).toEqual(['tied', 'tied']);
  choose(n, 'at:2');
  n.step(1 / 60);
  until(n, (v) => { expect(v.say.key).not.toBe('f_skipAll'); return turnOf(0)(v) && v.phase.t > 0.2; }, 60, hands(n));
});

it('before a round between three the fourth has no stall, and nobody waits for them', () => {
  // Two rounds are over, won by the first two; the third one wins the third.
  const m = table(4, { special: true, round: 3, lamps: 1, load: [[L, L, L, L, L]], things: [[[], [], [], []]] });
  on(m);
  while (!see(m).market) {
    const v = see(m);
    does(m, v.up, `at:${v.up === 2 ? v.seats.find((s) => s.slot !== 2 && s.lamps > 0)!.slot : v.up}`);
    m.step(1 / 120);
    on(m, (x) => free(x) || x.market !== null);
  }
  expect(see(m).friends!.wins).toEqual([1, 1, 1, 0]);
  run(m, 1);
  expect(see(m).market).toMatchObject({ there: [0, 1, 2] });
  expect(phoneOf(m, 3)).toMatchObject({ do: 'watch', say: { key: 'youWatch' } });
  expect(phoneOf(m, 3)).not.toHaveProperty('stall');
  expect(phoneOf(m, 3)).not.toHaveProperty('out');
  does(m, 3, 'leave');
  for (const s of [0, 1, 2]) does(m, s, 'leave');
  run(m, 0.1);
  expect(see(m).market).toBeNull();
});

it.each(['cuffs', 'chili'] as const)('a doll goes on waiting when whoever used %s has that already', (kind) => {
  const m = begins(4, 0, { round: 3, load: [[B, L, B, L, B]], seats: [{}, {}, { doll: true }, {}], things: [[[kind], [], [], []]] });
  on(m);
  // By somebody's doll or hand, in this load.
  Object.assign((m as unknown as { table: { seats: object[] } }).table.seats[0]!, kind === 'cuffs' ? { tied: 'tied' } : { blind: true });
  const all = uses(m, 0, kind, 'at:1');
  expect(fx(all, 'doll')).toEqual([]);
  expect(see(m).seats[2]!.doll).toBe(true);
  // Else it does it.
  const n = begins(4, 0, { round: 3, load: [[B, L, B, L, B]], seats: [{}, {}, { doll: true }, {}], things: [[[kind], [], [], []]] });
  on(n);
  uses(n, 0, kind, 'at:1');
  expect(see(n).seats[2]!.doll).toBe(false);
  expect(see(n).seats[0]).toMatchObject(kind === 'cuffs' ? { tied: 'tied' } : { blind: true });
});

describe('what stays a secret', () => {
  it('whether a spare shell is live never goes to another screen, also not while it is chosen at the keyboard', () => {
    const m = begins(3, 0, { round: 3, load: [[B, L]], things: [[['spare'], [], []]], keys: [0] });
    on(m);
    does(m, 0, `item:${see(m).seats[0]!.items[0]!.id}`);
    does(m, 0, 'use');
    key(m, 'right');
    expect(['live', 'blank']).toContain(see(m).focus);
    expect((m.view.elsewhere as ShellView).focus).toBeNull();
  });
  it('nor which trap was put back', () => {
    const m = begins(3, 0, { round: 3, load: [[B, L]], things: [[['cracker'], [], []]] });
    on(m);
    does(m, 0, `item:${see(m).seats[0]!.items[0]!.id}`);
    does(m, 0, 'use');
    run(m, 1);
    does(m, 0, 'back');
    const told = m.step(1 / 60);
    expect(fx(told, 'back')).toEqual([{ by: 0, kind: 'mirror' }]);
  });
});
