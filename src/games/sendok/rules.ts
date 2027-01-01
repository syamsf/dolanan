/** What is on the way: nothing, cones to go round, or a plank and then the wind. */
export type Way = 'plain' | 'cones' | 'wild';

/** The marble's place is in the spoon's own measure: 0 the middle, 1 the rim; to the right, and ahead. A tilt of 1 is as far as a head goes. m, s. */
export const S = {
  /** a heat; how far each of a pair carries it in the relay, how far apart two stand whose spoons meet, and how long it takes to turn round with the marble */
  long: 10, leg: 7, apart: 1.3, turn: 0.95,
  /** for the first, the second ...; and how much the last heat counts */
  points: [3, 2, 1, 0], last: 2,
  /** walking, running, and back to the start, m/s; how fast one gets faster and slower, m/s2 */
  walk: 1, run: 1.75, home: 3.6, gain: 1.1, brake: 2.4,
  /** to look for the marble, and to put it back at the start */
  lost: 0.9, put: 0.45,
  /** the bowl: how a tilt pushes; how it brings the marble back, up to `flat` of the way: near the rim it hardly does; and how it is slowed */
  push: 26, bowl: 7.5, flat: 0.86, drag: 2.3,
  /** at the rim it hangs for a moment before it goes over, and comes back if one tilts against it: unless it gets there faster than this */
  flies: 4.2,
  /** what getting faster or slower and going round a curve do to it, for each m/s2 */
  shove: 2.4, side: 5.2,
  /** the head is never quite still, the less so the faster one goes; every step jolts; a plank taken fast throws it up */
  sway: 0.3, jolt: 0.8, hop: 3.2, fall: 16,
  /** the curve round the cones: how far to the side, and how long one is; the plank, and how fast one may cross it; the gust, and how hard it blows */
  wide: 0.42, wave: 3.4, plank: [3.4, 5.4], safe: 0.72, gust: [6.4, 9.2], blow: 7,
  /** the marble goes over to the next spoon when it leaves ahead: so much to a side, rad, and no faster */
  over: 0.75, soft: 2.9,
  /** before a heat everybody holds still, and from `level` s on that says what is level; after the first one is over the line, the rest have so long; a heat at most; between two; and after the last until the results */
  still: 1.8, level: 0.6, follow: 11, most: 75, rest: 3, relayRest: 1.2, ends: 2.4,
} as const;

/**
 * The phone is the spoon. No hand is still: up to `calm` degrees are no tilt at all, and what is level goes slowly after how the phone is held, a third of the way in `learns` s. To hand the marble
 * over `over` degrees are a tilt of 1. The thumb on the pad: from here on one walks, and from there on one runs.
 */
export const HAND = { calm: 2, learns: 5, over: 60, walk: 0.2, run: 0.72 } as const;
/** With keys: how far one tilts, and to hand it over; and how quickly, 1/s. */
export const KEYS = { tilt: 0.2, ahead: 0.24, rate: 7 } as const;

/** Across the field, by player: four lanes; and two for the relay. */
export const LANES = [-0.65, 0.65, 1.95, -1.95] as const;
export const PAIRS = [1, 1, -1, -1] as const;

/** How a computer carries it. `dare`: how much it runs, 0..1; `shake`: how unsteady its head is; `care`: how surely it slows for a curve or the plank; `slip`: stumbles a second, running. */
export interface Skill { dare: number; shake: number; care: number; slip: number }
/** One who is steady, one who dares, and one who is careful. */
export const SKILLS: readonly Skill[] = [{ dare: 0.5, shake: 0.24, care: 0.75, slip: 0.1 }, { dare: 0.72, shake: 0.28, care: 0.45, slip: 0.14 }, { dare: 0.3, shake: 0.17, care: 0.95, slip: 0.06 }];
/** What a level does to each of them: how much more it runs, how much more it shakes and stumbles, and how fast it goes, against a person. */
export const LEVELS = { easy: { dare: 0.3, calm: 3.4, pace: 0.8 }, normal: { dare: 0.5, calm: 2.9, pace: 0.9 }, hard: { dare: 0.95, calm: 1.6, pace: 1 } } as const;
/** ... and to the spoon. `tilt`: so many degrees are a tilt of 1; `hangs`: how long the marble hangs at the rim, s; `back`: how far one goes back with one that fell, m: on the hard level to the start, as in the village. */
export interface Ease { tilt: number; hangs: number; back: number }
export const SPOONS: Readonly<Record<keyof typeof LEVELS, Ease>> = { easy: { tilt: 130, hangs: 0.8, back: 0 }, normal: { tilt: 100, hangs: 0.6, back: 0.6 }, hard: { tilt: 75, hangs: 0.4, back: 99 } };
