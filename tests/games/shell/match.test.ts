import { describe, expect, it } from 'vitest';
import type { Difficulty, GameEvent } from '../../../src/core/game.ts';
import { pack } from '../../../src/core/online/wire.ts';
import { blendShell } from '../../../src/games/shell/blend.ts';
import { TIMES, type ShellView } from '../../../src/games/shell/match.ts';
import type { ShellKind } from '../../../src/games/shell/rules.ts';
import { countSec } from '../../../src/games/shell/score.ts';
import { PHONE_KEYS, WORDS } from '../../../src/games/shell/words.ts';
import { buzzes, choose, fx, key, make, phase, phone, player, run, sawing, see, turnOf, until, whole } from './play.ts';

const L: ShellKind = 'live';
const B: ShellKind = 'blank';
/** A match in which it is the player's first turn. */
const mine = (load: ShellKind[], seed = 1): ReturnType<typeof make> => {
  const m = make({ load: [load], seed });
  until(m, turnOf(0));
  return m;
};

describe('loading', () => {
  it('shows what goes in, then puts it in one by one', () => {
    const m = make({ seed: 5 });
    until(m, phase('drop'));
    const { shown, told, load } = see(m);
    expect(load).toBe(1);
    expect(shown).toHaveLength(5);
    expect(told).toEqual({ live: shown.filter((s) => s === 'live').length, blank: shown.filter((s) => s === 'blank').length });
    const guns: number[] = [];
    let sec = 0;
    const all = until(m, turnOf(0), 30, () => { sec += 1 / 120; guns.push(see(m).inGun); });
    expect(fx(all, 'in').map((d) => d.n)).toEqual([1, 2, 3, 4, 5]);
    expect(Math.max(...guns)).toBe(5);
    expect(guns.every((n, i) => n >= (guns[i - 1] ?? 0))).toBe(true);
    const shells = [0.74, 0.68, 0.62, 0.56, 0.5].reduce((a, b) => a + b);
    expect(sec).toBeCloseTo(TIMES.drop + TIMES.gather + TIMES.shake + TIMES.put + TIMES.take + shells + TIMES.turnGun, 1);
  });
  it('gives the player a saw, and lets the phone feel each shell', () => {
    const m = make();
    expect(phone(m)).toMatchObject({ do: 'watch', lamps: [[3, 3], [3, 3]] });
    const all = until(m, turnOf(0));
    expect(buzzes(all)).toEqual(Array(5).fill('0 tick'));
    expect(see(m).seats.map((s) => s.items.length)).toEqual([1, 0]);
    expect(phone(m)).toMatchObject({ do: 'choose', aims: [2, 0], items: [{ kind: 'saw' }], say: { key: 'yourTurn' } });
  });
});

describe('a shot', () => {
  it('that is live at Dalang puts out a lamp, counts, and then it is his turn', () => {
    const m = mine([L, B, L, B, B]);
    choose(m, 'at:2');
    expect(see(m)).toMatchObject({ phase: { name: 'aim' }, aim: { by: 0, at: 2 } });
    const all = until(m, phase('count'));
    expect(fx(all, 'shot')).toEqual([{ by: 0, at: 2, kind: 'live', sort: null, echoed: false, heavy: false }]);
    expect(fx(all, 'heart')).toHaveLength(2);
    expect(fx(all, 'lamp')).toEqual([{ slot: 2, lamps: 2 }]);
    expect(buzzes(all)).toEqual(['0 bang']);
    expect(see(m).count).toMatchObject({ mul: 3, steps: [{ charm: 'kentongan' }], total: 250 });
    const rest = until(m, turnOf(2));
    expect(fx(rest, 'step')).toEqual([{ n: 1, charm: 'kentongan' }]);
    expect(fx(rest, 'total')).toHaveLength(1);
    expect(fx(rest, 'open')).toMatchObject([{ by: 0, kind: 'live' }]);
    expect(see(m)).toMatchObject({ points: 250, spent: 1, inGun: 4, aim: null, count: null });
  });
  it('that is blank at yourself counts, and you go on', () => {
    const m = mine([B, L, L, B, B]);
    choose(m, 'at:0');
    const all = until(m, phase('count'));
    expect(buzzes(all)).toEqual(['0 beat', '0 beat', '0 click']);
    expect(see(m).count).toMatchObject({ mul: 2, steps: [{ charm: 'kendang' }] });
    until(m, turnOf(0));
    expect(see(m).seats[0]!.lamps).toBe(3);
    expect(see(m).say.key).toBe('selfGood');
  });
  it('that does not go well scores nothing', () => {
    const m = mine([B, L, L, B, B]);
    choose(m, 'at:2');
    until(m, turnOf(2));
    expect(see(m).points).toBe(0);
    const n = mine([L, L, B, B, B]);
    choose(n, 'at:0');
    until(n, turnOf(2));
    expect([see(n).points, see(n).seats[0]!.lamps]).toEqual([0, 2]);
  });
  it('is fired once, however often and late it is told', () => {
    const m = mine([B, L, L, B, B]);
    const all: GameEvent[] = [];
    for (let i = 0; i < 3; i++) choose(m, 'at:2');
    for (const name of ['aim', 'shot', 'pump'] as const) {
      all.push(...until(m, phase(name)));
      choose(m, 'at:2');
      choose(m, 'at:0');
      choose(m, 'use');
    }
    all.push(...until(m, turnOf(2)));
    choose(m, 'at:2');
    choose(m, `item:${see(m).seats[0]!.items[0]!.id}`);
    choose(m, 'use');
    all.push(...run(m, 0.5));
    expect(fx(all, 'shot')).toHaveLength(1);
    expect(see(m)).toMatchObject({ phase: { name: 'turn' }, up: 2, move: null, focus: null });
  });
});

