import { CHANNELS, type Channels, type Part } from './channels.ts';
import { play, track, type Track } from './track.ts';

/** `sec`: how long it takes; it goes on from `again` for as long as it is wanted. */
interface Act { sec: number; again: number; track: Track }
type Keys = readonly (readonly [at: number, Part])[];

const HANG: Part = { rx: 0.262, ry: 0.885, rz: -0.05, rex: 0.55, rey: -0.3, rez: 1, lx: -0.262, ly: 0.885, lz: -0.05, lex: -0.55, ley: -0.3, lez: 1 };
const STANDS: Part = { hx: 0, hy: 0, hbend: 0, hyaw: 0, htilt: 0, cyaw: 0, cbend: 0.02, ctilt: 0, nyaw: 0, nbend: 0, ntilt: 0, Ry: 0, Ly: 0, Rh: 0, Lh: 0 };
const act = (sec: number, again: number, base: Part, keys: Keys): Act => ({ sec, again, track: track({ ...HANG, Rx: 0.14, Lx: -0.14, ...base }, keys) });

/** Fists up, elbows out. */
const HIGH: Part = { rx: 0.33, ry: 1.84, rz: -0.08, rex: 1, rey: -0.5, rez: -0.1, lx: -0.33, ly: 1.84, lz: -0.08, lex: -1, ley: -0.5, lez: -0.1 };
/** Down, before a jump. */
const LOW: Part = { hy: -0.2, hbend: 0.2, cbend: 0.36, nbend: -0.1, rx: 0.3, ry: 0.98, rz: 0.12, lx: -0.3, ly: 0.98, lz: 0.12, rex: 0.6, rey: 0, rez: 1, lex: -0.6, ley: 0, lez: 1 };
const JOY: Part = { arc: 1, eye: 0, brow: 0.9, smile: 1, open: 0.9 };
const SEES: Part = { ...HANG, ...STANDS, eye: 1, arc: 0, brow: 0.9, open: 0.35, smile: 0.6, rg: 0.8, lg: 0.8 };

/** A fist to the hip, with the whole body: up, and down. */
const FIST = [
  { rx: 0.27, ry: 1.64, rz: -0.24, rex: 0.7, rey: -0.7, rez: 0.5, lx: -0.3, ly: 1.1, lz: -0.14, cyaw: 0.2, hx: -0.03, hy: 0, hyaw: 0.05, cbend: -0.02, nbend: -0.06, open: 0.7 },
  { rx: 0.27, ry: 1.13, rz: -0.18, rex: 0.6, rey: -0.8, rez: 0.8, lx: -0.3, ly: 1.04, lz: -0.1, cyaw: -0.2, hx: 0.03, hy: -0.1, hyaw: -0.1, cbend: 0.2, nbend: 0.1, open: 0.95 },
] as const satisfies readonly Part[];
/** Hands together over the head, and apart. */
const OVER = [
  { rx: 0.075, ry: 1.93, rz: -0.12, lx: -0.075, ly: 1.93, lz: -0.12, rex: 1, rey: 0, rez: -0.1, lex: -1, ley: 0, lez: -0.1, rg: 0.05, lg: 0.05 },
  { rx: 0.27, ry: 1.87, rz: -0.09, lx: -0.27, ly: 1.87, lz: -0.09, rg: 0.05, lg: 0.05 },
] as const satisfies readonly Part[];
/** Both arms bent, fists beside the head: as strong as an ox. */
const STRONG: Part = { rx: 0.4, ry: 1.56, rz: -0.06, rex: 1, rey: -0.45, rez: 0.1, lx: -0.4, ly: 1.56, lz: -0.06, lex: -1, ley: -0.45, lez: 0.1, rg: 1, lg: 1 };
/** Hands together before the chest, and apart. */
const CLAP = [
  { rx: 0.05, ry: 1.3, rz: -0.34, lx: -0.05, ly: 1.3, lz: -0.34, rex: 0.9, rey: -0.8, rez: 0.3, lex: -0.9, ley: -0.8, lez: 0.3, rg: 0.05, lg: 0.05 },
  { rx: 0.17, ry: 1.32, rz: -0.32, lx: -0.17, ly: 1.32, lz: -0.32, rg: 0.05, lg: 0.05 },
] as const satisfies readonly Part[];
const hop = (high: number): Part => ({ hy: high, Ry: high * 0.96, Ly: high, Rh: 0.6, Lh: 0.65, cbend: -0.08 });
const land = (low = -0.06): Part => ({ hy: low, Ry: 0, Ly: 0, Rh: 0, Lh: 0, cbend: 0.05 });
/** `n` times two poses in turn, each `sec` long, from `at`. */
const beats = (at: number, n: number, sec: number, a: (i: number) => Part, b: (i: number) => Part): Keys =>
  Array.from({ length: n }, (_, i): Keys => [[at + 2 * i * sec, a(i)], [at + (2 * i + 1) * sec, b(i)]]).flat();

