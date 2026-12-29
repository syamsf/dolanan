import { describe, expect, it } from 'vitest';
import type { GameConfig, GameEvent, ItemKind } from '../../../src/core/game.ts';
import { createRng } from '../../../src/core/rng.ts';
import { v3, type Vec3 } from '../../../src/core/vec.ts';
import { blendBadminton } from '../../../src/games/badminton/blend.ts';
import { boxSteer, cast, firePace, ITEMS, pickItem, placeBox, spellOf, throughBox } from '../../../src/games/badminton/items.ts';
import { badmintonRules } from '../../../src/games/badminton/index.ts';
import { BadmintonMatch, type BadmintonSceneView } from '../../../src/games/badminton/match.ts';
import { resolveShot, solveShuttle } from '../../../src/games/badminton/shots.ts';
import { simulateShuttle, type Shuttle } from '../../../src/games/badminton/shuttle.ts';

const STEP = 1 / 120;
const match = (over: Partial<GameConfig> = {}): BadmintonMatch =>
  new BadmintonMatch({ mode: 'singles', length: 11, controllers: { 0: 'human', 2: 'human' }, difficulty: 'normal', seed: 3, special: true, ...over });
const scene = (m: BadmintonMatch): BadmintonSceneView => m.view.scene as BadmintonSceneView;
/** What both sides hold; '!' when it is set. */
const held = (m: BadmintonMatch): string[] => m.view.hudScore.items!.map((i) => i.held.join(' ') + (i.set ? '!' : ''));
interface Inside { held: ItemKind[]; set: boolean; power: number; great: boolean }
const sidesOf = (m: BadmintonMatch): Inside[] => (m as unknown as { items: { sides: Inside[] } }).items.sides;
/** What a side has won before. */
const give = (m: BadmintonMatch, team: 0 | 1, ...items: ItemKind[]): void => {
  Object.assign(sidesOf(m)[team]!, { held: items, set: false });
};
/** Holds it, and has pressed the button. */
const armed = (m: BadmintonMatch, ...items: ItemKind[]): void => {
  give(m, 0, ...items);
  m.input(0, { kind: 'use' });
  m.step(STEP);
};
function run(m: BadmintonMatch, sec: number, until?: (e: GameEvent) => boolean): GameEvent[] {
  const out: GameEvent[] = [];
  for (let i = 0; i < sec / STEP; i++) {
    const ev = m.step(STEP);
    out.push(...ev);
    if (until && ev.some(until)) break;
  }
  return out;
}
const fx = (ev: readonly GameEvent[], name: string) => ev.filter((e) => e.type === 'fx' && e.name === name);
/** `slot` sends it right through the box, and it comes down on the other side. */
function take(m: BadmintonMatch, slot: 0 | 2): GameEvent[] {
  const way = slot === 0 ? -1 : 1;
  m.forTest_launch(slot, { pos: v3(2, 5, -0.1 * way), vel: v3(0, 0, 20 * way) }); // the serve goes over
  m.step(STEP);
  m.step(STEP);
  const { x, y } = scene(m).box!;
  m.forTest_launch(slot, { pos: v3(x, y, -0.3 * way), vel: v3(0, 0, 20 * way) });
  return run(m, 0.1);
}
/** A lift that comes down deep on the side of `to`, who swings at the best moment. */
function returned(m: BadmintonMatch, to: 0 | 2, ageSec = 0, power = 0.7): GameEvent[] {
  const z = to === 0 ? 1 : -1;
  m.forTest_launch(to === 0 ? 2 : 0, solveShuttle(v3(2.2, 1, -4 * z), v3(2.2, 0, 5.8 * z), 'lift'));
  const { inSec } = m.view.contact!;
  const ev = run(m, inSec + ageSec);
  m.input(to, { kind: 'swing', ageSec, power, side: 'fore', steer: 1 });
  return [...ev, ...run(m, 0.3)];
}
/** Team 0 wins the point: what they send comes down where nobody swings. */
function returnedNot(m: BadmintonMatch): void {
  m.forTest_launch(0, solveShuttle(v3(0, 2.3, 4), v3(0, 0, -4), 'smash'));
}
const fly = (s: Shuttle): { sec: number; at: Vec3; top: number } => {
  let [sec, top] = [0, 0];
  const now = { ...s, pos: { ...s.pos }, vel: { ...s.vel } };
  simulateShuttle(now, 10, (b, t) => { sec = t; top = Math.max(top, b.pos.y); });
  return { sec, at: now.pos, top };
};

