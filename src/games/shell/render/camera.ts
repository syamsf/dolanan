import { Vector3 } from 'three';
import type { CameraPose } from '../../../core/game.ts';
import { clamp, ease, mix } from '../../../core/render/ease.ts';
import type { Shot } from './plan.ts';
import { SEAT } from './sitter.ts';

interface Look { at: readonly [number, number, number]; look: readonly [number, number, number]; fov: number }
const LOOKS: Record<Shot, Look> = {
  seat: { at: [0, 1.53, SEAT + 0.12], look: [0, 0.98, -0.2], fov: 65 },
  // Your own trigger hand is in the picture.
  over: { at: [-0.1, 1.74, SEAT + 0.22], look: [0.07, 1.04, 0], fov: 52 },
  lean: { at: [0, 1.42, SEAT - 0.02], look: [0, 0.86, 0.02], fov: 58 },
  load: { at: [0.03, 1.33, 0.42], look: [0, 1.08, -0.62], fov: 45 },
  him: { at: [0.05, 1.42, 0.62], look: [0, 1.24, -0.95], fov: 44 },
  self: { at: [0, 1.4, SEAT + 0.08], look: [0, 0.95, -0.1], fov: 54 },
  saw: { at: [-0.03, 1.4, SEAT - 0.12], look: [0.05, 0.93, 0.3], fov: 47 },
  hisSaw: { at: [0.22, 1.36, 0.14], look: [-0.03, 1.02, -0.52], fov: 46 },
};
/** So much closer it comes while a barrel is sawn, degrees. */
const CLOSER: Partial<Record<Shot, number>> = { saw: 9, hisSaw: 6 };
/** Thrown back by a shot for so long, s. */
const KNOCKED = 1.7;

/** The eyes of whoever plays, and a few looks from closer by. */
export class TableCamera {
  private readonly at = new Vector3();
  private readonly look = new Vector3();
  private fov = 50;
  private fresh = true;
  private t = 0;
  /** How much the picture shakes, 0..1, and how much is left of being thrown back. */
  private trauma = 0;
  private knocked = 0;

  /** It is behind the player's own seat, so their body is in the picture. */
  get behind(): boolean { return !this.fresh && this.at.z > SEAT + 0.14; }

  cut(): void {
    this.fresh = true;
    this.trauma = this.knocked = this.t = 0;
  }

  shake(k: number): void { this.trauma = Math.max(this.trauma, k); }
  /** The player is hit. */
  knock(): void { this.knocked = 1; }

  /** `k`: how far the barrel is sawn. `calm`: nothing shakes and nobody is thrown back. */
  update(shot: Shot, k: number, calm: boolean, dt: number): CameraPose {
    const { at, look, fov } = LOOKS[shot];
    const by = (rate: number): number => (this.fresh ? 1 : ease(rate, dt));
    this.at.lerp(new Vector3(...at), by(5));
    this.look.lerp(new Vector3(...look), by(6));
    this.fov = mix(this.fov, fov - (CLOSER[shot] ?? 0) * k, by(5));
    this.fresh = false;
    this.t += dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.25);
    this.knocked = Math.max(0, this.knocked - dt / KNOCKED);

    const { t } = this;
    const idle = calm ? 0 : 1;
    const q = this.trauma ** 2 * idle;
    const back = Math.sin((clamp((1 - this.knocked) * 6, 0, 1) * Math.PI) / 2) * this.knocked * idle;
    const n = (a: number): number => Math.sin(t * a) * 0.6 + Math.sin(t * a * 1.7 + 1) * 0.4;
    const roll = Math.sin(n(47) * q * 0.06 + back * 0.22);
    return {
      pos: { x: this.at.x + Math.sin(t * 0.7) * 0.006 * idle + n(61) * q * 0.03, y: this.at.y + Math.sin(t * 1.7) * 0.005 * idle + n(73) * q * 0.03 + back * 0.1, z: this.at.z + back * 0.32 },
      look: { x: this.look.x + n(53) * q * 0.03, y: this.look.y + n(67) * q * 0.03 + back * 0.75, z: this.look.z },
      fov: this.fov + back * 9,
      ...(roll === 0 ? {} : { roll: Math.atan(roll) }),
    };
  }
}
