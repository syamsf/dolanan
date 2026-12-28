import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../../src/core/game.ts';
import { TIMES, type ShellMatch } from '../../../src/games/shell/match.ts';
import { byItself } from '../../../src/games/shell/moves.ts';
import { NINE, type ItemKind, type ShellKind } from '../../../src/games/shell/rules.ts';
import { buzzes, choose, fx, key, phase, phone, run, see, turnOf, until, whole } from './play.ts';

const L: ShellKind = 'live';
const B: ShellKind = 'blank';
/** The player's first turn, with these things before both of them. */
function mine(own: ItemKind[], his: ItemKind[] = [], load: ShellKind[] = [L, B, L, B, B], lamps = 4, more: Parameters<typeof whole>[0] = {}): ShellMatch {
  const m = whole({ round: 3, lamps, load: [load, [B, L]], things: [[own, his]], ...more });
  until(m, turnOf(0));
  return m;
}
const has = (m: ShellMatch, slot: 0 | 2 = 0): ItemKind[] => see(m).seats[slot / 2]!.items.map((x) => x.kind);
const take = (m: ShellMatch, kind: ItemKind): void => {
  choose(m, `item:${see(m).seats[0]!.items.find((x) => x.kind === kind)!.id}`);
  choose(m, 'use');
};
/** The three ways to do a movement; each step of 1/120 s. */
const HANDS: Record<string, () => (m: ShellMatch) => void> = {
  phone: () => {
    let [part, t]: [string | null, number] = [null, 0];
    return (m) => {
      const { move } = see(m);
      if (move?.by !== 0) return;
      if (part !== move.part) [part, t] = [move.part, 0];
      m.input(0, { kind: 'reach', along: byItself(move.part, Math.max(0, (t += 1 / 120) - 0.6)) });
    };
  },
  keys: () => {
    let i = 0;
    return (m) => { if (see(m).move?.by === 0) key(m, 'act', i++ % 36 < 8); };
  },
  touch: () => {
    let [part, t]: [string | null, number] = [null, 0];
    return (m) => {
      const { move } = see(m);
      if (move?.by !== 0) return;
      if (!move.touch) return choose(m, 'touch');
      expect(phone(m).move!.touch).toBe(true);
      if (part !== move.part) [part, t] = [move.part, 0];
      if ((t += 1 / 120) > 0.6 && Math.round(t * 120) % 2 === 0) m.input(0, { kind: 'reach', along: byItself(move.part, t - 0.6) }); // a finger, 60 times a second
    };
  },
};
/** Uses it and goes on until the hand is free and it is a turn again, or a new load. */
function using(m: ShellMatch, kind: ItemKind, by: keyof typeof HANDS = 'phone'): GameEvent[] {
  take(m, kind);
  expect(see(m).move ?? see(m).taking).not.toBeNull();
  const hand = HANDS[by]!();
  return until(m, (v) => !v.move && !v.taking, 20, () => hand(m));
}

