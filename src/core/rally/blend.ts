import { mix, mixVec } from '../online/blend.ts';
import { blendPuppet } from '../stage/puppet.ts';
import type { RallyView } from './match.ts';

export function blendRally(a: RallyView, b: RallyView, k: number): RallyView {
  if (a.phase !== b.phase || a.server !== b.server) return a;
  return {
    ...a, since: mix(a.since, b.since, k), bodies: a.bodies.map((p, i) => blendPuppet(p, b.bodies[i]!, k)), ball: a.hit === b.hit ? mixVec(a.ball, b.ball, k) : a.ball,
    toss: a.toss === null || b.toss === null ? a.toss : mix(a.toss, b.toss, k),
    rings: a.rings.map((r, i) => { const q = b.rings[i]; return q && q.slot === r.slot && q.at.x === r.at.x && q.at.z === r.at.z ? { ...r, in: mix(r.in, q.in, k) } : r; }),
  };
}
