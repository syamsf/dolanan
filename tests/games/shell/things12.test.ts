import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../../src/core/game.ts';
import { pack } from '../../../src/core/online/wire.ts';
import { TIMES, type ShellMatch, type ShellView } from '../../../src/games/shell/match.ts';
import { byItself } from '../../../src/games/shell/moves.ts';
import { ITEMS, type ItemKind, type ShellKind } from '../../../src/games/shell/rules.ts';
import { tell } from '../../../src/core/lang.ts';
import { WORDS } from '../../../src/games/shell/words.ts';
import { choose, fx, key, night, phase, phone, run, see, until } from './play.ts';

const L: ShellKind = 'live';
const B: ShellKind = 'blank';
type Setup = Parameters<typeof night>[0] & object;
/** It is the player's first turn, or that of Dalang. */
const free = (slot: 0 | 2 = 0) => (v: ShellView): boolean => v.phase.name === 'turn' && v.up === slot && !v.move && !v.taking && !v.asking;
function mine(own: ItemKind[], his: ItemKind[] = [], load: ShellKind[] = [L, B, L, B, B], o: Setup = {}): ShellMatch {
  const m = night({ lamps: 4, load: [load, [B, L]], things: [[own, his]], ...o });
  until(m, (v) => free()(v) || v.phase.name === 'aim');
  return m;
}
const has = (m: ShellMatch, slot: 0 | 2 = 0): ItemKind[] => see(m).seats[slot / 2]!.items.map((x) => x.kind);
const idOf = (m: ShellMatch, kind: ItemKind): number => see(m).seats[0]!.items.find((x) => x.kind === kind)!.id;
const pick = (m: ShellMatch, kind: ItemKind): void => { choose(m, `item:${idOf(m, kind)}`); choose(m, 'use'); };
/** The hand does what is asked of it, by phone or by keys. */
function hand(by: 'phone' | 'keys' = 'phone'): (m: ShellMatch) => void {
  let [part, t, i]: [string | null, number, number] = [null, 0, 0];
  return (m) => {
    const { move } = see(m);
    if (move?.by !== 0) return;
    if (by === 'keys') return key(m, 'act', i++ % 36 < 8);
    if (part !== move.part) [part, t] = [move.part, 0];
    m.input(0, { kind: 'reach', along: byItself(move.part, Math.max(0, move.age - 0.7 < 0 ? 0 : (t += 1 / 120))) });
  };
}
const ANSWERS: Partial<Record<ItemKind, string>> = { spare: 'live', chalk: 'blank' };
/** Uses it and goes on until the turn goes on, something else begins, or it is over. */
function uses(m: ShellMatch, kind: ItemKind, by: 'phone' | 'keys' = 'phone', answer = ANSWERS[kind]): GameEvent[] {
  pick(m, kind);
  if (see(m).asking) choose(m, answer ?? `gives:${see(m).seats[0]!.items.find((x) => x.kind !== kind)!.id}`);
  const h = hand(by);
  let acted = false;
  return until(m, (v) => acted && (free()(v) && m.view.phones!.get(0)!.do === 'choose' || !['turn', 'chalk', 'count'].includes(v.phase.name)), 40, () => { h(m); acted ||= see(m).move !== null; });
}
const NAMES = (all: readonly GameEvent[]): string[] => all.flatMap((e) => (e.type === 'fx' ? [e.name] : []));

it('chili in the eyes: a magnifier and a card show nothing, and nobody claims that they do', () => {
  for (const kind of ['magnifier', 'card'] as const) {
    const m = mine([kind], [], [L, B, L, B]);
    (m as unknown as { table: { seats: { blind: boolean }[] } }).table.seats[0]!.blind = true;
    uses(m, kind);
    expect(see(m).say.key).toBe('chiliYou');
  }
});
it('the paper says what it copies only once the hand has it: until then a trap of his may go off under it', () => {
  const m = mine(['carbon', 'coin'], [], [L, B, L, B]);
  uses(m, 'coin');
  pick(m, 'carbon');
  let [early, late] = [0, 0];
  until(m, (v) => (v.move?.age ?? 0) > 0.8, 5, () => {
    const { move } = see(m);
    if (move) expect(move.as).toBe(move.age < 0.54 ? null : 'coin');
    if (move && move.age < 0.54) early++;
    else if (move) late++;
  });
  expect(early).toBeGreaterThan(20);
  expect(late).toBeGreaterThan(20);
});

