import { Color } from 'three';
import { TEAM_KITS } from '../../../src/core/render/player.ts';
import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../../src/core/game.ts';
import { SHOT as SHOOTS } from '../../../src/core/hoop/strokes.ts';
import { timeOf } from '../../../src/core/render/person/athlete.ts';
import { blendBasket } from '../../../src/games/basket/blend.ts';
import { BasketMatch, type BasketView } from '../../../src/games/basket/match.ts';
import { createBasketScene } from '../../../src/games/basket/render/scene.ts';
import { BLOCK, DUNK as DUNKS, PASS, STEAL } from '../../../src/games/basket/render/strokes.ts';
import { CLIPS, COURT, SHOT, TIMES } from '../../../src/games/basket/rules.ts';
import { flick, FPS, play, point, press, see, setup } from './play.ts';

const run = (m: BasketMatch, sec: number, each: (v: BasketView) => void = () => {}): GameEvent[] => { const all: GameEvent[] = []; for (let i = 0; i < sec * FPS; i++) { each(see(m)); all.push(...m.step(1 / FPS)); } return all; };
const said = (e: GameEvent[]): string[] => e.flatMap((q) => (q.type === 'toast' ? [q.text] : []));
/** In play, with the ball for that one, and everyone where they are told; nobody else does anything. */
function court(by: number, at: [number, number][], o: Parameters<typeof setup>[0] = {}): BasketMatch {
  const m = new BasketMatch(setup(o));
  while (see(m).phase !== 'play') m.step(1 / FPS);
  m.ball = { is: 'held', by };
  at.forEach(([x, z], s) => { m.bodies[s]!.put(x, z, (s < 2) === (by < 2) ? 0 : Math.PI); Object.assign(m.ones[s]!, { goal: { x, z }, think: 99, hold: -1, stun: 0, dash: 0, jump: 9 }); });
  Object.assign(m as unknown as { clear: boolean }, { clear: false });
  return m;
}
const FAR: [number, number][] = [[0, 4], [-4.4, 1], [4.4, 1], [4.4, 2.4]];

