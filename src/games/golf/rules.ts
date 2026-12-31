import type { ClipTime } from '../../core/stage/puppet.ts';
import type { Difficulty } from '../../core/types.ts';

export type Lie = 'tee' | 'fairway' | 'green' | 'fringe' | 'rough' | 'bunker' | 'water';
export type Club = 'wood' | 'iron' | 'wedge' | 'putter';
export const CLUBS: readonly Club[] = ['wood', 'iron', 'wedge', 'putter'];
/** `up`: the way it leaves, rad; `far`: how far a full swing goes from the tee without wind, m; `long`: the club, m; `back`: how much it spins back. */
export const CLUB: Readonly<Record<Club, { name: string; up: number; far: number; long: number; back: number }>> = {
  wood: { name: 'Wood', up: 0.27, far: 132, long: 0.94, back: 0.5 }, iron: { name: 'Iron', up: 0.5, far: 92, long: 0.86, back: 0.9 },
  wedge: { name: 'Wedge', up: 0.92, far: 48, long: 0.8, back: 1.5 }, putter: { name: 'Putter', up: 0, far: 22, long: 0.76, back: 0 },
};
/** What the ground does to a ball: how much of the fall it gives back, how much of the way it leaves, how it slows a rolling one, m/s2, and how much of a full swing one gets there. */
export const ON: Readonly<Record<Lie, { name: string; up: number; go: number; roll: number; full: number }>> = {
  tee: { name: 'Tee', up: 0.36, go: 0.72, roll: 2.6, full: 1 }, fairway: { name: 'Fairway', up: 0.38, go: 0.72, roll: 2.4, full: 1 }, fringe: { name: 'Fringe', up: 0.3, go: 0.68, roll: 1.7, full: 1 },
  green: { name: 'Green', up: 0.3, go: 0.72, roll: 0.95, full: 1 }, rough: { name: 'Rough', up: 0.2, go: 0.5, roll: 5.5, full: 0.78 }, bunker: { name: 'Bunker', up: 0.04, go: 0.12, roll: 15, full: 0.55 }, water: { name: 'Water', up: 0, go: 0, roll: 9, full: 0.5 },
};
/** The cup and the ball, m; and how high the sea is. */
export const CUP = 0.17;
export const BALL = 0.035;
export const SEA = -1.5;

export interface Oval { x: number; z: number; a: number; b: number; turn?: number }
/** `way`: of the fairway, from the tee: x, z, and half its width, m. `land`: half the width of the land beside it; `gap`: no land between these parts of the way, 0..1; `tilt`: of the green. */
export interface HoleDef { par: number; way: readonly (readonly [number, number, number])[]; green: Oval; pin: readonly [number, number]; sand: readonly Oval[]; land: number; gap?: readonly [number, number]; tilt: readonly [number, number]; hills: number; seed: number }
export const HOLES: readonly HoleDef[] = [
  { par: 3, way: [[0, 0, 5], [3, -34, 6], [8, -88, 9]], green: { x: 8, z: -88, a: 10, b: 8.5, turn: 0.3 }, pin: [10.5, -90], sand: [{ x: -4.5, z: -84, a: 4, b: 5.2 }, { x: 17, z: -78.5, a: 4.6, b: 3 }], land: 21, tilt: [0.012, 0.018], hills: 0.9, seed: 1.3 },
  { par: 4, way: [[0, 0, 5], [-2, -40, 8], [-6, -92, 10], [14, -132, 9], [38, -158, 9]], green: { x: 38, z: -158, a: 10.5, b: 9, turn: -0.5 }, pin: [41, -161], sand: [{ x: -19, z: -104, a: 4.5, b: 7, turn: 0.3 }, { x: 27, z: -165, a: 3.4, b: 5, turn: 0.4 }, { x: 45, z: -146, a: 4.6, b: 3 }], land: 25, tilt: [-0.016, 0.014], hills: 1.5, seed: 4.1 },
  { par: 3, way: [[0, 0, 6], [0, -8, 6], [-4, -72, 8]], green: { x: -4, z: -72, a: 10.5, b: 9.5 }, pin: [-7, -74], sand: [{ x: 7.6, z: -66, a: 2.6, b: 4.4, turn: 0.4 }], land: 17, gap: [0.2, 0.72], tilt: [0.02, -0.012], hills: 0.5, seed: 7.7 },
];
/** Nearest the pin: a round target on an island. */
export const ISLAND: HoleDef = { par: 1, way: [[0, 0, 7], [0, -6, 7], [0, -58, 9]], green: { x: 0, z: -58, a: 11.5, b: 11.5 }, pin: [0, -58], sand: [], land: 18, gap: [0.14, 0.78], tilt: [0.006, 0.012], hills: 0.4, seed: 2.2 };
/** Its rings, as parts of their size, m, and what each is worth; and a ball in the hole. */
export const TARGET = { size: 8.5, rings: [[0.22, 5], [0.55, 3], [1, 1]] as const, hole: 10 } as const;
export const defOf = (course: number): HoleDef => HOLES[course] ?? ISLAND;
/** The number of the island among the courses. */
export const PINS = 3;

/** How unsteady the hand of the computer is, against 1; and how much of the wind it reckons with. */
export const LEVELS: Readonly<Record<Difficulty, { off: number; wind: number }>> = { easy: { off: 2.6, wind: 0.45 }, normal: { off: 1.6, wind: 0.75 }, hard: { off: 0.85, wind: 0.95 } };
/**
 * A swing with a phone. `begins`: so far from where the hand was when the button was pressed the club goes back, and `full`: so far is a full swing, rad. A hand slower than
 * `calm` still chooses; one that comes back quicker than `quick`, deg/s, hits. `near`: whoever is so near to what it takes is helped half of the way there.
 */
export const HAND = { begins: 0.26, full: 1.5, calm: 130, quick: 190, near: 0.16 } as const;
/** It is aimed with a thumb: rad for a whole width of the pad, slowly and quickly. */
export const AIM = { slow: 0.16, quick: 1.1 } as const;
/** ... and with keys: how quickly they aim, rad/s, and how long the bar takes to its end, s. */
export const KEYS = { slow: 0.12, more: 0.6, most: 0.5, pull: 1.5 } as const;
/** The hardest swing, against a full one; harder than `wild` the ball bends by chance. */
export const MOST = 1.12;
export const WILD = 1.01;
/** From the top of the swing to the ball, s. */
export const DOWN = { swing: 0.25, putt: 0.34 } as const;
/** s: a hole is shown; the others have thought about their stroke; for one ball at nearest the pin; and what it came to is looked at. */
export const TIMES = { show: 3.4, think: 1.5, ball: 30, score: 2 } as const;
export const CLIPS = { swing: { from: -1.4, wait: 0, to: 1.4 } } satisfies Record<string, ClipTime>;
