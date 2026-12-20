import type { SwingSide } from '../shared/protocol.ts';

/**
 * A brisk backswing can reach the phone's swing threshold, so it arrives as a weak swing turning
 * the other way, just before the real one. These rules let the real swing take its place.
 */

/** How long after a wind-up the swing that replaces it may come, ms. */
export const WINDUP_MS = 700;

/** When a swing happened, ms on any one clock, with its side and power. */
export interface SwingMark { ms: number; side: SwingSide; power: number }

/**
 * True when `next` is the real swing after the wind-up `prev`. It comes within WINDUP_MS, turns the
 * other way, and is stronger. A weaker opposite swing is the arm coming back. Keyboard swings
 * (`auto`) have no side and never replace one another.
 */
export function supersedes(prev: SwingMark, next: SwingMark): boolean {
  const gap = next.ms - prev.ms;
  if (gap < 0 || gap > WINDUP_MS) return false;
  if (prev.side === 'auto' || next.side === 'auto' || prev.side === next.side) return false;
  return next.power > prev.power;
}