describe('the saw', () => {
  it('is used once, by the hand, and the next live shot takes two', () => {
    const m = mine([L, B, L, B, B]);
    const id = see(m).seats[0]!.items[0]!.id;
    const all = sawing(m);
    expect(fx(all, 'pick')).toEqual([{ by: 0, id, kind: 'saw' }]);
    expect(fx(all, 'sawn')).toEqual([{ by: 0 }]);
    expect(fx(all, 'stroke')).toHaveLength(7); // one for each time the hand went
    expect(fx(all, 'stroke')[0]).toMatchObject({ by: 0, job: 'saw' });
    expect(see(m)).toMatchObject({ sawn: true, seats: [{ items: [] }, {}] });
    until(m, turnOf(0));
    choose(m, 'at:2');
    const shot = until(m, phase('pump'));
    expect(fx(shot, 'shot')).toMatchObject([{ heavy: true }]);
    expect(see(m).seats[1]!.lamps).toBe(1);
    until(m, turnOf(2));
    expect(see(m).sawn).toBe(false);
  });
  it('is gone after a blank as well', () => {
    const m = mine([B, L, L, B, B]);
    sawing(m);
    until(m, turnOf(0));
    choose(m, 'at:0');
    until(m, phase('pump'));
    expect(see(m).sawn).toBe(true);
    until(m, turnOf(0));
    expect(see(m).sawn).toBe(false);
  });
  it('goes back unused', () => {
    const m = mine([L, B, L, B, B]);
    const { items } = see(m).seats[0]!;
    sawing(m, 3);
    expect(phone(m)).toMatchObject({ do: 'move', move: { job: 'saw', back: true, touch: false } });
    expect(see(m).move!.k).toBeGreaterThan(0.2);
    choose(m, 'back');
    const all = run(m, 1);
    expect(fx(all, 'back')).toEqual([{ by: 0, kind: 'saw' }]);
    expect(see(m)).toMatchObject({ sawn: false, move: null, seats: [{ items }, {}] });
    expect(phone(m).do).toBe('choose');
    expect(fx(sawing(m), 'sawn')).toHaveLength(1);
  });
  it('is not used a second time on a short barrel', () => {
    const m = make({ load: [[B, B, B, L, L]] });
    until(m, turnOf(0));
    sawing(m);
    until(m, turnOf(0));
    choose(m, 'use');
    expect(see(m).move).toBeNull();
  });
  it('is only looked at until it is picked up', () => {
    const m = mine([L, B, L, B, B]);
    const id = see(m).seats[0]!.items[0]!.id;
    m.input(0, { kind: 'reach', along: 1 });
    choose(m, `item:${id}`);
    m.input(0, { kind: 'reach', along: -1 });
    run(m, 1);
    expect(see(m)).toMatchObject({ focus: `item:${id}`, move: null });
    choose(m, 'back');
    expect(see(m).focus).toBeNull();
    choose(m, 'item:99');
    expect(see(m).focus).toBeNull();
  });
  it('offers a finger when strokes hardly get anywhere, instead of a minute of them', () => {
    const m = make();
    until(m, turnOf(0));
    sawing(m, 0);
    for (let i = 0; i < 24; i++) { // 6 s of strokes that are a little longer than nothing
      m.input(0, { kind: 'reach', along: i % 2 ? -0.16 : 0.16 });
      run(m, 0.25);
    }
    expect(see(m).move!.k).toBeGreaterThan(0.005);
    expect(phone(m).move!.touch).toBe(true);
  });
  it('asks for a finger after 4 s without progress, or at once', () => {
    const m = mine([L, B, L, B, B]);
    sawing(m, 3);
    run(m, 3.5);
    expect(phone(m).move!.touch).toBe(false);
    run(m, 0.6);
    expect(phone(m).move!.touch).toBe(true);
    choose(m, 'back');
    run(m, 1);
    sawing(m, 0);
    expect(phone(m).move!.touch).toBe(false);
    choose(m, 'touch');
    expect(phone(m).move!.touch).toBe(true);
  });
});

