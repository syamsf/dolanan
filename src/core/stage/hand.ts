import type { PlayerInput } from '../game.ts';

export type Way = 'up' | 'down' | 'left' | 'right';
/** A quick move of the hand, as the one who makes it sees it. `x`: from -1, their left, to 1, their right; `y`: the same, up is +; `power`: 0..1; `push`: straight ahead, and `dip`: how far down its tip went with it, deg. */
export interface Flick { way: Way; x: number; y: number; power: number; ageSec: number; push?: true; dip?: number; /** from a key: how long it was held, 0..1, and not how quick a hand was */ keyed?: true }

/** Sideways only if it is more to the side than up or down: a lift of an arm is never quite straight. */
const SIDEWAYS = 1.1;

/** The move in what a player did, if there is one. */
export function flickOf(i: PlayerInput): Flick | null {
  if (i.kind === 'stab') return { way: 'up', x: 0, y: 0, power: i.strength, ageSec: i.ageSec ?? 0, push: true, ...(i.dip === undefined ? {} : { dip: i.dip }), ...(i.keyed ? { keyed: true as const } : {}) };
  if (i.kind !== 'cut') return null;
  const l = Math.hypot(i.x, i.y) || 1;
  const [x, y] = [i.x / l, i.y / l];
  const way = Math.abs(x) > Math.abs(y) * SIDEWAYS ? (x > 0 ? 'right' : 'left') : y > 0 ? 'up' : 'down';
  return { way, x, y, power: i.strength, ageSec: i.ageSec ?? 0, ...(i.keyed ? { keyed: true as const } : {}) };
}
