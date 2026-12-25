/**
 * The rules, as numbers. A line is the slope of a sword or a swing as its own fighter sees it, in degrees from 0 to 180:
 * 0 level, 45 up to the right, 90 upright, 135 up to the left. A sword has no front along its line, so 0 is also 180.
 */

/** How far the deck reaches from its middle, m, whole and as its rings fall off; and how far each stands from the middle between the two. */
export const DECK = { reach: [3.5, 3.1, 2.7, 2.35], gap: 1.05 } as const;
/** When the first ring falls, how long after it each next one does, and how long before that it shakes, s into a round. */
export const SHRINK = { from: 45, every: 8, warn: 3 } as const;
/** How far a hit pushes, from the weakest to the strongest, m. */
export const PUSH = { least: 0.3, most: 0.8 } as const;
/** A hit on someone stunned, or a stab, pushes so many times as far; and one that glances off. */
export const COUNTER = 1.5;
export const GLANCE = 0.45;
/**
 * Every block charges the sword; so many fill it. The next clean hit of a full sword pushes so much further, m, and empties it. Blocked, it is
 * empty too, and the one who blocked slides back so far, but never nearer to the edge than `safe`.
 */
export const CHARGE = { blocks: 2, more: 0.85, slide: 0.5, safe: 0.3 } as const;
/**
 * A guard turned into the way of a swing no longer than `within` before it lands, s: the other one is stunned for longer, and slides back a little.
 * The help line shows it from `shown` before: a bit less, as time may slow down for a moment on the way.
 */
export const TIMELY = { within: 0.42, shown: 0.35, stun: 1.4, slide: 0.35 } as const;
/**
 * Every swing tires the arm by 1, up to `most`, and it recovers by 1 in `rest` s. For each 1 a hit pushes `each` less far, but never less than `least` of it all;
 * down to `wild` of it, it is waving about: the computer sees that and cuts at once, with this warning, s. A block rests the arm.
 */
export const TIRED = { most: 3, rest: 0.9, each: 0.3, least: 0.35, wild: 0.6, warn: 0.3 } as const;
/** s: how long whoever is blocked can do nothing; how long there is no guard after a hit; and how close together two swings meet. */
export const STUN = 0.9;
export const AFTER_HIT = 0.2;
export const CLASH = 0.15;
/** A swing this near the line of the guard gets past it, degrees. */
const ALONG = 35;
/** Less of the sword than this across is no guard: it points at the other one. */
const ACROSS = 0.35;

const half = (line: number): number => ((line % 180) + 180) % 180;
export const lineOf = (x: number, y: number): number => half((Math.atan2(y, x) * 180) / Math.PI);
/** The same line as the one opposite sees it. */
export const facing = (line: number): number => half(180 - line);
/** The angle between two lines that the same fighter sees, 0 to 90. */
export function cross(a: number, b: number): number {
  const d = half(a - b);
  return Math.min(d, 180 - d);
}
/** The nearest of level, upright and the two slants. */
export const snap = (line: number): number => half(Math.round(line / 45) * 45);
/** The line of a sword held so, or null when it guards nothing. */
export const guardOf = (x: number, y: number): number | null => (Math.hypot(x, y) < ACROSS ? null : lineOf(x, y));

export type Judged = 'hit' | 'glance' | 'blocked';
/** What becomes of a swing. Both lines as the one who swings sees them. */
export function judge(swing: number, guard: number | null): Judged {
  if (guard === null || cross(swing, guard) <= ALONG) return 'hit';
  return cross(snap(swing), snap(guard)) === 90 ? 'blocked' : 'glance';
}
/** What becomes of the computer's cut: five real guards that were meant to stop one stood 30 to 43 degrees off the line shown, so that is enough. */
export function judgeCut(cut: number, guard: number | null): Judged {
  if (guard === null || cross(cut, guard) <= ALONG) return 'hit';
  return cross(cut, guard) >= 46 ? 'blocked' : 'glance'; // a slanted key against a straight cut is at 45
}
/** Two swings at once stop each other when their lines cross. */
export const clashes = (a: number, b: number): boolean => cross(a, b) > ALONG;

export const pushOf = (strength: number, times = 1): number => (PUSH.least + (PUSH.most - PUSH.least) * Math.min(1, Math.max(0, strength))) * times;

/** How much of a hit is left with an arm that is so tired. */
export const strengthOf = (tired: number): number => Math.max(TIRED.least, 1 - TIRED.each * Math.max(0, tired));

/** How many rings have fallen, `clock` s into a round. */
export const ringsGone = (clock: number): number =>
  clock < SHRINK.from ? 0 : Math.min(DECK.reach.length - 1, 1 + Math.floor((clock - SHRINK.from) / SHRINK.every + 1e-9));
export const reachAt = (clock: number): number => DECK.reach[ringsGone(clock)]!;
/** How long until the next ring falls, once it shakes; else null. */
export function looseAt(clock: number): number | null {
  const gone = ringsGone(clock);
  const left = SHRINK.from + gone * SHRINK.every - clock;
  return gone < DECK.reach.length - 1 && left <= SHRINK.warn ? left : null;
}

/** A sword in a hand: a guard while slower than this, deg/s; quicker, it stops a cut that it crosses by this much, degrees. */
export const HAND = { still: 200, sweeps: 45 } as const;

/**
 * The blow that wins the match is shown again, `at` s after it, for `sec` s; a swing ends it from `skipFrom` on. `parts`: each takes so long to
 * show, and goes on to so long after the blow, s: slowly up to it, very slowly through it, then the flight.
 */
export const REPLAY = { at: 2.4, sec: 3, skipFrom: 1, before: 0.45, parts: [{ takes: 0.9, to: 0 }, { takes: 0.6, to: 0.12 }, { takes: 1.5, to: 1.5 }] } as const;
/** How long after the blow (before: less than 0) it is that is shown `k` of the way through the replay, s. */
export function replayAt(k: number): number {
  let [left, from] = [Math.min(1, Math.max(0, k)) * REPLAY.sec, -REPLAY.before as number];
  for (const { takes, to } of REPLAY.parts) {
    if (left <= takes) return from + ((to - from) * left) / takes;
    left -= takes;
    from = to;
  }
  return from;
}
/** How someone flies off the deck, m/s: outwards, up, and to the side; each a little further with a stronger blow, and the way the cut went. */
export const FLIGHT = { out: 3, up: 3.4, hard: { out: 2, up: 0.9 }, way: { up: 0.5, aside: 1.3 }, full: { out: 0.4, up: 0.3 } } as const;

/** The water, m below the deck. */
export const WATER = -1.4;
/** In the challenge a new opponent hops onto the deck from its far edge: when, for how long, s, how high, m; and how long until the fight begins. */
export const MEET = { from: 0.5, hops: 1.1, high: 0.4, sec: 3.8, /** until when they are looked at from near by */ near: 2.7 } as const;
/** The rounds to win, and how long things take, s. */
export const TIMES = {
  salute: 1.8, saluteMost: 5, fall: 3.4,
  /** The computer's cut, which lands half way; how long it is open after one that missed, after one that hit, and after being stunned. */
  cut: 0.17, after: 0.5, landed: 0.2, dazed: 0.25,
  /** A person's swing and stab: no guard for so long; and until they can do the next one. */
  swing: 0.3, stab: 0.35, swingRest: 0.35, stabRest: 0.8,
} as const;
