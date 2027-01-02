import type { Difficulty } from '../../core/types.ts';

const clamp = (x: number): number => Math.min(1, Math.max(0, x));
export type Punch = 'straight' | 'hook' | 'upper' | 'body';
export type Hand = 'R' | 'L';
/** How the computer covers up: the gloves together before the face, beside the ears, or down before the belly. Each can be seen, and each leaves something open. */
export type Guard = 'tight' | 'wide' | 'low';
export const GUARDS: readonly Guard[] = ['tight', 'wide', 'low'];
/** What each guard stops. */
export const STOPS: Readonly<Record<Guard, readonly Punch[]>> = { tight: ['straight', 'upper'], wide: ['hook'], low: ['body', 'upper'] };
/** What it takes from the other one, and from one's own breath; how long from the shoulder to where it lands, and back, s; and how far apart the two are when it lands, m. */
export const PUNCHES: Readonly<Record<Punch, { hurt: number; cost: number; strike: number; back: number; near: number }>> = {
  straight: { hurt: 4, cost: 6, strike: 0.11, back: 0.3, near: 1.06 }, hook: { hurt: 5, cost: 8, strike: 0.13, back: 0.36, near: 0.92 },
  upper: { hurt: 6.5, cost: 11, strike: 0.14, back: 0.4, near: 0.86 }, body: { hurt: 4.5, cost: 8, strike: 0.13, back: 0.34, near: 0.96 },
};
/** `half`: from the middle to the ropes, m. `rope`: how hard they push back, m/s2 for each m. */
export const RING = { half: 2.9, body: 0.34, rope: 60, give: 0.72 } as const;
export const ROUND = { sec: 60, rest: 4, ready: 1.5, /** s between the numbers of the count */ beat: 0.72, /** to get up again, s */ rise: 2.1 } as const;
/** So many falls lose the match. */
export const FALLS = 3;
/** A punch at least this hard, 0..1, goes through the guard of a person, and knocks down whoever is dizzy. */
export const HEAVY = 0.65;
/** They stand so far apart between the punches, m. */
export const APART = 1.42;
/** Over to a side, or down, counts from here on, 0..1. */
export const DODGED = 0.45;
/** A dodge this short before it lands is a perfect one, s. */
export const LATE = 0.34;
/** Nobody hangs over to a side for longer than this, s: they come upright until the hand has been upright too. */
export const HANGS = 1.3;
/** To get up again: so many beats, and so many more each time. There are some 7.5 s for it. A punch is one, and so is every quick move of the phone to and fro: of three falls in the matches of 2027-01-01 two ended it, as only whole punches counted. */
export const UP = { first: 6, more: 2 } as const;

/** What a person's punch takes, against `hurt` above: a soft one a third of the hardest. Before it was 0.39 to 0.66 of it, and nobody felt the difference (2027-01-01). */
export const hurtOf = (power: number): number => 0.25 + 0.85 * power ** 1.5;
/** ... and of one's breath, against `cost`. */
export const costOf = (power: number): number => 0.5 + 1.2 * power;
/**
 * Breath, of 100. `back`: what comes back each second from `after` s behind a punch on, unless they are down in a crouch. Out of breath they stay until `enough` is there: `panting` comes back each second even while they
 * punch, a punch takes only `soft` of its cost, is so many times as hard (`weak`) and takes so much of that (`hurts`) from the other one. Until 2027-01-02 every punch was the softest then, and whoever punched once a
 * second had nothing back for 20 s: in both matches they fell at the end of that.
 */
export const BREATH = { back: 24, after: 0.4, enough: 45, panting: 9, soft: 0.5, weak: 0.55, hurts: 0.5 } as const;
/**
 * Between two people. `light`, `heavy`: the other one has to see it come, so it lands so much later, s. `hurts`: what a punch takes, against one at the computer; `tired`: ... out of breath; `through`: a hard one through a guard; `daze`: how soon clean ones make dizzy.
 * Fitted with pretend people (2027-01-02): at 1.5, 0.5 and 3 someone fell every 15 s, and whoever only flailed beat whoever thought in 87 of 100 matches. Now a match is some two minutes, and flailing is beaten by timing.
 */
