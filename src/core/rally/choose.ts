import type { Rng } from '../rng.ts';
import type { Flick } from '../stage/hand.ts';
import type { Chance, Court } from './ball.ts';
import type { Shot } from './shots.ts';

/** A swing this near to the moment, s, is good, and one that near is perfect. */
export const GOOD = 0.17;
export const PERFECT = 0.062;

/** What becomes of a swing. `x`: -1..1, to the player's right; `rough`: it may go too far; `note`: what they are told, and whether it is good. */
export interface Choice { shot: Shot; x: number; rough: boolean; note: string; good: boolean }

/** `off`: how early it was, s, less than 0 when late. */
export function choose(o: { court: Court; rng: Rng; flick: Flick; off: number; chance: Chance; hits: number; foesAtNet: boolean; /** how hard what came was, 0..1 */ hard: number }): Choice {
  const { court, rng, flick, off, chance: c } = o;
  const perfect = Math.abs(off) < PERFECT;
  const side = flick.way === 'left' ? -1 : flick.way === 'right' ? 1 : 0;
  const x = side || Math.min(0.85, Math.max(-0.85, flick.x * 1.3));
  const z = Math.abs(c.p.z);
  const rough = side !== 0 && !perfect && rng() < 0.1;
  const of = (shot: Shot, note = '', good = true, wild = false): Choice => ({ shot, x, rough: wild, note: note || (perfect ? 'Perfect!' : ''), good });
  // The harder it came, the less time there is to be right.
  if (Math.abs(off) >= GOOD * (1 - 0.6 * Math.max(0, o.hard))) return of('pop', off > 0 ? 'Too early' : 'Too late', false);
  if (court.walls) {
    if (c.is === 'over' || c.p.y > 1.3) {
      if (flick.way === 'up') return of('lob');
      if (z >= 4.3) return of('tray', 'Bandeja!', true, rough); // from so far back a smash would only come back off the glass
      return perfect && !side ? of('three') : of('smash', 'Smash!');
    }
    if (flick.way === 'up') return of('lob', o.foesAtNet ? 'Over them: to the net!' : '');
    if (flick.way === 'down') return of('feet');
    return of('corner', c.is === 'glass' ? 'Off the glass!' : '', true, rough);
  }
  if (c.is === 'over' || c.p.y > 1.3) return flick.way === 'up' ? of('lob') : of('smash', 'Smash!');
  if (o.hits < 2) return of(flick.way === 'down' ? 'drive' : 'deep');
  if (z >= 3.4) return flick.way === 'up' ? of('drop', perfect ? 'Perfect drop!' : '') : of('drive');
  if (flick.way === 'up') return of('dink');
  if (side) return of('wide', '', true, rough);
  // Hard from below the net: only just, or not at all.
  if (perfect || c.p.y > 0.8) return of('speed', 'Speed-up!');
  return rng() < 0.45 ? of('speed', 'Too low to hit hard', false, true) : of('pop', 'Too low to hit hard', false);
}