describe('a shuttle with a higher pace', () => {
  it('flies the same way in less time', () => {
    for (const shot of ['smash', 'clear', 'drop', 'lift'] as const) {
      const s = solveShuttle(v3(1, 2.3, 4), v3(-1, 0, -4.5), shot);
      const [plain, quick] = [fly(s), fly({ ...s, pace: 1.5 })];
      expect(quick.sec * 1.5, shot).toBeCloseTo(plain.sec, 1);
      expect(Math.hypot(quick.at.x - plain.at.x, quick.at.z - plain.at.z), shot).toBeLessThan(0.08);
      expect(quick.top, shot).toBeCloseTo(plain.top, 1);
    }
  });

  it('is Fire\u2019s: 1.6 times as fast, but never down in less than 0.5 s', () => {
    const clear = solveShuttle(v3(0, 2.3, 5), v3(0, 0, -6), 'clear');
    expect(firePace(clear)).toBe(ITEMS.fire.pace);
    expect(firePace(solveShuttle(v3(0, 2.4, 4.5), v3(0, 0, -4), 'smash')), 'one from the middle').toBeGreaterThan(1.15);
    for (const z of [1.5, 3, 5]) {
      const smash = solveShuttle(v3(0, 2.5, z), v3(0, 0, -4), 'smash');
      const pace = firePace(smash);
      expect(pace).toBeGreaterThanOrEqual(1);
      expect(fly({ ...smash, pace }).sec).toBeGreaterThanOrEqual(Math.min(fly(smash).sec, ITEMS.fire.least) - 0.02);
    }
  });

  it('keeps it between two moments', () => {
    const a = { shuttle: { pos: v3(0, 2, 1), vel: v3(0, 0, -5), pace: 1.4 }, players: [], phase: 'rally' as const };
    expect(blendBadminton(a, { ...a, shuttle: { ...a.shuttle, pos: v3(0, 2, 0) } }, 0.5).shuttle).toEqual({ pos: v3(0, 2, 0.5), vel: v3(0, 0, -5), pace: 1.4 });
  });
});

describe('the box', () => {
  it('hangs over the net, low or high, where a shot can go', () => {
    const rng = createRng(1);
    const all = Array.from({ length: 300 }, () => placeBox(rng));
    for (const b of all) {
      expect(Math.abs(b.x)).toBeLessThanOrEqual(ITEMS.box.wide);
      expect([ITEMS.box.low, ITEMS.box.high]).toContain(b.y);
    }
    const high = all.filter((b) => b.y === ITEMS.box.high).length;
    expect(high).toBeGreaterThan(50);
    expect(high).toBeLessThan(150);
  });

  it('is hit by what crosses the net inside it, from either side', () => {
    const box = { x: 1, y: 2 };
    expect(throughBox(v3(1, 2, 0.2), v3(1, 2, -0.2), box)).toBe(true);
    expect(throughBox(v3(0.5, 2.5, -0.1), v3(0.6, 2.5, 0.1), box)).toBe(true);
    expect(throughBox(v3(1, 2, 0.4), v3(1, 2, 0.2), box), 'not there yet').toBe(false);
    expect(throughBox(v3(0, 2, 0.2), v3(0, 2, -0.2), box), 'beside it').toBe(false);
    expect(throughBox(v3(1, 3, 0.2), v3(1, 3, -0.2), box), 'over it').toBe(false);
  });

  it('is where a computer can aim, with the shots that people have', () => {
    const rng = createRng(2);
    let found = 0;
    for (let i = 0; i < 40; i++) {
      const box = placeBox(rng);
      const team = (i % 2) as 0 | 1;
      const from = v3(rng() * 3 - 1.5, 2.3, (team === 0 ? 1 : -1) * (3 + rng() * 2));
      const plan = boxSteer(from, box.y > 3 ? 'clear' : 'smash', 0.7, team, 'singles', box);
      if (plan === null) continue;
      found++;
      expect(Math.abs(plan)).toBeLessThanOrEqual(1);
      const { launch } = resolveShot({ dt: 0, power: 0.7, hitPos: from, team, mode: 'singles', shot: box.y > 3 ? 'clear' : 'smash', steer: plan }, rng)!;
      let hit = false;
      let last = { ...launch.pos };
      simulateShuttle(launch, 5, (s) => { hit ||= throughBox(last, s.pos, box); last = { ...s.pos }; });
      expect(hit).toBe(true);
    }
    expect(found).toBeGreaterThan(20);
  });
});

describe('what the box gives', () => {
  const share = (behind: number): Record<string, number> => {
    const [rng, n] = [createRng(4), {} as Record<string, number>];
    for (let k = 0; k < 4000; k++) { const item = pickItem(rng, behind); n[item] = (n[item] ?? 0) + 1 / 4000; }
    return n;
  };
  it('is any of the four, and Fire or Twin more often to a side far behind', () => {
    for (const k of ['fire', 'wind', 'twin', 'glue']) for (const behind of [-8, 0, 2]) expect(share(behind)[k], k).toBeCloseTo(0.25, 1);
    const far = share(3);
    expect(far.fire! + far.twin!).toBeCloseTo(0.75, 1);
    expect(far.glue).toBeGreaterThan(0.08);
  });
});

