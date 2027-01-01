import type { Part } from '../../../core/render/person/channels.ts';
import { footfalls, Keyed, type Fall, type Nums } from '../../../core/render/person/keyed.ts';

/** The penalty kick. The ball is the origin, the goal ahead; 0 s is when the foot meets the ball. */
export const KICK_FROM = { x: -1.55, z: 3.9 };
const RUN_YAW = -0.34;
/** A place on the way to the ball, 0..1, and beside it. */
const along = (s: number, side = 0): { x: number; z: number } => ({ x: KICK_FROM.x + (-0.27 - KICK_FROM.x) * s + side * Math.cos(RUN_YAW), z: KICK_FROM.z + (0.03 - KICK_FROM.z) * s - side * Math.sin(RUN_YAW) });
const fall = (down: number, up: number, s: number, side: number, w = RUN_YAW): Fall => ({ down, up, ...along(s, side), w });
const hip = (t: number, s: number, hy: number): [number, Nums] => [t, { hx: along(s).x, hz: along(s).z, hy }];
/** Arms of a run, elbows bent: the right one ahead (k = 1) or behind (-1). */
const pump = (t: number, k: number): [number, Nums] => [t, { rx: 0.25 - 0.08 * k, ry: 1.13 + 0.15 * k, rz: -0.1 - 0.3 * k, lx: -0.25 - 0.08 * k, ly: 1.13 - 0.15 * k, lz: -0.1 + 0.3 * k, cyaw: RUN_YAW + 0.28 * k, hyaw: RUN_YAW - 0.16 * k }];
/** Five steps, each longer and quicker than the one before, and the last one beside the ball. */
export const KICK = new Keyed(
  footfalls('R', [fall(-9, -1.0, 0, 0.1), fall(-0.8, -0.63, 0.35, 0.08), fall(-0.45, -0.28, 0.745, 0.07)], 0.26, 1.35),
  footfalls('L', [fall(-9, -1.2, 0, -0.1), fall(-1.0, -0.8, 0.14, -0.08), fall(-0.62, -0.45, 0.545, -0.07), { down: -0.17, up: 0.5, x: -0.27, z: 0.03, w: -0.08 }, { down: 0.82, up: 9, x: -0.3, z: -0.62, w: 0 }], 0.24, 1.3),
  // The leg that kicks: heel up behind, through the ball with the toes down, on and up, and down ahead.
  [[-0.14, { Rx: 0.06, Rz: 0.8, Ry: 0.52, Rh: 1.45, Rw: -0.5 }],
    [-0.05, { Rx: 0.04, Rz: 0.54, Ry: 0.2, Rh: 1.05, Rw: -0.4 }],
    [0, { Rx: 0.0, Rz: 0.2, Ry: 0.06, Rh: 0.62, Rw: -0.3 }],
    [0.09, { Rx: -0.05, Rz: -0.34, Ry: 0.3, Rh: 0.45, Rw: -0.1 }],
    [0.2, { Rx: -0.14, Rz: -0.62, Ry: 0.66, Rh: 0.05, Rw: 0.1 }],
    [0.36, { Rx: -0.1, Rz: -0.62, Ry: 0.42, Rh: -0.1, Rw: 0 }],
    [0.58, { Rx: 0.0, Rz: -0.66, Ry: 0, Rh: 0, Rw: -0.1 }],
    [9, { Rx: 0.0, Rz: -0.66, Ry: 0, Rh: 0, Rw: -0.1 }]],
  [[-1.4, { hx: KICK_FROM.x, hz: KICK_FROM.z, hy: -0.01 }], hip(-1.2, 0.015, -0.08), hip(-1.0, 0.11, -0.06), hip(-0.9, 0.2, -0.09), hip(-0.8, 0.3, -0.03), hip(-0.71, 0.4, -0.09), hip(-0.62, 0.5, -0.03), hip(-0.53, 0.6, -0.09), hip(-0.45, 0.69, -0.03), hip(-0.36, 0.78, -0.09), hip(-0.27, 0.86, -0.04), hip(-0.14, 0.92, -0.1), [0, { hx: -0.22, hz: 0.17, hy: -0.07 }],
    [0.18, { hx: -0.24, hz: 0.0, hy: -0.01 }],
    [0.36, { hx: -0.22, hz: -0.16, hy: -0.03 }],
    [0.6, { hx: -0.15, hz: -0.5, hy: -0.07 }],
    [0.95, { hx: -0.15, hz: -0.64, hy: -0.02 }]],
  [[-1.4, { rx: 0.28, ry: 0.92, rz: -0.08, lx: -0.28, ly: 0.92, lz: -0.08, cyaw: RUN_YAW, hyaw: RUN_YAW }], pump(-1.1, 1), pump(-0.91, -1), pump(-0.71, 1), pump(-0.53, -1), pump(-0.36, 1)],
  [[-1.4, { hbend: 0.03, cbend: 0.06, ctilt: 0, htilt: 0, nyaw: 0, nbend: 0.1, rg: 0.5, lg: 0.5, focus: 0.9, smile: 0.1, open: 0 }],
    [-1.05, { hbend: 0.24, cbend: 0.34, nbend: -0.06, rg: 0.8, lg: 0.8 }],
    [-0.4, { hbend: 0.16, cbend: 0.26, nbend: 0.12, ctilt: 0, htilt: 0, rg: 0.8, lg: 0.8, open: 0.3 }],
    [-0.14, { hyaw: -0.85, cyaw: 0.05, hbend: -0.1, cbend: -0.1, ctilt: 0.12, htilt: 0.06, nyaw: -0.1, nbend: 0.3, rx: 0.42, ry: 1.0, rz: 0.1, lx: -0.56, ly: 1.34, lz: -0.14, rg: 0.2, lg: 0.15, open: 0.5 }],
    [0, { hyaw: -0.2, cyaw: -0.3, hbend: 0.02, cbend: 0.2, ctilt: 0.24, htilt: 0.1, nyaw: 0.1, nbend: 0.34, rx: 0.52, ry: 1.12, rz: 0.2, lx: -0.5, ly: 1.2, lz: -0.3 }],
    [0.18, { hyaw: 0.42, cyaw: -0.42, hbend: -0.12, cbend: 0.2, ctilt: 0.16, htilt: 0.05, nyaw: 0.35, nbend: -0.02, rx: 0.5, ry: 1.16, rz: 0.24, lx: -0.2, ly: 1.16, lz: -0.42 }],
    [0.55, { hyaw: 0.05, cyaw: 0, hbend: 0.1, cbend: 0.16, ctilt: 0, htilt: 0, nyaw: 0, nbend: -0.06, rx: 0.36, ry: 1.0, rz: -0.14, lx: -0.36, ly: 1.02, lz: -0.14 }],
    [0.95, { hyaw: 0, cbend: 0.06, hbend: 0.04, rx: 0.3, ry: 0.92, rz: -0.08, lx: -0.3, ly: 0.92, lz: -0.08, rg: 0.4, lg: 0.4 }]],
  [[-1.4, { rex: 0.5, rey: -0.3, rez: 1, lex: -0.5, ley: -0.3, lez: 1 }],
    [-0.3, { rex: 0.5, rey: -0.3, rez: 1, lex: -0.5, ley: -0.3, lez: 1 }],
    [-0.1, { rex: 0.4, rey: -0.8, rez: 0.6, lex: -0.3, ley: -0.9, lez: 0.4 }],
    [0.3, { rex: 0.4, rey: -0.8, rez: 0.6, lex: -0.5, ley: -0.8, lez: 0.4 }],
    [0.9, { rex: 0.5, rey: -0.3, rez: 1, lex: -0.5, ley: -0.3, lez: 1 }]],
);

