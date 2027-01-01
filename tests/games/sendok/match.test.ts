import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { SwordHand } from '../../../src/core/swordHand.ts';
import { createRng } from '../../../src/core/rng.ts';
import { blendSendok } from '../../../src/games/sendok/blend.ts';
import { SendokMatch } from '../../../src/games/sendok/match.ts';
import { HAND, S, SPOONS } from '../../../src/games/sendok/rules.ts';
import { carries, HANDS, lies, play, RELAY, run, see, setup, thumb, until } from './play.ts';

describe('the phone is the spoon', () => {
  it('says how far its right side and its top are lower than level, whichever way it points', () => {
    for (const heading of [0, 70, -160]) for (const [x, y] of [[0, 0], [12, 0], [0, 9], [-20, -15]] as const) {
      const rad = Math.PI / 180;
      // Lying flat in a world whose z is up, turned about that, then its top lowered, then its right side.
      const q = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), heading * rad).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -y * rad)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), x * rad));
      const [i] = new SwordHand(400).feed({ t: 1000, q: [q.w, q.x, q.y, q.z], step: 10, g: [0, 0, 0, 0, 0, 0] }, 0);
      const l = (i as { lies: { x: number; y: number } }).lies;
      expect(l.y, `${heading} ${x} ${y}`).toBeCloseTo(y, 4);
      expect(Math.abs(l.x - x)).toBeLessThan(x && y ? 1 : 1e-4); // tilted both ways, the one takes a little of the other
    }
  });
  it('level is how it was held while everybody stood still, and not really level', () => {
    const m = new SendokMatch(setup());
    until(m, (v) => v.phase === 'race', () => m.input(0, lies(5, -12)));
    run(m, 1, () => m.input(0, lies(5, -12)));
    expect(see(m).men[0]).toMatchObject({ tx: 0, ty: 0, does: 'go' });
    run(m, 0.1, () => m.input(0, lies(5 + HAND.calm + SPOONS.normal.tilt / 10, -12)));
    expect(see(m).men[0]!.tx).toBeCloseTo(0.1);
  });
  it('is no spirit level: a hand that stands still for a person, and wanders as hands do, keeps the marble', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const m = new SendokMatch(setup({ seed }));
      const rng = createRng(seed);
      const off = { x: 0, y: 0 };
      // Some 5 degrees about level, and nobody does anything about the marble: it fell within 2 s (played 2027-01-01).
      const all = [...until(m, (v) => v.phase === 'race', () => m.input(0, lies(3, -9))), ...run(m, 6, () => { for (const c of ['x', 'y'] as const) off[c] += -off[c] / 96 + (rng() + rng() + rng() - 1.5) * 2 * 5 * Math.sqrt(2 / 96); m.input(0, lies(3 + off.x, -9 + off.y)); })];
      expect(all.filter((e) => e.type === 'fx' && e.name === 'drop' && (e.data as { slot: number }).slot === 0), String(seed)).toHaveLength(0);
    }
  });
  it('is held anew while the marble is put back: that is level then', () => {
    const m = new SendokMatch(setup());
    until(m, (v) => v.phase === 'race', () => m.input(0, lies(0, 0)));
    until(m, (v) => v.men[0]!.does === 'lost', () => m.input(0, lies(60, 0)));
    until(m, (v) => v.men[0]!.does === 'put', () => m.input(0, lies(20, -15)));
    until(m, (v) => v.men[0]!.does === 'go', () => m.input(0, lies(20, -15)));
    run(m, 0.3, () => m.input(0, lies(20, -15)));
    expect(see(m).men[0]).toMatchObject({ tx: 0, ty: 0 });
  });
  it('the thumb walks, further it runs, and back at the middle it stops', () => {
    const m = new SendokMatch(setup());
    until(m, (v) => v.phase === 'race');
    const speed = (y: number): number => { m.input(0, thumb(y)); (m.men[0] as { mx: number }).mx = 0; run(m, 1.4, () => { Object.assign(m.men[0]!, { mx: 0, my: 0, ux: 0, uy: 0 }); }); return see(m).men[0]!.v; };
    expect(speed(0.5)).toBeCloseTo(S.walk, 1);
    expect(speed(1)).toBeGreaterThan(S.walk + 0.3);
    expect(speed(0)).toBe(0);
  });
  it('has a place for the thumb, and says what to do at the start', () => {
    const m = new SendokMatch(setup());
    expect(m.view.pads!.get(0)).toEqual({ drag: 'stick' });
    expect(m.view.hows!.get(0)![0]).toMatch(/level/);
    expect(m.view.pads!.has(1)).toBe(false);
  });
});

it('with keys up walks, with Space it runs, and the others tilt', () => {
  const m = new SendokMatch(setup());
  until(m, (v) => v.phase === 'race');
  m.input(0, { kind: 'keys', x: 0, y: 1, pull: false });
  run(m, 1.2);
  expect(see(m).men[0]!.v).toBeCloseTo(S.walk, 1);
  m.input(0, { kind: 'keys', x: 0, y: 1, pull: true });
  run(m, 0.3);
  expect(see(m).men[0]!.v).toBeGreaterThan(S.walk + 0.1);
  const n = new SendokMatch(setup());
  until(n, (v) => v.phase === 'race');
  n.input(0, { kind: 'keys', x: 1, y: 0, pull: false });
  run(n, 0.5);
  expect(see(n).men[0]!.tx).toBeGreaterThan(0.1);
});