describe('each of the twelve', () => {
  const does: Record<Exclude<ItemKind, 'magnifier' | 'tea' | 'matches' | 'saw' | 'cuffs' | 'coin' | 'card' | 'glove' | 'remedy' | 'carbon' | 'bell'>, (m: ShellMatch, all: GameEvent[]) => void> = {
    mirror: (m) => expect(see(m)).toMatchObject({ seats: [{ cloth: true }, { cloth: false }], mine: { trap: 'mirror' }, say: { key: 'trapSet' } }),
    cracker: (m) => { expect(see(m).mine).toEqual({ trap: 'cracker' }); expect(phone(m).lies).toEqual({ trap: 'cracker' }); },
    driver: (m) => { expect(see(m).inGun).toBe(5); choose(m, 'at:2'); until(m, phase('shot')); expect(see(m).call).toEqual({ key: 'blank' }); },
    shaker: (m, all) => { expect(fx(all, 'in').map((e) => e.n)).toEqual([1, 2, 3, 4, 5]); expect(see(m)).toMatchObject({ inGun: 5, known: [] }); },
    spare: (m, all) => { expect(see(m)).toMatchObject({ inGun: 6, more: ['live'], told: { live: 2, blank: 3 } }); expect(fx(all, 'in').map((e) => e.n)).toEqual([6]); },
    oil: (m, all) => {
      expect(see(m).known).toEqual([L, B, L, B, B].map((kind, i) => ({ place: i + 1, kind })));
      expect(phone(m).known).toEqual(see(m).known);
      expect([see(m).seats[0]!.lamps, fx(all, 'lamp')]).toEqual([3, [{ slot: 0, lamps: 3 }]]);
    },
    dice: (_, all) => { const [u] = fx(all, 'use') as { n: number }[]; expect(u!.n).toBeGreaterThanOrEqual(1); expect(u!.n).toBeLessThanOrEqual(6); },
    bag: (m, all) => { expect(has(m)).toHaveLength(2); expect(has(m)).not.toContain('bag'); expect(fx(all, 'deal')).toEqual([{ n: 2 }]); },
    chili: (m) => expect(see(m).seats.map((s) => s.blind)).toEqual([false, true]),
    doll: (m) => { expect(see(m).seats[0]!.doll).toBe(true); expect(phone(m).lies).toEqual({ doll: true }); },
    chalk: (m) => expect(see(m).chalk).toEqual({ by: 0, kind: 'blank' }),
  };
  const all = (Object.keys(does) as (keyof typeof does)[]).flatMap((k) => (['phone', 'keys'] as const).map((by) => [k, by] as const));
  it.each(all)('%s does it once, by %s, and the turn goes on', (kind, by) => {
    const m = mine([kind, 'tea']);
    const told = uses(m, kind, by);
    expect(fx(told, 'use')).toMatchObject([{ by: 0, kind }]);
    expect(see(m)).toMatchObject({ up: 0, move: null, phase: { name: 'turn' } });
    if (kind !== 'bag') expect(has(m)).toEqual(['tea']);
    does[kind](m, told);
  });
  it.each(['mirror', 'driver', 'shaker', 'spare', 'oil', 'dice', 'bag', 'carbon', 'chili', 'doll', 'chalk'] as const)('%s goes back halfway, and nothing has happened', (kind) => {
    const m = mine(['matches', kind, 'tea'], [], undefined, { lamps: 4 });
    if (kind === 'carbon') uses(m, 'matches');
    const before = pack([has(m), see(m).inGun, see(m).chalk, see(m).seats.map((s) => [s.lamps, s.cloth, s.doll])]);
    pick(m, kind);
    if (see(m).asking) choose(m, ANSWERS[kind] ?? `gives:${idOf(m, 'tea')}`);
    const h = hand();
    until(m, (v) => (v.move?.k ?? 0) > 0.15 || (v.move?.age ?? 0) > 1.2, 20, () => h(m));
    choose(m, 'back');
    expect(see(m).move).toBeNull();
    expect(pack([has(m), see(m).inGun, see(m).chalk, see(m).seats.map((s) => [s.lamps, s.cloth, s.doll])])).toBe(before);
    expect(phone(m).do).toBe('choose');
  });
});

