import type { Part } from '../../../core/render/person/channels.ts';
import { footfalls, Keyed, type Nums } from '../../../core/render/person/keyed.ts';
import type { Pitch } from '../rules.ts';

/**
 * The batter, seen from above: the plate ahead, the pitcher to the left. -2 the stance, -1 loaded with the front foot down, 0 the ball, 1 the finish, 2 the stance.
 * `g`: where the lower hand holds the bat; `d`: from there along the bat.
 */
const READY: Nums = { gx: 0.34, gy: 1.22, gz: -0.17, dx: 0.38, dy: 0.68, dz: 0.66, hx: 0.02, hy: -0.1, hz: 0.02, hyaw: -0.12, hbend: 0.2, cyaw: -0.5, cbend: 0.24, ctilt: 0, nyaw: 1.3, nbend: -0.05, Rx: 0.27, Rz: 0.02, Ry: 0, Rw: -0.05, Rh: 0, Lx: -0.24, Lz: 0.0, Ly: 0, Lw: 0.25, Lh: 0, rex: 0.9, rey: -0.5, rez: 0.1, lex: -0.5, ley: -0.8, lez: -0.2 };
export const BATTER = new Keyed([
  [-2, READY],
  [-1.5, { gx: 0.4, gy: 1.25, gz: -0.12, dx: 0.42, dy: 0.66, dz: 0.68, hx: 0.1, hy: -0.11, hyaw: -0.28, cyaw: -0.72, nyaw: 1.5, Lx: -0.22, Ly: 0.12, Lw: 0.1, Lh: 0.35, cbend: 0.22 }],
  [-1, { gx: 0.4, gy: 1.24, gz: -0.12, dx: 0.34, dy: 0.62, dz: 0.74, hx: 0.05, hy: -0.15, hyaw: 0.02, cyaw: -0.7, nyaw: 1.52, Lx: -0.44, Ly: 0, Lw: 0.55, Lh: 0, Rh: 0.05, Rw: -0.05, cbend: 0.24, hbend: 0.2, ctilt: 0 }],
  [-0.55, { gx: 0.2, gy: 1.12, gz: -0.2, dx: 0.85, dy: 0.25, dz: 0.3, hx: -0.02, hyaw: 0.6, cyaw: 0.05, nyaw: 1.0, Rh: 0.35, Rw: 0.2 }],
  [-0.25, { gx: 0.05, gy: 1.02, gz: -0.32, dx: 0.75, dy: -0.12, dz: -0.6, hyaw: 0.9, cyaw: 0.5, nyaw: 0.6 }],
  [0, { gx: -0.12, gy: 0.99, gz: -0.36, dx: -0.1, dy: -0.25, dz: -0.97, hx: -0.12, hy: -0.15, hyaw: 1.05, cyaw: 0.82, nyaw: 0.25, nbend: 0.12, Rh: 0.7, Rw: 0.55, Lw: 0.7, hbend: 0.14, cbend: 0.24, ctilt: -0.12 }],
  // Round the outside of the body: the hands lead, the bat comes after them, and ends over the front shoulder, behind the head.
  [0.22, { gx: -0.36, gy: 1.06, gz: -0.36, dx: -0.95, dy: 0.0, dz: -0.3, cyaw: 1.15, nyaw: 0.1, ctilt: -0.14 }],
  [0.45, { gx: -0.46, gy: 1.2, gz: -0.12, dx: -0.75, dy: 0.25, dz: 0.6, cyaw: 1.42, hyaw: 1.25 }],
  [0.7, { gx: -0.4, gy: 1.38, gz: 0.14, dx: -0.1, dy: 0.45, dz: 0.9, cyaw: 1.58 }],
  [1, { gx: -0.27, gy: 1.46, gz: 0.25, dx: 0.62, dy: 0.18, dz: 0.76, hx: -0.27, hy: -0.07, hyaw: 1.4, cyaw: 1.72, nyaw: -0.25, nbend: -0.16, hbend: -0.04, cbend: -0.06, ctilt: 0.04, Rh: 1.0, Rw: 1.0, Lx: -0.44, Lw: 1.1, rex: 0.3, rey: -0.4, rez: -0.9, lex: -0.6, ley: -0.8, lez: 0.5 }],
  [1.3, { gx: -0.4, gy: 1.26, gz: -0.12, dx: -0.6, dy: 0.75, dz: -0.1, hyaw: 1.0, cyaw: 1.1, nyaw: 0.2 }],
  [1.6, { gx: 0.02, gy: 1.14, gz: -0.38, dx: 0.0, dy: 0.8, dz: -0.55, hx: -0.02, Ry: 0.03, Ly: 0 }],
  [1.75, { Ly: 0.05, Ry: 0 }],
  [2, READY],
]);

