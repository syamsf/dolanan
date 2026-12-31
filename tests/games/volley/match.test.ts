import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../../src/core/game.ts';
import { timeOf } from '../../../src/core/render/person/athlete.ts';
import { blendVolley } from '../../../src/games/volley/blend.ts';
import { VolleyMatch, type VolleyView } from '../../../src/games/volley/match.ts';
import { createVolleyScene } from '../../../src/games/volley/render/scene.ts';
import { STROKES } from '../../../src/games/volley/render/strokes.ts';
import { CLIPS, COURT } from '../../../src/games/volley/rules.ts';
import { flick, play, see, setup } from './play.ts';

const FPS = 60;
function until(m: VolleyMatch, is: (v: VolleyView) => boolean, each: (v: VolleyView) => void = () => {}): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < 120 * FPS; i++) {
    if (is(see(m))) return all;
    each(see(m));
    all.push(...m.step(1 / FPS));
  }
  throw new Error(`never: ${JSON.stringify(see(m)).slice(0, 200)}`);
}
/** Does what the rings ask of these, in time; `but`: what is not for them to do. */
const plays = (m: VolleyMatch, slots: readonly number[], but: (v: VolleyView, r: VolleyView['rings'][number]) => boolean = () => false) => (v: VolleyView): void => {
  for (const r of v.rings) if (slots.includes(r.slot) && !but(v, r) && (v.phase === 'serve' && v.toss === null ? v.since > 0.8 : r.in <= 0.01)) m.input(r.slot, r.way === 'up' ? flick(0, 1) : flick(0, -1));
};

describe('volleyball', () => {
  it('is played to its end by four computers, the same way for the same seed', () => {
    const run = (seed: number): string => { const { m, sec } = play(setup({ controllers: {}, seed }), { off: 0, skips: 0, slots: [] }); return `${m.view.winner} ${m.view.resultLabel} ${sec.toFixed(2)}`; };
    for (const seed of [1, 2, 3]) { expect(run(seed)).toBe(run(seed)); expect(run(seed)).toMatch(/^[01] (5\u2013[0-4]|[0-4]\u20135) /); }
  });

  it('is tossed with one lift, and hit with the next', () => {
    const m = new VolleyMatch(setup());
    for (let i = 0; i < 4 * FPS; i++) m.step(1 / FPS);
    expect(m.view.serveWaitSlot).toBe(0);
    m.input(0, flick(0, 1));
    until(m, (v) => v.toss !== null && v.toss > 0.35);
    expect(see(m).phase).toBe('serve');
    const e = until(m, (v) => v.phase === 'rally', (v) => { if (v.rings[0] && v.rings[0].in <= 0.01) m.input(0, flick(1, -0.2)); });
    expect(e.find((q) => q.type === 'hit')).toMatchObject({ slot: 0, quality: 'perfect', label: 'Rocket serve!' });
    expect((see(m).meets.find((p) => p) ?? { x: 0 }).x).toBeGreaterThan(0.5); // to their right
  });

  it('is touched three times on each side, by turns, and never by the same one twice', () => {
    for (let seed = 1; seed < 12; seed++) {
      const { events } = play(setup({ controllers: {}, seed }), { off: 0, skips: 0, slots: [] });
      let [last, n, side] = [-1, 0, -1];
      for (const e of events) {
        if (e.type === 'point') [last, n, side] = [-1, 0, -1];
        if (e.type !== 'hit') continue;
        expect(e.slot).not.toBe(last);
        n = (e.slot < 2 ? 0 : 1) === side ? n + 1 : 1;
        side = e.slot < 2 ? 0 : 1;
        expect(n).toBeLessThanOrEqual(3);
        last = e.slot;
      }
    }
  });

  it('has a spike of two moves: up, and then down or to a side, as its player sees it', () => {
    for (const slot of [0, 2]) for (const x of [-1, 1]) {
      let seen = false;
      for (let seed = 1; seed < 30 && !seen; seed++) {
        const m = new VolleyMatch(setup({ controllers: { 0: 'human', 2: 'human' }, seed }));
        const base = plays(m, [0, 2], (v, r) => v.next === 'spike' && (r.slot !== v.who || (r.slot === slot && r.way === 'down')));
        let done = false;
        until(m, (v) => v.phase === 'over' || (done && (v.hard || v.phase === 'point')), (v) => {
          base(v);
          const r = v.rings.find((q) => q.slot === slot && q.way === 'down');
          if (r && !done && v.who === slot && r.in <= 0.01) { m.input(slot, flick(x, -0.1)); done = true; }
        });
        const v = see(m);
        if (!done || !v.hard || v.phase !== 'rally') continue;
        seen = true;
        const to = v.meets.find((p) => p)!;
        expect(Math.sign(to.x), `${slot} ${x}`).toBe(slot ? -x : x);
        expect(Math.sign(to.z)).toBe(slot ? 1 : -1);
      }
      expect(seen).toBe(true);
    }
  });

  it('is quicker for whoever jumps while their partner still sets it', () => {
    let quick = 0;
    for (let seed = 1; seed < 40 && !quick; seed++) {
      const m = new VolleyMatch(setup({ seed }));
      const base = plays(m, [0]);
      const e = until(m, (v) => v.phase === 'point', (v) => { base(v); if (v.who === 1 && v.next === 'set') m.input(0, flick(0, 1)); });
      quick += e.filter((q) => q.type === 'fx' && q.name === 'quick' && (q.data as { slot: number }).slot === 0).length;
    }
    expect(quick).toBeGreaterThan(0);
  });

  it('is sometimes blocked by a jump in time', () => {
    let blocks = 0;
    for (let seed = 1; seed < 25; seed++) blocks += play(setup({ seed }), { off: 0.04, skips: 0 }).events.filter((q) => q.type === 'fx' && q.name === 'block').length;
    expect(blocks).toBeGreaterThan(3);
  });

  it('loses the point for whoever does nothing', () => {
    const m = new VolleyMatch(setup({ seed: 3 }));
    until(m, (v) => v.phase === 'point', (v) => { if (v.phase === 'serve') plays(m, [0])(v); });
    expect(see(m).points.reduce((a, b) => a + b)).toBe(1);
  });

  it('goes on with the computer in a seat that is left, gives it back, and shows nothing a friend\u2019s screen could not be sent', () => {
    const m = new VolleyMatch(setup({ seed: 2 }));
    until(m, (v) => v.phase === 'rally', plays(m, [0]));
    m.setController(0, 'ai');
    until(m, (v) => v.points[0] + v.points[1] >= 2);
    expect(JSON.parse(JSON.stringify(m.view.scene))).toEqual(m.view.scene);
    m.setController(0, 'human');
    until(m, () => m.view.serveWaitSlot === 0);
  });

  it('is harder on each level', () => {
    const won = (['easy', 'normal', 'hard'] as const).map((difficulty) => Array.from({ length: 30 }, (_, i) => play(setup({ difficulty, seed: i + 1 }), { off: 0.15, skips: 0.06 }).m.view.winner === 0 ? 1 : 0).reduce((a: number, b) => a + b, 0) / 30);
    expect(won[0]).toBeGreaterThan(0.65);
    expect(won[2]).toBeLessThan(0.65);
    expect(won[0]! - won[2]!).toBeGreaterThan(0.2);
  }, 60_000);
});