const GLAD: readonly Act[] = [
  // A jump, then a fist to the hip, again and again.
  act(4.02, 2.06, JOY, [
    [0, SEES], [0.24, { ...LOW, brow: 0.2, arc: 1, eye: 0.6 }], [0.38, { hy: -0.06, Ry: 0, Ly: 0, Rh: 0.45, Lh: 0.45, open: 0.8, smile: 1 }],
    [0.62, { ...HIGH, ...hop(0.26), cbend: -0.18, nbend: -0.16, eye: 0, open: 1, rg: 1, lg: 1 }], [0.88, { hy: -0.03, Ry: 0, Ly: 0, Rh: 0.4, Lh: 0.4, ry: 1.82, ly: 1.8 }],
    [1.02, { ...land(-0.15), cbend: 0.14, nbend: 0 }], [1.32, { hy: 0, cbend: -0.04, nbend: -0.05 }],
    ...beats(1.56, 1, 0.25, () => FIST[0], () => FIST[1]), ...beats(2.06, 4, 0.245, () => FIST[0], () => FIST[1]), [4.02, FIST[0]],
  ]),
  // Small quick hops, and claps over the head with swinging hips.
  act(3.6, 1.2, JOY, [
    [0, SEES], [0.2, { ...LOW, hy: -0.12, cbend: 0.2 }], [0.42, { ...OVER[1], ...hop(0.13), eye: 0, rg: 0.1, lg: 0.1 }], [0.6, { ...land() }], [0.8, { ...OVER[1], ...hop(0.12) }], [0.98, { ...land() }],
    ...beats(1.2, 6, 0.2, (i) => ({ ...OVER[0], hx: i % 2 ? 0.05 : -0.05, htilt: i % 2 ? 0.07 : -0.07, ctilt: i % 2 ? -0.06 : 0.06, ntilt: i % 2 ? -0.1 : 0.1, hy: -0.035, Rh: 0, Lh: 0, cbend: 0 }), (i) => ({ ...OVER[1], hx: i % 2 ? 0.02 : -0.02, hy: 0.0 })),
    [3.6, { ...OVER[0], hx: -0.05, htilt: -0.07, ctilt: 0.06, ntilt: 0.1, hy: -0.035, cbend: 0 }],
  ]),
  // Leans back and laughs, and shows how strong they are, to one side and the other.
  act(4.4, 1.2, JOY, [
    [0, SEES], [0.3, { ...LOW, hy: -0.13, ry: 1.2, ly: 1.2, rz: -0.3, lz: -0.3, rx: 0.22, lx: -0.22, rg: 1, lg: 1 }], [0.62, { ...STRONG, ...STANDS, cbend: -0.2, hbend: -0.06, nbend: -0.2, eye: 0, open: 1 }], [0.8, { cbend: -0.17, open: 0.8 }], [0.98, { cbend: -0.21, open: 1 }],
    ...beats(1.2, 2, 0.8, () => ({ ...STRONG, cyaw: 0.34, hyaw: 0.12, hx: -0.045, hy: -0.05, cbend: -0.06, nbend: -0.06, ctilt: 0.08, ntilt: 0.08, nyaw: -0.2, open: 0.75 }), () => ({ ...STRONG, cyaw: -0.34, hyaw: -0.12, hx: 0.045, hy: -0.05, cbend: -0.06, nbend: -0.06, ctilt: -0.08, ntilt: -0.08, nyaw: 0.2, open: 0.95 })),
    [4.4, { ...STRONG, cyaw: 0.34, hyaw: 0.12, hx: -0.045, hy: -0.05, cbend: -0.06, nbend: -0.06, ctilt: 0.08, ntilt: 0.08, nyaw: -0.2, open: 0.75 }],
  ]),
  // Claps quickly on the toes, throws both arms up with a small jump, and claps again.
  act(4.06, 1.6, JOY, [
    [0, SEES], ...beats(0.24, 3, 0.11, () => ({ ...CLAP[0], hy: 0.02, Rh: 0.3, Lh: 0.3, cbend: 0.06, nbend: 0.02, eye: 0.3, arc: 1 }), () => ({ ...CLAP[1], hy: -0.01, Rh: 0.12, Lh: 0.12 })),
    [0.98, { hy: -0.09, Rh: 0, Lh: 0, rx: 0.24, ry: 1.05, rz: -0.2, lx: -0.24, ly: 1.05, lz: -0.2, cbend: 0.18, Ry: 0, Ly: 0 }], [1.2, { rx: 0.46, ry: 1.8, rz: -0.06, lx: -0.46, ly: 1.8, lz: -0.06, rex: 1, rey: -0.5, rez: -0.1, lex: -1, ley: -0.5, lez: -0.1, ...hop(0.17), nbend: -0.14, eye: 0 }], [1.38, { ...land() }],
    ...beats(1.6, 5, 0.12, (i) => ({ ...CLAP[0], hy: 0.02, Rh: 0.3, Lh: 0.3, cbend: 0.05, nbend: 0, ntilt: i % 2 ? 0.08 : -0.08 }), () => ({ ...CLAP[1], hy: -0.01, Rh: 0.12, Lh: 0.12 })),
    [2.95, { hy: -0.09, Rh: 0, Lh: 0, rx: 0.24, ry: 1.05, rz: -0.2, lx: -0.24, ly: 1.05, lz: -0.2, cbend: 0.18, Ry: 0, Ly: 0, ntilt: 0 }], [3.2, { rx: 0.46, ry: 1.8, rz: -0.06, lx: -0.46, ly: 1.8, lz: -0.06, rex: 1, rey: -0.5, rez: -0.1, lex: -1, ley: -0.5, lez: -0.1, ...hop(0.17), nbend: -0.14 }], [3.42, { ...land() }],
    [3.94, { ...CLAP[1], hy: -0.01, Rh: 0.12, Lh: 0.12, cbend: 0.05, nbend: 0, ntilt: -0.04 }], [4.06, { ...CLAP[0], hy: 0.02, Rh: 0.3, Lh: 0.3, ntilt: -0.08 }],
  ]),
];

