import type { Difficulty } from '../../core/types.ts';

export type Doing = 'hold' | 'load' | 'heave' | 'open' | 'brace' | 'slide';

/** The rope and those who pull it. m, s. */
export const T = {
  /** to either line; for a pull; before it begins; and from its end to the next one */
  line: 1.5, sec: 40, count: 2.4, rest: 3.4,
  /** when nobody has moved the rope, it goes on for so much longer */
  more: 20, level: 0.02,
  /**
   * From the move of a hand until the heave; the same against people who stand, so that they see it coming, and never less than `least`; the heave; and how long
   * one is open after it: after one that met a brace (`stuck`), and after one that worked (`flow`).
   */
  load: 0.12, seen: 0.42, least: 0.03, heave: 0.3, open: 0.62, stuck: 0.95, flow: 0.3,
  /** breath: for a heave, for a second of digging in, back in a second of standing; less than `tired` is out of breath */
  cost: 0.2, bracing: 0.11, back: 0.13, tired: 0.2,
  /** partners within this of each other heave as one */
  together: 0.34,
  /** how strong each pulls, and how well each stands, by what they do */
  pull: { hold: 0.55, load: 0.45, heave: 1.7, open: 0.14, brace: 1, slide: 0.05 },
  stand: { hold: 0.58, load: 0.4, heave: 0.5, open: 0.08, brace: 1.4, slide: 0.02 },
  /** m/s2 for what is left over; how soon a side that stands stops, and one that slides; and the speed from which one slides, m/s */
  quick: 3.1, grip: 9, loose: 2.6, slides: 0.55,
  /** so far from the middle, m, whoever is losing digs in, and stands so much better */
  edge: 1.02, last: 0.42,
} as const;

export interface Level {
  /** s its heave is seen coming */
  tell: number;
  /** s between its own heaves, more or less */
  every: number;
  /** how surely it heaves when the others are open, and after how long, s */
  counter: number;
  late: number;
  /** how often one of them is ready when the others heave */
  guard: number;
  /** how often it only pretends */
  feint: number;
  /** how long it stays open, against a person */
  slow: number;
}
export const LEVELS: Readonly<Record<Difficulty, Level>> = {
  easy: { tell: 0.62, every: 2.6, counter: 0.3, late: 0.36, guard: 0.15, feint: 0, slow: 1.25 },
  normal: { tell: 0.43, every: 2.1, counter: 0.7, late: 0.25, guard: 0.45, feint: 0.22, slow: 0.75 },
  hard: { tell: 0.3, every: 1.7, counter: 0.92, late: 0.16, guard: 0.64, feint: 0.36, slow: 0.53 },
};
/** How often a partner digs in when the others come. */
export const HELPS = 0.46;
/** s: how slowly, and for how long, the picture goes after a slip and as they fall; and how long the winners are glad before the results. */
export const SLOW = { slip: 0.07, fall: 0.7, rate: 0.5, over: 2.6 } as const;