describe('its picture', () => {
  it('has a movement for each name, that takes as long as the match thinks', () => {
    for (const [name, c] of Object.entries(CLIPS)) expect({ from: timeOf(STROKES[name]!).from, to: timeOf(STROKES[name]!).to }, name).toEqual({ from: c.from, to: c.to });
  });
  it('has hands at the ball when it is played', () => {
    const m = new VolleyMatch(setup({ controllers: {}, seed: 5 }));
    const scene = createVolleyScene();
    let n = 0;
    for (let i = 0; i < 60 * FPS; i++) {
      const by = m.step(1 / FPS).find((e) => e.type === 'hit');
      const v = see(m);
      scene.update(v, 1 / FPS);
      if (by?.type !== 'hit' || v.phase !== 'rally') continue;
      const a = scene.athletes[by.slot]!;
      const near = Math.min(...(['R', 'L'] as const).map((S) => a.hand(S).add(new Vector3(0, a.air, 0)).distanceTo(new Vector3(by.pos.x, by.pos.y, by.pos.z))));
      expect(near, `${v.bodies[by.slot]!.clip} ${by.slot}`).toBeLessThan(0.55);
      n++;
    }
    expect(n).toBeGreaterThan(20);
  });
  it('is seen from behind each side', () => {
    const m = new VolleyMatch(setup());
    const scene = createVolleyScene();
    scene.update(m.view.scene, 1 / FPS);
    for (const side of [0, 1] as const) expect(Math.sign(scene.camera(m.view.scene, 1 / FPS, { side, camera: 'solo' }).pos.z)).toBe(side ? -1 : 1);
    expect(COURT.z).toBeGreaterThan(4);
  });
  it('is blended along one flight, and not across a touch', () => {
    const m = new VolleyMatch(setup({ controllers: {} }));
    until(m, (v) => v.phase === 'rally');
    const a = structuredClone(see(m));
    m.step(0.05);
    const b = structuredClone(see(m));
    expect(blendVolley(a, b, 0.5).ball.z).toBeCloseTo((a.ball.z + b.ball.z) / 2, 6);
    expect(blendVolley(a, { ...b, hit: 99 }, 0.5).ball).toEqual(a.ball);
  });
});