/** The pitcher: home is ahead. 0 s: the ball leaves the hand. */
const SET: Nums = { hx: 0, hy: -0.02, hz: 0, hyaw: -1.25, hbend: 0.04, htilt: 0, cyaw: -1.25, cbend: 0.1, ctilt: 0, nyaw: 1.15, nbend: 0.04, rx: 0.1, ry: 1.16, rz: -0.25, lx: -0.1, ly: 1.15, lz: -0.27, rg: 0.8, lg: 0.5, Rx: 0.02, Ry: 0, Rz: 0.1, Rw: -1.35, Rh: 0, Lx: 0.0, Ly: 0, Lz: -0.13, Lw: -1.1, Lh: 0, rex: 0.8, rey: -0.7, rez: 0.3, lex: -0.8, ley: -0.7, lez: 0.3, focus: 0.9, smile: 0, open: 0 };
interface Arm { back: Nums; out: Nums; after: Nums }
/** Which arm it is says what is coming, to whoever looks: from above, lower, from the side, and wild. */
const ARMS: Readonly<Record<Pitch, Arm>> = {
  fast: { back: { rx: 0.5, ry: 1.5, rz: 0.24, ctilt: 0.06 }, out: { rx: 0.46, ry: 1.76, rz: -0.3, ctilt: 0.16, cbend: 0.4 }, after: { rx: -0.16, ry: 0.86, rz: -0.44, cbend: 0.95, cyaw: 0.62 } },
  slow: { back: { rx: 0.5, ry: 1.3, rz: 0.2, ctilt: 0 }, out: { rx: 0.42, ry: 1.52, rz: -0.34, ctilt: 0.05, cbend: 0.26 }, after: { rx: 0.08, ry: 0.95, rz: -0.46, cbend: 0.6, cyaw: 0.4 } },
  curve: { back: { rx: 0.56, ry: 1.18, rz: 0.2, ctilt: -0.2 }, out: { rx: 0.58, ry: 1.28, rz: -0.26, ctilt: -0.3, cbend: 0.3 }, after: { rx: -0.28, ry: 1.0, rz: -0.38, cbend: 0.6, cyaw: 0.85 } },
  bad: { back: { rx: 0.48, ry: 1.56, rz: 0.26, ctilt: 0.18 }, out: { rx: 0.36, ry: 1.84, rz: -0.24, ctilt: 0.36, cbend: 0.24 }, after: { rx: -0.34, ry: 0.96, rz: -0.38, cbend: 0.75, cyaw: 0.8 } },
};
const throwOf = (a: Arm, slow: number): Keyed => new Keyed([
  [-1.15, SET],
  [-0.62, { hx: 0.0, hy: -0.03, hz: 0.07, hyaw: -1.5, cyaw: -1.45, htilt: -0.04, nyaw: 1.35, rx: 0.1, ry: 1.25, rz: -0.24, lx: -0.1, ly: 1.24, lz: -0.26, Lx: 0.16, Ly: 0.46, Lz: -0.17, Lw: -1.3, Lh: 0.35, Rw: -1.45, cbend: 0.16 }],
  [-0.36, { hz: -0.16, hy: -0.13, hyaw: -1.2, cyaw: -1.4, Lx: 0.06, Ly: 0.16, Lz: -0.55, Lh: 0.0, rx: 0.34, ry: 0.96, rz: 0.06, lx: -0.44, ly: 1.24, lz: -0.14, Rh: 0.05, nyaw: 1.35 }],
  [-0.15 * slow, { hz: -0.5, hy: -0.22, hyaw: -0.45, cyaw: -1.1, Lx: -0.08, Ly: 0, Lz: -1.0, Lw: -0.1, Lh: 0, Rh: 0.6, Rw: -1.2, lx: -0.42, ly: 1.3, lz: -0.24, nyaw: 1.05, cbend: 0.0, hbend: 0.06, ...a.back }],
  [0, { hz: -0.68, hy: -0.24, hyaw: 0.1, cyaw: 0.15, nyaw: -0.1, hbend: 0.2, Rh: 1.05, Rw: -0.6, lx: -0.28, ly: 1.1, lz: -0.14, rg: 0.5, open: 0.3, ...a.out }],
  [0.2, { hz: -0.86, hy: -0.2, hyaw: 0.4, nyaw: -0.3, nbend: -0.4, hbend: 0.4, Rx: 0.12, Ry: 0.3, Rz: -0.1, Rh: 1.2, Rw: -0.3, lx: -0.3, ly: 1.05, lz: 0.05, rg: 0.3, open: 0, ...a.after }],
  [0.48, { hz: -0.96, hy: -0.16, hyaw: 0.05, hbend: 0.22, cbend: 0.34, cyaw: 0.1, ctilt: 0, nyaw: 0, nbend: -0.25, Rx: 0.24, Ry: 0, Rz: -1.06, Rh: 0, Rw: -0.1, rx: 0.3, ry: 1.0, rz: -0.34, lx: -0.28, ly: 1.08, lz: -0.34 }],
  [0.95, { hz: -0.98, hy: -0.06, hbend: 0.08, cbend: 0.1, nbend: 0, Lx: -0.08, Lz: -1.0, Lw: -0.1, Rx: 0.24, Rz: -1.06, rx: 0.26, ry: 0.98, rz: -0.22, lx: -0.2, ly: 1.1, lz: -0.28 }],
], footfalls('L', [{ down: 0.94, up: 1.0, x: -0.08, z: -1.0, w: -0.1 }, { down: 1.24, up: 1.5, x: -0.14, z: -0.5, w: -0.1 }, { down: 1.74, up: 9, x: 0, z: -0.13, w: -1.1 }], 0.08, 0.3), footfalls('R', [{ down: 0.94, up: 1.25, x: 0.24, z: -1.06, w: -0.1 }, { down: 1.48, up: 9, x: 0.02, z: 0.1, w: -1.35 }], 0.08, 0.3), [[1.25, { hz: -0.62 }], [1.85, SET]]);
export const THROW: Readonly<Record<Pitch, Keyed>> = { fast: throwOf(ARMS.fast, 1), slow: throwOf(ARMS.slow, 1.3), curve: throwOf(ARMS.curve, 1.1), bad: throwOf(ARMS.bad, 1) };