describe('what a hit with items does to the shuttle', () => {
  const sent = (...items: ItemKind[]) => {
    const launch = solveShuttle(v3(1, 1, 4.5), v3(-1.5, 0, -5.5), 'lift');
    const plain = fly(launch);
    const decoys = cast(spellOf(items), launch, v3(-1.5, 0, -5.5), 'lift', 'singles');
    return { launch, plain, decoys, now: fly(launch) };
  };
  it('Wind swerves to both sides and comes down where it was sent, in the same time', () => {
    const { launch, plain, now } = sent('wind');
    const off: number[] = [];
    const straight = solveShuttle(v3(1, 1, 4.5), v3(-1.5, 0, -5.5), 'lift');
    const xs: number[] = [];
    simulateShuttle(straight, 10, (b) => { xs.push(b.pos.x); });
    let k = 0;
    simulateShuttle({ ...launch, pos: { ...launch.pos }, vel: { ...launch.vel } }, 10, (b) => { off.push(b.pos.x - xs[k++]!); });
    expect(Math.max(...off)).toBeCloseTo(ITEMS.wind.size, 1);
    expect(Math.min(...off)).toBeCloseTo(-ITEMS.wind.size, 1);
    expect(now.sec).toBeCloseTo(plain.sec, 2);
    expect(Math.hypot(now.at.x - plain.at.x, now.at.z - plain.at.z)).toBeLessThan(0.1);
  });
  it('Twin has a false one, Storm and Mirage two, and they go elsewhere on the court', () => {
    for (const [items, n] of [[['twin'], 1], [['twin', 'fire'], 1], [['twin', 'wind'], 2], [['twin', 'twin'], 2], [['fire', 'glue'], 0]] as [ItemKind[], number][]) {
      const { decoys, now } = sent(...items);
      expect(decoys, items.join(' ')).toHaveLength(n);
      const places = [now, ...decoys.map(fly)].map((f) => f.at.x);
      for (const [i, x] of places.entries()) {
        expect(Math.abs(x)).toBeLessThan(2.59);
        for (const y of places.slice(i + 1)) expect(Math.abs(x - y)).toBeGreaterThan(1);
      }
    }
  });
  it('Meteor is faster than Fire, which is faster than none', () => {
    const [meteor, fire, none] = [sent('fire', 'fire'), sent('fire'), sent('glue')].map((x) => x.now.sec) as [number, number, number];
    expect(none / fire).toBeCloseTo(1.6, 1);
    expect(none / meteor).toBeCloseTo(1.9, 1);
  });
});