describe('a block', () => {
  /** How many rings for a block there were, and how many of them a lift answered, when the moves of the phone go to `to`. */
  const blocks = (o: Parameters<typeof setup>[0], slots: readonly number[], to: (slot: number, m: VolleyMatch) => number): { by: Set<number>; asked: number; made: number } => {
    const out = { by: new Set<number>(), asked: 0, made: 0 };
    for (let seed = 1; seed < 12; seed++) {
      const m = new VolleyMatch(setup({ ...o, seed }));
      let hit = -1;
      for (let i = 0; i < 60 * 60 && m.view.winner === null; i++) {
        const v = see(m);
        for (const r of v.rings) {
          if (!slots.includes(r.slot) || r.in > 0.01 || (v.phase === 'serve' && v.toss === null && v.since < 0.8)) continue;
          const block = v.phase === 'rally' && v.next === 'spike' && (v.who < 2) !== (r.slot < 2);
          m.input(to(r.slot, m), r.way === 'up' ? flick(0, 1) : flick(0, -1));
          if (!block || hit === v.hit) continue;
          hit = v.hit;
          out.asked++;
          out.by.add(r.slot);
          for (let k = 0; k < 4; k++) m.step(1 / 60);
          if (see(m).bodies[r.slot]!.air > 0) out.made++;
        }
        m.step(1 / 60);
      }
    }
    return out;
  };
  it('is there for whoever plays for both of a pair, whichever of the two they last played', () => {
    for (const acting of [0, 1]) {
      const b = blocks({ mode: 'doubles', pair: true, controllers: { 0: 'human', 1: 'human', 2: 'ai', 3: 'ai' } }, [0, 1], (slot, m) => { const v = see(m); return v.phase === 'rally' && v.who > 1 ? acting : slot; });
      expect(b.asked).toBeGreaterThan(10);
      expect(b.made).toBe(b.asked);
    }
  });
  it('is there for all four people', () => {
    const b = blocks({ mode: 'doubles', controllers: { 0: 'human', 1: 'human', 2: 'human', 3: 'human' } }, [0, 1, 2, 3], (slot) => slot);
    expect([...b.by].sort()).toEqual([0, 1, 2, 3]);
    expect(b.made).toBe(b.asked);
  });
});

it('goes at one speed all the time, also while one has to time a serve or a spike', () => { // until 2027 it slowed down just before: the ring did too, and nobody hit it
  let spikes = 0;
  for (let seed = 1; seed <= 8; seed++) {
  const m = new VolleyMatch(setup({ seed }));
  let was: null | { hit: number; way: string; in: number } = null;
  for (let i = 0; i < 60 * 60 && m.view.winner === null; i++) {
    const v = see(m);
    const r = v.rings.find((q) => q.slot === 0);
    if (r && was && was.hit === v.hit && was.way === r.way && r.in > 0) expect(was.in - r.in).toBeCloseTo(1 / 60, 5);
    if (r?.way === 'down' && was?.way !== 'down') spikes++;
    was = r ? { hit: v.hit, way: r.way, in: r.in } : null;
    if (r && (v.phase === 'serve' && v.toss === null ? v.since > 0.9 : r.in <= 0)) m.input(0, flick(0, r.way === 'down' ? -1 : 1));
    m.step(1 / 60);
  }
  }
  expect(spikes).toBeGreaterThan(3);
});
it('a block is best just as the ring closes', () => {
  const at = (off: number): number => {
    let [stopped, all] = [0, 0];
    for (let seed = 1; seed <= 40; seed++) {
      const m = new VolleyMatch(setup({ seed }));
      let jumped = false;
      for (let i = 0; i < 60 * 25; i++) {
        const v = see(m);
        const r = v.rings.find((q) => q.slot === 0);
        const blocks = r && (r as { word?: string }).word === 'cueBlock';
        if (r && !blocks && (v.phase === 'serve' && v.toss === null ? v.since > 0.9 : r.in <= 0)) m.input(0, flick(0, 1));
        if (blocks && !jumped && r.in <= off) { m.input(0, flick(0, 1)); jumped = true; }
        for (const e of m.step(1 / 60)) if (e.type === 'moved' && e.move.what === 'block' && e.move.slot === 0 && e.move.came !== 'tried') { all++; if (e.move.came !== 'missed') stopped++; }
        if (!blocks) jumped = false;
      }
    }
    return stopped / Math.max(1, all);
  };
  expect(at(0)).toBeGreaterThan(0.9);
  expect(at(-0.25)).toBeLessThan(0.7);
});
