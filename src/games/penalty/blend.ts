import { mix, mixVec } from '../../core/online/blend.ts';
import type { PenaltyView } from './match.ts';

/** Whoever aims at this screen sees their aim as late as it is known. */
export function blendPenalty(a: PenaltyView, b: PenaltyView, k: number, newest: PenaltyView, here?: readonly number[]): PenaltyView {
  if (a.phase !== b.phase || a.kick !== b.kick || b.since < a.since) return a;
  const own = here?.includes(a.who * 2) && newest.phase === a.phase && newest.kick === a.kick && (a.phase === 'aim' || a.phase === 'run') ? newest : null;
  return {
    ...a, since: mix(a.since, b.since, k), t: mix(a.t, b.t, k), held: mix(a.held, b.held, k), power: own?.power ?? mix(a.power, b.power, k), look: own?.look ?? { x: mix(a.look.x, b.look.x, k), y: mix(a.look.y, b.look.y, k) },
    ball: mixVec(a.ball, b.ball, k), step: mix(a.step, b.step, k), early: a.early === null || b.early === null ? a.early : mix(a.early, b.early, k),
  };
}
