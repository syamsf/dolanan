import type { GameEvent } from './game.ts';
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
 * Which way a label runs from its player, picked once when it appears so that it never jumps across them.
 * On the near side it is to the left, away from the racket, except by the left line; on the far side it is
 * where there is more room.
 */
export const labelSide = (slot: number, x: number): 'left' | 'right' => (x > (slot < 2 ? -1.6 : 0.8) ? 'left' : 'right');

/** Where a label starts: beside the player, since the ball travels up or down the screen past their head. */
export const labelPlace = (slot: number, pos: Vec3, side: 'left' | 'right'): Vec3 =>
  v3(pos.x + (side === 'left' ? -GAP : GAP), slot < 2 ? 0.75 : 1.6, pos.z);