describe('the pump', () => {
  it('works by itself after 3 s', () => {
    const m = mine([B, L, L, B, B]);
    choose(m, 'at:2');
    until(m, phase('pump'));
    let sec = 0;
    const all = until(m, (v) => v.phase.name !== 'pump', 10, () => { sec += 1 / 120; });
    expect(sec).toBeGreaterThan(3);
    expect(sec).toBeLessThan(4);
    expect(fx(all, 'open')).toHaveLength(1);
    expect(fx(all, 'shut')).toEqual([{ by: 0, alone: true }]);
  });
  it('follows the hand', () => {
    const m = mine([B, L, L, B, B]);
    choose(m, 'at:2');
    until(m, phase('pump'));
    expect(phone(m)).toMatchObject({ do: 'move', move: { job: 'pump', back: false } });
    run(m, 0.5);
    m.input(0, { kind: 'reach', along: -0.8 });
    const all = run(m, 0.1);
    expect(fx(all, 'open')).toMatchObject([{ by: 0, kind: 'blank' }]);
    expect(phase('pump')(see(m))).toBe(true);
    m.input(0, { kind: 'reach', along: 0 });
    expect(fx(run(m, 0.5), 'shut')).toEqual([{ by: 0, alone: false }]);
    expect(phase('pump')(see(m))).toBe(false);
  });
  it('is finished for a hand that stopped at its back', () => {
    const m = mine([B, L, L, B, B]);
    choose(m, 'at:2');
    until(m, phase('pump'));
    run(m, 0.5);
    m.input(0, { kind: 'reach', along: -0.8 });
    run(m, 4);
    expect(phase('pump')(see(m))).toBe(false);
  });
  it('cannot be put back', () => {
    const m = mine([B, L, L, B, B]);
    choose(m, 'at:2');
    until(m, phase('pump'));
    choose(m, 'back');
    expect(see(m).move).not.toBeNull();
  });
});

