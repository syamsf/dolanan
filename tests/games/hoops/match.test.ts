import { describe, expect, it } from 'vitest';
import { fly, HOOP, lob, type Fly } from '../../../src/core/hoop/ball.ts';
import { PICK, SHOT as SHOOTS } from '../../../src/core/hoop/strokes.ts';
import { timeOf } from '../../../src/core/render/person/athlete.ts';
import { v3 } from '../../../src/core/vec.ts';
import { blendHoops } from '../../../src/games/hoops/blend.ts';
import { HoopsMatch, type HoopsView } from '../../../src/games/hoops/match.ts';
import { createHoopsScene } from '../../../src/games/hoops/render/scene.ts';
import { CLIPS, SHOT, TIMES } from '../../../src/games/hoops/rules.ts';
import { flick, FPS, play, see, setup, tilt } from './play.ts';

const run = (m: HoopsMatch, sec: number, each: (v: HoopsView) => void = () => {}): ReturnType<HoopsMatch['step']> => { const all = []; for (let i = 0; i < sec * FPS; i++) { each(see(m)); all.push(...m.step(1 / FPS)); } return all; };
const lower = (m: HoopsMatch, from = 0.2): void => { m.input(0, tilt(from)); m.input(0, tilt(from - 0.6)); };
const own = (m: HoopsMatch, slot = 0): HoopsView['shooters'][number] => see(m).shooters.find((s) => s.slot === slot)!;

describe('a ball at the hoop', () => {
  const thrown = (from: ReturnType<typeof v3>, to: ReturnType<typeof v3>, sec = 1.1): Fly => { const b: Fly = { p: from, v: lob(from, to, sec), in: false, rim: false, floor: false }; for (let i = 0; i < 700 && !b.floor; i++) fly(b, 1 / 240); return b; };
  it('goes in when it is thrown there, from everywhere', () => {
    for (const a of [-1, -0.4, 0, 0.7]) { const b = thrown(v3(Math.sin(a) * 5, 2.4, Math.cos(a) * 5), v3(0, HOOP.high, 0)); expect([b.in, b.rim]).toEqual([true, false]); }
  });
  it('comes back off the ring and the board', () => {
    const short = thrown(v3(0, 2.4, 5), v3(0, HOOP.high, 0.33));
    expect([short.in, short.rim]).toEqual([false, true]);
    const b: Fly = { p: v3(0, 3.5, 0.6), v: v3(0, 0, -4), in: false, rim: false, floor: false };
    for (let i = 0; i < 90; i++) fly(b, 1 / 240);
    expect(b.v.z).toBeGreaterThan(0);
  });
});

