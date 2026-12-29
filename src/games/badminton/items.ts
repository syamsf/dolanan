import type { Difficulty, ItemKind } from '../../core/game.ts';
import type { Rng } from '../../core/rng.ts';
import { v3, type Vec3 } from '../../core/vec.ts';
import { BCOURT, type BadmintonMode } from './court.ts';
import { EDGE, solveShuttle, ZONE, type BShot } from './shots.ts';
import { simulateShuttle, type Shuttle } from './shuttle.ts';

/** Badminton with items: a box over the net holds one for whoever sends the shuttle through it. */

/** The middle of the box, over the net's line. It is shut until the serve is over the net: else whoever serves, having won the last point, would have most of them. */
export interface Box { x: number; y: number; shut?: true }

export const ITEMS = {
  /**
   * Low, in the way of smashes, drops, drives, lifts and serves, this often, or else high, in the way of clears; up to so far from the middle, m.
   * `half`: a shuttle this near its middle, sideways and up, goes through it, m. `again`: a new one comes so long after one was taken, s.
   */
  box: { low: 2.15, high: 4.7, lowShare: 2 / 3, wide: 1.5, half: 0.6, again: 4 },
  /** A side holds so many. */
  room: 2,
  /** A side so many points behind has Fire or Twin from the box this often, instead of every other time. */
  behind: { by: 3, strong: 0.75 },
  /**
   * The shuttle flies so many times as fast, but is never down in less than `least`, s: nobody could answer that. `meteor`: two of them. With less
   * time people swing worse; the computer's timing is off by `rattles` times as much then, so that a burning hit is worth as much against it as by it.
   */
  fire: { pace: 1.6, least: 0.5, rattles: 2, meteor: { pace: 1.9, least: 0.46, rattles: 3.4 } },
  /** It swerves so far to both sides, m, and lands where it was sent; people see no ring for it. */
  wind: { size: 0.9, rattles: 1.6 },
  /** False ones that are at the other side so much sooner, s. They are gone, and the ring is there, once the real one is so far over the net, m, or `last` s before it has to be hit. */
  twin: { sooner: 0.2, until: 1, mirage: 2.5, last: 0.25, rattles: 1.2, twice: 1.8 },
  /** It counts as so much more of a run, m, and slows the computer to this share of its speed. */
  glue: { run: 1.6, slow: 0.8 },
  /**
   * The great shot. `gains`: what fills the meter up to 100: a hit with perfect timing, any other in a rally, the box, a point lost. It is
   * slowed until it is in the air for `sec`, s, but to no less than `slowest` of its speed. That is the slow motion: the clock goes on as ever, so that
   * late swings stay right. It is answered only within `window` s
   * of the ideal moment, which for people is no sooner than `wait` s after it was hit, if it flies that long.
   */
  great: { gains: { perfect: 6, hit: 2, box: 5, lost: 8 }, sec: 1.9, slowest: 0.4, window: 0.1, wait: 1.1 },
  /** Two of Wind or of Glue do so much more. */
  twice: 1.5,
  /** How often the computer goes for the box when it could. With these Normal stays as even a match as without items (`npm run balance -- items normal usual`). */
  wants: { easy: 0.15, normal: 0.2, hard: 0.5 } satisfies Record<Difficulty, number>,
} as const;

export function placeBox(rng: Rng): Box {
  return { x: (rng() * 2 - 1) * ITEMS.box.wide, y: rng() < ITEMS.box.lowShare ? ITEMS.box.low : ITEMS.box.high };
}

/** Whether the shuttle crossed the net inside `box` on its way from `a` to `b`. */
export function throughBox(a: Vec3, b: Vec3, box: Pick<Box, 'x' | 'y'>): boolean {
  if (a.z === b.z || a.z > 0 === b.z > 0) return false;
  const k = a.z / (a.z - b.z);
  return Math.abs(a.x + (b.x - a.x) * k - box.x) <= ITEMS.box.half && Math.abs(a.y + (b.y - a.y) * k - box.y) <= ITEMS.box.half;
}

const copy = (s: Shuttle): Shuttle => ({ ...s, pos: { ...s.pos }, vel: { ...s.vel } });

/** Whether `s`, on its way over the net, goes through the box. */
export function takesBox(s: Shuttle, box: Box): boolean {
  const from = Math.sign(s.pos.z);
  let hit = false;
  let last = { ...s.pos };
  simulateShuttle(copy(s), 5, (now) => {
    hit = throughBox(last, now.pos, box);
    last = { ...now.pos };
    return hit || Math.sign(now.pos.z) !== from;
  });
  return hit;
}

/** How long it flies until it is down, s. */
function flightSec(launch: Shuttle): number {
  let sec = 0;
  simulateShuttle(copy(launch), 10, (_s, t) => { sec = t; });
  return sec;
}

