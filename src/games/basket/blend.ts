import { mix, mixVec } from '../../core/online/blend.ts';
import { blendPuppet } from '../../core/stage/puppet.ts';
import type { BasketView } from './match.ts';

export function blendBasket(a: BasketView, b: BasketView, k: number): BasketView {
  if (a.phase !== b.phase) return a;
  const same = a.ball.is === b.ball.is && a.ball.by === b.ball.by;
  return {
    ...a, since: mix(a.since, b.since, k), left: mix(a.left, b.left, k), clock: b.clock < a.clock ? mix(a.clock, b.clock, k) : a.clock, bodies: a.bodies.map((p, i) => blendPuppet(p, b.bodies[i]!, k)),
    ball: same ? { ...a.ball, p: mixVec(a.ball.p, b.ball.p, k), t: mix(a.ball.t, b.ball.t, k) } : a.ball,
    rings: a.rings.map((r) => { const q = b.rings.find((x) => x.slot === r.slot && x.way === r.way); return q && q.in <= r.in ? { ...r, at: mixVec(r.at, q.at, k), in: mix(r.in, q.in, k) } : r; }),
  };
}
