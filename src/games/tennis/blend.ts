import { mixVec } from '../../core/online/blend.ts';
import type { MatchView } from './match.ts';

/** The scene draws only the ball itself; before a serve it is put into a hand at once. */
export function blendTennis(a: MatchView, b: MatchView, k: number): MatchView {
  if (!a.ball || !b.ball || (b.phase === 'serveWait' && a.phase !== b.phase)) return a;
  return { ...a, ball: { ...a.ball, pos: mixVec(a.ball.pos, b.ball.pos, k) } };
}
