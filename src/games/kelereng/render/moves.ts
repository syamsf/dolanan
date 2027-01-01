import type { Part } from '../../../core/render/person/channels.ts';
import { between } from '../../../core/render/person/mate.ts';
import { play, track } from '../../../core/render/person/track.ts';
import { TIMES } from '../rules.ts';

/** A long low lunge, the left foot ahead and the right leg out behind, so that no joint is folded up. The marble is `REACH` from them (rules.ts). */
export const LUNGE = {
  hy: -0.47, hx: 0.02, hz: 0, hyaw: -0.1, hbend: 0.5, cbend: 1.15, cyaw: 0.1, ctilt: -0.35, nyaw: -0.1, nbend: -0.3, ntilt: 0.12,
  Rx: 0.14, Rz: 0.82, Rw: -0.1, Rh: 1.05, Lx: -0.15, Lz: -0.25, Lw: 0.15, Lh: 0,
  rx: 0.25, ry: 0.9, rz: -0.3, lx: -0.4, ly: 1.1, lz: 0.1, rex: 0.8, rey: 0.2, rez: 0.6, lex: -0.5, ley: 0.6, lez: 0.4, rg: 0.75, lg: 0.25, focus: 0.9, smile: 0.1,
} as const satisfies Part;
/** Where the left hand is meanwhile: out behind, for balance. */
export const ARM_BACK = { x: -0.46, y: 0.66, z: 0 } as const;

/** Two ways to stand and watch: a little bent over it, and with the hands on the hips. */
export const WATCH: readonly [Part, Part] = [
  { hbend: 0.1, cbend: 0.16, nbend: 0.16, rx: 0.24, ry: 0.92, rz: -0.12, lx: -0.24, ly: 0.92, lz: -0.12, smile: 0.5 },
  { cbend: 0.04, nbend: 0.2, htilt: 0.05, rx: 0.2, ry: 1, rz: -0.06, rex: 1, rey: 0, rez: 0.5, lx: -0.2, ly: 1, lz: -0.06, lex: -1, ley: 0, lez: 0.5, rg: 0.6, lg: 0.6, smile: 0.6 },
];

// The throw from the line: from below, the left foot ahead. The arm goes back as far as one pulls, swings through, and the marble leaves ahead of the hip.
const BEFORE: Part = {
  hy: -0.03, hz: -0.02, hyaw: -0.12, hbend: 0.1, cbend: 0.2, cyaw: -0.1, ctilt: 0, nbend: 0.1, nyaw: 0.1, Rx: 0.15, Rz: 0.2, Ry: 0, Rw: -0.25, Rh: 0.12, Lx: -0.11, Lz: -0.2, Ly: 0, Lw: 0.1, Lh: 0,
  rx: 0.2, ry: 0.98, rz: -0.38, lx: -0.26, ly: 1.02, lz: -0.3, rex: 0.6, rey: -0.7, rez: 0.5, lex: -0.8, ley: -0.4, lez: 0.3, rg: 0.8, lg: 0.3, focus: 0.9, smile: 0.1,
};
const BACK: Part = { ...BEFORE, hy: -0.08, hz: 0.05, hyaw: -0.3, cyaw: -0.32, cbend: 0.34, Rh: 0.02, rx: 0.34, ry: 0.8, rz: 0.36, lx: -0.2, ly: 1.1, lz: -0.42, rez: 0.9, rey: -0.2, nyaw: 0.4, nbend: 0 };
/** How the thrower stands with the arm drawn back so far, 0..1. */
export const drawn = (k: number): Part => between(BEFORE, BACK, k);

/** How long it goes on after the marble has left, s. */
export const TOSS_FOR = 0.85;
/** The throw: `k`: how far the arm was back; `u`: s from when it lets go. */
export function toss(k: number, u: number): Part {
  const from = TIMES.let;
  return play(track(drawn(Math.max(0.35, k)), [
    [0, drawn(Math.max(0.35, k))],
    [from - 0.1, { rx: 0.26, ry: 0.72, rz: 0.02, hz: 0, hyaw: -0.1, cyaw: 0 }],
    [from, { rx: 0.2, ry: 0.86, rz: -0.44, hz: -0.07, hy: -0.05, hyaw: 0.1, cyaw: 0.18, cbend: 0.22, Rh: 0.6, rg: 0.35, lx: -0.3, ly: 0.95, lz: 0.02, nyaw: -0.2, nbend: 0.02 }],
    [from + 0.16, { rx: 0.12, ry: 1.34, rz: -0.44, hz: -0.1, hy: 0, cbend: 0.06, cyaw: 0.26, Rh: 0.85, rg: 0.2, lz: 0.14, rez: 0 }],
    [from + 0.36, { rx: 0.1, ry: 1.46, rz: -0.34, Rh: 0.8, cbend: 0.04, hz: -0.1, nbend: 0.05 }],
    [from + TOSS_FOR, { ...BEFORE, rg: 0.3, rz: -0.24, Rh: 0.3, cbend: 0.08 }],
  ]), u + from);
}

/** The suit: the fist goes up and down three times, then the sign is held out. `t`: s since everyone has picked, null before. */
export function suited(t: number | null): { pose: Part; arm: Part | null } {
  const at = t ?? 0;
  const out = Math.min(1, Math.max(0, (at - TIMES.signs + 0.1) / 0.12));
  const up = at > 0 && at < TIMES.signs ? Math.abs(Math.sin((at / TIMES.beat) * Math.PI)) * 0.36 : 0;
  const arm = { ry: 1 + up + 0.16 * out, rz: -0.3 - 0.06 * up - 0.16 * out };
  return { pose: { cbend: 0.12, hbend: 0.05, rx: 0.17, ...arm, rex: 0.7, rey: -0.7, rez: 0.3, rg: t === null ? 0.7 : 0.95 - 0.6 * out, lx: -0.2, ly: 0.95, lz: -0.05, smile: 0.5, focus: 0.5 }, arm: t === null ? null : arm };
}
