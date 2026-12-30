import { describe, expect, it } from 'vitest';
import type { GameConfig, GameEvent, ItemKind } from '../../../src/core/game.ts';
import { rightAim } from '../../../src/games/archery/ai.ts';
import { balloonAt, course, pointsAt, type Target } from '../../../src/games/archery/course.ts';
import { aimAtBox, beside, boxAt, filledBy, ITEMS, rainAround, throughBox, troubleOf } from '../../../src/games/archery/items.ts';
import { crossing } from '../../../src/games/archery/course.ts';
import { intoHedge } from '../../../src/games/archery/outcome.ts';
import { ArcheryMatch, type ArcheryView } from '../../../src/games/archery/match.ts';

const DT = 1 / 60;
const cfg = (o: Partial<GameConfig> = {}): GameConfig => ({ mode: 'singles', length: 3, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 3, special: true, ...o });
const FRIENDS = { mode: 'doubles', slots: [0, 1, 2], controllers: { 0: 'human', 1: 'human', 2: 'human' } } as const;
const seen = (m: ArcheryMatch): ArcheryView => m.view.scene as ArcheryView;
type Fx = { type: 'fx'; name: string; data: any };
const fx = (all: readonly GameEvent[], name: string): any[] => all.filter((e): e is Fx => e.type === 'fx' && e.name === name).map((e) => e.data);
function give(m: ArcheryMatch, slot: number, items: readonly ItemKind[], power = 0): void {
  const bag = (m as any).bags.of(slot);
  bag.held = [...items];
  bag.power = power;
}
/** Goes on until `stop`; whoever has their turn shoots with `shoots`. */
function play(m: ArcheryMatch, stop: (m: ArcheryMatch) => boolean, shoots?: (m: ArcheryMatch, slot: number) => void, sec = 900): GameEvent[] {
  const all: GameEvent[] = [];
  for (let t = 0; t < sec; t += DT) {
    if (stop(m)) return all;
    const up = m.view.serveWaitSlot;
    if (shoots && up !== null) shoots(m, up);
    all.push(...m.step(DT));
  }
  throw new Error('it never came to that');
}
const over = (m: ArcheryMatch): boolean => m.view.winner !== null;
/** Right into the middle, as the wind blows now, or so far beside it, degrees. */
const well = (off = 0) => (m: ArcheryMatch, slot: number): void => {
  const v = seen(m);
  const pull = v.spec.kind === 'hedge' ? 0.47 : v.items?.most ?? 1;
  const aim = rightAim(v.spec, v.wind, v.clock, pull, v.spec.balloons ? () => v.centre : undefined);
  m.input(slot, { kind: 'loose', pull, yaw: aim.yaw + off, pitch: aim.pitch });
};
const ALL: Target[] = Array.from({ length: 40 }, (_, s) => course(s, 4)).flat();

describe('off', () => {
  it('says nothing of items, and is the same match as with items nobody touches', () => {
    const run = (special?: true): [string, ArcheryMatch] => {
      const m = new ArcheryMatch(cfg({ ...FRIENDS, special }));
      const all = play(m, over, well());
      return [JSON.stringify(all.filter((e) => e.type === 'arrow')), m];
    };
    const [off, m] = run();
    expect(m.view.bags).toBeUndefined();
    expect('items' in seen(m)).toBe(false);
    expect(run(true)[0]).toBe(off);
  });
});

describe('the box', () => {
  it('hangs where an arrow for the middle flies past it, and one through its middle counts 5 to 7', () => {
    for (const t of ALL) for (const roll of [0, 0.3, 0.7, 1]) {
      const pull = t.kind === 'hedge' ? 0.47 : 1;
      const box = boxAt(t, roll, pull);
      expect(box.y).toBeGreaterThan(1.2);
      const right = { aim: rightAim({ ...t, sway: 0 }, 0, 0, pull), pull, wind: 0 };
      expect(throughBox(right, t, box)).toBeNull();
      const a = { aim: aimAtBox(t, box, pull, 0), pull, wind: 0 };
      const at = throughBox(a, t, box);
      expect(at).toBeGreaterThan(0);
      if (t.balloons) continue;
      const hit = crossing(a, { ...t, sway: 0 }, 0)!;
      const points = pointsAt(Math.hypot(hit.dx, hit.dy));
      expect(points, `${t.kind} ${t.dist}`).toBeGreaterThanOrEqual(4);
      expect(points, `${t.kind} ${t.dist}`).toBeLessThanOrEqual(8);
    }
  });

  it('is won as the arrow gets there, and the arrow flies on; then it is gone until the next player', () => {
    const m = new ArcheryMatch(cfg({ ...FRIENDS }));
    const { spec, items } = seen(m);
    const aim = aimAtBox(spec, items!.box!, 1, 0);
    m.input(0, { kind: 'loose', pull: 1, ...aim });
    const all = play(m, () => m.view.phase === 'show');
    const [won] = fx(all, 'box');
    expect(m.view.bags!.get(0)!.held).toEqual([won.item]);
    expect(seen(m).result!.points).toBeGreaterThan(3);
    play(m, () => m.view.serveWaitSlot === 0);
    expect(seen(m).items!.box).toBeNull();
    play(m, () => m.view.serveWaitSlot === 1, well());
    expect(seen(m).items!.box).toEqual(items!.box);
  });
});

