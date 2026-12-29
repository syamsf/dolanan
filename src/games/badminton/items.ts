import type { Difficulty } from '../../core/game.ts';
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
  /**
   * The shuttle flies so many times as fast, but is never down in less than `least`, s: nobody could answer that. With less time people swing
   * worse; the computer's timing is off by `rattles` times as much then, so that a burning hit is worth as much against it as by it.
   */
  fire: { pace: 1.6, least: 0.5, rattles: 2 },
  /** How often the computer goes for the box when it could. With these Normal stays as even a match as without items (`npm run balance -- items normal usual`). */
  wants: { easy: 0.2, normal: 0.35, hard: 0.6 } satisfies Record<Difficulty, number>,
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

/** How much faster a burning `launch` flies. */
export function firePace(launch: Shuttle): number {
  let sec = 0;
  simulateShuttle(copy(launch), 10, (_s, t) => { sec = t; });
  return Math.max(1, Math.min(ITEMS.fire.pace, sec / ITEMS.fire.least));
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