describe('badminton with items', () => {
  it('has none of it when they are off', () => {
    const m = match({ special: undefined, controllers: {} });
    const ev = run(m, 60);
    expect(m.view.hudScore).not.toHaveProperty('items');
    expect(scene(m)).not.toHaveProperty('box');
    expect([...fx(ev, 'box'), ...fx(ev, 'used')]).toEqual([]);
    expect(ev.some((e) => e.type === 'hit' && e.items !== undefined)).toBe(false);
  });

  it.each([0, 2] as const)('whoever sends the shuttle through the box has the item: %i', (slot) => {
    const m = match();
    expect(held(m)).toEqual(['', '']);
    const at = { ...scene(m).box! };
    const ev = take(m, slot);
    const [got] = fx(ev, 'box');
    const { item } = (got as unknown as { data: { item: ItemKind } }).data;
    expect(got).toEqual({ type: 'fx', name: 'box', pos: v3(at.x, at.y, 0), data: { slot, item } });
    expect(ev).toContainEqual({ type: 'buzz', slot, kind: 'item' });
    expect(held(m)).toEqual(slot === 0 ? [item, ''] : ['', item]);
    expect(scene(m).box, 'it is gone').toBeNull();
  });

  it('is shut until the serve is over the net, and stays when the serve goes through it', () => {
    const m = match();
    const { x, y, shut } = scene(m).box!;
    expect(shut).toBe(true);
    m.forTest_launch(0, { pos: v3(x, y, 0.3), vel: v3(0, 0, -20) });
    const ev = run(m, 0.1);
    expect(fx(ev, 'box')).toEqual([]);
    expect(held(m)).toEqual(['', '']);
    expect(scene(m).box).toEqual({ x, y });
  });

  it('a new one comes after 4 s, or with the next point', () => {
    const m = match();
    take(m, 0);
    let sec = 0.1;
    for (; !scene(m).box && sec < 10; sec += STEP) {
      if (m.view.phase === 'serveWait') break;
      m.step(STEP);
    }
    expect(scene(m).box).not.toBeNull();
    expect(sec).toBeLessThan(4.1);
    const places = new Set<string>();
    const all = match({ controllers: {} });
    for (let i = 0; i < 120 * 120; i++) {
      all.step(STEP);
      if (all.view.phase === 'serveWait') places.add(JSON.stringify(scene(all).box));
    }
    expect(places.size).toBeGreaterThan(5);
    expect(places.has('null')).toBe(false);
  });

  it('a side has room for two, and the box stays for the other one then', () => {
    const m = match();
    give(m, 0, 'glue', 'wind');
    take(m, 0);
    expect(held(m)[0]).toBe('glue wind');
    expect(scene(m).box).not.toBeNull();
    take(m, 2);
    expect(held(m)[1]).not.toBe('');
  });

  it('nothing goes off before its player says so, and they can take it back', () => {
    const m = match();
    give(m, 0, 'fire');
    expect(returned(m, 0).find((e) => e.type === 'hit')).not.toHaveProperty('items');
    const press = (): void => { m.input(0, { kind: 'use' }); m.step(STEP); };
    press();
    expect(held(m)).toEqual(['fire!', '']);
    press();
    expect(held(m)).toEqual(['fire', '']);
    press();
    expect(returned(m, 0).find((e) => e.type === 'hit')).toMatchObject({ slot: 0, items: ['fire'], hard: true });
    expect(held(m)).toEqual(['', '']);
    expect(scene(m).shuttle!.pace).toBeGreaterThan(1);
    press();
    expect(held(m), 'there is nothing to use').toEqual(['', '']);
    expect(returned(m, 0).find((e) => e.type === 'hit')).not.toHaveProperty('items');
    expect(scene(m).shuttle!.pace).toBeUndefined();
  });

  it('another side can\u2019t press for them', () => {
    const m = match();
    give(m, 0, 'fire');
    m.input(2, { kind: 'use' });
    m.step(STEP);
    expect(held(m)).toEqual(['fire', '']);
  });

  it('with an older app, which has no button, it goes off by itself', () => {
    const m = match();
    m.setButtonless!([0]);
    take(m, 0);
    expect(held(m)[0]).toMatch(/!$/);
    expect(returned(m, 0).find((e) => e.type === 'hit')).toHaveProperty('items');
    const other = match();
    other.setButtonless!([0]);
    take(other, 2);
    expect(held(other)[1]).not.toMatch(/!$/);
  });

  it('what somebody kept is used as well once their side has no button left', () => {
    const m = match();
    give(m, 0, 'fire', 'glue');
    m.setButtonless!([2]);
    expect(held(m)[0]).toBe('fire glue');
    m.setButtonless!([0]);
    expect(held(m)[0]).toBe('fire glue!');
  });

  it('a press holds when another item is won just after it', () => {
    const m = match();
    armed(m, 'fire');
    take(m, 0);
    expect(held(m)[0]).toMatch(/^fire \w+!$/);
  });

  it('two at once are a mix', () => {
    const m = match();
    armed(m, 'fire', 'glue');
    const ev = returned(m, 0);
    expect(ev.find((e) => e.type === 'hit')).toMatchObject({ items: ['fire', 'glue'] });
    expect(fx(ev, 'used')).toEqual([expect.objectContaining({ data: { items: ['fire', 'glue'] } })]);
    expect(scene(m).glued).toBe(1);
    expect(scene(m).shuttle!.pace).toBeGreaterThan(1);
    expect(held(m)).toEqual(['', '']);
  });

  it('a meteor is a smash whenever it is met high enough', () => {
    const m = match();
    armed(m, 'fire', 'fire');
    m.forTest_launch(2, solveShuttle(v3(0, 1, -4), v3(0, 0, 5.8), 'lift'));
    const coming = { ...scene(m).shuttle! };
    let high = 0;
    simulateShuttle(coming, 5, (b, t) => { high = t; return b.vel.y < 0 && b.pos.z > 0 && b.pos.y < 2.3; });
    (m as unknown as { owner: { contactTime: number }; t: number }).owner.contactTime = (m as unknown as { t: number }).t + high;
    run(m, high);
    expect(m.view.ball!.y).toBeGreaterThan(2);
    m.input(0, { kind: 'swing', ageSec: 0, power: 0.4, side: 'fore', drop: true });
    expect(run(m, 0.4).find((e) => e.type === 'hit')).toMatchObject({ kind: 'smash', items: ['fire', 'fire'] });
  });

  it('Glue puts whoever has to answer it off balance, unless their timing is perfect', () => {
    const answer = (off: number, ...items: ItemKind[]): GameEvent | undefined => {
      const m = match();
      if (items.length > 0) armed(m, ...items);
      returned(m, 0, 0, 0.5);
      run(m, m.view.contact!.inSec + off);
      m.input(2, { kind: 'swing', ageSec: 0, power: 0.7, side: 'fore' });
      return run(m, 0.1).find((e) => e.type === 'hit');
    };
    expect(answer(0.1)).not.toMatchObject({ kind: 'offBalance' });
    expect(answer(0.1, 'glue')).toMatchObject({ slot: 2, kind: 'offBalance' });
    expect(answer(0, 'glue')).not.toMatchObject({ kind: 'offBalance' });
  });

  it('nobody is told when a shuttle comes that swerves, or that has false ones until they are gone', () => {
    const watch = (...items: ItemKind[]): { hidden: number; decoys: number; over: number } => {
      const m = match();
      armed(m, ...items);
      returned(m, 0, 0, 0.5);
      const n = { hidden: 0, decoys: 0, over: 0 };
      for (let i = 0; i < 1.2 / STEP && m.view.phase === 'rally' && m.view.contact!.inSec > 0; i++) {
        const { view } = m;
        const depth = -view.ball!.z;
        if (view.contact!.hidden) { n.hidden++; n.over = Math.max(n.over, depth); expect(view.landing).toBeNull(); }
        if (scene(m).decoys) { n.decoys++; expect(view.contact!.hidden).toBe(true); }
        m.step(STEP);
      }
      expect(scene(m).decoys).toBeUndefined();
      return n;
    };
    expect(watch('fire')).toEqual({ hidden: 0, decoys: 0, over: 0 });
    const [twin, mirage, wind] = [watch('twin'), watch('twin', 'twin'), watch('wind')];
    expect(twin.decoys).toBeGreaterThan(10);
    expect(twin.over).toBeGreaterThan(0.8);
    expect(twin.over).toBeLessThanOrEqual(1.1);
    expect(mirage.over).toBeGreaterThan(2.2);
    expect(mirage.over).toBeLessThanOrEqual(2.6);
    const drop = match();
    armed(drop, 'twin', 'twin');
    drop.forTest_launch(2, solveShuttle(v3(1, 1, -4), v3(1, 0, 5.8), 'lift'));
    run(drop, drop.view.contact!.inSec);
    drop.input(0, { kind: 'swing', ageSec: 0, power: 0.2, side: 'fore', drop: true });
    run(drop, 0.5, (e) => e.type === 'hit');
    expect(drop.view.contact!.slot).toBe(2);
    run(drop, drop.view.contact!.inSec - 0.2);
    expect(drop.view.contact!.hidden, 'a drop has its ring at the last moment').toBeUndefined();
    expect(wind.decoys).toBe(0);
    expect(wind.over).toBeGreaterThan(2);
  });

  it('it is as fast for a swing that came late over the internet', () => {
    const [now, late] = [match({ screenDelay: 0.2 }), match({ screenDelay: 0.2 })];
    for (const m of [now, late]) armed(m, 'fire', 'twin');
    const at = [returned(now, 0, 0.2), returned(late, 0, 0.35)].map((ev) => ev.find((e) => e.type === 'hit'));
    for (const e of at) expect(e).toMatchObject({ items: ['fire', 'twin'] });
    for (const m of [now, late]) expect(scene(m).shuttle!.pace).toBeGreaterThan(1);
  });

  it.each([['human', 'fire'], ['ai', 'fire'], ['human', 'wind'], ['ai', 'wind']] as const)('who has to answer it is met where it comes: %s, %s', (who, item) => {
    const m = match({ controllers: { 0: 'human', 2: who }, difficulty: 'hard' });
    armed(m, item);
    expect(returned(m, 0).some((e) => e.type === 'hit' && e.items)).toBe(true);
    const c = m.view.contact!;
    expect(c.slot).toBe(2);
    const plain = { ...scene(m).shuttle! };
    simulateShuttle(plain, c.inSec, () => {});
    expect(Math.hypot(plain.pos.x - c.pos.x, plain.pos.y - c.pos.y, plain.pos.z - c.pos.z)).toBeLessThan(0.25);
  });

  it('is there in the replay of the point it won, with its sound after the hit', () => {
    const m = match();
    armed(m, 'fire');
    const ev = returned(m, 0, 0, 0.5);
    expect(ev.find((e) => e.type === 'hit'), 'a smash would be shown anyway').not.toHaveProperty('kind');
    expect(ev.findIndex((e) => e.type === 'fx' && e.name === 'used')).toBeGreaterThan(ev.findIndex((e) => e.type === 'hit'));
    let replay = false;
    for (let i = 0; i < 8 / STEP; i++) { m.step(STEP); replay ||= m.view.replay != null; }
    expect(m.view.phase === 'serveWait' && replay).toBe(true);
  });

  it('stays with its side when the computer takes over a player and gives them back', () => {
    const m = match();
    armed(m, 'fire');
    m.setController(0, 'ai');
    expect(held(m)).toEqual(['fire!', '']);
    m.setController(0, 'human');
    expect(returned(m, 0).find((e) => e.type === 'hit')).toMatchObject({ slot: 0, items: ['fire'] });
    expect(held(m)).toEqual(['', '']);
  });

  it('works also where the match stands still for a swing', () => {
    const m = match();
    m.setReach(0, { delay: 0.1, transit: 0.3, waits: true, stands: true });
    armed(m, 'fire');
    m.forTest_launch(2, solveShuttle(v3(2.2, 1, -4), v3(2.2, 0, 5.8), 'lift'));
    run(m, m.view.contact!.inSec + 0.2);
    m.input(0, { kind: 'swing', ageSec: 0.1, power: 0.7, side: 'fore', steer: 1 });
    expect(run(m, 0.4).find((e) => e.type === 'hit')).toMatchObject({ slot: 0, items: ['fire'] });
    expect(scene(m).shuttle!.pace).toBeGreaterThan(1);
  });

  it('is kept from point to point, and not spent on a serve', () => {
    const m = match();
    armed(m, 'wind');
    returnedNot(m);
    for (let i = 0; i < 30 / STEP && m.view.phase !== 'serveWait'; i++) m.step(STEP);
    expect(m.view.serveWaitSlot).toBe(0);
    expect(held(m)).toEqual(['wind!', '']);
    run(m, 0.5);
    m.input(0, { kind: 'swing', ageSec: 0, power: 0.8, side: 'fore' });
    expect(run(m, 0.5, (e) => e.type === 'hit').find((e) => e.type === 'hit')).toMatchObject({ label: 'SERVE' });
    expect(held(m)).toEqual(['wind!', '']);
  });

  it('belongs to both partners in doubles', () => {
    const m = match({ mode: 'doubles', controllers: { 0: 'human', 1: 'human', 2: 'human', 3: 'human' } });
    armed(m, 'fire');
    m.forTest_launch(2, solveShuttle(v3(-1.5, 1, -4), v3(-1.5, 0, 5), 'lift'));
    const { slot, inSec } = m.view.contact!;
    run(m, inSec);
    m.input(slot, { kind: 'swing', ageSec: 0, power: 0.7, side: 'fore' });
    expect(run(m, 0.2).find((e) => e.type === 'hit')).toMatchObject({ slot, items: ['fire'] });
  });
});