describe('basketball', () => {
  it('is played to its end by four computers, the same way for the same seed', () => {
    const go = (seed: number, length = 11): string => { const { m, sec } = play(setup({ controllers: {}, seed, length }), { off: 0, sees: 0 }); return `${m.view.winner} ${m.view.resultLabel} ${sec.toFixed(1)}`; };
    for (const seed of [1, 2, 3]) expect(go(seed)).toBe(go(seed));
    for (let seed = 4; seed < 12; seed++) { const [w, score] = go(seed, 7).split(' '); const [a, b] = score!.split('\u2013').map(Number) as [number, number]; expect(a === b).toBe(false); expect(Number(w)).toBe(a > b ? 0 : 1); }
  });

  it('has a shot of two moves: up, and then down as the ring closes', () => {
    const m = court(0, FAR);
    m.input(0, flick(0, 1));
    run(m, 0.1);
    expect(see(m).rings).toMatchObject([{ slot: 0, way: 'down' }]);
    while (see(m).rings[0]!.in > 0.001) m.step(1 / FPS);
    m.input(0, flick(0, -1));
    const e = run(m, 1.6);
    expect(e.find((q) => q.type === 'hit')).toMatchObject({ slot: 0, quality: 'perfect' });
    expect(see(m).points).toEqual([2, 0]);
  });
  it('gives three points from behind the line', () => {
    let three = 0;
    for (let seed = 1; seed < 8; seed++) {
      const m = court(0, [[0, 6], ...FAR.slice(1)] as [number, number][], { seed });
      m.input(0, flick(0, 1));
      run(m, SHOT.full);
      m.input(0, flick(0, -1));
      run(m, 1.8);
      if (see(m).points[0] === 3) three++;
      expect([0, 3]).toContain(see(m).points[0]);
    }
    expect(three).toBeGreaterThan(3);
  });
  it('makes a jump near the ring a dunk', () => {
    const m = court(0, [[0.5, 1.8], ...FAR.slice(1)] as [number, number][]);
    m.input(0, flick(0, 1));
    const e = run(m, 2);
    expect(said(e)).toContain('Slam dunk! Orange +2');
    expect(see(m).points).toEqual([2, 0]);
  });
  it('sends the ball to the other one of the pair with a flick down, and back when they ask for it', () => {
    const m = court(0, FAR);
    m.input(0, flick(0, -1));
    run(m, 0.9);
    expect(see(m).ball).toMatchObject({ is: 'held', by: 1 });
    m.input(0, flick(0, 1));
    run(m, 0.05);
    m.ones[1]!.think = 0;
    run(m, 0.9);
    expect(see(m).ball).toMatchObject({ is: 'held', by: 0 });
  });
  it('steps aside with a flick to that side, as the player sees it', () => {
    for (const way of [-1, 1]) {
      const m = court(0, [[0, 4], [-4.4, 1], [0, 2.9], [4.4, 2.4]]);
      m.input(0, flick(way, 0));
      run(m, 0.4);
      expect(Math.sign(see(m).bodies[0]!.x)).toBe(way);
    }
  });
  it('lets a flick steal the ball from somebody near, more often as they step aside, and never from afar', () => {
    const tries = (dash: number, x: number): number => { let n = 0; for (let seed = 1; seed <= 40; seed++) { const m = court(2, [[x, 4.8], [-4.4, 1], [0, 4], [4.4, 2.4]], { seed }); m.ones[2]!.dash = dash; m.input(0, flick(1, 0)); run(m, 0.05); if (see(m).ball.by === 0) n++; } return n; };
    expect(tries(0.4, 0.5)).toBeGreaterThan(17);
    expect(tries(0, 0.5)).toBeLessThan(16);
    expect(tries(0.4, 3.5)).toBe(0);
  });
  it('lets a jump in time stop a shot', () => {
    let blocks = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const m = court(2, [[0, 2.9], [-4.4, 1], [0, 4], [4.4, 2.4]], { seed });
      Object.assign(m.ones[2]!, { hold: 0, plan: SHOT.full });
      const e = run(m, 1.2, (v) => { const r = v.rings.find((q) => q.slot === 0); if (r?.way === 'up' && r.in <= 0) m.input(0, flick(0, 1)); });
      if (said(e).includes('Blocked!')) blocks++;
    }
    expect(blocks).toBeGreaterThan(9);
  });
  it('is steered by where the phone points, and else everyone runs by themselves', () => {
    const goes = (x: number, y: number): { x: number; z: number } => { const m = court(0, FAR); m.input(0, point(0, 0)); run(m, 0.1); run(m, 0.7, () => m.input(0, point(x, y))); const b = see(m).bodies[0]!; return { x: b.x, z: b.z - 4 }; };
    expect(goes(1, 0).x).toBeGreaterThan(0.8);
    expect(goes(-1, 0).x).toBeLessThan(-0.8);
    expect(goes(0, 1).z).toBeLessThan(-0.8);
    expect(Math.hypot(goes(0, 0).x, goes(0, 0).z)).toBeLessThan(0.1);
    // On the other side of the ball they guard their man without being told.
    const m = court(2, [[-4, 1], [-4.4, 1], [2, 4], [4.4, 2.4]]);
    run(m, 1.6);
    const [a, b] = [see(m).bodies[0]!, see(m).bodies[2]!];
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(2);
    expect(Math.hypot(a.x, a.z)).toBeLessThan(Math.hypot(b.x, b.z));
  });
  it('is played from the keyboard: arrows run, Space is held to shoot, A and D step aside, S passes', () => {
    const m = court(0, FAR);
    m.input(0, { kind: 'keys', x: 1, y: 0, pull: false });
    m.input(0, flick(1, 0));
    run(m, 0.5);
    expect(see(m).bodies[0]!.x).toBeGreaterThan(0.3);
    expect(m.ones[0]!.dash).toBe(0);
    m.input(0, { kind: 'keys', x: 0, y: 0, pull: false });
    m.input(0, { kind: 'keys', x: 0, y: 0, pull: true });
    m.input(0, { kind: 'stab', strength: 0.6 });
    run(m, SHOT.full);
    expect(see(m).ball.is).toBe('held');
    m.input(0, { kind: 'keys', x: 0, y: 0, pull: false });
    run(m, 0.05);
    expect(see(m).ball.is).not.toBe('held');
    const q = court(0, FAR);
    q.input(0, { kind: 'hold', x: 0, y: 1 });
    run(q, 0.05);
    expect(see(q).ball).toMatchObject({ is: 'pass', by: 1 });
  });
  it('wants the ball behind the line first after it was won, and has a clock', () => {
    const m = court(2, [[0.4, 3.4], [-4.4, 1], [0, 3], [4.4, 2.4]]);
    (m as unknown as { steal(a: number, b: number): void }).steal(0, 2);
    expect(see(m).clear).toBe(true);
    m.input(0, flick(0, 1));
    const e = run(m, 0.1);
    expect(said(e)).toContain('Take it behind the line first');
    expect(m.ones[0]!.hold).toBeLessThan(0);
    run(m, 1.6);
    expect(see(m).clear).toBe(false); // they go there by themselves
    const e2 = run(m, TIMES.clock, () => { m.ones[2]!.think = m.ones[3]!.think = 99; m.ones[0]!.quiet = 0; });
    expect(said(e2)).toContain('Too slow!');
  });
  it('keeps everyone on the court, and no two in one place', () => {
    const m = new BasketMatch(setup({ controllers: {}, seed: 9 }));
    let bad = 0;
    run(m, 60, (v) => {
      if (v.phase !== 'play') return;
      for (const b of v.bodies) if (Math.abs(b.x) > COURT.x + 0.5 || b.z < -0.2 || b.z > COURT.far + 0.5 || !Number.isFinite(b.x)) bad++;
      for (const a of v.bodies) for (const b of v.bodies) if (a.slot < b.slot && Math.hypot(a.x - b.x, a.z - b.z) < 0.3) bad++;
    });
    expect(bad).toBeLessThan(12);
  });
  it('is played by four people too, and gives the ball to the person of a pair', () => {
    const m = new BasketMatch(setup({ mode: 'doubles', controllers: { 0: 'human', 1: 'human', 2: 'human', 3: 'human' } }));
    const e = run(m, 60);
    expect(e.length).toBeGreaterThan(10);
    expect(see(m).left).toBeLessThan(80);
    for (let seed = 1; seed < 6; seed++) expect(see(new BasketMatch(setup({ seed }))).ball.by === 0 || see(new BasketMatch(setup({ seed }))).ball.by >= 2).toBe(true);
  });
  it('goes on with the computer in a seat that is left, gives it back, and shows nothing a friend\u2019s screen could not be sent', () => {
    const m = new BasketMatch(setup());
    m.setController(0, 'ai');
    run(m, 15);
    expect(JSON.parse(JSON.stringify(m.view.scene))).toEqual(m.view.scene);
    m.setController(0, 'human');
    expect(see(m).people).toEqual([true, false, false, false]);
  });
  it('is harder on each level', () => {
    const won = (['easy', 'hard'] as const).map((difficulty) => Array.from({ length: 24 }, (_, i) => (play(setup({ difficulty, seed: i + 1 }), { off: 0.6, sees: 0.14 }).m.view.winner === 0 ? 1 : 0)).reduce((a: number, b) => a + b, 0) / 24);
    expect(won[0]!).toBeGreaterThan(0.5);
    expect(won[0]! - won[1]!).toBeGreaterThan(0.2);
  }, 60_000);
});