describe('the keys', () => {
  it('go over the items and then the gun, and round again', () => {
    const m = mine([L, B, L, B, B]);
    const id = see(m).seats[0]!.items[0]!.id;
    const seen = Array.from({ length: 4 }, () => { key(m, 'right'); key(m, 'right', false); return see(m).focus; });
    expect(seen).toEqual([`item:${id}`, 'at:2', 'at:0', `item:${id}`]);
    key(m, 'left');
    expect(see(m).focus).toBe('at:0');
    key(m, 'back');
    expect(see(m).focus).toBeNull();
  });
  it('fire only when the trigger is held for 0.6 s', () => {
    const m = mine([L, B, L, B, B]);
    key(m, 'right'); key(m, 'right', false); key(m, 'right');
    key(m, 'act');
    run(m, 0.5);
    expect(see(m).trigger).toBeCloseTo(0.5 / 0.6, 1);
    key(m, 'act', false);
    run(m, 1);
    expect(see(m)).toMatchObject({ trigger: 0, phase: { name: 'turn' } });
    key(m, 'act');
    run(m, 0.62);
    expect(phase('aim')(see(m))).toBe(true);
  });
  it('let go of the trigger with back, also when act stays down', () => {
    const m = mine([L, B, L, B, B]);
    key(m, 'left');
    key(m, 'act');
    run(m, 0.3);
    key(m, 'back');
    run(m, 2);
    expect(see(m)).toMatchObject({ trigger: 0, phase: { name: 'turn' } });
  });
  it('let go of the trigger when a phone on the same seat chooses something', () => {
    for (const [what, focus] of [['back', null], ['item:1', 'item:1']] as const) {
      const m = make({ load: [['live', 'blank']] });
      until(m, turnOf(0));
      const id = see(m).seats[0]!.items[0]!.id;
      while (!see(m).focus?.startsWith('at:')) key(m, 'right');
      key(m, 'act');
      run(m, 0.3);
      choose(m, what.replace('1', String(id)));
      run(m, 1);
      expect(see(m), what).toMatchObject({ focus: focus && `item:${id}`, trigger: 0, phase: { name: 'turn' } });
    }
  });

  it('let go of everything when the game is paused, since nobody hears it then', () => {
    const m = make({ load: [['live', 'blank']] });
    until(m, turnOf(0));
    while (!see(m).focus?.startsWith('at:')) key(m, 'right');
    key(m, 'act');
    run(m, 0.3);
    m.setPaused(true);
    key(m, 'act', false);
    m.setPaused(false);
    run(m, 1);
    expect(see(m)).toMatchObject({ trigger: 0, phase: { name: 'turn' } });

    choose(m, `item:${see(m).seats[0]!.items[0]!.id}`);
    choose(m, 'use');
    run(m, 0.6);
    key(m, 'act');
    run(m, 0.4);
    m.setPaused(true);
    key(m, 'act', false);
    m.setPaused(false);
    run(m, 0.5);
    const { along } = see(m).move!;
    run(m, 0.5);
    expect(see(m).move!.along).toBeCloseTo(along, 3);
  });

  it('saw through while act is held', () => {
    const m = mine([L, B, L, B, B]);
    key(m, 'right');
    key(m, 'act'); key(m, 'act', false);
    expect(see(m).move).toMatchObject({ job: 'saw', k: 0 });
    run(m, 0.6);
    key(m, 'act');
    const all = run(m, 3);
    expect(fx(all, 'sawn')).toHaveLength(1);
  });
  it('take one stroke for each tap', () => {
    const m = mine([L, B, L, B, B]);
    key(m, 'right');
    key(m, 'act'); key(m, 'act', false);
    run(m, 0.6);
    const tap = (): number => { key(m, 'act'); run(m, 0.05); key(m, 'act', false); run(m, 0.3); return see(m).move?.k ?? 1; };
    expect(tap()).toBeCloseTo(1 / 13, 1);
    expect(tap()).toBeCloseTo(3 / 13, 1);
    for (let i = 0; i < 5; i++) tap();
    expect(see(m).sawn).toBe(true);
  });
  it('put the saw back, and pump with one tap', () => {
    const m = mine([B, L, L, B, B]);
    key(m, 'right');
    key(m, 'act'); key(m, 'act', false);
    run(m, 0.6);
    key(m, 'back');
    expect(see(m).move).toBeNull();
    run(m, 0.6);
    choose(m, 'at:2');
    until(m, phase('pump'));
    run(m, 0.5);
    key(m, 'act'); key(m, 'act', false);
    run(m, 1);
    expect(phase('pump')(see(m))).toBe(false);
  });
});

describe('a count', () => {
  const points = (skip: (m: ReturnType<typeof make>) => void): { points: number; sec: number } => {
    const m = mine([L, B, L, B, B]);
    choose(m, 'at:2');
    until(m, phase('count'));
    let sec = 0;
    run(m, 0.1);
    skip(m);
    until(m, phase('pump'), 10, () => { sec += 1 / 120; });
    return { points: see(m).points, sec };
  };
  it('is over at any button, with the same points', () => {
    const waited = points(() => {});
    expect(waited.sec).toBeCloseTo(countSec({ base: 50, mul: 3, steps: [{ charm: 'kentongan', mul: 2 }], total: 250 }) - 0.1, 1);
    for (const skip of [(m) => choose(m, 'skip'), (m) => key(m, 'act')] as ((m: ReturnType<typeof make>) => void)[]) {
      const got = points(skip);
      expect(got.points).toBe(waited.points);
      expect(got.sec).toBeLessThan(0.02);
    }
  });
});

