import { mix } from '../../core/online/blend.ts';
import type { PoolView } from './match.ts';

const turn = (a: number, b: number, k: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

/** Whoever aims at this screen sees their cue as late as it is known. */
export function blendPool(a: PoolView, b: PoolView, k: number, newest: PoolView, here?: readonly number[]): PoolView {
  if (a.phase !== b.phase || a.turn !== b.turn || a.shots !== b.shots) return a;
  const own = a.phase === 'aim' && newest.phase === 'aim' && newest.turn === a.turn && newest.shots === a.shots && here?.includes(a.turn * 2);
  return {
    ...a, since: mix(a.since, b.since, k), fast: mix(a.fast, b.fast, k),
    shot: own ? newest.shot : { ...a.shot, turn: turn(a.shot.turn, b.shot.turn, k), power: mix(a.shot.power, b.shot.power, k) }, stand: own ? newest.stand : turn(a.stand, b.stand, k),
    balls: a.balls.map((p, i) => { const q = b.balls[i]!; return p.in === null && q.in === null ? { ...p, x: mix(p.x, q.x, k), z: mix(p.z, q.z, k) } : p; }),
  };
}