const OH: Part = { eye: 1.1, brow: 1, open: 0.45, smile: -0.2, nbend: -0.1, cbend: -0.06, shrug: 0.03, rg: 0.3, lg: 0.3 };
const SAD: Part = { sad: 0.8, brow: 0.35, open: 0, smile: -0.8, eye: 0.94, gy: -0.5 };
/** Next time. */
const WELL: Part = { sad: 0.45, brow: 0.6, smile: 0.3, eye: 0.95, gy: 0, shrug: 0 };
const BOWED: Part = { nbend: 0.48, cbend: 0.22, hbend: -0.02, hy: -0.035, shrug: -0.03, rx: 0.24, ry: 0.865, rz: -0.15, lx: -0.25, ly: 0.87, lz: -0.14 };

const ON_HEAD: Part = { rx: 0.125, ry: 1.83, rz: -0.01, rex: 1, rey: -0.1, rez: -0.15, lx: -0.125, ly: 1.83, lz: -0.01, lex: -1, ley: -0.1, lez: -0.15, rg: 0.2, lg: 0.2 };

const SORRY: readonly Act[] = [
  // Head down, shakes it, then a hand to the back of the head.
  act(6.4, 4.4, {}, [
    [0, { ...HANG, ...STANDS, eye: 1, smile: 0.2 }], [0.22, OH], [0.65, OH], [1.2, { ...SAD, ...BOWED }], [1.6, { nyaw: 0.2 }], [1.95, { nyaw: -0.2 }], [2.3, { nyaw: 0.14 }], [2.65, { nyaw: 0, ...SAD, ...BOWED }],
    [3.4, { ...WELL, rx: 0.17, ry: 1.64, rz: 0.14, rex: 1, rey: 0.1, rez: -0.35, rg: 0.35, nbend: 0.14, ntilt: 0.12, cbend: 0.05, hy: -0.01 }],
    ...beats(4.4, 5, 0.2, () => ({ rx: 0.15, ry: 1.62, ntilt: 0.13 }), () => ({ rx: 0.17, ry: 1.65, ntilt: 0.12 })), [6.4, { rx: 0.15, ry: 1.62, ntilt: 0.13, nbend: 0.14 }],
  ]),
  // Hands on the hips, looks up at the sky and breathes out.
  act(6.6, 3.2, {}, [
    [0, { ...HANG, ...STANDS, eye: 1, smile: 0.2 }], [0.22, OH], [0.6, OH], [1.15, { ...SAD, gy: 0.4, rx: 0.2, ry: 1, rz: -0.06, rex: 1, rey: 0, rez: 0.25, lx: -0.2, ly: 1, lz: -0.06, lex: -1, ley: 0, lez: 0.25, rg: 0.75, lg: 0.75, nbend: -0.34, cbend: -0.1, shrug: 0.05, hx: 0.03, htilt: 0.05 }],
    [1.9, { nbend: -0.36, shrug: 0.055, eye: 0.35 }], [2.5, { nbend: 0.2, cbend: 0.13, shrug: -0.03, open: 0.25, eye: 0.6, gy: -0.3 }], [3.2, { ...WELL, nbend: 0.12, cbend: 0.06, open: 0, nyaw: 0 }],
    [3.8, { nyaw: 0.2 }], [4.4, { nyaw: -0.18 }], [5, { nyaw: 0.1 }], [5.7, { nyaw: 0, hx: 0.03 }], [6.6, { nyaw: 0, nbend: 0.12, cbend: 0.06, gy: 0 }],
  ]),
  // Bends down, hands on the knees, and puffs.
  act(5.6, 2.4, {}, [
    [0, { ...HANG, ...STANDS, eye: 1, smile: 0.2 }], [0.25, OH], [0.65, OH],
    [1.4, { ...SAD, hy: -0.14, hz: 0.09, hbend: 0.5, cbend: 0.78, nbend: 0.16, shrug: 0.02, rx: 0.17, ry: 0.86, rz: -0.24, lx: -0.17, ly: 0.86, lz: -0.24, rex: 1, rey: 0, rez: 0.4, lex: -1, ley: 0, lez: 0.4, rg: 0.35, lg: 0.35 }],
    ...beats(2.4, 2, 0.8, () => ({ cbend: 0.78, shrug: 0.02, open: 0.1, nbend: 0.16 }), () => ({ cbend: 0.72, shrug: 0.045, open: 0.32, nbend: 0.05, brow: 0.6, eye: 0.9 })), [5.6, { cbend: 0.78, shrug: 0.02, open: 0.1, nbend: 0.16, brow: 0.35, eye: 0.94 }],
  ]),
  // Both hands on the head: how could that happen? Then they let them drop, and breathe out.
  act(7, 1.9, {}, [
    [0, { ...HANG, ...STANDS, eye: 1, smile: 0.2 }], [0.22, OH], [0.45, OH],
    [1.05, { ...ON_HEAD, sad: 0.7, brow: 0.8, open: 0.3, smile: -0.6, eye: 1, nbend: 0.1, cbend: -0.04, hy: 0 }], [1.9, { ...ON_HEAD, nyaw: 0, nbend: 0.24, cbend: 0.08, hy: -0.03, open: 0, eye: 0.9, sad: 0.8 }],
    [2.5, { nyaw: 0.2 }], [3.1, { nyaw: -0.2 }], [3.7, { ...ON_HEAD, nyaw: 0, nbend: 0.24, cbend: 0.08, shrug: 0 }], [4.5, { ...WELL, ...HANG, nbend: 0.3, cbend: 0.14, shrug: -0.03, hy: -0.03 }], [5.6, { ...WELL, ...HANG, nbend: 0.16, cbend: 0.08 }], [7, { ...ON_HEAD, sad: 0.8, brow: 0.8, smile: -0.6, eye: 0.9, nyaw: 0, nbend: 0.24, cbend: 0.08, hy: -0.03, shrug: 0 }],
  ]),
];

