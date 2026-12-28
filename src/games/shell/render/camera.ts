import { Vector3 } from 'three';
import type { CameraPose } from '../../../core/game.ts';
import { clamp, ease, mix } from '../../../core/render/ease.ts';
import type { Shot } from './plan.ts';
import { localOf, type Who } from './seats.ts';
import { SEAT, TOP, type Sitter } from './sitter.ts';

type At = readonly [number, number, number];
export interface Pose { at: At; look: At; fov: number }
/** `near`: what of it is different once the movement is as far as it goes. */
interface Look extends Pose { near?: Partial<Pose> }
const SEATED: Pose = { at: [0, 1.53, SEAT + 0.12], look: [0, 0.98, -0.2], fov: 65 };
const LOOKS: Record<Shot, Look> = {
  seat: SEATED,
  // Your own trigger hand is in the picture.
  over: { at: [-0.1, 1.74, SEAT + 0.22], look: [0.07, 1.04, 0], fov: 52 },
  lean: { at: [0, 1.42, SEAT - 0.02], look: [0, 0.86, 0.02], fov: 58 },
  load: { at: [0.03, 1.33, 0.42], look: [0, 1.08, -0.62], fov: 45 },
  him: { at: [0.05, 1.42, 0.62], look: [0, 1.24, -0.95], fov: 44 },
  self: { at: [0, 1.4, SEAT + 0.08], look: [0, 0.95, -0.1], fov: 54 },
  saw: { at: [-0.03, 1.4, SEAT - 0.12], look: [0.05, 0.93, 0.3], fov: 47, near: { fov: 38 } },
  hisSaw: { at: [0.22, 1.36, 0.14], look: [-0.03, 1.02, -0.52], fov: 46, near: { fov: 40 } },
  // The own things, from the own seat.
  look: { ...SEATED, near: { at: [0.132, 1.237, 0.41], look: [0.132, 0.917, 0], fov: 44 } },
  drink: { ...SEATED, near: { look: [0, 1.31, -0.2] } },
  strike: { at: [0.03, 1.5, SEAT + 0.06], look: [0, 0.92, 0.2], fov: 56 },
  light: { at: [0.03, 1.5, SEAT + 0.06], look: [0.2, 0.86, 0.3], fov: 50 },
  cuff: { ...SEATED, look: [0, 1, -0.45], fov: 58, near: { look: [0, 0.98, -0.45], fov: 34 } },
  read: { ...SEATED, near: { look: [0.07, 1.06, 0.36], fov: 40 } },
  reach: { ...SEATED, near: { at: [0, 1.5, SEAT - 0.3], look: [0, 0.82, -0.32], fov: 60 } }, // the body goes along
  // Working on the gun: over the own arms, and from across the table.
  drive: { at: [-0.14, 1.44, 0.78], look: [-0.03, 0.96, 0.49], fov: 48 },
  pour: { at: [-0.27, 1.3, 0.79], look: [-0.02, 1, 0.45], fov: 50 },
  write: { at: [-0.08, 1.45, 0.78], look: [-0.05, 0.95, 0.47], fov: 42 },
  empty: { at: [-0.02, 1.46, 0.83], look: [0.05, 0.99, 0.45], fov: 52 },
  mix: { at: [0.02, 1.45, 0.89], look: [0.02, 1, 0.39], fov: 48 },
  refill: { at: [0, 1.48, 0.85], look: [0, 0.98, 0.39], fov: 54 },
  add: { at: [-0.02, 1.47, 0.89], look: [-0.02, 0.96, 0.45], fov: 54 },
  hisDrive: { at: [0.26, 1.5, 0.2], look: [0.09, 1, -0.52], fov: 40 },
  hisPour: { at: [0.12, 1.5, 0.08], look: [0.04, 0.98, -0.52], fov: 44 },
  hisWrite: { at: [0.12, 1.55, -0.02], look: [0.08, 0.98, -0.5], fov: 40 },
  hisMix: { at: [0.06, 1.36, 0.36], look: [0.02, 1.02, -0.56], fov: 46 },
  hisAdd: { at: [0.03, 1.36, 0.36], look: [0, 1.03, -0.56], fov: 44 },
  side: { at: [2.1, 1.86, 0], look: [0, 0.9, 0], fov: 45 }, // of two friends, by all: see sideOf in plan.ts
  offer: { at: [0.03, 1.4, 0.42], look: [0, 1.18, -0.6], fov: 44 },
  // What is laid, rubbed, squeezed, rolled, torn and thrown.
  lay: { at: [0, 1.48, 0.89], look: [0, 0.88, 0.43], fov: 50 },
  rubs: { at: [0, 1.48, 0.87], look: [0, 0.78, 0.43], fov: 46 },
  hug: { at: [0, 1.42, 0.91], look: [0.02, 1.02, 0.4], fov: 48 },
  near: { at: [0, 1.5, 0.95], look: [0.02, 0.94, 0.1], fov: 54 },
  tear: { ...SEATED, look: [0.02, 1, 0], fov: 54 },
  fling: { ...SEATED, look: [0.02, 1.12, -0.5], fov: 58 },
  hisLay: { at: [0, 1.5, 0.12], look: [0, 0.88, -0.52], fov: 48 },
  hisRubs: { at: [0, 1.55, -0.02], look: [0, 0.84, -0.5], fov: 44 },
  hisHug: { at: [0, 1.36, 0.22], look: [0, 1.08, -0.6], fov: 42 },
  hisNear: { at: [0.03, 1.4, 0.3], look: [0, 1.04, -0.6], fov: 50 },
  tied: { ...SEATED, look: [0, 0.88, 0.1], fov: 62 },
  stall: SEATED, // where that is, the stall says
  // All of the cloth, from beside him.
  tale: { at: [-0.8, 1.62, -0.62], look: [-0.6, 1.0, -3], fov: 62 },
  hands: { at: [0, 1.5, SEAT - 0.17], look: [0, 0.74, 0.3], fov: 47 },
  cloth: { at: [-0.42, 1.68, -0.72], look: [-0.05, 1.7, -3], fov: 42 },
  mask: { at: [0.05, 1.42, 0.2], look: [0, 1.24, -0.95], fov: 44 },
  rack: { at: [-0.18, 1.34, 0.86], look: [-0.47, TOP + 0.16, 0.26], fov: 50 },
};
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

  /** At the larger table the own seat is so much further out, m. */
  out = 0;

  /** It is behind the player's own seat, wherever they face, so their body is in the picture. */
  behind(a: Sitter, w: Who): boolean { return !this.fresh && localOf(a, w, this.at).z > 0.14; }

  cut(): void {
    this.fresh = true;
    this.trauma = this.knocked = this.t = 0;
  }

  shake(k: number): void { this.trauma = Math.max(this.trauma, k); }
  /** The player is hit. */
  knock(): void { this.knocked = 1; }

  /** `k`: how far the movement is that it shows, 0..1. `calm`: nothing shakes and nobody is thrown back. `own`: from there, in place of the shot's. */
  update(shot: Shot, k: number, calm: boolean, dt: number, own?: Pose): CameraPose {
    const { near, ...far }: Look = own ?? LOOKS[shot];
    const { at, look, fov } = { ...far, ...near };
    const out = own ? 0 : this.out;
    const to = (a: At, b: At): Vector3 => new Vector3(...a).lerp(new Vector3(...b), k).add(new Vector3(0, 0, out));
    const by = (rate: number): number => (this.fresh ? 1 : ease(shot === 'reach' ? 9 : rate, dt));
    this.at.lerp(to(far.at, at), by(5));
    this.look.lerp(to(far.look, look), by(6));
    this.fov = mix(this.fov, mix(far.fov, fov, k), by(5));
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