/** In the field, until the ball comes; on a base, ready to run; and down to a ball on the ground. */
export const WAITS: Part = { hy: -0.16, hbend: 0.36, cbend: 0.2, nbend: -0.3, Rx: 0.26, Lx: -0.26, Rw: -0.3, Lw: 0.3, rx: 0.24, ry: 0.78, rz: -0.34, lx: -0.24, ly: 0.78, lz: -0.34, rg: 0.1, lg: 0.1, focus: 0.8, smile: 0.1 };
export const LEADS: Part = { hy: -0.1, hbend: 0.3, cbend: 0.14, nbend: -0.2, Rx: 0.24, Lx: -0.26, rx: 0.34, ry: 0.92, rz: -0.2, lx: -0.34, ly: 0.92, lz: -0.2, focus: 0.7 };
/** For a ball on the ground: one foot ahead, the seat down, both hands out before them. */
export const STOOPS: Part = { hy: -0.26, hz: 0.14, hbend: 0.72, cbend: 0.5, nbend: -0.55, Rz: 0.14, Lz: -0.22, Rx: 0.27, Lx: -0.24, Rh: 0.35, Rw: -0.4, Lw: 0.2, focus: 1, rey: -0.1, ley: -0.1 };
/** ... and for a high one: up on the toes, the glove above the head and the eyes on it. */
export const LIFTS: Part = { hy: 0.0, hbend: -0.06, cbend: -0.1, nbend: -0.42, Rz: 0.16, Lz: -0.16, Rx: 0.16, Lx: -0.16, Rh: 0.45, focus: 1, open: 0.4 };
/** Feet first into the base, on one side: the whole body leans back (`tip`). */
export const SLIDE = { lean: 1.2, down: -0.2, pose: { hbend: 0.1, cbend: 0.5, nbend: 0.25, hyaw: 0.1, Rx: 0.1, Rz: -0.1, Ry: 0.06, Rh: -0.3, Lx: -0.06, Lz: -0.05, Ly: 0.34, Lh: 0.3, rx: 0.46, ry: 1.5, rz: -0.2, lx: -0.48, ly: 0.98, lz: 0.14, rg: 0.2, lg: 0.2, focus: 1, open: 0.6, eye: 0.7 } as Part } as const;
/** Hands on the knees, and out of breath. */
export const SPENT: Part = { hy: -0.1, hbend: 0.55, cbend: 0.35, nbend: -0.35, Rx: 0.2, Lx: -0.2, rx: 0.2, ry: 0.72, rz: -0.3, lx: -0.2, ly: 0.72, lz: -0.3, rex: 1, rey: 0, rez: 0.2, lex: -1, ley: 0, lez: 0.2, open: 0.6, rg: 0.1, lg: 0.1 };
