import { describe, expect, it } from 'vitest';
import {
  Calibrator,
  SwingDetector,
  type Calibration,
  type DetectedSwing,
  type MotionSample,
} from '../../src/controller/swing.ts';

type V = { x: number; y: number; z: number };
// phone held upright-ish: gravity split between y and z; pose(45) is the neutral grip
const pose = (deg: number): V => {
  const r = (deg * Math.PI) / 180;
  return { x: 0, y: 9.81 * Math.cos(r), z: 9.81 * Math.sin(r) };
};
const UP: V = pose(45);
const FORE: V = { x: 1, y: 0, z: 0 };
const BACK: V = { x: -1, y: 0, z: 0 };
const cal: Calibration = { neutralGrav: UP, foreAxis: FORE };

/** 100 Hz samples: 300 ms idle lead-in, then a triangle of `durationMs` peaking mid-way, then idle tail. */
function trace(peakDps: number, axis: V, durationMs: number, grav: V, t0 = 0, lead = 300): MotionSample[] {
  const out: MotionSample[] = [];
  const mk = (t: number, mag: number): MotionSample => ({
    t,
    rot: { b: axis.x * mag, g: axis.y * mag, a: axis.z * mag },
    grav,
  });
  for (let t = t0; t < t0 + lead; t += 10) out.push(mk(t, 0));
  const s = t0 + lead;
  for (let dt = 0; dt <= durationMs; dt += 10) {
    const f = dt / durationMs;
    out.push(mk(s + dt, peakDps * (f <= 0.5 ? f * 2 : (1 - f) * 2)));
  }
  for (let t = s + durationMs + 10; t < s + durationMs + 100; t += 10) out.push(mk(t, 0));
  return out;
}

function run(samples: MotionSample[]): DetectedSwing[] {
  const d = new SwingDetector(cal);
  return samples.map((s) => d.push(s)).filter((x): x is DetectedSwing => x !== null);
}

// positive = screen facing more up
const tilted = (deg: number): V => pose(45 + deg);

describe('SwingDetector', () => {
  it('no swing below threshold', () => {
    expect(run(trace(200, FORE, 200, UP))).toEqual([]);
  });

  it('forehand peak 1200 dps gives one swing, power 1, side fore', () => {
    const r = run(trace(1200, FORE, 200, UP));
    expect(r).toHaveLength(1);
    expect(r[0]!.power).toBe(1);
    expect(r[0]!.side).toBe('fore');
    expect(r[0]!.t).toBe(400); // peak sample: 300 lead + 100
  });

  it('same trace on the opposite axis gives side back', () => {
    const r = run(trace(1200, BACK, 200, UP));
    expect(r).toHaveLength(1);
    expect(r[0]!.side).toBe('back');
  });

  it('power scales', () => {
    const r = run(trace(725, FORE, 200, UP));
    expect(r[0]!.power).toBeCloseTo(0.5, 1);
  });

  it('double peak within 350 ms counts once', () => {
    // first peak at 400 ms, second peak at 500 ms
    const a = trace(1200, FORE, 200, UP, 0).filter((s) => s.t <= 450);
    const b = trace(1200, FORE, 200, UP, 300, 100).filter((s) => s.t > 450);
    const merged = [...a, ...b];
    expect(run(trace(1200, FORE, 200, UP, 300, 100)).map((x) => x.t)).toEqual([500]);
    expect(run(merged)).toHaveLength(1);
  });

  it('two swings 500 ms apart count twice', () => {
    const a = trace(1200, FORE, 200, UP, 0); // peak 400
    const b = trace(1200, FORE, 200, UP, 500); // peak 900
    expect(run([...a, ...b].sort((x, y) => x.t - y.t))).toHaveLength(2);
  });

  it('shot type follows pre-swing tilt and power', () => {
    expect(run(trace(1200, FORE, 200, tilted(40)))[0]!.shot).toBe('lob');
    expect(run(trace(1200, FORE, 200, tilted(-40)))[0]!.shot).toBe('slice');
    expect(run(trace(1200, FORE, 200, UP))[0]!.shot).toBe('topspin');
    expect(run(trace(600, FORE, 200, UP))[0]!.shot).toBe('flat');
  });
});

describe('Calibrator', () => {
  const sample = (t: number, mag: number): MotionSample => ({
    t,
    rot: { b: 0, g: mag * 0.6, a: mag * 0.8 },
    grav: UP,
  });

  it('is null with no forehand swing', () => {
    const c = new Calibrator();
    c.pushNeutral(sample(0, 0));
    c.pushForehand(sample(10, 100));
    expect(c.result()).toBeNull();
  });

  it('is null with no neutral samples', () => {
    const c = new Calibrator();
    c.pushForehand(sample(10, 1000));
    expect(c.result()).toBeNull();
  });

  it('returns a unit foreAxis and averaged neutral', () => {
    const c = new Calibrator();
    c.pushNeutral(sample(0, 0));
    c.pushForehand(sample(10, 500));
    c.pushForehand(sample(20, 1000));
    c.pushForehand(sample(30, 300));
    const r = c.result()!;
    expect(Math.hypot(r.foreAxis.x, r.foreAxis.y, r.foreAxis.z)).toBeCloseTo(1, 6);
    expect(r.foreAxis.y).toBeCloseTo(0.6, 6);
    expect(r.foreAxis.z).toBeCloseTo(0.8, 6);
    expect(r.neutralGrav).toEqual(UP);
  });
});
