import type { Mood } from '../player.ts';
import type { Part } from './channels.ts';
import { mix } from './clay.ts';

const HOP = { rate: 6.6, high: 0.2, calmSec: 2.4, least: 0.35 } as const;

/** Glad: hops with both arms up. Sad: head and shoulders down. `age`: for how long, s. */
export function moodPose(mood: Mood, age: number): Part {
  if (mood === 'droop') {
    return {
      sad: 0.8, brow: 0.35, smile: -0.8, eye: 0.92, gy: -0.6, hy: -0.035, hbend: -0.02, cbend: 0.22, nbend: 0.48, nyaw: 0.17 * Math.sin(age * 1.8), shrug: -0.03,
      rx: 0.24, ry: 0.865, rz: -0.15, lx: -0.25, ly: 0.87, lz: -0.14,
    };
  }
  const beat = Math.abs(Math.sin(age * HOP.rate));
  const high = beat * HOP.high * Math.max(HOP.least, 1 - age / HOP.calmSec);
  const push = high / HOP.high;
  return {
    smile: 1, open: mix(0.6, 0.95, beat), arc: 1, eye: 0, brow: 0.9, hy: high - 0.07 * (1 - beat), hbend: 0.06 * (1 - beat), cbend: mix(0.08, -0.14, beat), nbend: -0.12, cyaw: 0.2 * Math.sin(age * HOP.rate),
    rx: 0.34, ry: mix(1.7, 1.84, beat), rz: -0.09, rex: 1, rey: -0.5, rez: -0.1, lx: -0.34, ly: mix(1.68, 1.84, beat), lz: -0.09, lex: -1, ley: -0.5, lez: -0.1, rg: 0.9, lg: 0.9,
    Ry: high * 0.95, Ly: high * 0.95, Rh: 0.7 * push, Lh: 0.75 * push,
  };
}
