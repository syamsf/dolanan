import { mix, mixOr, mixVec } from '../../core/online/blend.ts';
import type { ArcheryView } from './match.ts';

const sameArrow = (a: ArcheryView, b: ArcheryView): boolean => a.slot === b.slot && a.target === b.target && a.arrow === b.arrow;

/** Where the archer aims is shown as early as it is known, so that the sight follows their hand. */
export function blendArchery(a: ArcheryView, b: ArcheryView, k: number, newest: ArcheryView): ArcheryView {
  const same = sameArrow(a, b) && a.phase === b.phase;
  const steer = a.phase === 'aim' && sameArrow(a, newest);
  return {
    ...a,
    ...(same ? { t: mix(a.t, b.t, k) } : {}),
    ...(a.target === b.target ? { clock: mix(a.clock, b.clock, k), centre: mixVec(a.centre, b.centre, k) } : {}),
    ...(a.target === b.target && a.slot === b.slot ? { wind: mix(a.wind, b.wind, k), coming: mix(a.coming, b.coming, k) } : {}),
    ...(steer ? { aim: newest.aim, pull: newest.phase === 'aim' ? newest.pull : a.pull }
      : same ? { aim: { yaw: mix(a.aim.yaw, b.aim.yaw, k), pitch: mix(a.aim.pitch, b.aim.pitch, k) } } : {}),
    flying: same ? mixOr(a.flying, b.flying, (p, q) => ({ ...p, pos: mixVec(p.pos, q.pos, k), way: mixVec(p.way, q.way, k) })) : a.flying,
    kite: same ? mixOr(a.kite, b.kite, (p, q) => ({ ...p, hit: p.hit === null || q.hit === null ? p.hit : mix(p.hit, q.hit, k) })) : a.kite,
  };
}