describe('the great shot', () => {
  /** Slot 0 has a full meter and has said so. */
  const ready = (over: Partial<GameConfig> = {}): BadmintonMatch => {
    const m = match(over);
    sidesOf(m)[0]!.power = 100;
    m.input(0, { kind: 'power' });
    m.step(STEP);
    return m;
  };
  const hit = (ev: readonly GameEvent[]) => ev.find((e) => e.type === 'hit');
  /** The great shot flies to slot 2, who swings `off` s from the ideal moment. */
  const answered = (off: number, m = ready()): { m: BadmintonMatch; ev: GameEvent[] } => {
    returned(m, 0);
    run(m, m.view.contact!.inSec + off);
    m.input(2, { kind: 'swing', ageSec: 0, power: 0.7, side: 'fore' });
    return { m, ev: run(m, 0.5) };
  };

  it('has to be filled: by hits, more by perfect ones, by the box, and by points lost', () => {
    const m = match();
    const power = (): number[] => m.view.hudScore.items!.map((i) => i.power);
    returned(m, 0);
    expect(power()).toEqual([ITEMS.great.gains.perfect, 0]);
    take(m, 0);
    expect(power()).toEqual([ITEMS.great.gains.perfect + ITEMS.great.gains.box, 0]);
    returnedNot(m);
    run(m, 2, (e) => e.type === 'point');
    expect(power()).toEqual([ITEMS.great.gains.perfect + ITEMS.great.gains.box, ITEMS.great.gains.lost]);
    m.input(0, { kind: 'power' });
    m.step(STEP);
    expect(m.view.hudScore.items![0], 'not before it is full').not.toHaveProperty('great');
  });

  it('is told once when it is full, and it stays full', () => {
    const m = match();
    sidesOf(m)[0]!.power = 98;
    const ev = [...returned(m, 0), ...returned(m, 0)];
    expect(fx(ev, 'full')).toEqual([{ type: 'fx', name: 'full', data: { slot: 0 } }]);
    expect(ev.filter((e) => e.type === 'buzz')).toEqual([{ type: 'buzz', slot: 0, kind: 'full' }]);
    expect(m.view.hudScore.items![0]).toEqual({ held: [], power: 100 });
  });

  it('flies slowly, in the court, and empties the meter; items are kept', () => {
    const m = ready();
    give(m, 0, 'fire');
    m.input(0, { kind: 'use' });
    const ev = returned(m, 0, 0, 0.3);
    expect(hit(ev)).toMatchObject({ slot: 0, great: 'shot', kind: 'smash', hard: true });
    expect(hit(ev)).not.toHaveProperty('items');
    expect(scene(m)).toMatchObject({ great: true, shuttle: { pace: ITEMS.great.slowest } });
    expect(m.view.hudScore.items![0]).toEqual({ held: ['fire'], set: true, power: 0 });
    expect(m.view.contact!.perfectSec).toBe(ITEMS.great.window);
    expect(m.view.contact!.inSec, 'there is time to see it, 0.3 s after it was hit').toBeGreaterThan(0.6);
    const end = run(m, 6, (e) => e.type === 'point');
    expect(end).toContainEqual({ type: 'point', team: 0 });
    expect(fx(end, 'floor')).toEqual([expect.objectContaining({ data: { inside: true } })]);
    expect(scene(m)).not.toHaveProperty('great');
  });

  it('is won wherever it is met, high or low, and can be answered in time', () => {
    for (const [y, z] of [[2.6, 5], [1.7, 4], [0.6, 5.5], [0.6, 1.5], [1.4, 1.2], [0.5, 0.6]] as const) {
      const m = ready();
      m.forTest_launch(2, { pos: v3(0.5, y, z), vel: v3(0, 0, 0.001) });
      const inside = m as unknown as { strike(...a: unknown[]): void; players: { pos: Vec3 }[]; shuttle: Shuttle; t: number };
      const ev: GameEvent[] = [];
      inside.strike(inside.players[0], { t: inside.t, shuttle: inside.shuttle, pos: inside.players.map(() => v3(0.5, 0, z)) }, 0.02, 0.7, undefined, undefined, 2, ev);
      expect(hit(ev), `${y} ${z}`).toMatchObject({ great: 'shot' });
      const { slot, inSec } = m.view.contact!;
      expect(slot).toBe(2);
      expect(inSec, `${y} ${z}`).toBeGreaterThan(0.9);
      expect(inSec, `${y} ${z}`).toBeLessThan(2.5);
      expect(run(m, 8, (e) => e.type === 'point'), `${y} ${z}`).toContainEqual({ type: 'point', team: 0 });
    }
  });

  it('is answered only with perfect timing, and then goes back as a meteor', () => {
    for (const off of [-0.2, 0.17]) {
      const { m, ev } = answered(off);
      expect(hit(ev), String(off)).toBeUndefined();
      expect(ev).toContainEqual({ type: 'swingMissed', slot: 2, why: off < 0 ? 'early' : 'late' });
      expect([...ev, ...run(m, 6, (e) => e.type === 'point')]).toContainEqual({ type: 'point', team: 0 });
    }
    const { m, ev } = answered(0.07);
    expect(hit(ev)).toMatchObject({ slot: 2, great: 'back', kind: 'smash' });
    expect(scene(m).shuttle!.pace ?? 0).toBeGreaterThanOrEqual(1);
    expect(scene(m)).not.toHaveProperty('great');
  });

  it('does not use up the answerer\u2019s own, or what they hold', () => {
    const m = ready();
    Object.assign(sidesOf(m)[1]!, { power: 100, great: true, held: ['glue'], set: true });
    answered(0, m);
    expect(m.view.hudScore.items![1]).toMatchObject({ held: ['glue'], set: true, power: 100, great: true });
  });

  it('waits for the real swing after what may have been a wind-up', () => {
    const m = ready();
    returned(m, 0);
    run(m, m.view.contact!.inSec - 0.18);
    m.input(2, { kind: 'swing', ageSec: 0, power: 0.3, side: 'back' });
    run(m, 0.34);
    m.input(2, { kind: 'swing', ageSec: 0.12, power: 0.8, side: 'fore' });
    expect(hit(run(m, 0.5))).toMatchObject({ slot: 2, great: 'back' });
    const alone = ready();
    returned(alone, 0);
    run(alone, alone.view.contact!.inSec - 0.18);
    alone.input(2, { kind: 'swing', ageSec: 0, power: 0.3, side: 'back' });
    expect(run(alone, 3)).toContainEqual({ type: 'swingMissed', slot: 2, why: 'early' });
  });

  it('is played by the computer that takes over a full meter, and is always shown again when it wins', () => {
    const m = match({ controllers: { 0: 'human' }, length: 21 });
    sidesOf(m)[0]!.power = 100;
    m.step(STEP);
    m.setController(0, 'ai');
    expect(run(m, 60, (e) => e.type === 'hit' && e.slot === 0 && e.great === 'shot').at(-1)).toBeDefined();
    let [won, shown, last] = [0, 0, false];
    const p = match({ controllers: { 0: 'human' }, difficulty: 'hard', length: 21 });
    let seen = false;
    for (let i = 0; i < 300 / STEP && p.view.winner === null; i++) {
      sidesOf(p)[1]!.power = 100;
      // They return everything but a great shot.
      const c = p.view.contact;
      if (p.view.serveWaitSlot === 0 || (c?.slot === 0 && !c.swung && c.inSec < -0.11)) p.input(0, { kind: 'swing', ageSec: 0, power: 0.8, side: 'fore' });
      for (const e of p.step(STEP)) {
        if (e.type === 'hit') last = e.great === 'shot';
        if (e.type === 'point' && last && e.team === 1) { won++; seen = false; }
      }
      if (last && p.view.replay && !seen) { shown++; seen = true; }
    }
    expect(won).toBeGreaterThan(5);
    expect(shown).toBeGreaterThanOrEqual(won - 1);
  });

  it('is warned of, and missed by the computer as any other shot is', () => {
    let [shots, warned, wild] = [0, 0, 0];
    for (let seed = 1; seed <= 8; seed++) {
      const m = match({ controllers: { 0: 'human' }, difficulty: 'easy', seed });
      const inside = m as unknown as { aiSwing: { dt: number; slot: number } | null };
      for (let i = 0; i < 200 / STEP && m.view.winner === null; i++) {
        sidesOf(m)[1]!.power = 100;
        const { threat, contact, serveWaitSlot } = m.view;
        const plan = inside.aiSwing;
        if (serveWaitSlot === 0 || (contact?.slot === 0 && !contact.swung && contact.inSec < 0.01)) m.input(0, { kind: 'swing', ageSec: 0, power: 0.8, side: 'fore', steer: i % 2 ? 1 : -1 }); // they make it run
        for (const e of m.step(STEP)) {
          if (e.type !== 'hit' || e.slot !== 2 || e.great !== 'shot') continue;
          shots++;
          if (threat?.slot === 2) warned++;
          if (plan && Math.abs(plan.dt) > 0.25) wild++;
        }
      }
    }
    expect(shots).toBeGreaterThan(20);
    expect(warned).toBe(shots);
    expect(wild).toBe(0);
  });

  it('goes off by itself for an older app, and for the computer', () => {
    const m = match();
    sidesOf(m)[0]!.power = 100;
    m.setButtonless!([0]);
    expect(m.view.hudScore.items![0].great).toBe(true);
    const all = match({ controllers: {}, length: 21 });
    const n = { shots: 0, back: 0, won: 0, points: 0 };
    let last = false;
    for (let seed = 1; seed <= 1; seed++) {
      for (let i = 0; i < 900 / STEP && all.view.winner === null; i++) {
        for (const s of sidesOf(all)) if (s.power < 100) s.power = 99;
        for (const e of all.step(STEP)) {
          if (e.type === 'hit') { last = e.great === 'shot'; if (last) n.shots++; if (e.great === 'back') n.back++; }
          if (e.type === 'point') { n.points++; if (last) n.won++; }
        }
      }
    }
    expect(n.shots).toBeGreaterThan(20);
    expect(n.back).toBeGreaterThan(3);
    expect(n.won + n.back, 'it is won, or sent back').toBe(n.shots);
  });
});

