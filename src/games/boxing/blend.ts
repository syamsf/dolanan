import { mix } from '../../core/online/blend.ts';
import type { BoxerView, BoxView } from './match.ts';

export function blendBoxing(a: BoxView, b: BoxView, k: number): BoxView {
  if (a.phase !== b.phase || a.round !== b.round || a.foe?.no !== b.foe?.no) return a;
  /** Goes on, and does not begin anew. */
  const on = (p: number | null, q: number | null): number | null => (p !== null && q !== null && q >= p ? mix(p, q, k) : p);
  const one = (p: BoxerView, q: BoxerView): BoxerView => ({
    ...p, x: mix(p.x, q.x, k), z: mix(p.z, q.z, k), vx: mix(p.vx, q.vx, k), vz: mix(p.vz, q.vz, k), turn: p.turn + Math.atan2(Math.sin(q.turn - p.turn), Math.cos(q.turn - p.turn)) * k, life: mix(p.life, q.life, k), breath: mix(p.breath, q.breath, k), slip: mix(p.slip, q.slip, k), duck: mix(p.duck, q.duck, k), load: p.load && q.load && p.load.kind === q.load.kind ? { ...p.load, k: mix(p.load.k, q.load.k, k) } : p.load,
    hand: { x: mix(p.hand.x, q.hand.x, k), y: mix(p.hand.y, q.hand.y, k) },
    punch: p.punch && q.punch && p.punch.kind === q.punch.kind && q.punch.t >= p.punch.t ? { ...p.punch, t: mix(p.punch.t, q.punch.t, k) } : p.punch,
    hurt: on(p.hurt, q.hurt)!, since: p.state === q.state ? on(p.since, q.since)! : p.since,
  });
  return { ...a, since: mix(a.since, b.since, k), left: mix(a.left, b.left, k), boxers: [one(a.boxers[0], b.boxers[0]), one(a.boxers[1], b.boxers[1])] };
}
