import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import { aside, bendAt, gustAt, onPlank, pilot, racer, stepRacer, type Input, type Racer, type RaceEvent } from '../../../src/games/sendok/race.ts';
import { S, SPOONS, type Way } from '../../../src/games/sendok/rules.ts';

/** Two computers. */
const HANDS = { good: { dare: 0.9, shake: 0.06, care: 1, slip: 0.02 }, careless: { dare: 1, shake: 0.55, care: 0, slip: 0.3 } } as const;

const H = 1 / 60;
const still: Input = { walk: false, run: false, tx: 0, ty: 0 };
function go(r: Racer, sec: number, i: Partial<Input>, way: Way = 'plain', o: { long?: number; hands?: boolean; seed?: number } = {}): RaceEvent[] {
  const rng = createRng(o.seed ?? 3);
  const all: RaceEvent[] = [];
  for (let t = 0; t < sec; t += H) all.push(...stepRacer(r, H, { ...still, ...i }, t, rng, way, o.long ?? S.long, o.hands));
  return all;
}
const fresh = (does: Racer['does'] = 'go'): Racer => racer(createRng(5), does);

describe('the marble', () => {
  it('lies in the middle while the spoon is level, and to the side it is tilted to', () => {
    const r = fresh();
    go(r, 3, {});
    expect(Math.hypot(r.mx, r.my)).toBeLessThan(1e-6);
    go(r, 5, { tx: 0.1 });
    expect(r).toMatchObject({ does: 'go' });
    expect(r.mx).toBeGreaterThan(0.2);
    go(r, 5, { ty: -0.1 });
    expect(r.my).toBeLessThan(-0.2);
  });
  it('falls when that is too much, is fetched, and is put back at the start', () => {
    const r = fresh();
    go(r, 4, { walk: true });
    const at = r.z;
    const all: RaceEvent[] = [];
    while (r.does === 'go') all.push(...go(r, H, { walk: true, tx: 0.5 }));
    expect(all).toContain('drop');
    expect(r.drops).toBe(1);
    expect(at).toBeGreaterThan(1);
    const fell = r.z;
    expect(all.concat(go(r, 6, {}))).toEqual(expect.arrayContaining(['home', 'again']));
    expect(r.does).toBe('go');
    expect(r.z).toBeCloseTo(fell - SPOONS.normal.back, 0);
    expect(Math.hypot(r.mx, r.my)).toBeLessThan(0.1);
  });
  it('hangs at the rim for a moment: tilted back at once it is saved, and else it goes over', () => {
    for (const saves of [true, false]) {
      const r = fresh();
      const all: RaceEvent[] = [];
      for (let t = 0; t < 4 && !all.includes('edge'); t += H) all.push(...go(r, H, { tx: 0.5 }));
      expect(all).toContain('edge');
      all.push(...go(r, SPOONS.normal.hangs * 0.6, { tx: 0.5 }));
      expect(r.does).toBe('go');
      all.push(...go(r, 1.2, { tx: saves ? -0.3 : 0.5 }));
      expect(all.includes('drop')).toBe(!saves);
      if (saves) expect(all).toContain('close');
    }
  });
  it('goes back to the start with it on the hard level only', () => {
    for (const [level, back] of [['easy', 0], ['normal', SPOONS.normal.back], ['hard', 99]] as const) {
      const r = racer(createRng(5), 'go', SPOONS[level]);
      r.z = 6;
      r.does = 'lost';
      go(r, 4, {});
      expect(r.z).toBeCloseTo(Math.max(0, 6 - back), 1);
    }
  });
  it('is pushed back by speeding up and ahead by stopping, outwards by a curve, and to the right by the wind', () => {
    const r = fresh();
    go(r, 0.4, { walk: true, run: true });
    expect(r.my).toBeLessThan(0);
    const s = fresh();
    s.v = S.run;
    s.step = -9; // no foot comes down meanwhile
    go(s, 0.3, {});
    expect(s.my).toBeGreaterThan(0);
    const w = fresh();
    w.z = (S.gust[0] + S.gust[1]) / 2;
    go(w, 0.5, {}, 'wild');
    expect(w.mx).toBeGreaterThan(0.1);
  });
  it('hops on the plank when one runs over it, and not when one is careful', () => {
    const over = (run: boolean, walk: number): RaceEvent[] => { const r = fresh(); r.z = S.plank[0]; r.v = walk; const all: RaceEvent[] = []; for (let i = 0; i < 90 && r.does === 'go'; i++) { r.v = walk; all.push(...stepRacer(r, H, { ...still, walk: true, run }, i * H, createRng(i), 'wild', S.long)); } return all; };
    expect(over(true, S.run)).toContain('hop');
    expect(over(false, 0.6)).not.toContain('hop');
    expect(over(false, 0.6)).toContain('plank');
  });
});

describe('the relay', () => {
  it('stops before the partner, and a gentle tilt ahead hands it over', () => {
    const r = fresh();
    r.z = S.leg - 0.6;
    const at: RaceEvent[] = [];
    for (let i = 0; i < 400 && r.does !== 'done'; i++) at.push(...stepRacer(r, H, { ...still, walk: true, ty: r.does === 'pass' && r.t > 0.4 ? 0.24 : 0 }, i * H, createRng(i), 'plain', S.leg, true));
    expect(at).toEqual(expect.arrayContaining(['pass', 'over']));
    expect(r.z).toBeLessThanOrEqual(S.leg);
  });
  it('to the side it falls', () => {
    const r = fresh('pass');
    r.z = S.leg;
    expect(go(r, 4, { tx: 0.5 }, 'plain', { long: S.leg, hands: true })).toContain('drop');
  });
});

it('the way begins and ends straight, and only its own things are on it', () => {
  for (const z of [0, S.long]) expect(aside('cones', z, S.long)).toBeCloseTo(0);
  expect(Math.abs(aside('cones', S.wave * 0.75, S.long))).toBeGreaterThan(0.2);
  expect([bendAt('plain', 4, S.long), gustAt('cones', 8), onPlank('cones', 4)]).toEqual([0, 0, false]);
});
it('whoever is steady comes sooner and drops it less than whoever is not', () => {
  const race = (k: keyof typeof HANDS): { sec: number; drops: number } => {
    let [sec, drops] = [0, 0];
    for (let seed = 1; seed <= 30; seed++) for (const way of ['plain', 'cones', 'wild'] as const) {
      const rng = createRng(seed);
      const r = racer(rng, 'go');
      let t = 0;
      for (; r.does !== 'done' && t < 90; t += H) stepRacer(r, H, pilot(r, HANDS[k], H, t, rng, way, S.long), t, rng, way, S.long);
      sec += t;
      drops += r.drops;
    }
    return { sec, drops };
  };
  const [good, careless] = [race('good'), race('careless')];
  expect(good.drops).toBeLessThan(careless.drops * 0.3);
  expect(good.sec).toBeLessThan(careless.sec);
}, 30_000);