describe('it goes on', () => {
  it('with a new load after an empty gun, the player first, and lamps as they were', () => {
    const m = make({ load: [[B, B, B, L, B], [L, B, L, B, B]] });
    for (let i = 0; i < 3; i++) { until(m, turnOf(0)); choose(m, 'at:0'); until(m, phase('pump')); }
    until(m, turnOf(0));
    choose(m, 'at:2');
    until(m, turnOf(2));
    until(m, (v) => v.load === 2);
    const { points, seats } = see(m);
    expect(seats.some((s) => s.lamps < s.max)).toBe(true);
    expect(see(m)).toMatchObject({ phase: { name: 'drop' }, round: 2, inGun: 0, up: 0, spent: 0, points });
    until(m, turnOf(0));
    expect(see(m).seats.map((s) => s.lamps)).toEqual(seats.map((s) => s.lamps));
  });
  it('to the end, and by itself behind the lobby', () => {
    for (let seed = 1; seed < 6; seed++) {
      const m = make({ a: 'ai', seed });
      let points = 0;
      until(m, phase('over'), 900, () => {
        expect(see(m).points).toBeGreaterThanOrEqual(points);
        points = see(m).points;
      });
      expect(m.view.winner).not.toBeNull();
      expect(run(m, 5)).toEqual([]);
    }
  }, 30_000);
  it('standing still while it is paused', () => {
    const m = mine([L, B, L, B, B]);
    choose(m, 'at:2');
    run(m, 0.5);
    m.setPaused(true);
    const before = pack(m.view);
    choose(m, 'at:0');
    expect(run(m, 5)).toEqual([]);
    expect(pack({ ...m.view, paused: false })).toBe(pack({ ...JSON.parse(before), paused: false, phones: m.view.phones }));
  });
});

describe('what it promises', () => {
  it('tells nobody the order', () => { // same numbers, another order: the same view, phones and events until the first shell is fired
    const play = (load: ShellKind[]): string[] => {
      const m = make({ load: [load] });
      const all: string[] = [];
      until(m, turnOf(0), 60, (e) => all.push(pack([m.view, e])));
      choose(m, 'at:2');
      while (see(m).phase.name === 'aim') { all.push(pack(m.view)); m.step(1 / 120); }
      return all;
    };
    expect(play([L, B, L, B, B])).toEqual(play([B, B, L, L, B]));
  });
  it('says a kind only once it was fired', () => {
    const m = mine([B, L, L, B, B]);
    choose(m, 'at:2');
    until(m, turnOf(2));
    const seen = pack(m.view);
    const n = mine([B, B, B, L, L]);
    choose(n, 'at:2');
    until(n, turnOf(2));
    expect(pack(n.view)).toBe(seen);
  });
  it('is the same at 30, 60 and 144 frames a second', () => {
    const play = (fps: number): string => {
      const m = make({ seed: 4, load: [[L, B, L, B, L], [B, L, B, L, B]] });
      const all: string[] = [];
      for (let i = 0; i < 40 * fps; i++) {
        // Every half a second something is done, whatever fits.
        if (i % (fps / 2) === 0) {
          const half = i / (fps / 2);
          if (phase('turn')(see(m)) && see(m).up === 0) choose(m, half % 3 === 0 ? 'at:2' : half % 3 === 1 ? `item:${see(m).seats[0]!.items[0]?.id ?? 0}` : 'use');
          m.input(0, { kind: 'reach', along: half % 2 ? 1 : -1 });
        }
        all.push(...m.step(1 / fps).map(pack));
      }
      return pack([all, see(m).seats, see(m).points, see(m).phase]);
    };
    const at60 = play(60);
    expect(fx(JSON.parse(at60)[0].map((s: string) => JSON.parse(s) as GameEvent), 'shot').length).toBeGreaterThan(2);
    expect(play(30)).toBe(at60);
    expect(play(144)).toBe(at60);
  });
  it('ends a movement whose player has gone, and uses the saw once', () => {
    const m = mine([L, B, L, B, B]);
    sawing(m, 4);
    const { k } = see(m).move!;
    expect(k).toBeGreaterThan(0.4);
    m.setController(0, 'ai');
    const all = run(m, 4);
    expect(fx(all, 'sawn')).toHaveLength(1);
    expect(see(m).seats[0]!.items).toEqual([]);
  });
  it('plays as well for whoever is away, however good Dalang is', () => {
    const plays = (level: Difficulty): string => {
      const m = whole({ level, seed: 5, round: 2, lamps: 4, load: [[L, B, L, B, B]], things: [[['magnifier', 'saw', 'coin', 'cuffs', 'tea'], []]] });
      until(m, turnOf(0));
      m.setController(0, 'ai');
      const all: string[] = [];
      while (see(m).up === 0 && all.length < 200) all.push(...m.step(1 / 30).map((e) => JSON.stringify(e)));
      return all.join('\n');
    };
    expect(plays('easy')).toBe(plays('normal'));
    expect(plays('hard')).toBe(plays('normal'));
  });
  it('says so when a movement was not made by whoever sits there', () => {
    const m = mine([L, B, L, B, B]);
    sawing(m, 4);
    m.setController(0, 'ai');
    expect(fx(run(m, 4), 'use')).toMatchObject([{ kind: 'saw', alone: true }]);
    const own = mine([L, B, L, B, B]);
    choose(own, 'use');
    const heard: GameEvent[] = [];
    const act = player(own, 1, 60);
    while (fx(heard, 'use').length === 0) { act([]); heard.push(...own.step(1 / 60)); }
    expect(fx(heard, 'use')).toMatchObject([{ kind: 'saw', alone: false }]);
  });
  it('gives it back to a player who comes back before that', () => {
    const m = mine([L, B, L, B, B]);
    sawing(m, 4);
    const { k } = see(m).move!;
    m.setController(0, 'ai');
    m.setController(0, 'human');
    run(m, 1);
    expect(see(m).move!.k).toBeCloseTo(k, 6);
    expect(phone(m).do).toBe('move');
  });
  it('lets a player come back only between turns that are not half done', () => {
    const m = mine([L, B, L, B, B]);
    expect(m.view.atServeBoundary).toBe(true);
    m.setController(0, 'ai');
    until(m, phase('aim'));
    expect(m.view.atServeBoundary).toBe(false);
    until(m, (v) => v.phase.name === 'turn' && v.up === 2 || v.phase.name === 'over');
    expect(m.view.atServeBoundary).toBe(true);
  });
  it('sends phones only words they have, and screens only words there are', () => {
    const m = make({ seed: 3 });
    for (let i = 0; i < 90 * 60; i++) {
      if (i % 40 === 0) { choose(m, ['at:2', 'at:0', `item:${see(m).seats[0]!.items[0]?.id ?? 0}`, 'use'][(i / 40) % 4]!); m.input(0, { kind: 'reach', along: (i / 40) % 2 ? 1 : -1 }); }
      m.step(1 / 60);
      const { say } = phone(m);
      if (say) expect(PHONE_KEYS).toContain(say.key);
      expect(WORDS).toHaveProperty(see(m).say.key);
      const { call } = see(m);
      if (call) expect(WORDS).toHaveProperty(call.key);
    }
  });
});