describe('a question', () => {
  it('live or blank: by phone, by key, and back', () => {
    const m = mine(['chalk', 'tea']);
    pick(m, 'chalk');
    expect(see(m)).toMatchObject({ asking: { by: 0, what: 'kind', kind: 'chalk' }, say: { key: 'which' } });
    expect(phone(m)).toMatchObject({ do: 'kind', about: 'chalk', say: { key: 'which' } });
    for (const no of ['use', 'at:2', 'gives:1', 'item:3', '']) choose(m, no);
    expect(see(m).asking).not.toBeNull();
    choose(m, 'back');
    expect([see(m).asking, phone(m).do, has(m)]).toEqual([null, 'choose', ['chalk', 'tea']]);
    pick(m, 'chalk');
    key(m, 'right');
    key(m, 'right');
    expect(see(m).focus).toBe('blank');
    key(m, 'act');
    expect(see(m).move).toMatchObject({ job: 'chalk', says: 'blank' });
  });
  it('which of their own goes: all but the bag', () => {
    const m = mine(['bag', 'tea', 'saw']);
    pick(m, 'bag');
    expect(phone(m).others!.map((x) => x.kind)).toEqual(['tea', 'saw']);
    choose(m, `gives:${idOf(m, 'bag')}`);
    expect(see(m).asking).not.toBeNull();
    key(m, 'left');
    key(m, 'act');
    const h = hand();
    until(m, (v) => free()(v) && !has(m).includes('bag'), 20, () => h(m));
    expect(has(m)[0]).toBe('tea');
    expect(has(m)).toHaveLength(3);
  });
  it('is asked for what a glove takes, and for what carbon copies', () => {
    const m = mine(['glove', 'carbon', 'tea'], ['chalk']);
    pick(m, 'glove');
    choose(m, `take:${see(m).seats[1]!.items[0]!.id}`);
    expect(see(m)).toMatchObject({ taking: null, asking: { kind: 'chalk' } });
    choose(m, 'live');
    const h = hand();
    until(m, (v) => v.chalk !== null && free()(v), 30, () => h(m));
    expect(see(m).chalk).toEqual({ by: 0, kind: L });
    // The last thing used was the glove: the carbon would steal once more, but there is nothing.
    choose(m, `item:${idOf(m, 'carbon')}`);
    expect(see(m).no).toBe('no_steal');
  });
  it('waits while the phone is away or the game is paused', () => {
    const m = mine(['spare', 'tea']);
    pick(m, 'spare');
    m.setPaused(true);
    choose(m, 'live');
    m.setPaused(false);
    m.setController(0, 'ai');
    run(m, 30);
    m.setController(0, 'human');
    expect(phone(m)).toMatchObject({ do: 'kind', about: 'spare' });
    choose(m, 'live');
    expect(see(m).move).toMatchObject({ job: 'spare', says: L });
  });
  it('in Haste the clock goes on, and at nothing the thing is back and the gun goes off', () => {
    const m = mine(['spare', 'tea'], [], [B, L, B], { run: { round: 3, masks: ['haste'] } });
    pick(m, 'spare');
    run(m, 19);
    expect(see(m).asking).not.toBeNull();
    run(m, 1.2);
    expect(see(m)).toMatchObject({ asking: null, phase: { name: 'aim' }, aim: { by: 0, at: 0 }, say: { key: 'timeUp' } });
    expect(has(m)).toEqual(['spare', 'tea']);
  });
});

