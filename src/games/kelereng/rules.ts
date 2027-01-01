import type { Difficulty } from '../../core/types.ts';

/**
 * The ground and the glass. `r`: a marble of the row, and `big`: one that is shot with, m. `n` of them lie `gap` m apart, the head at `head`, and one throws from `line` (towards us is +z).
 * `slow`: m/s less every second on dirt; `bend`: how much the bumps turn a slow one; `bounce`: of glass on glass.
 */
export const K = {
  r: 0.058, big: 0.078, n: 12, gap: 0.3, head: 0.9, line: 4.5, slow: 2.2, bend: 0.033, bounce: 0.93,
  /** the softest and the hardest flick, m/s; the shortest and the longest throw, m from the hand to where it lands */
  least: 0.9, most: 5.3, near: 2, far: 7.1,
  /** a throw: how high the hand lets go, how far before the line, m, how steep, rad; and gravity */
  hand: 0.86, ahead: 0.42, steep: 0.56, g: 9.8,
  /** the trodden ground: so far to a side, behind the tail, and up to here towards the line, m; grass is round it, where a marble loses this much more, m/s2, and it never gets further than `edge` m into that; how far one may step along the line */
  side: 2.3, back: 1.6, front: 3.6, grass: 14, edge: 0.7, step: 1.5,
  /** so many throws on the head, and the turn is over; and no round has more shots than this */
  tries: 3, shots: 40,
} as const;
/** Where the last one of the row lies. */
export const TAIL = K.head - (K.n - 1) * K.gap;

/** The Indonesian suit: the elephant beats the person, the person the ant, the ant the elephant. */
export const SUIT = ['gajah', 'orang', 'semut'] as const;
/** The same for the record. */
export const SIGN_WORDS = ['elephant', 'person', 'ant'] as const;

/** s. `suit`: to pick a sign; `show`: the fists go three times, the signs, and who throws first; `let`: from the start of a throw until the hand lets go; `over`: until the results. */
export const TIMES = { suit: 20, show: 3.6, beat: 0.3, signs: 0.9, order: 2.3, let: 0.22, over: 1.8, sad: 1.9 } as const;
/** How fast time goes for a moment after something was hit. */
export const SLOW = 0.35;

/** How far off the aim of a computer is, rad, by level; and each a little different. */
export const LEVELS: Readonly<Record<Difficulty, number>> = { easy: 0.26, normal: 0.165, hard: 0.09 };
export const EACH = [1, 1.03, 0.85, 1.3] as const;

/**
 * Aimed as a bow is: the phone turns, and it counts from where it was as the pull began. `fine`: so much of the hand's turn goes to the aim at first; beyond `wide` degrees `more` comes on top,
 * so that one gets round to somebody far to the side. A pull begins to count at `least`; `lost`: without news for so long, s, the string was let down.
 */
export const HAND = { fine: 0.7, wide: 12, more: 1.5, least: 0.2, lost: 0.6, most: 0.5 } as const;
/** ... and with keys: how fast they turn, rad/s, at first and after `after` s, for a throw and for a flick; a whole sweep of the power, s; stepping aside, m/s; and how the held arm sways, rad. */
export const KEYS = { slow: 0.1, throw: 0.3, flick: 0.9, after: 0.35, throwSweep: 1.7, flickSweep: 1.1, step: 0.9, throwSway: 0.016, flickSway: 0.02 } as const;
/** Nobody finds their aim ready made: it begins so far beside, rad. */
export const ASKEW = { throw: 0.07, flick: 0.16, next: 0.07 } as const;

/** Where the four wait and watch, m, how fast they walk, m/s, and where they stand for the suit. */
export const WAIT = [[-2.85, 1.9], [-3, 0.35], [3, 0.9], [2.95, -0.7]] as const;
export const WALK = 4.4;
export const SUIT_AT = (slot: number): { x: number; z: number } => ({ x: -1.35 + slot * 0.9, z: 2.5 });
/** Where the marble is for whoever bends down to flick it, in lengths of their body: to the right, and behind. */
export const REACH = { x: 0.3, z: -0.52 } as const;
