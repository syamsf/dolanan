import type { Vector3 } from 'three';
import { BODY } from './bones.ts';
import type { Channels } from './channels.ts';
import { clamp } from './clay.ts';

/** The head turns this far against the hips at most, rad. */
const MOST = { side: 1.15, up: 0.6 } as const;
/** How quickly the head gets there, and how quickly it begins or stops to look, per second. */
const RATE = { head: 7, mind: 5 } as const;

/** Turns the head to a place, the eyes first. */
export class Gaze {
  private yaw = 0;
  private bend = 0;
  private mind = 0;

  reset(): void { this.mind = 0; }

  /** `at`: a place in the person's space, or null to look wherever the pose does. `mind`: how much they care, 0..1. */
  step(p: Channels, at: Vector3 | null, dt: number, mind = 1): void {
    const rate = 1 - Math.exp(-RATE.mind * dt);
    if (at) {
      const [x, y, z] = [at.x - p.hx, at.y - (BODY.skull + p.hy), at.z - p.hz];
      const flat = Math.hypot(x, z);
      const yaw = clamp(Math.atan2(-x, -z), -MOST.side, MOST.side);
      const bend = clamp(-Math.atan2(y, flat), -MOST.up, MOST.up);
      if (this.mind < 0.02) [this.yaw, this.bend] = [p.cyaw + p.nyaw, p.cbend * 0.35 + p.nbend];
      const k = 1 - Math.exp(-RATE.head * dt);
      this.yaw += (yaw - this.yaw) * k;
      this.bend += (bend - this.bend) * k;
      p.gx += clamp((this.yaw - yaw) * 2.2, -0.9, 0.9) * this.mind;
      p.gy += clamp((this.bend - bend) * 2, -0.6, 0.6) * this.mind;
    }
    this.mind += ((at ? mind : 0) - this.mind) * rate;
    p.nyaw += (this.yaw - p.cyaw - p.nyaw) * this.mind;
    p.nbend += (this.bend - p.cbend * 0.35 - p.nbend) * this.mind;
  }
}