describe('each thing', () => {
  const does: Record<Extract<ItemKind, 'magnifier' | 'tea' | 'matches' | 'saw' | 'cuffs' | 'coin' | 'card' | 'remedy'>, (m: ShellMatch, all: GameEvent[]) => void> = {
    magnifier: (m) => {
      expect(see(m)).toMatchObject({ known: [{ place: 1, kind: L }], say: { key: 'used_magnifier' } });
      expect(phone(m).known).toEqual([{ place: 1, kind: L }]);
    },
    tea: (m, all) => {
      expect(see(m)).toMatchObject({ spent: 1, inGun: 4, up: 0, seats: [{ lamps: 3 }, { lamps: 4 }] });
      expect(fx(all, 'open')).toMatchObject([{ by: 0, kind: L }]);
      expect(fx(all, 'shot')).toEqual([]);
    },
    matches: (m, all) => {
      expect(see(m).seats[0]!.lamps).toBe(4);
      expect(fx(all, 'light')).toHaveLength(1);
      expect(fx(all, 'use')).toMatchObject([{ lamps: 1 }]);
    },
    saw: (m) => expect(see(m).sawn).toBe(true),
    cuffs: (m, all) => {
      expect(see(m)).toMatchObject({ seats: [{ tied: null }, { tied: 'tied' }], say: { key: 'cuffedHim' } });
      expect(fx(all, 'snap')).toHaveLength(1); // the other one is the end of it
    },
    coin: (m) => {
      choose(m, 'at:2');
      expect(fx(until(m, phase('pump')), 'shot')).toMatchObject([{ kind: B }]); // it was live
    },
    card: (m, all) => {
      const [known] = see(m).known;
      expect(see(m).known).toHaveLength(1);
      expect(known!.place).toBeGreaterThan(1);
      expect(known!.kind).toBe([L, B, L, B, B][known!.place - 1]);
      expect(fx(all, 'use')).toMatchObject([{ place: known!.place }]);
      expect(JSON.stringify(fx(all, 'use'))).not.toMatch(/live|blank/);
    },
    remedy: (m, all) => {
      const [{ lamps }] = fx(all, 'use') as [{ lamps: number }];
      expect([1, -1]).toContain(lamps); // two would be more than there are
      expect(see(m).seats[0]!.lamps).toBe(3 + lamps);
      expect(see(m).say.key).toBe(lamps > 0 ? 'healed' : 'poison');
    },
  };
  it('an old remedy that puts out the last lamp says what that means', () => {
    for (let seed = 1; seed < 40; seed++) {
      const m = whole({ seed, round: 3, lamps: 1, load: [[B, L, B]], things: [[['remedy'], []]] });
      until(m, turnOf(0));
      choose(m, `item:${see(m).seats[0]!.items[0]!.id}`);
      choose(m, 'use');
      key(m, 'act');
      for (let i = 0; i < 12 && see(m).move; i++) { key(m, 'act'); run(m, 0.4); }
      until(m, (v) => v.phase.name === 'turn' && !v.move);
      if (see(m).seats[0]!.lamps > 0) continue;
      expect(see(m)).toMatchObject({ seats: [{ dark: true }, {}], say: { key: 'darkYou' } });
      return;
    }
    throw new Error('it never went off');
  });

  /** One lamp is out, and it is the player's turn with a fresh gun. */
  function hurt(kind: ItemKind): ShellMatch {
    const m = whole({ round: 3, lamps: 4, load: [[L], [L, B, L, B, B]], things: [[[], []], [[kind], []]] });
    until(m, turnOf(0));
    choose(m, 'at:0');
    until(m, (v) => v.load === 2 && turnOf(0)(v));
    expect(see(m).seats.map((s) => s.lamps)).toEqual([3, 4]);
    return m;
  }
  const all = (Object.keys(does) as (keyof typeof does)[]).flatMap((kind) => Object.keys(HANDS).map((by) => [kind, by] as const));

  it.each(all)('%s does it once, by %s, and is gone', (kind, by) => {
    const m = hurt(kind);
    const told = using(m, kind, by);
    expect(fx(told, 'use')).toMatchObject([{ by: 0, kind }]);
    expect(fx(told, 'pick')).toMatchObject([{ by: 0, kind }]);
    expect(has(m)).toEqual([]);
    expect(turnOf(0)(see(m))).toBe(true);
    does[kind](m, told);
  });

  it.each(NINE.filter((k) => k !== 'glove'))('%s goes back before it is done, and nothing has happened', (kind) => {
    const m = hurt(kind);
    const [seats, seen] = [see(m).seats, see(m).known];
    take(m, kind);
    const hand = HANDS.phone!();
    const at = until(m, (v) => v.move!.k > 0.2 || (kind === 'coin' && v.move!.along < -0.1), 20, () => hand(m));
    expect(fx(at, 'use')).toEqual([]);
    expect(phone(m).move).toMatchObject({ back: true });
    choose(m, 'back');
    const told = run(m, 3);
    expect(fx(told, 'back')).toEqual([{ by: 0, kind }]);
    expect(fx(told, 'use')).toEqual([]);
    expect(see(m)).toMatchObject({ seats, known: seen, sawn: false, spent: 0, move: null });
    expect(phone(m).do).toBe('choose');
  });

  it('that cannot be used now says why, and stays', () => {
    const m = mine(['matches', 'cuffs', 'cuffs', 'glove']);
    using(m, 'cuffs');
    take(m, 'cuffs');
    expect(see(m)).toMatchObject({ move: null, say: { key: 'no_tied' } });
    take(m, 'glove');
    expect(see(m)).toMatchObject({ taking: null, say: { key: 'no_steal' } });
    expect(phone(m).items.map((x) => x.no)).toEqual([undefined, 'no_tied', 'no_steal']);
  });

  it('a pump with nothing to pump for does not come of drinking', () => {
    const m = mine(['tea']);
    const told = using(m, 'tea');
    expect(fx(told, 'shut')).toHaveLength(1);
    expect(see(m).phase.name).toBe('turn');
  });
});