describe('the computer with items', () => {
  /** Of a few whole matches against itself. */
  function played(difficulty: 'easy' | 'normal' | 'hard'): { taken: [number, number]; burnt: [number, number]; hits: number; over: number; used: Set<string> } {
    const out = { used: new Set<string>(), taken: [0, 0] as [number, number], burnt: [0, 0] as [number, number], hits: 0, over: 0 };
    for (let seed = 1; seed <= 6; seed++) {
      const m = match({ controllers: {}, difficulty, seed });
      for (let i = 0; i < 900 / STEP && m.view.winner === null; i++) {
        for (const e of m.step(STEP)) {
          if (e.type === 'fx' && e.name === 'box') out.taken[(e.data as { slot: number }).slot === 0 ? 0 : 1]++;
          if (e.type !== 'hit') continue;
          out.hits++;
          if (e.items) { out.burnt[e.slot === 0 ? 0 : 1] += e.items.length; out.used.add([...e.items].sort().join(' ')); }
        }
      }
      if (m.view.winner !== null) out.over++;
    }
    return out;
  }
  const [easy, hard] = [played('easy'), played('hard')];

  it('takes them and uses them, on both sides, and every match ends', () => {
    for (const p of [easy, hard]) {
      expect(p.over).toBe(6);
      for (const team of [0, 1] as const) {
        expect(p.taken[team]).toBeGreaterThan(5);
        expect(p.burnt[team]).toBeGreaterThan(5);
        expect(p.burnt[team]).toBeLessThanOrEqual(p.taken[team]);
      }
    }
  });

  it('uses single ones and mixes, and all four', () => {
    const all = [...easy.used, ...hard.used];
    for (const k of ['fire', 'wind', 'twin', 'glue']) expect(all.join(' ')).toContain(k);
    expect(all.some((u) => !u.includes(' '))).toBe(true);
    expect(all.some((u) => u.includes(' '))).toBe(true);
  });

  it('says before a meteor that it is going to smash', () => {
    let [smashes, warned] = [0, 0];
    for (let seed = 1; seed <= 4; seed++) {
      const m = match({ controllers: { 0: 'human' }, difficulty: 'easy', seed });
      for (let i = 0; i < 200 / STEP && m.view.winner === null; i++) {
        Object.assign(sidesOf(m)[1]!, { held: ['fire', 'fire'], set: true, power: 0 });
        const { threat, contact, serveWaitSlot } = m.view;
        if (serveWaitSlot === 0 || (contact?.slot === 0 && !contact.swung && contact.inSec < 0.01)) m.input(0, { kind: 'swing', ageSec: 0, power: 0.8, side: 'fore' });
        for (const e of m.step(STEP)) if (e.type === 'hit' && e.kind === 'smash' && e.slot === 2) { smashes++; if (threat?.slot === 2) warned++; }
      }
    }
    expect(smashes).toBeGreaterThan(15);
    expect(warned).toBe(smashes);
  });

  it('leaves it to a partner with a button when they are used', () => {
    const m = match({ mode: 'doubles', controllers: { 0: 'human' } });
    give(m, 0, 'fire', 'fire');
    for (let i = 0; i < 20 / STEP; i++) {
      for (const e of m.step(STEP)) if (e.type === 'hit' && e.slot < 2) expect(e.items).toBeUndefined();
    }
    expect(held(m)[0]).toBe('fire fire');
  });

  it('is not as sure of its swing against Fire, and with Fire in hand it smashes', () => {
    const { rattles } = ITEMS.fire;
    /** How often a burning hit ends the point, and how many from high up are smashes, when every hit burns. */
    const worth = (by: number): { ends: number; smashes: number } => {
      (ITEMS.fire as { rattles: number }).rattles = by;
      const n = { burnt: 0, ends: 0, high: 0, smashes: 0 };
      for (let seed = 1; seed <= 6; seed++) {
        const m = match({ controllers: {}, seed });
        for (let i = 0; i < 900 / STEP && m.view.winner === null; i++) {
          for (const side of sidesOf(m)) Object.assign(side, { held: ['fire'], set: true, power: 0 });
          for (const e of m.step(STEP)) {
            if (e.type === 'point') n.ends++;
            if (e.type !== 'hit' || !e.items) continue;
            n.burnt++;
            if (e.pos.y >= 2) n.high++;
            if (e.pos.y >= 2 && e.kind === 'smash') n.smashes++;
          }
        }
      }
      (ITEMS.fire as { rattles: number }).rattles = rattles;
      return { ends: n.ends / n.burnt, smashes: n.smashes / n.high };
    };
    const [plain, off] = [worth(1), worth(rattles)];
    expect(off.ends).toBeGreaterThan(plain.ends + 0.1);
    expect(off.smashes, 'without an item one in five').toBeGreaterThan(0.45);
  }, 30_000);

  it('does not aim at a box that the other side is about to have', () => {
    let aimed = 0;
    let gone = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const m = match({ controllers: {}, difficulty: 'hard', seed });
      const inside = m as unknown as { aiSwing: { steer?: number } | null };
      let plan: { steer?: number } | null = null;
      for (let i = 0; i < 900 / STEP && m.view.winner === null; i++) {
        plan = inside.aiSwing ?? plan;
        const { box } = scene(m);
        const [hit] = m.step(STEP).filter((e) => e.type === 'hit');
        if (!hit) continue;
        if (plan?.steer !== undefined) { aimed++; if (!box) gone++; }
        plan = null;
      }
    }
    expect(aimed).toBeGreaterThan(30);
    expect(gone / aimed).toBeLessThan(0.03);
  });

  it('goes for the box: it has it far more often than one that does not', () => {
    const share = (wants: number): number => {
      const kept = ITEMS.wants.normal;
      (ITEMS.wants as { normal: number }).normal = wants;
      const p = played('normal');
      (ITEMS.wants as { normal: number }).normal = kept;
      return (p.taken[0] + p.taken[1]) / p.hits;
    };
    expect(share(1)).toBeGreaterThan(share(0) * 1.3);
  });
});

it('the setup has a switch for them in both languages, and the record says how they were', () => {
  expect(badmintonRules.special).toEqual({ title: 'Items', off: 'Off', on: 'On', hint: 'itemsHint' });
  expect(badmintonRules.indonesian.special).toEqual({ title: 'Item', off: 'Mati', on: 'Nyala' });
  expect(badmintonRules.tuning!('normal', true)).toMatchObject({ items: { fire: ITEMS.fire } });
  expect(badmintonRules.tuning!('normal')).not.toHaveProperty('items');
});
