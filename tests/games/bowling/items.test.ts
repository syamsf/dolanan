import { beforeAll, describe, expect, it } from 'vitest';
import type { GameConfig, GameEvent, ItemKind } from '../../../src/core/game.ts';
import { pack } from '../../../src/core/online/wire.ts';
import { asBlocks, filledBy, ITEMS, spellOf, throughBox, troubleOf } from '../../../src/games/bowling/items.ts';
import { LANE, loadPhysics } from '../../../src/games/bowling/lane.ts';
import { BowlingMatch, type BowlingView } from '../../../src/games/bowling/match.ts';

beforeAll(loadPhysics);

const DT = 1 / 60;
const cfg = (o: Partial<GameConfig> = {}): GameConfig => ({ mode: 'singles', length: 3, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 3, items: true, ...o });
const seen = (m: BowlingMatch): BowlingView => m.view.scene as BowlingView;
type Fx = { type: 'fx'; name: string; data: any };
const fx = (all: readonly GameEvent[], name: string): any[] => all.filter((e): e is Fx => e.type === 'fx' && e.name === name).map((e) => e.data);

/** Goes on until `stop`, with everything that happened. `slot`'s balls are thrown by `throws`. */
function play(m: BowlingMatch, stop: (m: BowlingMatch) => boolean, throws?: (m: BowlingMatch, slot: number) => void, sec = 400): GameEvent[] {
  const all: GameEvent[] = [];
  for (let t = 0; t < sec; t += DT) {
    if (stop(m)) return all;
    const up = m.view.serveWaitSlot;
    if (throws && up !== null && m.view.phase === 'aim') throws(m, up);
    all.push(...m.step(DT));
  }
  throw new Error('it never came to that');
}
/** Holding just these, which nobody else could have given them. */
function give(m: BowlingMatch, slot: number, items: readonly ItemKind[], power = 0): void {
  const bag = (m as any).bags.of(slot);
  bag.held = [...items];
  bag.power = power;
}
const over = (m: BowlingMatch): boolean => m.view.winner !== null;
const straight = (m: BowlingMatch, slot: number): void => { m.input(slot, { kind: 'throw', power: 0.5, curve: 0 }); };
const FRIENDS = { mode: 'doubles', slots: [0, 1, 2], controllers: { 0: 'human', 1: 'human', 2: 'human' } } as const;

describe('off', () => {
  it('says nothing of items, and knows none', () => {
    const m = new BowlingMatch(cfg({ items: undefined }));
    m.input(0, { kind: 'use' });
    m.input(0, { kind: 'power' });
    expect(m.view.bags).toBeUndefined();
    expect('items' in seen(m)).toBe(false);
    m.dispose();
  });

  it('is the same match to the digit as with items nobody touches', () => {
    // The box is out of the way of a straight ball, and with the bar never used nothing is different.
    const run = (items?: true): string => {
      const m = new BowlingMatch(cfg({ ...FRIENDS, items, length: 3 }));
      const all = play(m, over, straight);
      m.dispose();
      return JSON.stringify(all.filter((e) => e.type === 'thrown'));
    };
    expect(run(true)).toBe(run());
  }, 30_000);
});

