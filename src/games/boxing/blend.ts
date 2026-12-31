import { mix } from '../../core/online/blend.ts';
import { blendPuppet } from '../../core/stage/puppet.ts';
import type { BoxerView, BoxView } from './match.ts';

export function blendBoxing(a: BoxView, b: BoxView, k: number): BoxView {
  if (a.phase !== b.phase || a.round !== b.round) return a;
  const one = (p: BoxerView, q: BoxerView): BoxerView => ({
    ...p, body: blendPuppet(p.body, q.body, k), life: mix(p.life, q.life, k), breath: mix(p.breath, q.breath, k), lean: mix(p.lean, q.lean, k),
    punch: p.punch && q.punch && p.punch.kind === q.punch.kind && q.punch.t >= p.punch.t ? { ...p.punch, t: mix(p.punch.t, q.punch.t, k) } : p.punch,
    hurt: q.hurt >= p.hurt ? mix(p.hurt, q.hurt, k) : p.hurt, down: p.down !== null && q.down !== null ? mix(p.down, q.down, k) : p.down, rises: p.rises !== null && q.rises !== null ? mix(p.rises, q.rises, k) : p.rises,
  });
  return { ...a, since: mix(a.since, b.since, k), left: mix(a.left, b.left, k), angle: mix(a.angle, b.angle, k), boxers: [one(a.boxers[0], b.boxers[0]), one(a.boxers[1], b.boxers[1])] };
}
