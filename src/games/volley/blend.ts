import { mix, mixVec } from '../../core/online/blend.ts';
import { blendPuppet } from '../../core/stage/puppet.ts';
import type { VolleyView } from './match.ts';

export function blendVolley(a: VolleyView, b: VolleyView, k: number): VolleyView {
  if (a.phase !== b.phase || a.server !== b.server) return a;
  return {
    ...a, since: mix(a.since, b.since, k), bodies: a.bodies.map((p, i) => blendPuppet(p, b.bodies[i]!, k)), ball: a.hit === b.hit ? mixVec(a.ball, b.ball, k) : a.ball, toss: a.toss === null || b.toss === null ? a.toss : mix(a.toss, b.toss, k),
    rings: a.hit !== b.hit ? a.rings : a.rings.map((r) => { const q = b.rings.find((x) => x.slot === r.slot && x.way === r.way); return q ? { ...r, at: mixVec(r.at, q.at, k), in: mix(r.in, q.in, k) } : r; }),
  };
}
