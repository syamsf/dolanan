import type { ShotType } from '../shared/protocol.ts';

export interface MotionSample {
  t: number; // ms, performance.now
  rot: { a: number; b: number; g: number }; // deg/s: alpha(z), beta(x), gamma(y)
  grav: { x: number; y: number; z: number }; // accelerationIncludingGravity, m/s²
}
export interface Calibration {
  neutralGrav: { x: number; y: number; z: number };
  foreAxis: { x: number; y: number; z: number }; // unit vector, rotation-rate space (b, g, a)
}
export interface DetectedSwing {
  t: number;
  power: number;
  side: 'fore' | 'back';
  shot: ShotType;
}

export const SWING = {
  startDps: 250,
  fullDps: 1200,
  refractoryMs: 350,
  tiltDeg: 25,
  topspinPower: 0.75,
  preMs: 150,
} as const;

type V = { x: number; y: number; z: number };

const rotVec = (s: MotionSample): V => ({ x: s.rot.b, y: s.rot.g, z: s.rot.a });
const len = (v: V): number => Math.hypot(v.x, v.y, v.z);
const dot = (a: V, b: V): number => a.x * b.x + a.y * b.y + a.z * b.z;
const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

function avgGrav(samples: MotionSample[]): V {
  const sum = { x: 0, y: 0, z: 0 };
  for (const s of samples) {
    sum.x += s.grav.x;
    sum.y += s.grav.y;
    sum.z += s.grav.z;
  }
  const n = samples.length;
  return { x: sum.x / n, y: sum.y / n, z: sum.z / n };
}

/** Signed tilt in degrees of gPre relative to neutral; positive = screen facing more up. */
function signedTilt(gPre: V, neutral: V): number {
  const lp = len(gPre);
  const ln = len(neutral);
  if (lp === 0 || ln === 0) return 0;
  const dz = gPre.z / lp - neutral.z / ln;
  if (dz === 0) return 0;
  const cos = Math.min(1, Math.max(-1, dot(gPre, neutral) / (lp * ln)));
  const deg = (Math.acos(cos) * 180) / Math.PI;
  return dz > 0 ? deg : -deg;
}

export class SwingDetector {
  private history: MotionSample[] = [];
  private active: { startGrav: V; peak: number; peakSample: MotionSample } | null = null;
  private blockedUntil = -Infinity;

  constructor(private readonly cal: Calibration) {}

  push(s: MotionSample): DetectedSwing | null {
    const mag = len(rotVec(s));
    let out: DetectedSwing | null = null;

    if (this.active) {
      const a = this.active;
      if (mag > a.peak) {
        a.peak = mag;
        a.peakSample = s;
      } else if (mag < 0.6 * a.peak) {
        out = this.finish(a);
        this.active = null;
      }
    } else if (mag >= SWING.startDps && s.t >= this.blockedUntil) {
      const pre = this.history.filter((h) => h.t >= s.t - SWING.preMs && h.t < s.t);
      this.active = {
        startGrav: avgGrav(pre.length > 0 ? pre : [s]),
        peak: mag,
        peakSample: s,
      };
    }

    this.history.push(s);
    const cutoff = s.t - SWING.preMs;
    while (this.history.length > 0 && this.history[0]!.t < cutoff) this.history.shift();
    return out;
  }

  private finish(a: { startGrav: V; peak: number; peakSample: MotionSample }): DetectedSwing {
    const power = clamp01((a.peak - SWING.startDps) / (SWING.fullDps - SWING.startDps));
    const side = dot(rotVec(a.peakSample), this.cal.foreAxis) > 0 ? 'fore' : 'back';
    const tilt = signedTilt(a.startGrav, this.cal.neutralGrav);
    let shot: ShotType;
    if (tilt >= SWING.tiltDeg) shot = 'lob';
    else if (tilt <= -SWING.tiltDeg) shot = 'slice';
    else shot = power >= SWING.topspinPower ? 'topspin' : 'flat';
    this.blockedUntil = a.peakSample.t + SWING.refractoryMs;
    return { t: a.peakSample.t, power, side, shot };
  }
}

export class Calibrator {
  private neutral: MotionSample[] = [];
  private peak: MotionSample | null = null;
  private peakMag = 0;

  pushNeutral(s: MotionSample): void {
    this.neutral.push(s);
  }

  pushForehand(s: MotionSample): void {
    const m = len(rotVec(s));
    if (m > this.peakMag) {
      this.peakMag = m;
      this.peak = s;
    }
  }

  result(): Calibration | null {
    if (!this.peak || this.peakMag < SWING.startDps || this.neutral.length === 0) return null;
    const r = rotVec(this.peak);
    const l = len(r);
    return {
      neutralGrav: avgGrav(this.neutral),
      foreAxis: { x: r.x / l, y: r.y / l, z: r.z / l },
    };
  }
}