describe('its picture', () => {
  it('has movements as long as the match thinks', () => {
    for (const [name, c] of Object.entries({ shot: SHOOTS, steal: STEAL, block: BLOCK, pass: PASS, dunk: DUNKS })) expect(timeOf(c), name).toMatchObject({ from: CLIPS[name as keyof typeof CLIPS].from, to: CLIPS[name as keyof typeof CLIPS].to });
  });
  it('has the ball in a hand of whoever has it', () => {
    const m = new BasketMatch(setup({ controllers: {}, seed: 3 }));
    const scene = createBasketScene();
    let [n, off] = [0, 0];
    for (let i = 0; i < 30 * FPS; i++) {
      for (const e of m.step(1 / FPS)) { scene.onEvent(e); scene.sound(e); }
      const v = see(m);
      scene.update(v, 1 / FPS);
      scene.camera(v, 1 / FPS);
      if (v.phase !== 'play' || v.ball.is !== 'held') continue;
      const a = scene.athletes[v.ball.by]!;
      n++;
      if (Math.hypot(scene.ball.position.x - a.x, scene.ball.position.z - a.z) > 1) off++;
    }
    expect(n).toBeGreaterThan(200);
    expect(off / n).toBeLessThan(0.02);
  });
  it('is blended while the same one has the ball, and not from a hand into the air', () => {
    const m = new BasketMatch(setup({ controllers: {} }));
    while (see(m).phase !== 'play') m.step(1 / FPS);
    const a = structuredClone(see(m));
    m.step(0.05);
    const b = structuredClone(see(m));
    expect(blendBasket(a, b, 0.5).bodies[1]!.x).toBeCloseTo((a.bodies[1]!.x + b.bodies[1]!.x) / 2, 6);
    expect(blendBasket(a, { ...b, ball: { ...b.ball, is: 'air' } }, 0.5).ball).toEqual(a.ball);
  });
});

it('knows a key that was let go while the match stood still', () => {
  const m = court(0, FAR);
  m.input(0, { kind: 'keys', x: -1, y: 0, pull: false });
  run(m, 0.2);
  m.setPaused(true);
  m.input(0, { kind: 'keys', x: 0, y: 0, pull: false });
  run(m, 0.5);
  m.setPaused(false);
  run(m, 0.3);
  const { x } = see(m).bodies[0]!;
  run(m, 1);
  expect(Math.abs(see(m).bodies[0]!.x - x)).toBeLessThan(0.4);
});