describe('what they do', () => {
  /** One arrow with these at the first target (15 m, no wind), so far beside the middle, degrees. */
  const shot = (items: readonly ItemKind[], off = 0, power = 0): { m: ArcheryMatch; all: GameEvent[]; total: number } => {
    const m = new ArcheryMatch(cfg({ ...FRIENDS }));
    give(m, 0, items, power);
    if (items.length > 0) m.input(0, { kind: 'use' });
    if (power) m.input(0, { kind: 'power' });
    well(off)(m, 0);
    const all = play(m, () => m.view.phase === 'show');
    return { m, all, total: m.view.totals!.get(0)! };
  };
  const OFF = 1.35; // about 35 cm at 15 m

  it('Fire: two rings better, two of them four, ten at most, and nothing for a miss', () => {
    const plain = shot([], OFF).total;
    expect(plain).toBeGreaterThan(3);
    expect(shot(['fire'], OFF).total).toBe(plain + 2);
    expect(shot(['fire', 'fire'], OFF).total).toBe(plain + 4);
    expect(shot(['fire']).total).toBe(10);
    expect(shot(['fire'], 8).total).toBe(0);
  });

  it('Fire goes through the hedge, and says where', () => {
    const seed = Array.from({ length: 60 }, (_, s) => s).find((s) => course(s, 3)[2]!.kind === 'hedge')!;
    for (const burns of [false, true]) {
      const m = new ArcheryMatch(cfg({ ...FRIENDS, slots: [0, 1], seed }));
      play(m, () => seen(m).target === 2 && m.view.serveWaitSlot !== null, well());
      const slot = m.view.serveWaitSlot!;
      if (burns) { give(m, slot, ['fire']); m.input(slot, { kind: 'use' }); } else give(m, slot, []);
      const { spec, wind, clock } = seen(m);
      const flat = rightAim({ ...spec, kind: 'still' }, wind, clock, 1);
      m.input(slot, { kind: 'loose', pull: 1, ...flat });
      const all = play(m, () => m.view.phase === 'show');
      expect(seen(m).result).toMatchObject(burns ? { hedge: false, points: 10 } : { hedge: true, points: 0 });
      expect(all.some((e) => e.type === 'fx' && e.name === 'burnt')).toBe(burns);
      if (burns) expect(seen(m).items!.hole!.z).toBeLessThan(-13);
    }
  });

  it('Twin: another arrow 60 cm beside it counts too, on the side of the middle; Mirage one on each', () => {
    const { total, m } = shot(['twin']);
    expect(total).toBe(10 + pointsAt(ITEMS.twin));
    expect(seen(m).stuck).toHaveLength(2);
    // Off to one side it is worth more than it would be on the other.
    expect(shot(['twin'], OFF).total).toBeGreaterThan(shot([], OFF).total + pointsAt(ITEMS.twin));
    expect(shot(['twin', 'twin']).total).toBe(10 + 2 * pointsAt(ITEMS.twin));
    const a = { aim: { yaw: 0, pitch: 0 }, pull: 1, wind: 0 };
    expect(beside(a, { dist: 15 } as Target, 0.3, 1)[0]!.aim.yaw).toBeLessThan(0);
    expect(beside(a, { dist: 15 } as Target, -0.3, 1)[0]!.aim.yaw).toBeGreaterThan(0);
  });

  it('Wind and Glue meet the next arrow of whoever is in front, and only that one', () => {
    const m = new ArcheryMatch(cfg({ ...FRIENDS }));
    give(m, 0, ['wind', 'glue']);
    m.input(0, { kind: 'use' });
    const told = play(m, () => m.view.serveWaitSlot === 1, well());
    expect(fx(told, 'used')[0]).toMatchObject({ slot: 0, to: 1 });
    expect(m.view.sent).toMatchObject({ slot: 1, from: [0], items: ['wind', 'glue'] });
    const v = seen(m);
    expect(Math.abs(v.wind)).toBeCloseTo(ITEMS.wind.at[15]!, 5);
    expect(v.items).toMatchObject({ most: 0.75, gusty: true });
    m.input(1, { kind: 'draw', pull: 1, yaw: 0, pitch: 0 });
    m.step(DT);
    expect(seen(m).pull).toBe(0.75);
    // Somebody who aims against it and higher still hits the middle.
    const { totals } = m.view;
    well()(m, 1);
    play(m, () => m.view.phase === 'show');
    expect(m.view.totals!.get(1)! - totals!.get(1)!).toBeGreaterThanOrEqual(9);
    play(m, () => m.view.serveWaitSlot === 1);
    expect(seen(m).wind + 0).toBe(0);
    expect(seen(m).items!.most).toBe(1);
  });

  it('two of Wind blow harder, at every distance more than a gust there', () => {
    for (const d of [15, 25, 30, 40]) {
      const [one, two] = [troubleOf(['wind'], { dist: d, kind: 'still' }, 0.9), troubleOf(['wind', 'wind'], { dist: d, kind: 'still' }, 0.9)];
      expect(two.air!.calm).toBeGreaterThan(one.air!.calm);
      expect(one.air!.calm).toBeGreaterThan(7);
      expect(one.blows).toBe(1);
    }
    expect(troubleOf([], { dist: 15, kind: 'still' }, 0.1)).toMatchObject({ air: null, most: 1, blows: 0 });
  });

  it('the rain: six more around it, two points each that hits, and the items are kept', () => {
    const { m, total, all } = shot(['fire'], 0, 100);
    const { rain } = seen(m).items!;
    expect(rain!.drops).toHaveLength(6);
    expect(total).toBe(10 + 2 * rain!.drops.filter((d) => d.hits).length);
    expect(total).toBe(22); // all of them, around the middle
    expect(fx(all, 'used')[0]).toMatchObject({ great: true });
    expect(m.view.bags!.get(0)).toMatchObject({ held: ['fire'], set: true });
    expect(shot(['fire'], 9, 100).total).toBeLessThanOrEqual(12);
    play(m, () => m.view.serveWaitSlot === 0);
    expect(seen(m).stuck).toHaveLength(7);
  });

  it('falls around where the first one was, never twice the same', () => {
    let n = 0;
    const rng = (): number => (n = (n + 0.618) % 1);
    const [a, b] = [rainAround(0.1, 0.2, rng), rainAround(0.1, 0.2, rng)];
    expect(a).not.toEqual(b);
    for (const d of a) expect(Math.hypot(d.dx - 0.1, d.dy - 0.2)).toBeLessThanOrEqual(ITEMS.rain.around + 1e-9);
    expect(rainAround(0.9, 0, rng).some((d) => !d.hits)).toBe(true);
  });
});

