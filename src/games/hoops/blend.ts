import { mix, mixVec } from '../../core/online/blend.ts';
import { blendPuppet } from '../../core/stage/puppet.ts';
import type { HoopsView } from './match.ts';

export function blendHoops(a: HoopsView, b: HoopsView, k: number): HoopsView {
  if (a.phase !== b.phase) return a;
  return {
    ...a, since: mix(a.since, b.since, k), left: mix(a.left, b.left, k), bodies: a.bodies.map((p, i) => blendPuppet(p, b.bodies[i]!, k)),
    balls: a.balls.map((p) => { const q = b.balls.find((x) => x.id === p.id); return q ? { ...p, p: mixVec(p.p, q.p, k), t: mix(p.t, q.t, k) } : p; }),
    rings: a.rings.map((r) => { const q = b.rings.find((x) => x.slot === r.slot && x.way === r.way); return q && q.in <= r.in ? { ...r, in: mix(r.in, q.in, k) } : r; }),
  };
}