export const DUEL = { light: 0.13, heavy: 0.26, hurts: 1.2, tired: 0.2, through: 0.85, daze: 1.9 } as const;
/**
 * A swing of a hand below this (some 430 deg/s) takes so long to land, s; and if one the other way, so much stronger, comes before that, it was only the wind-up of it. People wound up at 290 to 370 deg/s, 0.16 to 0.34 s
 * before a swing at 600 to 830 (2027-01-01), and each of those was a punch as well.
 */
export const SLOW = { below: 0.3, lands: 0.38, more: 0.2 } as const;
/** The picture stands still for so long when it lands, s: the harder the longer. */
export const stopOf = (power: number): number => 0.015 + 0.1 * clamp(power) ** 2;

/** One punch of the computer's. `wind`: how long it can be seen coming, s; `then`: until the next one; `feint`: it is not meant. */
export interface Blow { kind: Punch; hand: Hand; wind: number; heavy?: true; then?: number; feint?: true }
const b = (kind: Punch, hand: Hand, wind: number, o: Partial<Blow> = {}): Blow => ({ kind, hand, wind, ...o });
const H = { heavy: true } as const;
const PLAIN: readonly (readonly Blow[])[] = [
  [b('straight', 'L', 0.42, { then: 0.12 }), b('straight', 'R', 0.66, H)], [b('hook', 'R', 0.82, H)], [b('body', 'L', 0.46, { then: 0.16 }), b('upper', 'R', 0.8, H)], [b('hook', 'L', 0.74, H)], [b('straight', 'R', 0.76, H)], [b('straight', 'L', 0.44)],
];
const CLEVER: readonly (readonly Blow[])[] = [
  ...PLAIN, [b('straight', 'L', 0.38, { then: 0.1 }), b('straight', 'L', 0.3, { then: 0.1 }), b('hook', 'R', 0.64, H)], [b('straight', 'R', 0.55, { feint: true, then: 0.14 }), b('hook', 'L', 0.6, H)], [b('hook', 'L', 0.8, { ...H, then: 0.25 }), b('hook', 'R', 0.76, H)],
];
/**
 * How good the computer is. `most`: what it can take; `daze`: how soon clean hits make it dizzy; `wind`: how long its punches can be seen, against those above; `rest`: s between attacks; `hurts`: how hard it hits; `learns`: how
 * often it covers what was used most, 0..1, and more often the more of their punches are that one, see `covering`; `slips`: how often it slips a punch that it has seen before.
 */
export interface Level { most: number; daze: number; wind: number; rest: number; hurts: number; learns: number; slips: number; plans: readonly (readonly Blow[])[]; /** after three punches in a row or more they need a breath, and stand open for so long, s */ spent?: number; /** a light one takes so many times as much from whoever was punching or stood open */ stings?: number; /** they stand open so many times as long after one that went past */ reels?: number }
/** How often the computer covers what was used most: that was `share` of their last punches, 0..1. From half of them on it rises, to nearly twice as often for whoever throws nothing else. */
export const covering = (learns: number, share: number): number => Math.min(0.9, learns * (1 + 1.8 * Math.max(0, share - 0.5)));
/** Fitted to a pretend player with the habits of the matches of 2027-01-01 (`usual` in scripts/boxBalance.ts): 0.62 punches a second, 45% of the hard ones dodged, and all of them by ducking. They lost both on the Normal of then, where that player wins 5%. */
export const LEVELS: Readonly<Record<Difficulty, Level>> = {
  easy: { most: 86, daze: 6.5, wind: 1.35, rest: 1.75, hurts: 0.42, learns: 0.2, slips: 0, plans: PLAIN },
  normal: { most: 104, daze: 4.5, wind: 1.2, rest: 1.25, hurts: 0.7, learns: 0.35, slips: 0.06, plans: PLAIN },
  hard: { most: 116, daze: 3.9, wind: 0.9, rest: 0.9, hurts: 0.92, learns: 0.75, slips: 0.24, plans: CLEVER },
};