describe('the thumb and the buttons of a phone', () => {
  const pads = (m: BasketMatch): string[] => m.view.pads!.get(0)!.buttons!.map((b) => b.id);
  it('has what there is to do now, and says it', () => {
    const m = new BasketMatch(setup());
    const seen = new Set<string>();
    for (let i = 0; i < 60 * 60 && m.view.winner === null; i++) {
      m.step(1 / FPS);
      if (m.view.winner !== null) break;
      const { ball } = see(m);
      const by = ball.is === 'held' ? ball.by : null;
      if (by === 0) expect(pads(m)).toEqual(['shoot', 'pass']);
      else if (by === 1) expect(pads(m)).toEqual(['call']);
      else if (by !== null) expect(pads(m)).toEqual(['steal', 'block']);
      seen.add(pads(m).join());
      expect(m.view.hows!.get(0)![0].length).toBeGreaterThan(10);
      expect(m.view.pads!.has(2)).toBe(false);
    }
    expect(seen.size).toBeGreaterThan(1);
  });
  it('shoots when Shoot is let go of, and passes with a touch', () => {
    const tries = (what: 'shoot' | 'pass'): string[] => {
      const m = new BasketMatch(setup({ seed: 2 }));
      const did: string[] = [];
      for (let i = 0; i < 60 * 40 && did.length === 0; i++) {
        const v = see(m);
        if (v.phase === 'play' && v.ball.is === 'held' && v.ball.by === 0 && !v.clear && v.since > 0.3) {
          if (what === 'pass') m.input(0, press('pass'));
          else {
            m.input(0, press('shoot:down'));
            for (let k = 0; k < Math.round(SHOT.full * FPS); k++) did.push(...m.step(1 / FPS).flatMap((e) => (e.type === 'hit' ? [e.quality] : [])));
            m.input(0, press('shoot:up'));
          }
        }
        for (const e of m.step(1 / FPS)) if (e.type === 'hit' && e.slot === 0) did.push(e.quality); else if (e.type === 'moved' && e.move.slot === 0 && e.move.what === 'pass') did.push('pass');
      }
      return did;
    };
    expect(tries('shoot')).toEqual(['perfect']);
    expect(tries('pass')).toEqual(['pass']);
  });
});
describe('what it lets one do, and says', () => {
  const ready = (who: 0 | 2): BasketMatch => {
    const m = new BasketMatch(setup({ seed: 2 }));
    for (let i = 0; i < 60 * 60; i++) { const v = see(m); if (v.phase === 'play' && v.ball.is === 'held' && v.ball.by === who && !v.clear && v.since > 0.3) return m; m.step(1 / FPS); }
    throw new Error('never');
  };
  it('takes two taps for a shot as well as one that is held', () => {
    const m = ready(0);
    m.input(0, press('shoot:down'));
    run(m, 0.08);
    m.input(0, press('shoot:up'));
    run(m, SHOT.full - 0.08);
    m.input(0, press('shoot:down'));
    const e = run(m, 0.1);
    expect(e.find((q) => q.type === 'hit')).toMatchObject({ slot: 0, quality: 'perfect' });
  });
  it('runs to whoever has the ball when Steal is pressed from afar, and tries to take it there', () => {
    const m = ready(2);
    m.bodies[0]!.put(-3.5, 1, 0);
    m.ones[2]!.think = 99;
    const apart = (): number => Math.hypot(m.bodies[0]!.x - m.bodies[2]!.x, m.bodies[0]!.z - m.bodies[2]!.z);
    const was = apart();
    m.input(0, press('steal'));
    const e = run(m, 1.3);
    expect(apart()).toBeLessThan(was - 1.5);
    expect(e.some((q) => q.type === 'moved' && q.move.slot === 0 && q.move.what === 'steal')).toBe(true);
  });
  it('says which side scored', () => {
    const { events } = play(setup({ seed: 3 }), { off: 0.18, sees: 0.6 });
    expect(said(events).filter((t) => /\+\d$/.test(t)).every((t) => /^(In!|Three!|Slam dunk!) (Orange|Blue) \+[23]$/.test(t))).toBe(true);
  });
});
it('partners wear shirts that are alike, and the others quite another colour', () => {
  const hue = (c: string): number => new Color(c).getHSL({ h: 0, s: 0, l: 0 }).h;
  const [a, b, c, d] = TEAM_KITS.map(hue) as [number, number, number, number];
  expect([Math.abs(a - b) < 0.06, Math.abs(c - d) < 0.06, Math.abs(a - c) > 0.3]).toEqual([true, true, true]);
});