describe('on each other', () => {
  const hisTurn = (m: ShellMatch): void => { choose(m, 'at:2'); until(m, (v) => v.up === 2 && v.phase.name === 'turn', 30); };
  it('his firecracker under what the player picks up', () => {
    const m = mine(['tea', 'saw', 'tea'], ['cracker'], [B, B, L, B, L, B]);
    hisTurn(m);
    until(m, (v) => v.seats[1]!.cloth, 30);
    until(m, free(), 60);
    pick(m, 'saw');
    const h = hand();
    const all = until(m, (v) => v.phase.name === 'turn' && phone(m).do === 'choose' && !v.seats[1]!.cloth, 20, () => h(m));
    expect(fx(all, 'burst')).toMatchObject([{ by: 0, kind: 'saw', slot: 2 }]);
    expect(fx(all, 'use')).toEqual([]);
    expect(see(m)).toMatchObject({ sawn: false, up: 0 });
    expect(has(m)).not.toContain('saw');
  });
  it('Kerupuk pays for what was used this turn, not for what was burnt', () => {
    const steps = (trap: 'cracker' | null, first: ItemKind): object[] => {
      const m = mine([first, 'coin'], [], [B, L, B, L], { run: { charms: [{ id: 'kerupuk', grown: 0 }] }, seats: [{}, { trap }] });
      pick(m, first);
      const h = hand();
      until(m, (v) => v.phase.name === 'turn' && phone(m).do === 'choose' && !v.move, 20, () => h(m));
      uses(m, 'coin'); // the blank is live now
      choose(m, 'at:2');
      until(m, phase('count'), 20);
      return see(m).count!.steps;
    };
    expect(steps('cracker', 'saw')).toEqual([{ charm: 'kerupuk', add: 25 }]);
    expect(steps(null, 'saw')).toEqual([{ charm: 'kerupuk', add: 50 }]);
  });
  it('the mirror of the player throws his shot back, once it has been fired', () => {
    const m = mine(['mirror'], [], [B, L, L, L], { lamps: 2 });
    uses(m, 'mirror');
    hisTurn(m);
    const all = until(m, (v) => v.phase.name === 'turn' && v.up === 0 || v.phase.name === 'won', 60);
    const shot = all.findIndex((e) => e.type === 'fx' && e.name === 'shot' && (e.data as { at: number }).at === 0);
    if (shot < 0) return; // he shot himself
    expect(NAMES(all.slice(shot))).toEqual(expect.arrayContaining(['shot', 'lamp', 'mirror', 'flash', 'open']));
    expect(NAMES(all).indexOf('mirror')).toBeLessThan(NAMES(all).indexOf('open'));
    expect(see(m).seats.map((s) => [s.lamps, s.cloth])).toEqual([[1, false], [1, false]]);
  });
  it.each([[1, false, 'over'], [1, true, 'turn'], [2, false, 'turn']] as const)('a mirror under his cloth, the player fires with %i lamps, umbrella %s: %s', (lamps, umbrella, ends) => {
    for (const sawn of [false, true]) {
      const m = mine(sawn ? ['saw'] : [], [], [L, B, L, B], { seats: [{ lamps, umbrella }, { trap: 'mirror', lamps: 3 }], run: { pot: 500, won: 2 } });
      if (sawn) uses(m, 'saw');
      choose(m, 'at:2');
      const all = until(m, (v) => v.phase.name === 'over' || (v.phase.name === 'turn' && v.up === 2), 40, () => hand()(m));
      expect(see(m).phase.name).toBe(ends);
      const order = NAMES(all).filter((n) => ['shot', 'total', 'mirror', 'flash', 'saved', 'open', 'won'].includes(n));
      expect(order).toEqual(['shot', 'total', 'mirror', 'flash', ...(umbrella ? ['saved'] : []), 'open', ...(ends === 'over' ? ['won'] : [])]);
      expect(all.filter((e) => e.type === 'match')).toHaveLength(ends === 'over' ? 1 : 0);
      expect(see(m).seats.map((x) => x.lamps)).toEqual([umbrella ? 1 : lamps - 1, sawn ? 1 : 2]);
    }
  });
  it('the lamp goes out when the light comes back, not when the mirror rises', () => {
    const m = mine([], [], [L, B, L, B], { seats: [{ lamps: 3 }, { trap: 'mirror', lamps: 3 }] });
    choose(m, 'at:2');
    until(m, phase('mirror'));
    expect(see(m)).toMatchObject({ seats: [{ lamps: 3 }, { lamps: 2, cloth: false }] });
    until(m, (v) => v.phase.t > 0.55);
    expect(see(m).seats[0]!.lamps).toBe(3);
    until(m, (v) => v.phase.t > 0.7);
    expect(see(m)).toMatchObject({ phase: { name: 'mirror' }, seats: [{ lamps: 2 }, { lamps: 2 }] });
  });
  it('the last lamp of whoever has the mirror: it stays where it is', () => {
    const m = mine([], [], [L, B, L, B], { seats: [{}, { trap: 'mirror', lamps: 1 }] });
    choose(m, 'at:2');
    const all = until(m, phase('stall'), 40, () => hand()(m));
    expect(NAMES(all)).not.toContain('mirror');
  });
  it('his doll does what the player used', () => {
    const m = mine(['chili', 'tea'], ['doll'], [B, B, L, B, L, B]);
    hisTurn(m);
    until(m, (v) => v.seats[1]!.doll, 30);
    until(m, free(), 60);
    const all = uses(m, 'chili');
    expect(fx(all, 'doll')).toEqual([{ slot: 2, kind: 'chili' }]);
    expect(see(m)).toMatchObject({ seats: [{ blind: true }, { blind: true, doll: false }], up: 0 });
    expect(phone(m)).toMatchObject({ blind: true });
    expect([see(m).known, see(m).rest]).toEqual([[], null]);
  });
  it.each([[B, true], [L, false]] as const)('the chalk said blank, and a %s one comes: right is %s', (first, right) => {
    const m = mine(['chalk', 'tea'], [], [first, L, B, B]);
    uses(m, 'chalk', 'phone', 'blank');
    choose(m, 'at:2');
    const all = until(m, (v) => v.phase.name === 'chalk', 20, () => hand()(m));
    expect(see(m).call).toEqual({ key: right ? 'chalkYes' : 'chalkNo' });
    expect(see(m).chalk).toBeNull();
    expect(has(m)).toHaveLength(right ? 3 : 1);
    expect(fx(all, 'chalk')).toEqual([{ by: 0, right }]);
    until(m, (v) => v.phase.name === 'turn' && v.up === 2, 20);
  });
  it('chalk by tea on the last shell but one, and on the last: one new load', () => {
    const m = mine(['chalk', 'tea', 'chalk', 'tea'], [], [L, B]);
    uses(m, 'chalk', 'phone', 'live');
    const load = see(m).load;
    uses(m, 'tea');
    expect([see(m).load, see(m).inGun, see(m).up]).toEqual([load, 1, 0]);
    uses(m, 'chalk', 'phone', 'blank');
    pick(m, 'tea');
    const h = hand();
    until(m, (v) => v.load === load + 1, 40, () => h(m));
    expect(see(m)).toMatchObject({ load: load + 1, spent: 0 });
  });
  it('carbon copies tea with its pump, a shaker without its gun, and a glove', () => {
    const m = mine(['tea', 'carbon', 'saw'], [], [L, B, L, B, B]);
    uses(m, 'tea');
    const all = uses(m, 'carbon');
    expect(fx(all, 'use')).toMatchObject([{ kind: 'tea', copy: true }]);
    expect([see(m).inGun, see(m).spent, fx(all, 'open').length]).toEqual([3, 2, 1]);
    const n = mine(['shaker', 'carbon', 'saw']);
    uses(n, 'shaker');
    const again = uses(n, 'carbon');
    expect(fx(again, 'in')).toEqual([]);
    expect(see(n).inGun).toBe(5);
    const g = mine(['glove', 'carbon'], ['coin', 'saw']);
    pick(g, 'glove');
    choose(g, `take:${see(g).seats[1]!.items[0]!.id}`);
    let h = hand();
    until(g, (v) => free()(v) && v.used?.kind === 'coin', 30, () => h(g));
    pick(g, 'carbon');
    expect(phone(g)).toMatchObject({ do: 'take', others: [{ kind: 'saw' }] });
    choose(g, `take:${see(g).seats[1]!.items[0]!.id}`);
    h = hand();
    until(g, (v) => free()(v) && v.sawn, 30, () => h(g));
    expect(has(g)).toEqual([]);
  });
  it('at a full side the chalk and the bag tell what did not fit', () => {
    const m = mine(['chalk', ...Array<ItemKind>(19).fill('tea')], [], [B, L, B, L]);
    uses(m, 'chalk', 'phone', 'blank');
    choose(m, 'at:2');
    until(m, phase('chalk'), 20, () => hand()(m));
    expect(see(m).say).toEqual({ key: 'fullSome', parts: { n: 1, x: 1 } });
    expect(has(m)).toHaveLength(20);
  });
});

