import { smooth } from '../ease.ts';
import type { Part } from './channels.ts';

/** From here on, m/s, somebody runs and does not walk any more; and from there on it is nothing but a run. */
export const RUNS = { from: 1.7, to: 3 } as const;
/** So long is a foot on the ground, as a part of a pair of steps; so far ahead of the hips it comes down, as a part of how far it goes back then; and how far that is at most, m. */
const DOWN = 0.34;
const AHEAD = 0.36;
const LONG = 0.86;
/** A pair of steps takes so long at a trot, s, and less by so much for each m/s more. */
const PAIR = { slow: 0.56, less: 0.036, least: 0.34 } as const;

/** How long a pair of steps takes at `v` m/s, s: no foot goes further back than a leg is long. */
export const pairSec = (v: number): number => Math.min(Math.max(PAIR.least, PAIR.slow - PAIR.less * v), LONG / (Math.max(0.1, v) * DOWN));
/** One foot, `p` of the way through its pair of steps: 0 it comes down. Behind, up, and the heel. */
function foot(p: number, back: number): [z: number, y: number, heel: number] {
  const ahead = -back * AHEAD;
  if (p < DOWN) {
    const q = p / DOWN;
    return [ahead + back * q, 0, -0.16 * (1 - smooth(q / 0.25)) + 0.95 * smooth((q - 0.5) / 0.5)];
  }
  // Off from the toes, the heel up to the seat, the knee through ahead, and down.
  const q = (p - DOWN) / (1 - DOWN);
  const z = ahead + back + 0.1 * Math.sin(Math.PI * Math.min(1, q * 2.4)) - (back + 0.12) * smooth((q - 0.08) / 0.78) + 0.12 * smooth((q - 0.8) / 0.2);
  const y = 0.36 * Math.sin(Math.PI * Math.min(1, q / 0.62)) ** 0.9 * (q < 0.62 ? 1 : 0) + 0.24 * Math.sin(Math.PI * Math.min(1, Math.max(0, (q - 0.22) / 0.78)));
  return [z, y, 0.95 + 0.5 * Math.sin(Math.PI * Math.min(1, q * 1.7)) - 1.11 * smooth((q - 0.3) / 0.6)];
}

/**
 * A run with all one has: the knees come up, the arms go with them, the body leans into it and is off the ground between two steps. `v`: m/s in lengths of this body; `k`: where in a pair of
 * steps, 0..1. In the space of the person, ahead is -z.
 */
export function sprint(v: number, k: number): Required<Pick<Part, 'hy' | 'hbend' | 'htilt' | 'hyaw' | 'cbend' | 'cyaw' | 'ctilt' | 'nbend' | 'rx' | 'ry' | 'rz' | 'lx' | 'ly' | 'lz' | 'rex' | 'rey' | 'rez' | 'lex' | 'ley' | 'lez' | 'Rx' | 'Ry' | 'Rz' | 'Rh' | 'Lx' | 'Ly' | 'Lz' | 'Lh'>> {
  const back = v * DOWN * pairSec(v);
  const at = (x: number): number => ((x % 1) + 1) % 1;
  const [r, l] = [foot(at(k), back), foot(at(k + 0.5), back)];
  const hard = Math.min(1, v / 6);
  // The right arm is ahead when the left knee is.
  const arm = Math.sin(2 * Math.PI * (k - 0.02));
  const bob = Math.cos(4 * Math.PI * (k - DOWN / 2));
  const hand = (a: number, s: 1 | -1): [number, number, number] => [s * (0.25 - 0.11 * Math.max(0, a)), 1.06 + 0.2 * Math.max(0, a) - 0.02 * Math.max(0, -a), -0.14 - 0.25 * Math.max(0, a) + 0.3 * Math.max(0, -a)];
  const [rh, lh] = [hand(-arm, 1), hand(arm, -1)];
  return {
    hy: -0.045 - 0.045 * bob, hbend: 0.16 + 0.1 * hard, htilt: 0.05 * arm, hyaw: 0.16 * arm, cbend: 0.2 + 0.12 * hard, cyaw: -0.3 * arm, ctilt: -0.05 * arm, nbend: -0.16 - 0.08 * hard,
    rx: rh[0], ry: rh[1], rz: rh[2], lx: lh[0], ly: lh[1], lz: lh[2], rex: 0.5, rey: -0.5, rez: 1, lex: -0.5, ley: -0.5, lez: 1,
    Rx: 0.075, Ry: r[1], Rz: r[0], Rh: r[2], Lx: -0.075, Ly: l[1], Lz: l[0], Lh: l[2],
  };
}