/** How much faster a burning `launch` flies. */
export const firePace = (launch: Shuttle, { pace, least }: { pace: number; least: number } = ITEMS.fire): number =>
  Math.max(1, Math.min(pace, flightSec(launch) / least));

/** What is left of the speed of `launch` as a great shot. */
export const greatPace = (launch: Shuttle): number => Math.min(1, Math.max(ITEMS.great.slowest, flightSec(launch) / ITEMS.great.sec));

export function pickItem(rng: Rng, behind: number): ItemKind {
  const strong = behind >= ITEMS.behind.by ? ITEMS.behind.strong : 0.5;
  const [k, first] = [rng(), rng() < 0.5];
  return k < strong ? (first ? 'fire' : 'twin') : first ? 'wind' : 'glue';
}

/** What a hit with items does. */
export interface Spell {
  items: readonly ItemKind[];
  fire: number;
  /** False shuttles: two in Storm and Mirage. */
  decoys: 0 | 1 | 2;
  /** The false ones are there, and no ring, until the real one is so far over the net, m; null: there are none. */
  until: number | null;
  /** How far it swerves, m. */
  swerve: number;
  /** How much of a run it counts as more, m, and what is left of the computer's speed. */
  run: number;
  slow: number;
  rattles: number;
  /** The great shot. */
  great?: true;
}

/** The great shot as a spell: slow, and nothing else. */
export const GREAT: Spell = { items: [], fire: 0, decoys: 0, until: null, swerve: 0, run: 0, slow: 1, rattles: 1, great: true };

export function spellOf(items: readonly ItemKind[]): Spell {
  const n = (k: ItemKind): number => items.filter((i) => i === k).length;
  const [fire, wind, twin, glue] = [n('fire'), n('wind'), n('twin'), n('glue')];
  const much = (k: number): number => (k > 1 ? ITEMS.twice : k);
  const { fire: F, wind: W, twin: T, glue: G } = ITEMS;
  return {
    items, fire,
    decoys: twin > 1 || (twin && wind) ? 2 : twin ? 1 : 0,
    until: twin > 1 ? T.mirage : twin ? T.until : null,
    swerve: W.size * much(wind),
    run: G.run * much(glue),
    slow: glue > 1 ? G.slow / ITEMS.twice : glue ? G.slow : 1,
    rattles: (fire > 1 ? F.meteor.rattles : fire ? F.rattles : 1) * (wind ? W.rattles : 1) * (twin > 1 ? T.twice : twin ? T.rattles : 1),
  };
}

/** Changes `launch` to what `spell` makes of it, and returns the false ones that fly with it to `team`. */
export function cast(spell: Spell, launch: Shuttle, target: Vec3, shot: BShot, mode: BadmintonMode): Shuttle[] {
  const pace = spell.fire ? firePace(launch, spell.fire > 1 ? ITEMS.fire.meteor : ITEMS.fire) : undefined;
  const wide = (mode === 'singles' ? BCOURT.singlesHalfWidth : BCOURT.doublesHalfWidth) - EDGE;
  // As far apart as the court lets them.
  const places = Math.abs(target.x) > wide / 3 ? [-target.x, 0] : [wide * 0.8, -wide * 0.8];
  const sent = [launch, ...places.slice(0, spell.decoys).map((x) => solveShuttle(launch.pos, v3(x, 0, target.z), shot))];
  sent.forEach((s, i) => {
    if (spell.swerve) s.swerve = { size: spell.swerve * (i % 2 ? -1 : 1), at: 0, sec: flightSec(s) };
    if (pace !== undefined) s.pace = pace;
  });
  return sent.slice(1);
}

/** What a computer can send there from `high`, over its head, or from lower, if not the shot it had in mind. */
export const shotsTo = (box: Box, high: boolean): readonly BShot[] =>
  (box.y === ITEMS.box.high ? (high ? ['clear'] : []) : high ? ['smash', 'drop'] : ['lift', 'drop', 'drive']);

/** Where a computer steers `shot` (-1 its left, 1 its right) so that it goes through the box; null when it can't. */
export function boxSteer(from: Vec3, shot: BShot, power: number, team: 0 | 1, mode: BadmintonMode, box: Box): number | null {
  if (Math.abs(from.z) < 0.5) return null; // right at the net there is nothing to aim at
  const wide = (mode === 'singles' ? BCOURT.singlesHalfWidth : BCOURT.doublesHalfWidth) - EDGE;
  const depth = ZONE[shot][0] + (ZONE[shot][1] - ZONE[shot][0]) * power;
  // Seen from above it flies in a straight line, which has to cross the net at the box.
  const x = from.x + (box.x - from.x) * (1 + depth / Math.abs(from.z));
  if (Math.abs(x) > wide) return null;
  const s = solveShuttle(from, v3(x, 0, team === 0 ? -depth : depth), shot);
  return takesBox(s, box) ? (team === 0 ? x : -x) / wide : null;
}
