import type { MotionSample } from './swing.ts';

type V = { x: number; y: number; z: number };

export interface RawMotion {
  accelerationIncludingGravity: { x: number | null; y: number | null; z: number | null } | null;
  rotationRate: { alpha: number | null; beta: number | null; gamma: number | null } | null;
}

/**
 * Build a MotionSample from a devicemotion event. iOS reports gravity with the
 * opposite sign to Android, so it is negated to make "screen facing up" match.
 * Returns null when rotation or gravity is missing.
 */
export function toMotionSample(e: RawMotion, isIOS: boolean, t: number): MotionSample | null {
  const g = e.accelerationIncludingGravity;
  const r = e.rotationRate;
  if (!g || !r) return null;
  if (g.x === null || g.y === null || g.z === null) return null;
  if (r.alpha === null || r.beta === null || r.gamma === null) return null;
  const k = isIOS ? -1 : 1;
  return {
    t,
    rot: { a: r.alpha, b: r.beta, g: r.gamma },
    grav: { x: k * g.x, y: k * g.y, z: k * g.z },
  };
}

export function angleBetween(a: V, b: V): number {
  const la = Math.hypot(a.x, a.y, a.z);
  const lb = Math.hypot(b.x, b.y, b.z);
  if (la === 0 || lb === 0) return 0;
  const cos = (a.x * b.x + a.y * b.y + a.z * b.z) / (la * lb);
  return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI;
}

/** Edge-triggered serve raise: fires once, and only after a sample below the threshold was seen. */
export class RaiseTrigger {
  private armed = false;
  private sent = false;

  reset(): void {
    this.armed = false;
    this.sent = false;
  }

  /** Mark the serve as sent by another route (a tap). */
  markSent(): void {
    this.sent = true;
  }

  get alreadySent(): boolean {
    return this.sent;
  }

  update(angleDeg: number, thresholdDeg: number): boolean {
    if (this.sent) return false;
    if (angleDeg <= thresholdDeg) {
      this.armed = true;
      return false;
    }
    if (!this.armed) return false;
    this.sent = true;
    return true;
  }
}
