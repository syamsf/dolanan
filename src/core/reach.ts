import { SCREEN_DELAY } from './screenDelay.ts';

/** What lies between a player and the match, s. */
export interface Reach {
  /** How late they see it: their swing is judged as made that much earlier. */
  delay: number;
  /** How long a swing of theirs may be on its way. */
  transit: number;
  /** The match stands still while a swing at the ball in front of them may be on its way: they play at another screen. */
  waits: boolean;
}

/** On its way at home, at most from another screen or on a slow line; what a phone needs before it sends a swing, all in s. */
const TRANSIT = { near: 0.15, far: 0.3, phone: 0.08 } as const;
/** The furthest in the past that another screen shows the match, ms (see online/playback.ts). */
export const PAST = { least: 100, most: 300 } as const;

/** Of a player here; `slow`: how long their slow swings are on their way lately, s. */
export const near = (delay: number, slow = 0): Reach => ({ delay, transit: Math.min(TRANSIT.far, Math.max(TRANSIT.near, slow)), waits: false });

/** How long to hold a swing of theirs that may be a wind-up. Those here see the match go on: for them it is no longer on a slow line. */
export const holdOf = (r: Reach, least: number): number => (r.waits ? Math.max(least, r.transit) : least);

/** Of a player at another screen: how late they see the match and how long a message to their phone and back takes, ms. */
export function farReach(late: number, rtt: number | null): Reach {
  const delay = Math.min(PAST.most + SCREEN_DELAY.max, Math.max(0, late)) / 1000;
  return { delay, transit: Math.min(TRANSIT.far, Math.max(TRANSIT.near, TRANSIT.phone + (rtt ?? 0) / 1000)), waits: true };
}