describe('the shoot-out', () => {
  it('is played to its end by four computers, the same way for the same seed, from all four places', () => {
    const go = (seed: number): string => { const { m, sec } = play(setup({ controllers: {}, seed }), { off: 0, slow: 0, slots: [] }); return `${m.view.winners} ${m.view.resultLabel} ${sec.toFixed(1)}`; };
    for (const seed of [1, 2]) expect(go(seed)).toBe(go(seed));
    const m = new HoopsMatch(setup({ controllers: {} }));
    const places = [0, 1, 2, 3].map(() => new Set<number>());
    run(m, 85, (v) => v.shooters.forEach((s, i) => places[i]!.add(s.place)));
    expect(m.view.winner).toBe(0);
    for (const p of places) expect(p.size).toBe(4);
  });

  it('gathers when the phone is lowered, and shoots with a flick; the ring closes when it is best', () => {
    const m = new HoopsMatch(setup());
    run(m, TIMES.ready + 0.1);
    for (const s of m.all.slice(1)) Object.assign(s, { wait: 99, hold: null }); // no other ball in its way
    expect(see(m).rings).toMatchObject([{ slot: 0, way: 'hold' }]);
    lower(m);
    run(m, 0.1);
    expect(see(m).rings).toMatchObject([{ slot: 0, way: 'up' }]);
    while (see(m).rings[0]!.in > 0.001) m.step(1 / FPS);
    m.input(0, flick(1));
    const e = run(m, 1.4);
    expect(e.find((q) => q.type === 'hit')).toMatchObject({ slot: 0, quality: 'perfect' });
    expect(own(m).points).toBe(1);
  });

  it('knows a lowered phone by where that hand was, high or low', () => {
    for (const from of [-0.2, 0.2, 0.7]) {
      const m = new HoopsMatch(setup());
      run(m, TIMES.ready + 0.1, () => m.input(0, tilt(from)));
      expect(see(m).rings).toMatchObject([{ way: 'hold' }]);
      lower(m, from);
      run(m, 0.1);
      expect(see(m).rings, String(from)).toMatchObject([{ way: 'up' }]);
    }
  });

  it('counts a flick by when it was made', () => {
    const at = (age: number, wait: number): string => {
      const m = new HoopsMatch(setup());
      run(m, TIMES.ready + 0.1);
      lower(m);
      run(m, SHOT.full + wait);
      m.input(0, flick(1, age));
      const e = run(m, 0.1).find((q) => q.type === 'hit' || q.type === 'swingMissed');
      return e?.type === 'hit' ? e.quality : e?.type === 'swingMissed' ? e.why : 'nothing';
    };
    expect(at(0, 0)).toBe('perfect');
    expect(at(0.18, 0.18)).toBe('perfect');
    expect(at(0, 0.2)).toBe('late');
    expect(at(0, -0.25)).toBe('early');
  });

  it('is played from the keyboard: hold, and let go; the push that Space also says is none', () => {
    const m = new HoopsMatch(setup());
    run(m, TIMES.ready + 0.1);
    for (const s of m.all.slice(1)) Object.assign(s, { wait: 99, hold: null });
    m.input(0, { kind: 'keys', x: 0, y: 0, pull: true });
    m.input(0, { kind: 'stab', strength: 0.6 });
    run(m, SHOT.full);
    expect(own(m).shot).toBeGreaterThan(1);
    m.input(0, { kind: 'keys', x: 0, y: 0, pull: false });
    run(m, 1.4);
    expect(own(m).points).toBe(1);
  });

  it('does not throw for whoever does nothing, or only holds the phone down', () => {
    for (const y of [0, -0.8]) {
      const m = new HoopsMatch(setup());
      run(m, 14, () => m.input(0, tilt(y)));
      expect(own(m).points).toBe(0);
      expect(own(m).shot).toBeGreaterThan(9);
    }
  });

  it('pays two for a golden ball, one more for whoever is on fire, and twice for the last ones in the air', () => {
    const { events } = play(setup({ seed: 3 }), { off: 0.02, slow: 0.05 });
    const scores = events.flatMap((e) => (e.type === 'fx' && e.name === 'score' && (e.data as { slot: number }).slot === 0 ? [e.data as { n: number; gold: boolean; last: boolean }] : []));
    expect(scores.slice(0, 3).map((s) => s.n)).toEqual([1, 1, 1]);
    expect(scores.every((s) => s.n >= (s.gold ? 2 : 1))).toBe(true);
    expect(scores.some((s) => s.gold && !s.last && s.n === 3)).toBe(true);
    expect(scores.some((s) => s.last && s.n >= 2)).toBe(true);
  });

  it('is won by whoever has the most, by several after a draw, and says what each has', () => {
    const { m } = play(setup({ seed: 2 }), { off: 0.02, slow: 0.05 });
    expect(m.view.winners).toEqual([0]);
    expect([...m.view.totals!.keys()]).toEqual([0, 1, 2, 3]);
    expect(see(m).order![0]).toBe(0);
    for (const s of m.all) s.points = 7;
    expect(m.view.winners).toEqual([0, 1, 2, 3]);
  });

  it('goes on with the computer in a seat that is left, gives it back, and shows nothing a friend\u2019s screen could not be sent', () => {
    const m = new HoopsMatch(setup());
    m.setController(0, 'ai');
    run(m, 12);
    expect(own(m).shot).toBeLessThan(4);
    expect(JSON.parse(JSON.stringify(m.view.scene))).toEqual(m.view.scene);
    expect(m.view.atServeBoundary).toBe(true);
    m.setController(0, 'human');
    run(m, 1);
    expect(see(m).rings.some((r) => r.slot === 0)).toBe(true);
  });

  it('is harder on each level', () => {
    const first = (['easy', 'normal', 'hard'] as const).map((difficulty) => Array.from({ length: 20 }, (_, i) => (play(setup({ difficulty, seed: i + 1 }), { off: 0.18, slow: 0.35 }).m.view.winners!.includes(0) ? 1 : 0)).reduce((a: number, b) => a + b, 0) / 20);
    expect(first[0]).toBeGreaterThan(0.6);
    expect(first[0]! - first[2]!).toBeGreaterThan(0.25);
  }, 60_000);
});

describe('its picture', () => {
  it('has movements as long as the match thinks', () => {
    expect(timeOf(SHOOTS)).toMatchObject({ from: CLIPS.shot.from, to: CLIPS.shot.to });
    expect(timeOf(PICK)).toMatchObject({ from: CLIPS.pick.from, to: CLIPS.pick.to });
  });
  it('is from behind the one who sits there alone, and else of all four', () => {
    const m = new HoopsMatch(setup());
    const pose = (view: Parameters<ReturnType<typeof createHoopsScene>['from']>[0]): number => { const s = createHoopsScene(); s.from(view); s.update(see(m), 1 / FPS); return s.camera(see(m), 1 / FPS).pos.x; };
    expect(pose({ side: 0, camera: 'broadcast' })).toBe(0);
    expect(pose({ side: 0, camera: 'solo' })).toBeLessThan(-1);
    expect(pose({ side: 1, camera: 'solo', slot: 3 })).toBeGreaterThan(1);
  });
  it('is blended ball by ball', () => {
    const m = new HoopsMatch(setup({ controllers: {} }));
    while (see(m).balls.length < 2) m.step(1 / FPS);
    const a = structuredClone(see(m));
    m.step(0.05);
    const b = structuredClone(see(m));
    expect(blendHoops(a, b, 0.5).balls[0]!.p.y).toBeCloseTo((a.balls[0]!.p.y + b.balls[0]!.p.y) / 2, 6);
    expect(blendHoops(a, { ...b, balls: [] }, 0.5).balls).toEqual(a.balls);
  });
});

it('shoots with the down arrow as with Space', () => {
  const m = new HoopsMatch(setup());
  run(m, TIMES.ready + 0.1);
  m.input(0, { kind: 'keys', x: 0, y: -1, pull: false });
  m.input(0, flick(-1));
  run(m, SHOT.full);
  m.input(0, { kind: 'keys', x: 0, y: 0, pull: false });
  expect(run(m, 0.1).find((e) => e.type === 'hit')).toMatchObject({ slot: 0, quality: 'perfect' });
});
