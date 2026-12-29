import { describe, expect, it } from 'vitest';
import type { GameConfig, GameEvent } from '../../../src/core/game.ts';
import { createRng } from '../../../src/core/rng.ts';
import { v3, type Vec3 } from '../../../src/core/vec.ts';
import { blendBadminton } from '../../../src/games/badminton/blend.ts';
import { boxSteer, firePace, ITEMS, placeBox, throughBox } from '../../../src/games/badminton/items.ts';
import { badmintonRules } from '../../../src/games/badminton/index.ts';
import { BadmintonMatch, type BadmintonSceneView } from '../../../src/games/badminton/match.ts';
import { resolveShot, solveShuttle } from '../../../src/games/badminton/shots.ts';
import { simulateShuttle, type Shuttle } from '../../../src/games/badminton/shuttle.ts';

const STEP = 1 / 120;
const match = (over: Partial<GameConfig> = {}): BadmintonMatch =>
  new BadmintonMatch({ mode: 'singles', length: 11, controllers: { 0: 'human', 2: 'human' }, difficulty: 'normal', seed: 3, special: true, ...over });
const scene = (m: BadmintonMatch): BadmintonSceneView => m.view.scene as BadmintonSceneView;
const held = (m: BadmintonMatch): unknown => m.view.hudScore.items;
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