/** The keeper on their toes. */
export const KEEP: Part = { hy: -0.17, hbend: 0.34, cbend: 0.3, nbend: -0.2, Rx: 0.29, Lx: -0.29, Rw: -0.35, Lw: 0.35, rx: 0.48, ry: 1.02, rz: -0.34, lx: -0.48, ly: 1.02, lz: -0.34, rg: 0.05, lg: 0.05, focus: 0.9, smile: 0, rex: 0.9, rey: -0.5, rez: 0.3, lex: -0.9, ley: -0.5, lez: 0.3 };
/** By how far the dive is, 0..1 (1: the hands are there), then 1..2 as they land. `n`: the side nearest to where they go, `f` the other; small: hands, large: feet. */
const DIVE = new Keyed([
  [0, { hy: -0.17, hbend: 0.34, cbend: 0.3, nbend: -0.2, side: 0, turn: 0, nx: 0.48, ny: 1.02, nz: -0.34, fx: 0.48, fy: 1.02, fz: -0.34, NX: 0.29, NY: 0, NZ: 0, NH: 0, FX: 0.29, FY: 0, FZ: 0, FH: 0, open: 0, look: 0 }],
  [0.24, { hy: -0.26, hbend: 0.3, cbend: 0.26, side: 0.22, turn: 0.15, nx: 0.52, ny: 1.0, nz: -0.26, fx: 0.34, fy: 1.12, fz: -0.36, NX: 0.34, NY: 0, NZ: 0, NH: 0.1, FX: 0.3, FY: 0.03, FZ: 0.02, FH: 0.5, look: 0.5 }],
  [0.5, { hy: -0.06, hbend: 0.1, cbend: 0.05, side: 0.22, turn: 0.2, nx: 0.44, ny: 1.7, nz: -0.2, fx: 0.42, fy: 1.42, fz: -0.3, NX: 0.2, NY: 0.0, NZ: 0.04, NH: 0.75, FX: 0.2, FY: 0.3, FZ: -0.14, FH: 0.5, open: 0.5, look: 0.5 }],
  [0.85, { hy: 0, hbend: -0.06, cbend: -0.08, side: 0.06, turn: 0.1, nx: 0.33, ny: 1.9, nz: -0.24, fx: 0.46, fy: 1.36, fz: -0.2, NX: 0.1, NY: 0.02, NZ: 0.16, NH: 1.0, FX: 0.16, FY: 0.42, FZ: -0.1, FH: 0.8, look: 0.35, open: 0.6 }],
  [1, { nbend: -0.1, nx: 0.33, ny: 1.91, nz: -0.25, fx: 0.46, fy: 1.34, fz: -0.18, side: 0, NY: 0.05, FY: 0.32, FZ: 0.0 }],
  [1.35, { hbend: 0.15, cbend: 0.16, NX: 0.1, NY: 0.1, NZ: 0.14, NH: 0.8, FX: 0.1, FY: 0.26, FZ: 0.16, FH: 0.9, open: 0.3, turn: 0 }],
  [2, { hy: 0, hbend: 0.4, cbend: 0.34, nbend: 0.05, side: 0, turn: 0, nx: 0.16, ny: 1.72, nz: -0.26, fx: 0.3, fy: 1.2, fz: -0.36, NX: 0.1, NY: 0.2, NZ: 0.0, NH: 0.5, FX: 0.1, FY: 0.28, FZ: -0.12, FH: 0.4, open: 0, look: 0 }],
]);
/** `near`: 1 when they go to their own right, -1 to their left. `hug`: 0..1, the ball drawn in to the chest. */
export function dive(u: number, near: 1 | -1, hug = 0): Part {
  const p = DIVE.at(u) as Record<string, number>;
  const mix = (a: number, b: number): number => a + (b - a) * hug;
  const [n, f] = near === 1 ? ['r', 'l'] : ['l', 'r'];
  const [N, F] = near === 1 ? ['R', 'L'] : ['L', 'R'];
  return {
    hy: p.hy, hbend: p.hbend, cbend: mix(p.cbend!, 0.5), nbend: p.nbend, ctilt: -near * p.side!, hyaw: -near * p.turn!, cyaw: -near * p.turn!, nyaw: -near * p.look!, ntilt: near * p.look! * 0.9,
    shrug: 0.09 * (1 - hug) * Math.min(1, Math.max(0, u * 1.6 - 0.3)), rg: 0.05, lg: 0.05, focus: 0.9, smile: -0.1, open: p.open,
    [`${n}x`]: near * mix(p.nx!, 0.12), [`${n}y`]: mix(p.ny!, 1.16), [`${n}z`]: mix(p.nz!, -0.27), [`${n}ex`]: near * 0.8, [`${n}ey`]: -0.3, [`${n}ez`]: 0.3,
    [`${f}x`]: -near * mix(p.fx!, 0.12), [`${f}y`]: mix(p.fy!, 1.16), [`${f}z`]: mix(p.fz!, -0.27), [`${f}ex`]: -near * 0.8, [`${f}ey`]: -0.3, [`${f}ez`]: 0.3,
    [`${N}x`]: near * p.NX!, [`${N}y`]: p.NY, [`${N}z`]: p.NZ, [`${N}h`]: p.NH, [`${N}w`]: -near * 0.2, [`${F}x`]: -near * p.FX!, [`${F}y`]: p.FY, [`${F}z`]: p.FZ, [`${F}h`]: p.FH, [`${F}w`]: near * 0.2,
  } as Part;
}
/** Both hands before the chest, for a ball that comes straight at them. */
export const CATCH: Part = { ...KEEP, hy: -0.08, hbend: 0.15, rx: 0.12, ry: 1.2, rz: -0.42, lx: -0.12, ly: 1.2, lz: -0.42 };
