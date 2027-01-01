import { mix } from '../../core/online/blend.ts';
import type { TambangView } from './match.ts';

export function blendTambang(a: TambangView, b: TambangView, k: number): TambangView {
  if (a.phase !== b.phase || a.pull !== b.pull || b.since < a.since) return a;
  return {
    ...a, since: mix(a.since, b.since, k), t: mix(a.t, b.t, k), x: mix(a.x, b.x, k), v: mix(a.v, b.v, k), tension: mix(a.tension, b.tension, k),
    men: a.men.map((m, i) => { const n = b.men[i]!; return m.does === n.does && n.t >= m.t ? { ...m, t: mix(m.t, n.t, k), breath: mix(m.breath, n.breath, k), strain: mix(m.strain, n.strain, k) } : m; }),
  };
}