describe('where it is not a plain target', () => {
  const at = (kind: string, no: number): { m: ArcheryMatch; slot: number } => {
    const seed = Array.from({ length: 200 }, (_, s) => s).find((s) => course(s, 3)[no]!.kind === kind)!;
    const m = new ArcheryMatch(cfg({ ...FRIENDS, slots: [0, 1], seed }));
    play(m, () => seen(m).target === no && m.view.serveWaitSlot !== null, well());
    return { m, slot: m.view.serveWaitSlot! };
  };
  const rain = (m: ArcheryMatch, slot: number): void => { give(m, slot, [], 100); m.input(slot, { kind: 'power' }); };

  it('the rain comes down around an arrow that hit no balloon, and pops those it meets as it gets there', () => {
    const { m, slot } = at('balloons', 1);
    rain(m, slot);
    const { spec, wind, clock } = seen(m);
    const last = balloonAt(spec, 4, clock, wind);
    const aim = rightAim(spec, wind, clock, 1, () => ({ ...last, x: last.x + 0.75 }));
    m.input(slot, { kind: 'loose', pull: 1, ...aim });
    play(m, () => m.view.phase === 'show');
    const { drops } = seen(m).items!.rain!;
    for (const d of drops) expect(d.dx).toBeGreaterThan(1.5); // beside the outermost, not in the middle of them
    const hit = drops.filter((d) => d.hits);
    expect(seen(m).popped).toHaveLength(0);
    play(m, () => m.view.phase !== 'show' || seen(m).items!.rain!.sec > 0.85);
    expect(seen(m).popped).toHaveLength(hit.length);
  });

  it('the hedge does not stop the rain', () => {
    const { m, slot } = at('hedge', 2);
    rain(m, slot);
    const { spec, wind, clock } = seen(m);
    m.input(slot, { kind: 'loose', pull: 1, ...rightAim({ ...spec, kind: 'still' }, wind, clock, 1) });
    const before = m.view.totals!.get(slot)!;
    play(m, () => m.view.phase === 'show');
    expect(seen(m).result!.hedge).toBe(true);
    expect(m.view.totals!.get(slot)! - before).toBe(12);
  });

  it('Glue is felt at the hedge too: one has to aim higher, and still can hit the middle', () => {
    for (const glue of [['glue'], ['glue', 'glue']] as const) {
      const { most } = troubleOf(glue, { dist: 30, kind: 'hedge' }, 0);
      expect(most).toBeLessThan(0.45);
      for (const t of ALL.filter((x) => x.kind === 'hedge')) {
        const [usual, short] = [rightAim(t, 0, 0, 0.47), rightAim(t, 0, 0, most)];
        expect(short.pitch).toBeGreaterThan(usual.pitch + 0.5);
        expect(intoHedge({ aim: short, pull: most, wind: 0 }, t)).toBeNull();
      }
    }
  });

  it('a box that is not to be seen while aiming cannot be won', () => {
    const m = new ArcheryMatch(cfg({ ...FRIENDS }));
    const { box } = seen(m).items!;
    give(m, 0, ['fire', 'twin']);
    m.input(0, { kind: 'loose', pull: 1, yaw: 40, pitch: 0 }); // one gone
    give(m, 0, ['fire', 'twin']);
    play(m, () => m.view.serveWaitSlot === 0);
    expect(seen(m).items!.box).toBeNull();
    m.input(0, { kind: 'use' });
    m.input(0, { kind: 'loose', pull: 1, ...aimAtBox(seen(m).spec, box!, 1, 0) });
    m.step(DT);
    expect(seen(m).items!.box).toBeNull();
    const all = play(m, () => m.view.phase === 'show');
    expect(fx(all, 'box')).toEqual([]);
  });
});

