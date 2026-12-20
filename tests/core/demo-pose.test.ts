import { describe, expect, it } from 'vitest';
import type { CalDemo, DemoMotion } from '../../src/core/calibration.ts';
import { LOOP_MS, aimAngleDeg, contactT, demoPose } from '../../src/core/demo/pose.ts';

const MOTIONS: DemoMotion[] = ['overhead', 'sidearm', 'underhand', 'toss-serve', 'chop', 'brush'];
const d = (motion: DemoMotion, side: CalDemo['side'] = 'fore', pace: CalDemo['pace'] = 'normal'): CalDemo => ({ motion, side, pace });

/** Loop fractions where the pose is in its swing phase, in order. */
function swingTs(demo: CalDemo): number[] {
  const ts: number[] = [];
  for (let i = 0; i < 1000; i++) if (demoPose(demo, i / 1000).phase === 'swing') ts.push(i / 1000);
  return ts;
}

describe('demo poses', () => {
  it('finite for every motion, side and pace over t in [-0.5, 1.5]', () => {
    for (const m of MOTIONS) for (const side of ['fore', 'back'] as const) for (const pace of ['hard', 'soft', 'normal'] as const) {
      for (let i = 0; i < 50; i++) {
        const p = demoPose(d(m, side, pace), -0.5 + (2 * i) / 49);
        for (const pt of [p.shoulder, p.elbow, p.hand, p.head]) {
          expect(Number.isFinite(pt.x) && Number.isFinite(pt.y)).toBe(true);
        }
      }
    }
  });

  it('contact heights', () => {
    const at = (m: DemoMotion) => demoPose(d(m), contactT(m)).head.y;
    expect(at('overhead')).toBeGreaterThan(1.0);
    expect(at('toss-serve')).toBeGreaterThan(1.0);
    expect(at('sidearm')).toBeGreaterThan(0.5);
    expect(at('sidearm')).toBeLessThan(0.8);
    expect(at('underhand')).toBeLessThan(0.5);
  });

  it('contact falls inside the swing phase', () => {
    for (const m of MOTIONS) expect(demoPose(d(m), contactT(m)).phase).toBe('swing');
  });

  it('chop goes high to low and brush low to high', () => {
    const ends = (m: DemoMotion) => {
      const ts = swingTs(d(m));
      return [demoPose(d(m), ts[0]!).head.y, demoPose(d(m), ts[ts.length - 1]!).head.y] as const;
    };
    const [chopA, chopB] = ends('chop');
    expect(chopA).toBeGreaterThan(chopB);
    const [brushA, brushB] = ends('brush');
    expect(brushA).toBeLessThan(brushB);
  });

  it('backhand sidearm starts on the left and ends on the right', () => {
    const demo = d('sidearm', 'back');
    const ts = swingTs(demo);
    expect(demoPose(demo, ts[0]!).head.x).toBeLessThan(0);
    expect(demoPose(demo, ts[ts.length - 1]!).head.x).toBeGreaterThan(0);
  });

  it('pace changes timing not path', () => {
    expect(LOOP_MS.hard).toBeLessThan(LOOP_MS.normal);
    expect(LOOP_MS.normal).toBeLessThan(LOOP_MS.soft);
    for (const m of MOTIONS) {
      const hard = demoPose(d(m, 'fore', 'hard'), contactT(m)).head;
      const soft = demoPose(d(m, 'fore', 'soft'), contactT(m)).head;
      expect(hard.x).toBeCloseTo(soft.x, 9);
      expect(hard.y).toBeCloseTo(soft.y, 9);
    }
  });

  it('the racket stays drawn and the arm stays connected in every frame', () => {
    const len = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
    for (const m of MOTIONS) for (const side of ['fore', 'back'] as const) {
      for (let i = 0; i < 200; i++) {
        const p = demoPose(d(m, side), i / 200);
        expect(len(p.hand, p.head), `${m}/${side} racket at ${i / 200}`).toBeGreaterThan(0.2);
        expect(len(p.shoulder, p.elbow), `${m}/${side} upper arm at ${i / 200}`).toBeCloseTo(0.17, 2);
        expect(len(p.elbow, p.hand), `${m}/${side} forearm at ${i / 200}`).toBeLessThan(0.16);
      }
    }
  });

  it('both arms move smoothly, with no jump between frames, across the loop wrap too', () => {
    const N = 1000;
    for (const m of MOTIONS) for (const side of ['fore', 'back'] as const) {
      for (let i = 0; i < N; i++) {
        const a = demoPose(d(m, side), i / N);
        const b = demoPose(d(m, side), (i + 1) / N);
        const jump = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - q.x, p.y - q.y);
        expect(jump(a.offHand, b.offHand), `${m}/${side} off hand at ${i / N}`).toBeLessThan(0.05);
        expect(jump(a.hand, b.hand), `${m}/${side} hand at ${i / N}`).toBeLessThan(0.05);
      }
    }
  });

  it('the racket head is near its top speed at contact, not braking into it', () => {
    const speed = (demo: CalDemo, t: number) => {
      const h = 1e-4;
      const a = demoPose(demo, t - h).head;
      const b = demoPose(demo, t + h).head;
      return Math.hypot(b.x - a.x, b.y - a.y) / (2 * h);
    };
    for (const m of MOTIONS) for (const side of ['fore', 'back'] as const) {
      const demo = d(m, side);
      let peak = 0;
      for (let i = 1; i < 1000; i++) {
        const t = i / 1000;
        if (demoPose(demo, t).phase === 'swing' && demoPose(demo, t + 1e-4).phase === 'swing' && demoPose(demo, t - 1e-4).phase === 'swing') {
          peak = Math.max(peak, speed(demo, t));
        }
      }
      expect(speed(demo, contactT(m, side)), `${m}/${side}`).toBeGreaterThan(0.7 * peak);
    }
  });

  it('aim angles', () => {
    expect(aimAngleDeg('left')).toBe(-30);
    expect(aimAngleDeg('middle')).toBe(0);
    expect(aimAngleDeg('right')).toBe(30);
  });
});