describe('three heats', () => {
  it('give points by place, the last one twice as many, and end with a winner', () => {
    const { m, events } = play(setup({ seed: 3 }), HANDS.good);
    const v = see(m);
    expect(v.heat).toBe(3);
    expect(v.points.reduce((a, b) => a + b)).toBeLessThanOrEqual(24);
    expect(v.points.reduce((a, b) => a + b)).toBeGreaterThan(12);
    expect(m.view.winners).toEqual([v.best![0]]);
    expect(v.points[v.best![0]!]).toBe(Math.max(...v.points));
    expect(events.filter((e) => e.type === 'match')).toHaveLength(1);
    expect(events.filter((e) => e.type === 'round')).toHaveLength(3);
  });
  it('have a way of their own each, and a single heat has the cones', () => {
    const ways: string[] = [];
    const m = new SendokMatch(setup({ controllers: {} }));
    for (let i = 0; i < 60 * 300 && m.view.winner === null; i++) { m.step(1 / 60); const { way } = see(m); if (ways.at(-1) !== way) ways.push(way); }
    expect(ways).toEqual(['plain', 'cones', 'wild']);
    expect(see(new SendokMatch(setup({ length: 1 }))).way).toBe('cones');
  });
  it('end also when somebody never moves', () => {
    const m = new SendokMatch(setup({ length: 1 }));
    until(m, () => m.view.winner !== null, () => {}, S.most + 20);
    expect(m.view.winners).not.toContain(0);
  });
});

describe('the relay', () => {
  it('is of two pairs, and one hand carries it all the way when the partner is a computer', () => {
    const m = new SendokMatch(setup({ ...RELAY, seed: 2 }));
    expect(see(m).men.map((x) => x.hand)).toEqual([0, 0, null, null]);
    const hand = carries(m, 0, HANDS.good, 2);
    until(m, (v) => v.men[1]!.does === 'turn', hand);
    expect(see(m).men[0]!.does).toBe('done');
    until(m, (v) => v.phase === 'rest', hand);
    const { points } = see(m);
    expect([points[0], points[2]].sort()).toEqual([0, 1]);
    expect(points[0]).toBe(points[1]);
  });
  it('gives each of two people their own part', () => {
    const m = new SendokMatch(setup({ ...RELAY, controllers: { 0: 'human', 1: 'human' } }));
    expect(see(m).men.map((x) => x.hand)).toEqual([0, 1, null, null]);
    const [a, b] = [carries(m, 0, HANDS.good, 4), carries(m, 1, HANDS.good, 5)];
    until(m, (v) => v.men[1]!.does === 'done' || v.phase === 'rest', () => { a(); b(); });
  });
  it('is won by the pair that is first twice', () => {
    for (const seed of [1, 2, 3]) {
      const { m } = play(setup({ ...RELAY, seed }), HANDS.good);
      const { points, heat } = see(m);
      expect(Math.max(...points)).toBe(2);
      expect(heat).toBe(points[0]! + points[2]!);
      expect(m.view.winners).toEqual(points[0]! > points[2]! ? [0, 1] : [2, 3]);
    }
  });
});

it('somebody who leaves is carried on by the computer', () => {
  const m = new SendokMatch(setup({ length: 1 }));
  until(m, (v) => v.phase === 'race');
  m.setController(0, 'ai');
  expect(see(m).men[0]!.hand).toBe(null);
  run(m, 4);
  expect(see(m).men[0]!.z + m.men[0]!.drops).toBeGreaterThan(1);
});
it('a view for another screen is small, and shows one\u2019s own marble as late as it is known', () => {
  const m = new SendokMatch(setup());
  until(m, (v) => v.phase === 'race');
  m.input(0, thumb(0.5));
  run(m, 0.5);
  const a = see(m);
  run(m, 0.1);
  const b = see(m);
  expect(JSON.stringify(b).length).toBeLessThan(2200);
  expect(blendSendok(a, b, 0.5, b, [0]).men[0]!.z).toBe(b.men[0]!.z);
  expect(blendSendok(a, b, 0.5, b, [0]).men[1]!.z).toBeCloseTo((a.men[1]!.z + b.men[1]!.z) / 2);
});

it('a thumb that is lifted while the match stands still walks no further', () => {
  const m = new SendokMatch(setup());
  until(m, (v) => v.phase === 'race');
  m.input(0, thumb(1));
  run(m, 0.5);
  m.setPaused(true);
  m.input(0, thumb(0));
  m.setPaused(false);
  run(m, 1.5);
  expect(see(m).men[0]!.v).toBe(0);
});
it('the computers are as steady at any speed of the picture, more or less', () => {
  const drops = (fps: number): number => { let n = 0; for (let seed = 1; seed <= 25; seed++) { const m = new SendokMatch(setup({ controllers: {}, seed, length: 1 })); for (let i = 0; i < fps * 90 && m.view.winner === null; i++) m.step(1 / fps); n += m.men.reduce((k, r) => k + r.drops, 0); } return n; };
  const [slow, usual] = [drops(30), drops(60)];
  expect(slow).toBeLessThan(usual * 1.5 + 6);
}, 30_000);