describe('the box', () => {
  it('stands at the edge, at the same place for everyone in a frame', () => {
    const m = new BowlingMatch(cfg({ ...FRIENDS }));
    const places = new Map<number, Set<number>>();
    play(m, over, (now, slot) => {
      const { items, frame } = seen(now);
      if (items!.box) places.set(frame, (places.get(frame) ?? new Set()).add(items!.box.x));
      straight(now, slot);
    });
    expect([...places.values()].map((s) => s.size)).toEqual([1, 1, 1]);
    for (const s of places.values()) for (const x of s) expect(Math.abs(x)).toBe(ITEMS.box.x);
    m.dispose();
  });

  it('is won by a ball that rolls through it, and is gone then; the next player finds it again', () => {
    const m = new BowlingMatch(cfg({ ...FRIENDS }));
    const { x } = seen(m).items!.box!;
    // Along the edge.
    for (let t = 0; t < 1.5; t += DT) { m.input(0, { kind: 'aim', move: x > 0 ? 1 : -1, turn: 0 }); m.step(DT); }
    straight(m, 0);
    const all = play(m, () => m.view.phase === 'show');
    const [won] = fx(all, 'box');
    expect(won).toMatchObject({ slot: 0 });
    expect(m.view.bags!.get(0)!.held).toEqual([won.item]);
    expect(m.view.bags!.get(0)!.power).toBeGreaterThanOrEqual(ITEMS.fill.box);
    expect(all).toContainEqual({ type: 'buzz', slot: 0, kind: 'item' });
    play(m, () => m.view.serveWaitSlot === 0 || m.view.serveWaitSlot === 1);
    if (m.view.serveWaitSlot === 0) expect(seen(m).items!.box).toBeNull(); // the second ball of the frame
    play(m, () => m.view.serveWaitSlot === 1, straight);
    expect(seen(m).items!.box).not.toBeNull();
    m.dispose();
  });

  it('is not there for someone who has no room', () => {
    const m = new BowlingMatch(cfg({ ...FRIENDS }));
    give(m, 1, ['fire', 'wind']);
    play(m, () => m.view.serveWaitSlot === 1, straight);
    expect(seen(m).items!.box).toBeNull();
    m.dispose();
  });

  it('is only met at its own place on the way', () => {
    const box = { x: 0.46, z: -12 };
    expect(throughBox({ x: 0.3, z: -11.95 }, { x: 0.3, z: -12.01 }, box)).toBe(true);
    expect(throughBox({ x: 0.2, z: -11.95 }, { x: 0.2, z: -12.01 }, box)).toBe(false);
    expect(throughBox({ x: 0.3, z: -12.01 }, { x: 0.3, z: -12.07 }, box)).toBe(false);
  });
});

describe('using them', () => {
  it('needs saying so, also while others play, and can be taken back', () => {
    const m = new BowlingMatch(cfg({ ...FRIENDS }));
    give(m, 1, ['fire']);
    m.input(1, { kind: 'use' });
    expect(m.view.bags!.get(1)!.set).toBe(true);
    m.input(1, { kind: 'use' });
    expect(m.view.bags!.get(1)!.set).toBeUndefined();
    play(m, () => m.view.serveWaitSlot === 1, straight);
    const all = play(m, () => m.view.phase === 'show', straight);
    expect(fx(all, 'used')).toEqual([]);
    expect(m.view.bags!.get(1)!.held).toEqual(['fire']);
    m.dispose();
  });

  it('Fire bursts, Twin rolls two', () => {
    const m = new BowlingMatch(cfg());
    give(m, 0, ['fire', 'twin']);
    m.input(0, { kind: 'use' });
    straight(m, 0);
    const start = play(m, () => m.view.phase === 'roll');
    expect(fx(start, 'used')).toEqual([{ slot: 0, items: ['fire', 'twin'], great: false, to: null }]);
    expect(seen(m).items).toMatchObject({ fire: 1, burst: false });
    expect(seen(m).items!.beside).toHaveLength(1);
    const rest = play(m, () => m.view.phase === 'show');
    expect(rest.some((e) => e.type === 'fx' && e.name === 'burst')).toBe(true);
    m.dispose();
  });

  it('Wind and Glue meet whoever is in front, with their next ball only', () => {
    const m = new BowlingMatch(cfg({ ...FRIENDS }));
    const at = m as any;
    at.rolls.set(2, [3, 3]);
    at.rolls.set(1, [1, 1]);
    give(m, 0, ['wind', 'glue']);
    m.input(0, { kind: 'use' });
    straight(m, 0);
    const all = play(m, () => m.view.phase === 'roll');
    expect(fx(all, 'used')[0].to).toBe(2);
    expect(seen(m).items).toMatchObject({ wind: 0, goo: [] }); // not on one's own ball
    m.dispose();
    const n = new BowlingMatch(cfg({ ...FRIENDS }));
    give(n, 0, ['wind', 'glue']);
    n.input(0, { kind: 'use' });
    const told = play(n, () => n.view.serveWaitSlot === 1, straight);
    n.step(DT);
    expect(fx(told, 'sent')).toEqual([{ slot: 1, from: [0], items: ['wind', 'glue'], blows: expect.any(Number) }]);
    expect(Math.abs(seen(n).items!.wind)).toBe(ITEMS.wind.push);
    expect(seen(n).items!.goo).toHaveLength(1);
    straight(n, 1);
    play(n, () => n.view.phase === 'aim' && n.view.serveWaitSlot !== null && seen(n).phase === 'aim' && !(n.view.serveWaitSlot === 1 && seen(n).ball === 0));
    expect(seen(n).items).toMatchObject({ wind: 0, goo: [] });
    n.dispose();
  });

  it('in the last frame the box has nothing for a rival who is done', () => {
    for (let seed = 1; seed < 8; seed++) {
      const m = new BowlingMatch(cfg({ ...FRIENDS, slots: [0, 1], length: 1, seed }));
      play(m, () => m.view.serveWaitSlot === 1, straight);
      const { x } = seen(m).items!.box!;
      for (let t = 0; t < 1.5; t += DT) { m.input(1, { kind: 'aim', move: x > 0 ? 1 : -1, turn: 0 }); m.step(DT); }
      straight(m, 1);
      const [won] = fx(play(m, () => m.view.phase === 'show'), 'box');
      expect(['fire', 'twin']).toContain(won.item);
      m.dispose();
    }
  });
});

