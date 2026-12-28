import type { Rng } from '../../core/rng.ts';

/** `self`: the first shot of the load goes at oneself. `bare`: no things until the gun is empty. */
export type Dare = 'self' | 'bare';
/** From this load of a round on, so often. */
const SOON = 2;
const OFTEN = 0.55;

/** What Dalang dares the player to before their first turn of a load, if anything: only who has `things` has something to lose. */
export function offers({ load, things }: { load: number; things: number }, rng: Rng): Dare | null {
  if (load < SOON || things < 1 || rng() >= OFTEN) return null;
  return rng() < 0.5 ? 'self' : 'bare';
}
/** That would be backing out: Dalang takes one of their things first. */
export const breaks = (d: Dare, act: { do: 'shoot'; self: boolean } | { do: 'use' }): boolean => (d === 'self' ? act.do === 'shoot' && !act.self : act.do === 'use');
/** What is left of it after a shot, or with the last shell. */
export const kept = (d: Dare, after: 'shot' | 'load'): Dare | null => (d === 'bare' && after === 'shot' ? d : null);
