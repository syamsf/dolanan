import { STAND, type Channels, type Part } from '../../../core/render/person/channels.ts';
import type { Doing } from '../rules.ts';

/** What each does on the rope, seen from the side, the left foot ahead: with the rope in both hands, looking past it. */
const HOLD: Part = {
  hy: -0.13, hz: 0.14, hbend: -0.1, cbend: 0.06, nbend: -0.02, hyaw: -0.5, cyaw: -0.35, nyaw: 0.8, Rx: 0.2, Rz: 0.3, Rw: -0.9, Lx: -0.1, Lz: -0.3, Lw: -0.25, Rh: 0, Lh: -0.2,
  rx: 0.3, ry: 1.02, rz: 0.12, lx: 0.24, ly: 1.02, lz: -0.2, rex: 0.8, rey: -0.5, rez: 0.6, lex: 0.1, ley: -0.9, lez: 0.3, rg: 1, lg: 1, focus: 0.8, smile: -0.1, brow: -0.3, open: 0.1,
};
const LOAD: Part = { ...HOLD, hy: -0.2, hz: -0.04, hbend: 0.42, cbend: 0.3, nbend: -0.42, Lh: 0, Rh: 0.3, open: 0.35, brow: 0.3, focus: 1, smile: 0 };
const HEAVE: Part = { ...HOLD, hy: -0.26, hz: 0.25, hbend: -0.32, cbend: -0.04, nbend: 0.14, Lz: -0.34, Rz: 0.4, Lh: -0.35, open: 0.85, eye: 0.3, smile: -0.5, brow: -1, shrug: 0.03 };
const BRACE: Part = { ...HOLD, hy: -0.36, hz: 0.2, hbend: -0.02, cbend: 0.14, nbend: -0.06, Lz: -0.38, Rz: 0.4, Lh: -0.3, focus: 1, brow: -1, open: 0, smile: -0.7, shrug: 0.04, low: 0.5 };
export const OPEN: Part = { ...HOLD, hy: -0.03, hz: 0, hbend: 0.16, cbend: 0.2, nbend: -0.05, Lz: -0.18, Rz: 0.16, Lh: 0, open: 0.6, eye: 1.1, brow: 0.5, smile: -0.2, focus: 0 };
const SLIDE: Part = { ...HOLD, hy: -0.3, hz: 0.24, hbend: -0.02, cbend: 0.2, nbend: -0.2, Lz: -0.44, Rz: -0.1, Lh: -0.5, Rh: -0.45, open: 1, eye: 1.3, brow: 0.9, smile: -0.8, focus: 0 };
/** Into the mud, arms first. */
export const FALL: Part = { hy: -0.1, hbend: 0.15, cbend: 0.1, nbend: -0.5, rx: 0.25, ry: 1.7, rz: -0.3, lx: -0.25, ly: 1.7, lz: -0.3, Rz: 0.1, Lz: 0.05, open: 1, eye: 1.2, smile: -0.8, brow: 0.8, rg: 0, lg: 0 };

/** `lean`: how far the whole body lies back, rad; `back`: how far it is from where the hands hold the rope, m; `rate`: how fast they get there, 1/s. */
export const DO: Readonly<Record<Doing, { pose: Part; lean: number; back: number; rate: number }>> = {
  hold: { pose: HOLD, lean: 0.06, back: 0, rate: 7 }, load: { pose: LOAD, lean: 0, back: -0.2, rate: 11 }, heave: { pose: HEAVE, lean: 0.05, back: -0.07, rate: 20 },
  brace: { pose: BRACE, lean: 0.05, back: 0, rate: 15 }, open: { pose: OPEN, lean: 0, back: -0.08, rate: 9 }, slide: { pose: SLIDE, lean: 0.1, back: -0.1, rate: 12 },
};
export const ALL = Object.keys(DO) as Doing[];
export type Weights = Record<Doing, number>;
export const standing = (): Weights => ({ hold: 1, load: 0, heave: 0, brace: 0, open: 0, slide: 0 });

/** All of the poses at once, each as much as its weight. */
export function mixed(w: Weights): Channels {
  const sum = ALL.reduce((n, k) => n + w[k], 0) || 1;
  const out = { ...STAND };
  const names = Object.keys(STAND) as (keyof Channels)[];
  for (const n of names) out[n] = 0;
  for (const k of ALL) {
    const p: Channels = { ...STAND, ...DO[k].pose };
    for (const n of names) out[n] += (p[n] * w[k]) / sum;
  }
  return out;
}

const PAIRS = [['rx', 'lx'], ['ry', 'ly'], ['rz', 'lz'], ['rex', 'lex'], ['rey', 'ley'], ['rez', 'lez'], ['rg', 'lg'], ['Rx', 'Lx'], ['Rz', 'Lz'], ['Ry', 'Ly'], ['Rw', 'Lw'], ['Rh', 'Lh']] as const;
const TURNS: readonly (keyof Channels)[] = ['hx', 'hyaw', 'htilt', 'cyaw', 'ctilt', 'nyaw', 'ntilt', 'rx', 'rex', 'lx', 'lex', 'Rx', 'Rw', 'Lx', 'Lw', 'gx'];
/** The same pose for the other side of the body. */
export function mirror(p: Channels): Channels {
  const out = { ...p };
  for (const [r, l] of PAIRS) { out[r] = p[l]; out[l] = p[r]; }
  for (const n of TURNS) out[n] = -out[n];
  return out;
}