describe('the bar and the golden ball', () => {
  it('is full about once in a game, however long', () => {
    for (const [frames, ways] of [[3, ['strike', 'open']], [5, ['spare', 'open', 'strike', 'open']], [10, ['open', 'spare', 'strike', 'open', 'open', 'spare', 'strike', 'open']]] as const) {
      const sum = ways.reduce((s, w) => s + filledBy(w, frames), 0);
      expect(sum).toBeGreaterThan(90);
      expect(sum).toBeLessThan(135);
    }
  });

  it('is raised only in one\u2019s own turn and with a full bar', () => {
    const m = new BowlingMatch(cfg({ ...FRIENDS }));
    m.input(0, { kind: 'power' });
    expect(m.view.bags!.get(0)!.great).toBeUndefined();
    give(m, 1, [], 100);
    m.input(1, { kind: 'power' });
    expect(m.view.bags!.get(1)!.great).toBeUndefined();
    give(m, 0, [], 100);
    m.input(0, { kind: 'power' });
    expect(m.view.bags!.get(0)!.great).toBe(true);
    expect(seen(m).items!.golden).toBe(true);
    expect(m.step(DT)).toContainEqual({ type: 'buzz', slot: 0, kind: 'full' });
    m.dispose();
  });

  const golden = (to: number, how: 'tilt' | 'aim'): { x: number; sec: number; m: BowlingMatch } => {
    const m = new BowlingMatch(cfg());
    give(m, 0, ['fire'], 100);
    m.input(0, { kind: 'power' });
    straight(m, 0);
    play(m, () => m.view.phase === 'roll');
    expect(m.view.steering).toBe(0);
    m.input(0, how === 'tilt' ? { kind: 'tilt', to } : { kind: 'aim', move: to as -1 | 1, turn: 0 });
    let sec = 0;
    while (seen(m).rolling!.pos.z > -LANE.head + 0.5) { m.step(DT); sec += DT; }
    return { x: seen(m).rolling!.pos.x, sec, m };
  };

  it('goes where the phone is tilted, or the arrow keys say, in slow motion', () => {
    for (const how of ['tilt', 'aim'] as const) for (const to of [-1, 1]) {
      const { x, sec, m } = golden(to, how);
      expect(x * to).toBeGreaterThan(0.3);
      expect(sec).toBeGreaterThan(3.8);
      expect(sec).toBeLessThan(6);
      const { held, power } = m.view.bags!.get(0)!;
      expect(held[0]).toBe('fire'); // the items are kept, and it may have rolled through the box
      expect(power).toBeLessThanOrEqual(ITEMS.fill.box);
      play(m, () => m.view.phase === 'show');
      expect(m.view.steering).toBeUndefined();
      m.dispose();
    }
  });
});