/** Every so many seconds, and what they do then. */
const HABITS: readonly { every: number; act: Act }[] = [
  // Rolls the shoulders and the neck.
  { every: 9.5, act: act(3.2, 0, {}, [
    [0, { ...STANDS, shrug: 0 }], [0.5, { shrug: 0.05, cbend: 0.04, ntilt: 0.2, rx: 0.3, ry: 0.93, rz: -0.1, lx: -0.3, ly: 0.93, lz: -0.1 }], [1, { shrug: 0.03, cbend: -0.1, ntilt: 0.22, nbend: 0.05, rz: 0.08, lz: 0.08 }], [1.5, { shrug: -0.02, cbend: 0.02, ntilt: 0, nbend: 0.12 }],
    [2, { ntilt: -0.22, shrug: 0.02, nbend: 0.04 }], [2.6, { ntilt: -0.1, shrug: 0, rx: 0.262, ry: 0.885, rz: -0.05, lx: -0.262, ly: 0.885, lz: -0.05 }], [3.2, { ...STANDS, shrug: 0 }],
  ]) },
  // Pulls the ponytail tight.
  { every: 11, act: act(3, 0, {}, [
    [0, { ...HANG, ...STANDS }], [0.7, { rx: 0.1, ry: 1.72, rz: 0.17, rex: 1, rey: 0.1, rez: -0.2, lx: -0.1, ly: 1.7, lz: 0.17, lex: -1, ley: 0.1, lez: -0.2, rg: 0.6, lg: 0.6, nbend: 0.14, cbend: -0.05 }], [1.2, { rx: 0.17, rz: 0.2, lx: -0.17, lz: 0.2 }], [1.45, { rx: 0.08, rz: 0.16, lx: -0.08, lz: 0.16 }], [1.75, { rx: 0.17, rz: 0.2, lx: -0.17, lz: 0.2, nbend: 0.1 }], [2.1, { nbend: -0.04, ntilt: 0.1, rx: 0.2, ry: 1.6, rz: 0.05, lx: -0.2, ly: 1.6, lz: 0.05 }], [3, { ...HANG, ...STANDS }],
  ]) },
  // Rocks from heel to toe with the hands on the belly.
  { every: 10.3, act: act(3.6, 0, {}, [
    [0, { ...HANG, ...STANDS }], [0.6, { rx: 0.09, ry: 1.09, rz: -0.24, rex: 1, rey: -0.4, rez: 0.3, lx: -0.09, ly: 1.05, lz: -0.23, lex: -1, ley: -0.4, lez: 0.3, rg: 0.1, lg: 0.1, hy: 0.035, Rh: 0.36, Lh: 0.36, cbend: -0.03 }], [1.15, { hy: -0.01, Rh: 0, Lh: 0, ry: 1.07, cbend: 0.03 }], [1.7, { hy: 0.035, Rh: 0.36, Lh: 0.36, ry: 1.1, cbend: -0.03 }], [2.25, { hy: -0.01, Rh: 0, Lh: 0, cbend: 0.03 }], [2.8, { rx: 0.09, ry: 1.09, lx: -0.09, ly: 1.05, hy: 0, rz: -0.23, lz: -0.23 }], [3.6, { ...HANG, ...STANDS }],
  ]) },
  // Up on the toes, a hand over the eyes: how far is it?
  { every: 12, act: act(3.4, 0, {}, [
    [0, { ...HANG, ...STANDS }], [0.6, { rx: 0.13, ry: 1.63, rz: -0.22, rex: 1, rey: -0.2, rez: 0.1, rg: 0.08, nbend: -0.04, cbend: 0.05, focus: 0.35 }], [1.1, { hy: 0.045, Rh: 0.45, Lh: 0.45, nyaw: 0.14 }], [1.8, { hy: 0.045, Rh: 0.45, Lh: 0.45, nyaw: -0.12, focus: 0.35 }], [2.2, { hy: 0, Rh: 0, Lh: 0, nyaw: 0, rx: 0.13, ry: 1.63, rz: -0.22 }], [3.4, { ...HANG, ...STANDS, focus: 0 }],
  ]) },
];