describe('iced tea', () => {
  it('tips out the last shell: a new load, the player first, and nobody has shot', () => {
    const m = whole({ round: 3, lamps: 4, load: [[B], [L, B]], things: [[['tea', 'saw'], []]] });
    until(m, turnOf(0));
    using(m, 'saw');
    take(m, 'tea');
    const hand = HANDS.phone!();
    let long = true; // sawn off until the new shells lie there
    const told = until(m, (v) => v.load === 2, 20, () => { hand(m); if (see(m).load === 1 && see(m).inGun > 0) long &&= see(m).sawn; });
    expect(long).toBe(true);
    expect(fx(told, 'shot')).toEqual([]);
    until(m, turnOf(0));
    expect(see(m)).toMatchObject({ load: 2, sawn: false, up: 0, inGun: 2 });
  });
  it('leaves a short barrel short for the next shell', () => {
    const m = mine(['saw', 'tea'], [], [B, L, L, B]);
    using(m, 'saw');
    using(m, 'tea');
    expect(see(m).sawn).toBe(true);
    choose(m, 'at:2');
    expect(fx(until(m, phase('pump')), 'shot')).toMatchObject([{ heavy: true }]);
    expect(see(m).seats[1]!.lamps).toBe(2);
  });
  it('costs seven points when a round is won, and matches three', () => {
    const m = whole({ round: 3, lamps: 2, load: [[L, B, L, L, B]], things: [[['tea', 'tea', 'saw'], []]] });
    until(m, turnOf(0));
    using(m, 'tea');
    using(m, 'tea');
    using(m, 'saw');
    until(m, (v) => { if (turnOf(0)(v)) choose(m, 'at:2'); return v.phase.name === 'over' || v.phase.name === 'count'; }, 200);
    if (see(m).phase.name === 'count') {
      expect(see(m).count).toMatchObject({ base: 1000, steps: [{ charm: 'teas', add: -14 }], total: 986 });
      until(m, phase('over'));
      expect(see(m).points).toBe(986);
    } else expect.unreachable('the round was lost');
  });
});