it('an arrow key that goes down before the golden ball does steers it too, and none goes on through a pause', () => {
  const at = (keys: (m: BowlingMatch) => void): number => {
    const m = new BowlingMatch(cfg());
    give(m, 0, [], 100);
    m.input(0, { kind: 'power' });
    keys(m);
    while (!(seen(m).phase === 'roll' && seen(m).rolling!.pos.z < -LANE.head + 0.5)) m.step(DT);
    const { x } = seen(m).rolling!.pos;
    m.dispose();
    return x;
  };
  const right = { kind: 'aim', move: 1, turn: 0 } as const;
  expect(at((m) => { straight(m, 0); m.step(DT); m.input(0, right); })).toBeGreaterThan(0.3);
  expect(at((m) => { m.input(0, right); straight(m, 0); })).toBeGreaterThan(0.3);
  expect(Math.abs(at((m) => { straight(m, 0); m.input(0, right); play(m, () => m.view.phase === 'roll'); m.setPaused(true); m.setPaused(false); }))).toBeLessThan(0.1);
});

describe('the computer', () => {
  it('wins, uses and sends them, and has its golden ball too', () => {
    const names = new Set<string>();
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 3; seed++) {
      const m = new BowlingMatch(cfg({ controllers: { 0: 'ai', 2: 'ai' }, difficulty: 'hard', length: 10, seed }));
      const all = play(m, over, undefined, 2000);
      for (const e of all) if (e.type === 'fx') names.add(e.name);
      for (const u of fx(all, 'used')) { for (const k of u.items) kinds.add(k); if (u.great) kinds.add('great'); }
      m.dispose();
    }
    expect([...names]).toEqual(expect.arrayContaining(['box', 'full', 'raised', 'used', 'sent', 'burst']));
    expect([...kinds].sort()).toEqual(['fire', 'glue', 'great', 'twin', 'wind']);
  }, 60_000);

  it('comes to the same when its turn is skipped', () => {
    const totals = [false, true].map((skip) => {
      const m = new BowlingMatch(cfg({ length: 3, seed: 9 }));
      give(m, 2, ['fire', 'twin'], 100);
      play(m, over, (now, slot) => { if (slot === 0) straight(now, 0); else if (skip) now.input(0, { kind: 'skip' }); });
      const { totals: t } = m.view;
      m.dispose();
      return t!.get(2);
    });
    expect(totals[0]).toBe(totals[1]);
  });
});

it('what they do together', () => {
  expect(spellOf(['fire', 'fire'], 0.1)).toEqual({ burst: 2 });
  expect(spellOf(['twin'], 0.1)).toEqual({ beside: [-ITEMS.twin] });
  expect(spellOf(['twin', 'twin'], -0.1)).toEqual({ beside: [ITEMS.twin, -ITEMS.twin] });
  expect(troubleOf(['wind', 'wind'], [0.1, 0])).toEqual({ wind: -ITEMS.wind.push * ITEMS.wind.twice });
  expect(troubleOf(['glue'], [0, 0.5])).toEqual({ goo: [{ x: 0, z: ITEMS.goo.z, size: 1 }] });
  expect(asBlocks([{ x: 0, z: -9, size: 1 }])).toHaveLength(3);
});

it('a moment for another screen stays below a packet and a half', () => {
  const m = new BowlingMatch(cfg());
  give(m, 0, ['twin', 'twin'], 40);
  m.input(0, { kind: 'use' });
  straight(m, 0);
  play(m, () => m.view.phase === 'roll');
  expect(pack(seen(m).items).length).toBeLessThan(420);
  m.dispose();
});