describe('the bar', () => {
  const at = (m: ArcheryMatch, pitch: number, pull: number, sec: number): GameEvent[] => {
    const all: GameEvent[] = [];
    for (let t = 0; t < sec; t += DT) { m.input(0, { kind: 'draw', pull, yaw: 0, pitch }); all.push(...m.step(DT)); }
    return all;
  };
  it('is made the rain by a full pull at the sky, held for a moment', () => {
    const m = new ArcheryMatch(cfg());
    give(m, 0, [], 90);
    at(m, 50, 1, 1);
    expect(m.view.bags!.get(0)!.great).toBeUndefined(); // not full
    give(m, 0, [], 100);
    at(m, 10, 1, 1);
    at(m, 50, 0.6, 1);
    at(m, 50, 1, 0.2);
    at(m, 10, 1, 0.1);
    at(m, 50, 1, 0.3);
    expect(m.view.bags!.get(0)!.great).toBeUndefined();
    const all = at(m, 50, 1, 0.3);
    expect(m.view.bags!.get(0)!.great).toBe(true);
    expect(all).toContainEqual({ type: 'buzz', slot: 0, kind: 'full' });
    expect(seen(m).items!.great).toBe(true);
    // Down again and shot, all in the same pull.
    well()(m, 0);
    play(m, () => m.view.phase === 'show');
    expect(seen(m).items!.rain).not.toBeNull();
  });

  it('is full about once in a game', () => {
    for (const targets of [2, 3, 4]) {
      const sum = (points: number): number => targets * 3 * filledBy(points, targets * 3);
      for (const p of [10, 8, 3]) {
        expect(sum(p)).toBeGreaterThan(115);
        expect(sum(p)).toBeLessThan(240);
      }
    }
  });
});

describe('the computer', () => {
  it('wins, uses and sends them, and has the rain too', () => {
    const [names, kinds] = [new Set<string>(), new Set<string>()];
    for (let seed = 1; seed <= 12; seed++) {
      const m = new ArcheryMatch(cfg({ controllers: { 0: 'ai', 2: 'ai' }, difficulty: 'hard', length: 4, seed }));
      for (const e of play(m, over)) {
        if (e.type !== 'fx') continue;
        names.add(e.name);
        if (e.name === 'used') { const u = (e as Fx).data; for (const k of u.items) kinds.add(k); if (u.great) kinds.add('great'); }
      }
    }
    expect([...names]).toEqual(expect.arrayContaining(['box', 'full', 'raised', 'used', 'sent']));
    expect([...kinds].sort()).toEqual(['fire', 'glue', 'great', 'twin', 'wind']);
  });

  it('comes to the same when its turn is skipped', () => {
    const totals = [false, true].map((skip) => {
      const m = new ArcheryMatch(cfg({ seed: 9 }));
      give(m, 2, ['fire', 'twin'], 100);
      play(m, over, (now, slot) => { if (slot === 0) well()(now, 0); else if (skip) now.input(0, { kind: 'skip' }); });
      return m.view.totals!.get(2);
    });
    expect(totals[0]).toBe(totals[1]);
  });
});