describe('the glove', () => {
  it('shows only what may be taken, brings it, and it is used at once', () => {
    const m = mine(['glove', 'saw'], ['saw', 'glove', 'magnifier', 'tea']);
    using(m, 'saw');
    take(m, 'glove');
    expect(see(m)).toMatchObject({ move: null, taking: { by: 0 } });
    const p = phone(m);
    expect(p).toMatchObject({ do: 'take', left: 10 });
    expect(p.others!.map((x) => x.kind)).toEqual(['magnifier', 'tea']); // no glove, and no saw for a short barrel
    choose(m, `take:${see(m).seats[1]!.items.find((x) => x.kind === 'saw')!.id}`);
    expect(see(m).move).toBeNull();
    choose(m, `take:${p.others![0]!.id}`);
    expect(see(m).move).toMatchObject({ job: 'glove', take: p.others![0]!.id });
    expect(see(m).say.key, 'they have chosen').toBe('yourTurn');
    const hand = HANDS.phone!();
    const told = until(m, (v) => !v.move && !v.taking, 20, () => hand(m));
    expect(fx(told, 'take')).toMatchObject([{ by: 0, id: p.others![0]!.id }]);
    expect(fx(told, 'use')).toMatchObject([{ by: 0, kind: 'magnifier' }]);
    expect(see(m).known).toEqual([{ place: 1, kind: L }]);
    expect([has(m), has(m, 2)]).toEqual([[], ['saw', 'glove', 'tea']]);
  });
  it('does not let go of what it took', () => {
    const m = mine(['glove'], ['magnifier']);
    take(m, 'glove');
    choose(m, `take:${phone(m).others![0]!.id}`);
    const hand = HANDS.phone!();
    until(m, (v) => v.move?.job === 'magnifier', 20, () => hand(m));
    expect(phone(m).move).toMatchObject({ job: 'magnifier', back: false });
    choose(m, 'back');
    expect(see(m).move).not.toBeNull();
  });
  it('is lost after 10 s without a choice, and the turn goes on', () => {
    const m = mine(['glove'], ['tea']);
    take(m, 'glove');
    run(m, 9.9);
    expect(phone(m)).toMatchObject({ do: 'take', left: 1 });
    const told = run(m, 0.2);
    expect(fx(told, 'wasted')).toHaveLength(1);
    expect(see(m)).toMatchObject({ taking: null, say: { key: 'wasted' }, up: 0, phase: { name: 'turn' } });
    expect([has(m), has(m, 2)]).toEqual([[], ['tea']]);
  });
  it('waits while the match is paused', () => {
    const m = mine(['glove'], ['tea']);
    take(m, 'glove');
    run(m, 5);
    m.setPaused(true);
    run(m, 60);
    m.setPaused(false);
    expect(see(m).taking!.left).toBeCloseTo(5, 1);
  });
  it('can be put back before something is chosen', () => {
    const m = mine(['glove'], ['tea']);
    take(m, 'glove');
    choose(m, 'back');
    expect(see(m)).toMatchObject({ taking: null, say: { key: 'yourTurn' } });
    expect(has(m)).toEqual(['glove']);
  });
  it('is used by the computer for a player who left, nothing twice and nothing lost', () => {
    const m = mine(['glove'], ['tea', 'magnifier']);
    const before = see(m).seats.flatMap((s) => s.items.map((x) => x.id));
    take(m, 'glove');
    run(m, 1);
    m.setController(0, 'ai');
    const told = until(m, (v) => v.taking === null && v.move === null, 20);
    const ids = see(m).seats.flatMap((s) => s.items.map((x) => x.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(fx(told, 'take')).toHaveLength(1);
    expect(fx(told, 'use')).toHaveLength(1);
    expect(before.length - ids.length).toBe(2);
  });
  it('is chosen for with the keys', () => {
    const m = mine(['glove'], ['tea', 'magnifier']);
    key(m, 'right'); key(m, 'act'); key(m, 'act', false);
    expect(see(m).taking).not.toBeNull();
    key(m, 'right');
    key(m, 'right');
    expect(see(m).focus).toBe(`take:${see(m).seats[1]!.items[1]!.id}`);
    key(m, 'act'); key(m, 'act', false);
    expect(see(m).move).toMatchObject({ job: 'glove', take: see(m).seats[1]!.items[1]!.id });
  });
});

describe('cuffs', () => {
  it('pass over the turn of Dalang, once', () => {
    const m = mine(['cuffs', 'cuffs'], [], [B, B, L, L, B, B, L]);
    using(m, 'cuffs');
    choose(m, 'at:2');
    const told = until(m, turnOf(0));
    expect(fx(told, 'skip')).toEqual([{ slot: 2 }]);
    expect(see(m)).toMatchObject({ say: { key: 'heSkips' }, seats: [{}, { tied: 'freed' }] });
    take(m, 'cuffs');
    expect(see(m).say.key).toBe('no_freed');
    choose(m, 'at:2');
    until(m, turnOf(2));
    expect(see(m).seats[1]!.tied).toBeNull();
  });
  it('pass over the turn of the player, who feels them', () => {
    const m = mine([], ['cuffs'], [B, B, B, L, L, B, B], 4, { level: 'easy' });
    choose(m, 'at:2');
    const on = until(m, (v) => v.seats[0]!.tied === 'tied');
    expect(buzzes(on).at(-1)).toBe('0 bang');
    expect(see(m).say.key).toBe('cuffedYou');
    const told: GameEvent[] = [];
    until(m, (v) => v.seats[0]!.tied !== 'tied', 90, (e) => told.push(...e));
    if (fx(told, 'skip').length > 0) expect(see(m)).toMatchObject({ up: 2, say: { key: 'youSkip' } });
    else expect(see(m).load).toBe(2);
  });
});

describe('the keys', () => {
  it('tab goes to the gun, and back to the thing that was looked at', () => {
    const m = mine(['saw', 'tea', 'cuffs']);
    const [, tea] = see(m).seats[0]!.items;
    key(m, 'right'); key(m, 'right');
    expect(see(m).focus).toBe(`item:${tea!.id}`);
    key(m, 'tab');
    expect(see(m).focus).toBe('at:2');
    key(m, 'right');
    key(m, 'tab');
    expect(see(m).focus).toBe(`item:${tea!.id}`);
  });
  it('tab lets go of a held trigger, and nothing is fired', () => {
    const m = mine(['saw']);
    key(m, 'tab');
    key(m, 'act');
    run(m, 0.4);
    key(m, 'tab');
    run(m, 2);
    expect(see(m)).toMatchObject({ trigger: 0, phase: { name: 'turn' } });
    expect(see(m).focus).toMatch(/^item/);
  });
  it('tab goes between the two at whom to shoot when there is nothing to use', () => {
    const m = mine([]);
    key(m, 'tab'); expect(see(m).focus).toBe('at:2');
    key(m, 'tab'); expect(see(m).focus).toBe('at:0');
  });
});

describe('someone who does nothing', () => {
  it('is asked after 45 s, and 15 s later the computer plays this one turn', () => {
    const m = mine([], [], [B, B, B, B, B, L, L]);
    run(m, TIMES.ask - 0.1);
    expect(see(m).say.key).toBe('yourTurn');
    expect(buzzes(run(m, 0.2))).toEqual(['0 bang']);
    expect(see(m).say.key).toBe('still');
    expect(phone(m)).toMatchObject({ do: 'choose', say: { key: 'still' } });
    run(m, TIMES.alone - 0.3);
    expect(phase('turn')(see(m))).toBe(true);
    const told = until(m, turnOf(2), 60);
    expect(fx(told, 'shot').every((s) => s.by === 0)).toBe(true);
    expect(fx(told, 'shot').length).toBeGreaterThan(0);
    until(m, turnOf(0), 60);
    run(m, 10);
    expect(turnOf(0)(see(m)), 'the next one is theirs again').toBe(true);
  });
  it('is back with the first thing they do', () => {
    const m = mine(['saw']);
    run(m, 50);
    key(m, 'right');
    expect(see(m).say.key).toBe('yourTurn');
    run(m, 40);
    expect(turnOf(0)(see(m))).toBe(true);
  });
  it('is not someone who saws very slowly', () => {
    const m = mine(['saw']);
    take(m, 'saw');
    for (let i = 0; i < 90; i++) {
      m.input(0, { kind: 'reach', along: (i % 4 < 2 ? 0.2 : -0.2) });
      run(m, 1);
    }
    expect(see(m).say.key).not.toBe('still');
    expect(fx(run(m, 1), 'shot')).toEqual([]);
  });
  it('is not someone who paused', () => {
    const m = mine([]);
    run(m, 30);
    m.setPaused(true);
    run(m, 300);
    m.setPaused(false);
    run(m, 10);
    expect(see(m).say.key).toBe('yourTurn');
  });
});