describe('badminton with items', () => {
  it('has none of it when they are off', () => {
    const m = match({ special: undefined, controllers: {} });
    const ev = run(m, 60);
    expect(m.view.hudScore).not.toHaveProperty('items');
    expect(scene(m)).not.toHaveProperty('box');
    expect([...fx(ev, 'box'), ...fx(ev, 'burns')]).toEqual([]);
    expect(ev.some((e) => e.type === 'hit' && e.item !== undefined)).toBe(false);
  });

  it.each([0, 2] as const)('whoever sends the shuttle through the box has the item: %i', (slot) => {
    const m = match();
    expect(held(m)).toEqual([null, null]);
    const at = { ...scene(m).box! };
    const ev = take(m, slot);
    expect(fx(ev, 'box')).toEqual([{ type: 'fx', name: 'box', pos: v3(at.x, at.y, 0), data: { slot, item: 'fire' } }]);
    expect(held(m)).toEqual(slot === 0 ? ['fire', null] : [null, 'fire']);
    expect(scene(m).box, 'it is gone').toBeNull();
  });

  it('is shut until the serve is over the net, and stays when the serve goes through it', () => {
    const m = match();
    const { x, y, shut } = scene(m).box!;
    expect(shut).toBe(true);
    m.forTest_launch(0, { pos: v3(x, y, 0.3), vel: v3(0, 0, -20) });
    const ev = run(m, 0.1);
    expect(fx(ev, 'box')).toEqual([]);
    expect(held(m)).toEqual([null, null]);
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

  it('the next hit burns, and that spends it', () => {
    const m = match();
    take(m, 0);
    const ev = returned(m, 0);
    const hit = ev.find((e) => e.type === 'hit');
    expect(hit).toMatchObject({ type: 'hit', slot: 0, item: 'fire', hard: true });
    expect(fx(ev, 'burns')).toHaveLength(1);
    expect(held(m)).toEqual([null, null]);
    expect(scene(m).shuttle!.pace).toBeGreaterThan(1);
    const plain = returned(m, 0).find((e) => e.type === 'hit');
    expect(plain).not.toHaveProperty('item');
    expect(scene(m).shuttle!.pace).toBeUndefined();
  });

  it('it is as fast for a swing that came late over the internet', () => {
    const [now, late] = [match({ screenDelay: 0.2 }), match({ screenDelay: 0.2 })];
    for (const m of [now, late]) take(m, 0);
    const at = [returned(now, 0, 0.2), returned(late, 0, 0.35)].map((ev) => ev.find((e) => e.type === 'hit'));
    for (const e of at) expect(e).toMatchObject({ item: 'fire' });
    for (const m of [now, late]) expect(scene(m).shuttle!.pace).toBeGreaterThan(1);
  });

  it.each(['human', 'ai'] as const)('who has to answer it is told rightly when and where it comes: %s', (who) => {
    const m = match({ controllers: { 0: 'human', 2: who }, difficulty: 'hard' });
    take(m, 0);
    expect(returned(m, 0).some((e) => e.type === 'hit' && e.item)).toBe(true);
    const c = m.view.contact!;
    expect(c.slot).toBe(2);
    const plain = { ...scene(m).shuttle! };
    simulateShuttle(plain, c.inSec, () => {});
    expect(Math.hypot(plain.pos.x - c.pos.x, plain.pos.y - c.pos.y, plain.pos.z - c.pos.z)).toBeLessThan(0.25);
  });

  it('is there in the replay of the point it won, with its sound after the hit', () => {
    const m = match({ controllers: { 0: 'human', 2: 'human' } });
    take(m, 0);
    const ev = returned(m, 0, 0, 0.5);
    expect(ev.find((e) => e.type === 'hit'), 'a smash would be shown anyway').not.toHaveProperty('kind');
    const [hit, burns] = [ev.findIndex((e) => e.type === 'hit'), ev.findIndex((e) => e.type === 'fx' && e.name === 'burns')];
    expect(burns).toBeGreaterThan(hit);
    let replay = false;
    for (let i = 0; i < 8 / STEP; i++) { m.step(STEP); replay ||= m.view.replay != null; }
    expect(m.view.phase === 'serveWait' && replay).toBe(true);
  });

  it('stays with its side when the computer takes over a player and gives them back', () => {
    const m = match();
    take(m, 0);
    m.setController(0, 'ai');
    expect(held(m)).toEqual(['fire', null]);
    m.setController(0, 'human');
    expect(returned(m, 0).find((e) => e.type === 'hit')).toMatchObject({ slot: 0, item: 'fire' });
    expect(held(m)).toEqual([null, null]);
  });

  it('burns also where the match stands still for a swing', () => {
    const m = match();
    m.setReach(0, { delay: 0.1, transit: 0.3, waits: true, stands: true });
    take(m, 0);
    m.forTest_launch(2, solveShuttle(v3(2.2, 1, -4), v3(2.2, 0, 5.8), 'lift'));
    run(m, m.view.contact!.inSec + 0.2);
    m.input(0, { kind: 'swing', ageSec: 0.1, power: 0.7, side: 'fore', steer: 1 });
    expect(run(m, 0.4).find((e) => e.type === 'hit')).toMatchObject({ slot: 0, item: 'fire' });
    expect(scene(m).shuttle!.pace).toBeGreaterThan(1);
  });

  it('is kept from point to point, and not spent on a serve', () => {
    const m = match();
    take(m, 0);
    returnedNot(m);
    for (let i = 0; i < 30 / STEP && m.view.phase !== 'serveWait'; i++) m.step(STEP);
    const server = m.view.serveWaitSlot!;
    expect(held(m)).toEqual(['fire', null]);
    expect(server).toBe(0);
    run(m, 0.5);
    m.input(server, { kind: 'swing', ageSec: 0, power: 0.8, side: 'fore' });
    const ev = run(m, 0.5, (e) => e.type === 'hit');
    expect(ev.find((e) => e.type === 'hit')).toMatchObject({ label: 'SERVE' });
    expect(held(m)).toEqual(['fire', null]);
  });

  it('belongs to both partners in doubles', () => {
    const m = match({ mode: 'doubles', controllers: { 0: 'human', 1: 'human', 2: 'human', 3: 'human' } });
    take(m, 0);
    m.forTest_launch(2, solveShuttle(v3(-1.5, 1, -4), v3(-1.5, 0, 5), 'lift'));
    const { slot, inSec } = m.view.contact!;
    run(m, inSec);
    m.input(slot, { kind: 'swing', ageSec: 0, power: 0.7, side: 'fore' });
    expect(run(m, 0.2).find((e) => e.type === 'hit')).toMatchObject({ slot, item: 'fire' });
  });
});

describe('the computer with items', () => {
  /** Of a few whole matches against itself. */
  function played(difficulty: 'easy' | 'normal' | 'hard'): { taken: [number, number]; burnt: [number, number]; hits: number; over: number } {
    const out = { taken: [0, 0] as [number, number], burnt: [0, 0] as [number, number], hits: 0, over: 0 };
    for (let seed = 1; seed <= 6; seed++) {
      const m = match({ controllers: {}, difficulty, seed });
      for (let i = 0; i < 900 / STEP && m.view.winner === null; i++) {
        for (const e of m.step(STEP)) {
          if (e.type === 'fx' && e.name === 'box') out.taken[(e.data as { slot: number }).slot === 0 ? 0 : 1]++;
          if (e.type !== 'hit') continue;
          out.hits++;
          if (e.item) out.burnt[e.slot === 0 ? 0 : 1]++;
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

  it('is not as sure of its swing against Fire, and with Fire in hand it smashes', () => {
    const { rattles } = ITEMS.fire;
    /** How often a burning hit ends the point, and how many burning ones from high up are smashes. */
    const worth = (by: number): { ends: number; smashes: number } => {
      (ITEMS.fire as { rattles: number }).rattles = by;
      const n = { burnt: 0, ends: 0, high: 0, smashes: 0 };
      for (let seed = 1; seed <= 6; seed++) {
        const m = match({ controllers: {}, seed, length: 21 });
        let last = false;
        for (let i = 0; i < 900 / STEP && m.view.winner === null; i++) {
          for (const e of m.step(STEP)) {
            if (e.type === 'hit') {
              last = e.item !== undefined;
              if (last) n.burnt++;
              if (last && e.pos.y >= 2) n.high++;
              if (last && e.pos.y >= 2 && e.kind === 'smash') n.smashes++;
            }
            if (e.type === 'point' && last) n.ends++;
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
    expect(share(1)).toBeGreaterThan(share(0) * 1.4);
  });
});

it('the setup has a switch for them in both languages, and the record says how they were', () => {
  expect(badmintonRules.special).toEqual({ title: 'Items', off: 'Off', on: 'On', hint: 'itemsHint' });
  expect(badmintonRules.indonesian.special).toEqual({ title: 'Item', off: 'Mati', on: 'Nyala' });
  expect(badmintonRules.tuning!('normal', true)).toMatchObject({ items: { fire: ITEMS.fire } });
  expect(badmintonRules.tuning!('normal')).not.toHaveProperty('items');
});
