import { mix, mixVec } from '../../core/online/blend.ts';
import { blendPuppet } from '../../core/stage/puppet.ts';
import type { PingView } from './match.ts';

export function blendPing(a: PingView, b: PingView, k: number): PingView {
  if (a.phase !== b.phase || a.server !== b.server) return a;
  const [r, q] = [a.rings[0], b.rings[0]];
  return {
    ...a, since: mix(a.since, b.since, k), bodies: [blendPuppet(a.bodies[0], b.bodies[0], k), blendPuppet(a.bodies[1], b.bodies[1], k)], ball: a.hit === b.hit ? mixVec(a.ball, b.ball, k) : a.ball,
    toss: a.toss === null || b.toss === null ? a.toss : mix(a.toss, b.toss, k), rings: r && q && a.hit === b.hit ? [{ ...r, in: mix(r.in, q.in, k) }] : a.rings,
  };
}