describe('another screen', () => {
  const v = (o: Partial<ShellView> = {}): ShellView => ({ ...see(mine([L, B, L, B, B])), ...o });
  const move = (k: number, along: number) => ({ by: 0, job: 'saw' as const, part: 'saw' as const, id: 1, take: null, secret: false, at: null, age: 1, over: 0, says: null, as: null, force: 0, k, along, speed: 1, touch: false });
  it('sees what lies between two moments', () => {
    const a = v({ t: 1, phase: { name: 'turn', t: 1, sec: 0 }, move: move(0.2, -1), trigger: 0 });
    const b = { ...a, t: 2, phase: { name: 'turn' as const, t: 2, sec: 0 }, move: move(0.4, 1), trigger: 0.5, points: 100 };
    const got = blendShell(a, b, 0.5);
    expect(got).toMatchObject({ t: 1.5, phase: { t: 1.5 }, trigger: 0.25, points: a.points });
    expect(got.move!.k).toBeCloseTo(0.3);
    expect(got.move!.along).toBeCloseTo(0);
  });
  it('lets a clock run down, and never up', () => {
    const at = (clock: number | null): ShellView => ({ ...v(), clock });
    expect(blendShell(at(8), at(7), 0.5).clock).toBeCloseTo(7.5);
    expect(blendShell(at(1), at(20), 0.5).clock).toBe(1);
    expect(blendShell(at(1), at(null), 0.5).clock).toBe(1);
    expect(blendShell(at(null), at(20), 0.5).clock).toBeNull();
  });
  it('makes nothing up between two phases, loads or movements', () => {
    const a = v();
    expect(blendShell(a, { ...a, phase: { ...a.phase, name: 'aim' } }, 0.5)).toBe(a);
    expect(blendShell(a, { ...a, load: a.load + 1 }, 0.5)).toBe(a);
    expect(blendShell(a, { ...a, move: move(0.1, 1) }, 0.5)).toBe(a);
  });
});
