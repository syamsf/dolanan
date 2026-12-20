import type { SwingSide } from '../shared/protocol.ts';

/**
 * A brisk backswing can reach the phone's swing threshold, so it arrives as a weak swing turning
 * the other way, just before the real one. These rules let the real swing take its place.
 */

/**
 * How long after a wind-up the swing that replaces it may come, ms. Kept short because a stronger
 * opposite turn later than this is more likely the arm coming back after a soft swing. The phone
 * uses the same window (SwingConfig.WINDUP_MS).
 */
export const WINDUP_MS = 600;

/**
 * How long a held swing waits past its moment (the contact, or the serve) for the real swing, s.
 * The phone sends a swing only after its peak has passed, and the network adds more, so without
 * this wait the wind-up would already be struck when the real swing arrives. The strike is
 * back-dated to that moment, as for any swing that arrives late.
 */
export const WINDUP_HOLD_S = 0.15;

/** A phone swing short of full power may be a wind-up: hold it. Keyboard and full-power swings are struck at once. */
export function mayBeWindUp(side: SwingSide, power: number): boolean {
  return side !== 'auto' && power < 1;
}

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
