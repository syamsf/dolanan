import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../../src/core/game.ts';
import type { ShellMatch, ShellView } from '../../../src/games/shell/match.ts';
import { TIMES } from '../../../src/games/shell/match.ts';
import { byItself } from '../../../src/games/shell/moves.ts';
import { ITEMS, type ItemKind, type Look } from '../../../src/games/shell/rules.ts';
import { PRICE } from '../../../src/games/shell/stall.ts';
import { PHONE_KEYS, WORDS, type Key } from '../../../src/games/shell/words.ts';
import { all, does, phoneOf, played, table, type Setup } from './pair.ts';
import { fx, see, until } from './play.ts';

const [L, B]: Look[] = ['live', 'blank'];
const free = (v: ShellView): boolean => v.phase.name === 'turn' && !v.move && !v.taking && !v.asking;
const moves = (m: ShellMatch) => (): void => { const { move } = see(m); if (move) m.input(move.by, { kind: 'reach', along: byItself(move.part, move.age) }); };
const on = (m: ShellMatch, is: (v: ShellView) => boolean = free, sec = 90): GameEvent[] => until(m, is, sec, moves(m));
const stall = (v: ShellView): boolean => v.market !== null;
const sell = (n: 2 | 3 | 4, o: Setup = {}): ShellMatch => table(n, { seed: 3, special: true, ...o });
/** To the stall after round 1: whoever begins shoots everyone else, with live shells only. */
function open(n: 2 | 3 | 4, o: Setup = {}): { m: ShellMatch; first: number } {
  const m = sell(n, { lamps: 1, load: [[L, L, L, L, L, L]], things: [Array.from({ length: n }, () => [])], ...o });
  on(m);
  const first = see(m).up;
  for (let i = 0; i < 8 && !stall(see(m)); i++) {
    const v = see(m);
    const alive = v.seats.filter((s) => s.lamps > 0).map((s) => s.slot);
    does(m, v.up, `at:${v.up === first ? alive.find((s) => s !== first) : v.up}`); // the others have no luck
    m.step(1 / 120);
    on(m, (x) => free(x) || stall(x));
  }
  m.step(1 / 120);
  until(m, (v) => v.phase.t > 0.7, 5);
  return { m, first };
}
const good = (m: ShellMatch, slot: number, kind = 'item') => phoneOf(m, slot).stall!.goods.find((g) => g.kind === kind && !g.sold)!;
const buys = (m: ShellMatch, slot: number, kind = 'item'): string => { const g = good(m, slot, kind); does(m, slot, `good:${g.id}`); does(m, slot, 'buy'); return g.what; };
const pot = (m: ShellMatch, slot: number): number => phoneOf(m, slot).pot!;

describe('a match with the stall', () => {
  it('has all kinds of things, no dark, and lamps and things as they were laid down', () => {
    for (const [round, lamps, given] of [[1, 2, 2], [2, 4, 3], [3, 4, 4]] as const) for (const n of [2, 3] as const) {
      const kinds = new Set<ItemKind>();
      for (let seed = 1; seed < 40; seed++) {
        const m = sell(n, { seed, round });
        until(m, (v) => v.phase.name === 'drop');
        expect(see(m).seats.map((s) => [s.lamps, s.items.length])).toEqual(see(m).seats.map(() => [lamps, given]));
        for (const s of see(m).seats) for (const x of s.items) kinds.add(x.kind);
      }
      expect([...kinds].sort()).toEqual([...ITEMS, ...(n > 2 ? ['bell'] : [])].sort());
    }
    const m = sell(3, { round: 3, lamps: 1, load: [[L, L, L]], things: [[[], [], []]] });
    on(m);
    const { up } = see(m);
    does(m, up, `at:${(up + 1) % 3}`);
    m.step(1 / 120);
    on(m);
    expect(see(m)).toMatchObject({ round: 3, friends: { out: [(up + 1) % 3] } });
    expect(see(m).seats.some((s) => s.dark), 'one hit is enough in round three too').toBe(false);
  });
  it('without it nothing of it is there', () => {
    const m = table(3, { seed: 3 });
    on(m);
    expect([see(m).market, phoneOf(m, 0).pot]).toEqual([null, undefined]);
  });
  it('pays for daring shots as the Challenge does, without charms, and only the phone of whoever shot says so', () => {
    const m = sell(3, { round: 2, lamps: 4, load: [[B, L, B, L, B, L]], things: [[[], [], []]] });
    on(m);
    const { up } = see(m);
    does(m, up, `at:${up}`); // blank, 3 of 6: twice 50
    m.step(1 / 120);
    const heard = on(m);
    expect([pot(m, up), pot(m, (up + 1) % 3)]).toEqual([100, 0]);
    expect(heard.flatMap((e) => (e.type === 'act' ? [e.act.points] : []))).toEqual([100]);
    does(m, up, `at:${(up + 1) % 3}`); // live, 3 of 5: twice 50 too
    m.step(1 / 120);
    on(m);
    expect(pot(m, up)).toBe(200);
    const { up: next } = see(m);
    does(m, next, `at:${(next + 1) % 3}`); // a blank: nothing
    m.step(1 / 120);
    on(m);
    expect(pot(m, next)).toBe(0);
    expect(JSON.stringify([m.view.scene, phoneOf(m, next)])).not.toMatch(/"pot":200|"points":200/);
    expect(see(m)).toMatchObject({ points: 0, count: null, charms: [] });
  });
});