describe('secrets', () => {
  /** Everything that is told, until the player may act again. */
  const told = (his: ItemKind[], load: ShellKind[], seed: number): { all: string; says: Set<string> } => {
    const m = mine([], his, load, { seed });
    choose(m, 'at:2');
    const all: string[] = [];
    const says = new Set<string>();
    until(m, (v) => v.phase.name === 'shot' && v.aim?.by === 2, 90, (told_) => {
      const e = told_.filter((x) => x.type !== 'act'); // for the record in the database only
      const v = see(m);
      if (v.up !== 2 && v.phase.name !== 'turn') return;
      all.push(pack([{ ...v, seats: v.seats.map((s) => ({ ...s, items: s.items.length })), dealt: null }, [...m.view.phones!], e]));
      says.add(tell(WORDS, v.say, 'en'));
    });
    return { all: all.join('\n'), says };
  };
  it('what Dalang lays under his cloth is told to nobody', () => {
    for (let seed = 1; seed < 9; seed++) {
      const a = told(['mirror'], [B, L, B, L, B, L], seed);
      const b = told(['cracker'], [B, L, B, L, B, L], seed);
      expect(b.all).toBe(a.all);
      expect(a.all).not.toMatch(/cracker|"trap":"/);
      for (const s of a.says) expect(s).not.toMatch(/mirror|firecracker/i);
    }
  });
  it('nor which kind his spare shell is, nor what he saw', () => {
    let spares = 0;
    for (let seed = 1; seed < 12; seed++) {
      const m = mine([], seed % 2 ? ['spare'] : ['spare', 'dice', 'oil'], [B, L, B], { seed, level: 'hard' }); // two are left, and he is unsure: then he adds one
      choose(m, 'at:2');
      until(m, free(2), 30, () => hand()(m));
      until(m, (v) => v.phase.name === 'aim' || (v.phase.name === 'turn' && v.up === 0), 90, (e) => {
        const v = see(m);
        for (const k of v.more) expect(k).toBe('hidden');
        if (v.move?.job === 'spare') { spares++; expect(v.move.says).toBe('hidden'); }
        expect(v.known).toEqual([]);
        for (const x of fx(e, 'use')) expect(Object.keys(x)).not.toEqual(expect.arrayContaining(['shell']));
      });
    }
    expect(spares).toBeGreaterThan(20);
  });
});

it('a whole run with all 21 things ends, with words for everything', () => {
  const did = new Set<string>();
  for (let seed = 1; seed <= 24; seed++) {
    const m = night({ seed, level: 'easy', run: { pot: 3000 } });
    const h = hand(seed % 2 ? 'phone' : 'keys');
    let [t, still, was] = [0, 0, ''];
    for (let i = 0; i < 120 * 1500 && see(m).phase.name !== 'over' && see(m).night! < 3; i++) {
      h(m);
      for (const e of m.step(1 / 120)) if (e.type === 'fx') did.add(e.name === 'use' ? `use ${(e.data as { kind: string }).kind}` : e.name);
      if ((t += 1 / 120) < 0.8) continue;
      t = 0;
      const p = phone(m);
      const v = see(m);
      for (const lang of ['en', 'id'] as const) { expect(tell(WORDS, v.say, lang)).not.toMatch(/[{}]/); if (v.call) expect(tell(WORDS, v.call, lang)).not.toMatch(/[{}]/); if (p.say) tell(WORDS, p.say as never, lang); }
      const now = pack([v.phase.name, v.seats, v.inGun, v.points, v.move?.k, v.load]);
      still = now === was ? still + 0.8 : 0;
      was = now;
      expect(still, `seed ${seed}: ${v.phase.name} ${p.do} ${v.move?.job}`).toBeLessThan(TIMES.ask + 15);
      if (p.do === 'take') choose(m, `take:${p.others![0]!.id}`);
      if (p.do === 'kind') choose(m, i % 2 ? 'live' : 'blank');
      if (p.do === 'thing') choose(m, `gives:${p.others!.at(-1)!.id}`);
      if (p.do === 'stall') choose(m, 'leave');
      if (p.do === 'ask') choose(m, 'on');
      if (p.do === 'dare' || p.do === 'bargain') choose(m, seed % 3 ? 'yes' : 'no');
      if (p.do !== 'choose') continue;
      const can = p.items.filter((x) => !x.no);
      const thing = can[Math.floor(i / 7) % Math.max(1, can.length)];
      if (thing && (i >> 3) % 4) { choose(m, `item:${thing.id}`); choose(m, 'use'); } else choose(m, (i >> 4) % 3 ? 'at:2' : 'at:0');
    }
  }
  for (const k of ITEMS) if (k !== 'glove' && k !== 'carbon') expect([...did], k).toContain(`use ${k}`);
  for (const k of ['burst', 'mirror', 'doll', 'chalk']) expect([...did]).toContain(k);
}, 60_000);
