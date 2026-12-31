import { mix } from '../../core/online/blend.ts';
import { blendPuppet } from '../../core/stage/puppet.ts';
import type { GasingView } from './match.ts';

export function blendGasing(a: GasingView, b: GasingView, k: number): GasingView {
  if (a.phase !== b.phase || a.round !== b.round || b.t < a.t) return a;
  return {
    ...a, since: mix(a.since, b.since, k), t: mix(a.t, b.t, k), bodies: a.bodies.map((p, i) => blendPuppet(p, b.bodies[i]!, k)),
    tops: a.tops.map((p, i) => {
      const q = b.tops[i]!;
      if (p.thrown === null || q.thrown === null) return { ...p, wound: mix(p.wound, q.wound, k) };
      return { ...p, x: mix(p.x, q.x, k), z: mix(p.z, q.z, k), vx: mix(p.vx, q.vx, k), vz: mix(p.vz, q.vz, k), tx: mix(p.tx, q.tx, k), tz: mix(p.tz, q.tz, k), spin: mix(p.spin, q.spin, k) };
    }),
    rings: a.rings.map((r) => { const q = b.rings.find((x) => x.slot === r.slot); return q && q.in <= r.in ? { ...r, in: mix(r.in, q.in, k) } : r; }),
  };
}