describe('between the rounds', () => {
  it('everyone chooses at the same time from things of their own: 200 for the round won, 150 for one lost', () => {
    const { m, first } = open(3);
    expect(see(m)).toMatchObject({ phase: { name: 'stall', sec: TIMES.market }, stall: null, market: { ready: [], for: null }, say: { key: 'stallAll' } });
    for (const s of [0, 1, 2]) {
      const p = phoneOf(m, s);
      expect(p).toMatchObject({ do: 'stall', stall: { points: pot(m, s), fresh: 50, left: 45 } });
      expect(p).not.toHaveProperty('out');
      expect(p.stall!.goods.map((g) => [g.kind, g.price])).toEqual([...Array.from({ length: 4 }, () => ['item', 100]), ['charm', PRICE.keranjang], ['charm', PRICE.korek]].sort((a, b) => Number(a[0] === 'charm') - Number(b[0] === 'charm')));
      expect(new Set(p.stall!.goods.map((g) => g.what)).size, 'each another').toBe(6);
    }
    const others = [0, 1, 2].filter((s) => s !== first);
    expect(others.map((s) => pot(m, s))).toEqual([150, 150]);
    expect(pot(m, first)).toBeGreaterThanOrEqual(250); // a sure shot at least, and the round
    expect(phoneOf(m, 0).stall!.goods.map((g) => g.what)).not.toEqual(phoneOf(m, 1).stall!.goods.map((g) => g.what));
  });
  it('what is bought lies there in the next round, and is told by name', () => {
    const { m } = open(3);
    const [a, b] = [buys(m, 0), buys(m, 1)];
    expect([pot(m, 0) % 50, phoneOf(m, 0).stall!.goods.filter((g) => g.sold)]).toMatchObject([0, [{ what: a }]]);
    const heard: string[] = [];
    for (const s of [0, 1, 2]) does(m, s, 'leave');
    until(m, (v) => v.phase.name === 'drop', 30, () => { const { say } = see(m); if (say.key === 'f_bought') heard.push(`${say.parts!.name} ${say.parts!.n}`); });
    expect([...new Set(heard)]).toEqual(['Ann 1', 'Budi 1']);
    expect(see(m).round).toBe(2);
    expect(see(m).seats.map((s) => s.items.length)).toEqual([1, 1, 0]);
    expect([see(m).seats[0]!.items[0]!.kind, see(m).seats[1]!.items[0]!.kind]).toEqual([a, b]);
  });
  it('what was not used stays', () => {
    const { m } = open(3, { things: [[['saw'], ['tea'], ['coin']]] });
    for (const s of [0, 1, 2]) does(m, s, 'leave');
    until(m, (v) => v.phase.name === 'round');
    expect(see(m).seats.map((s) => s.items.map((x) => x.kind))).toEqual([['saw'], ['tea'], ['coin']]);
  });
  it('a basket brings one thing more at each load, and the lighter lights two lamps', () => {
    const m = open(3, { things: [[[], [], []]] }).m;
    rich(m, 0, 1000);
    does(m, 0, `good:${phoneOf(m, 0).stall!.goods.find((g) => g.what === 'keranjang')!.id}`);
    does(m, 0, 'buy');
    does(m, 0, `good:${phoneOf(m, 0).stall!.goods.find((g) => g.what === 'korek')!.id}`);
    does(m, 0, 'buy');
    expect(phoneOf(m, 0).stall!.own.map((c) => c.what)).toEqual(['keranjang', 'korek']);
    expect(pot(m, 0)).toBe(1000 - 550);
    for (const s of [0, 1, 2]) does(m, s, 'leave');
    until(m, (v) => v.phase.name === 'drop', 30);
    expect((m as unknown as { table: { seats: { lighter: boolean }[] } }).table.seats.map((s) => s.lighter)).toEqual([true, false, false]);
  });
  it('nobody pays for what does not fit, or has not the points, or taps twice', () => {
    const { m } = open(3, { things: [[Array.from({ length: 11 }, () => 'tea' as const), [], []]] });
    rich(m, 0, 1000);
    buys(m, 0);
    expect(pot(m, 0)).toBe(900);
    does(m, 0, `good:${good(m, 0).id}`);
    does(m, 0, 'buy');
    expect([pot(m, 0), phoneOf(m, 0).say!.key], 'twelve is full').toEqual([900, 'no_room']);
    rich(m, 1, 120);
    const g = good(m, 1);
    does(m, 1, `good:${g.id}`);
    does(m, 1, 'buy');
    does(m, 1, 'buy');
    expect(pot(m, 1)).toBe(20);
    does(m, 1, `good:${good(m, 1).id}`);
    does(m, 1, 'buy');
    expect([pot(m, 1), phoneOf(m, 1).say]).toEqual([20, { key: 'no_points', parts: { n: 80 } }]);
    does(m, 1, 'fresh');
    expect(pot(m, 1)).toBe(20);
  });
  it('it goes on when all are ready; somebody may think again', () => {
    const { m } = open(3);
    does(m, 0, 'leave');
    expect([see(m).market!.ready, phoneOf(m, 0).stall!.ready]).toEqual([[0], true]);
    does(m, 0, 'leave');
    expect(see(m).market!.ready).toEqual([]);
    does(m, 0, 'leave');
    does(m, 1, 'leave');
    until(m, () => true);
    for (let i = 0; i < 120; i++) m.step(1 / 120);
    expect(see(m).phase.name).toBe('stall');
    does(m, 2, 'leave');
    m.step(1 / 120);
    expect(see(m).phase.name).toBe('round');
  });
  it('or after 45 s, whatever anyone is at', () => {
    const { m } = open(3);
    does(m, 0, `good:${good(m, 0).id}`);
    const heard = until(m, (v) => v.phase.name === 'round', 50);
    expect(heard.length).toBeGreaterThan(0);
    does(m, 0, 'buy');
    expect(see(m)).toMatchObject({ phase: { name: 'round' }, market: null });
    expect(phoneOf(m, 0)).not.toHaveProperty('stall');
  });
  it('nobody waits for a phone that is gone; when all are gone it waits', () => {
    const { m } = open(3);
    m.setController(2, 'ai');
    does(m, 0, 'leave');
    does(m, 1, 'leave');
    m.step(1 / 120);
    expect(see(m).phase.name).toBe('round');
    const other = open(3).m;
    buys(other, 1);
    const { left } = see(other).market!;
    for (const s of [0, 1, 2]) other.setController(s, 'ai');
    for (let i = 0; i < 200; i++) other.step(1 / 2);
    expect([see(other).phase.name, see(other).market!.left]).toEqual(['stall', left]);
    other.setController(1, 'human');
    expect(phoneOf(other, 1).stall!.goods.filter((g) => g.sold)).toHaveLength(1);
    does(other, 1, 'leave');
    other.step(1 / 120);
    expect(see(other).phase.name).toBe('round');
  });
  it('stands still with the match, for as long as the line is lost', () => {
    const { m } = open(3);
    const { left } = see(m).market!;
    m.setPaused(true);
    for (let i = 0; i < 60; i++) m.step(1);
    expect([see(m).phase.name, see(m).market!.left]).toEqual(['stall', left]);
    m.setPaused(false);
    does(m, 0, 'leave');
    expect(see(m).phase.name).toBe('stall');
  });
  it('somebody at the keyboard chooses at the first screen, one after the other, and no other screen shows it', () => {
    const { m, first } = open(3, { keys: [0, 2] });
    expect(first).toBeGreaterThanOrEqual(0);
    expect(see(m)).toMatchObject({ market: { for: 0 }, points: pot(m, 0), stall: { goods: expect.any(Array) as never } });
    const away = m.view.elsewhere as ShellView;
    expect([away.stall, away.points, away.focus, away.market!.for, away.charms]).toEqual([null, 0, null, null, []]);
    m.input(0, { kind: 'key', key: 'right', down: true });
    expect(see(m).focus).toBe(`good:${see(m).stall!.goods[0]!.id}`);
    m.input(2, { kind: 'key', key: 'right', down: true });
    expect(see(m).focus, 'it is not their turn yet').toBe(`good:${see(m).stall!.goods[0]!.id}`);
    m.input(0, { kind: 'key', key: 'act', down: true });
    expect(see(m).stall!.goods[0]!.sold).toBe(true);
    m.input(0, { kind: 'key', key: 'tab', down: true });
    for (let i = 0; i < 12 && see(m).focus !== 'leave'; i++) m.input(0, { kind: 'key', key: 'right', down: true });
    m.input(0, { kind: 'key', key: 'act', down: true });
    expect(see(m).market).toMatchObject({ ready: [0], for: 2 });
    expect(see(m).points).toBe(pot(m, 2));
  });
  it('the other phones, the events and other screens tell nothing of what anyone does there', () => {
    const say = (busy: boolean): string => {
      const { m } = open(4);
      const out: unknown[] = [];
      for (let i = 0; i < 120 * 6; i++) {
        if (busy && i === 60) does(m, 0, `good:${good(m, 0).id}`);
        if (busy && i === 120) does(m, 0, 'buy');
        if (busy && i === 240) does(m, 0, 'fresh');
        const events = m.step(1 / 120).filter((e) => e.type !== 'act' && e.type !== 'run' && !(e.type === 'buzz' && e.slot === 0));
        out.push(events, m.view.scene, [1, 2, 3].map((s) => phoneOf(m, s)));
      }
      return JSON.stringify(out);
    };
    expect(say(true) === say(false)).toBe(true);
  });
  it('how each purse stands is told for the record after each round, and at the end', () => {
    const { m, first } = open(3);
    const bought = buys(m, first);
    for (const s of [0, 1, 2]) does(m, s, 'leave');
    const step = all(m, 5, 60);
    const heard = played(m, step, 60, 7200);
    const last = new Map(heard.flatMap((e) => (e.type === 'run' ? [[e.run.slot, e.run] as const] : [])));
    expect([...last.keys()].sort()).toEqual([0, 1, 2]);
    expect(last.get(first)).toMatchObject({ nights: null, kept: null, masks: null });
    expect(last.get(first)!.bought[0]).toBe(bought);
    for (const r of last.values()) expect(r.points).toBeGreaterThanOrEqual(0);
  });
  it.each([2, 3, 4] as const)('matches of %i to their end: points and things add up, every sentence is known', (n) => {
    for (let seed = 1; seed <= 6; seed++) {
      const m = sell(n, { seed });
      const step = all(m, seed, 60);
      let [i, visits] = [0, 0];
      const heard = played(m, () => {
        step();
        if (i++ % 25) return;
        const { phones, scene } = m.view;
        const v = scene as ShellView;
        if (v.market) visits++;
        for (const s of v.seats) expect(s.items.length).toBeLessThanOrEqual(n > 2 ? 12 : 20);
        for (const p of phones!.values()) { expect(p.pot).toBeGreaterThanOrEqual(0); expect(PHONE_KEYS, p.say!.key).toContain(p.say!.key); }
        for (const lang of [0, 1] as const) if (v.say.key !== 'shake') expect(WORDS[v.say.key as Key][lang], v.say.key).not.toMatch(/dalang|\bhe\b|\bhis\b|\bhim\b/i);
      }, 60, 7200);
      const rounds = fx(heard, 'won').length;
      expect(visits).toBeGreaterThan(0);
      expect(see(m).friends!.wins.reduce((a, b) => a + b)).toBe(rounds);
    }
  }, 90_000);
  it('is the same at any frame rate', () => {
    const end = (fps: number): string => {
      const { m } = open(3);
      const log: string[] = [];
      for (let i = 0; i < 20 * fps; i++) {
        if (i === fps) buys(m, 0);
        if (i === 2 * fps) for (const s of [0, 1, 2]) does(m, s, 'leave');
        for (const e of m.step(1 / fps)) if (e.type === 'fx' && e.name !== 'heart') log.push(e.name);
      }
      return JSON.stringify([log, see(m).seats.map((s) => s.items.map((x) => x.kind)), see(m).phase.name]);
    };
    expect(end(30)).toBe(end(120));
    expect(end(144)).toBe(end(120));
  });
});
/** Points from nowhere, for the test. */
function rich(m: ShellMatch, slot: number, n: number): void { (m as unknown as { friends: { purses: { pot: number }[] } }).friends.purses[slot]!.pot = n; }
