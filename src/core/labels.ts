import type { GameEvent } from './game.ts';
import { sideOf, turn, type Side } from './follow.ts';
import { v3, type Vec3 } from './vec.ts';

/** From the middle of the player to the label, m. */
const GAP = 0.72;

/** The look of a hit's label, a class in style.css: a special hit by its kind, any other by how well it was hit. */
export function labelLook(e: Extract<GameEvent, { type: 'hit' }>): string {
  if (e.kind && e.kind !== 'smash') return e.kind;
  return e.hard && e.quality === 'perfect' ? 'hard' : e.quality;
}

/** A label as it is shown: 'Drop shot', not 'DROP SHOT'. */
export const labelText = (text: string): string => text.charAt(0) + text.slice(1).toLowerCase();

/**
 * Which way a label runs from its player as seen from behind `from`, picked once when it appears so that it never
 * jumps across them. On the near side it is to the left, away from the racket, except by the left line; on the far
 * side it is where there is more room.
 */
export const labelSide = (slot: number, x: number, from: Side): 'left' | 'right' =>
  ((from === 0 ? x : -x) > (sideOf(slot) === from ? -1.6 : 0.8) ? 'left' : 'right');

/** Where a label starts: beside the player, since the ball travels up or down the screen past their head. */
export const labelPlace = (slot: number, pos: Vec3, side: 'left' | 'right', from: Side): Vec3 => {
  const p = turn(pos, from);
  return turn(v3(p.x + (side === 'left' ? -GAP : GAP), sideOf(slot) === from ? 0.75 : 1.6, p.z), from);
};

/** Where the end of a label nearest its player goes, px, so that all `width` of it stays in the `room` its view has. */
export function labelX(x: number, side: 'left' | 'right', width: number, room: { left: number; right: number }): number {
  const [least, most] = side === 'left' ? [room.left + width, room.right] : [room.left, room.right - width];
  return Math.max(least, Math.min(most, x));
}