const at = ({ sec, again }: Act, t: number): number => (t <= sec ? t : again + ((t - again) % (sec - again)));
function part(m: Track, t: number): Part {
  const all: Channels = play(m, t);
  return Object.fromEntries(CHANNELS.filter((n) => m[n]).map((n) => [n, all[n]]));
}
/** The chest and the head come a little later than the rest, so that what begins again does so for all of it at once. */
const LAST = 1.3;

/** Glad, `age` s after it began. `still`: without jumps, and to a pose that stays. */
export function glad(slot: number, age: number, still = false): Part {
  const a = GLAD[slot % GLAD.length]!;
  if (!still) return part(a.track, at(a, age));
  const p = part(a.track, Math.min(age, LAST));
  return { ...p, hy: Math.min(0, p.hy ?? 0), Ry: 0, Ly: 0, Rh: 0, Lh: 0 };
}
export function sad(slot: number, age: number, still = false): Part {
  const a = SORRY[slot % SORRY.length]!;
  return part(a.track, still ? Math.min(age, LAST) : at(a, age));
}
/** What they do now and then while they wait, or null. `t`: for how long they have, s. */
export function habit(slot: number, t: number): Part | null {
  const { every, act: a } = HABITS[slot % HABITS.length]!;
  const now = (t + slot * 2.3) % every;
  return now < a.sec ? part(a.track, now) : null;
}

const HANDS = { R: ['rx', 'ry', 'rz', 'rex', 'rey', 'rez', 'rg'], L: ['lx', 'ly', 'lz', 'lex', 'ley', 'lez', 'lg'] } as const;
/** The same, but this hand has something to hold and does `held` instead. */
export function busy(p: Part, S: 'R' | 'L', held: Part): Part {
  const out = { ...p };
  for (const n of HANDS[S]) {
    if (held[n] === undefined) delete out[n];
    else out[n] = held[n];
  }
  return out;
}
