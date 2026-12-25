import { mix, mixVec } from '../../core/online/blend.ts';
import type { FighterView, SwordView } from './match.ts';

/** The sword of someone at this screen is shown as early as it is known, so that it follows their hand; the other one as they are judged by it. */
export function blendSword(a: SwordView, b: SwordView, k: number, newest: SwordView = b, here: readonly number[] = []): SwordView {
  const steer = (v: SwordView): SwordView => {
    if (newest === b) return v;
    const own = (f: FighterView, i: 0 | 1): FighterView => {
      const { live, way, fast, stab } = newest.fighters[i];
      return f.live && live && !f.fallen && here.includes(f.slot) ? { ...f, way, fast, stab } : f;
    };
    return { ...v, fighters: [own(v.fighters[0], 0), own(v.fighters[1], 1)] };
  };
  if (a.round !== b.round || a.phase !== b.phase) return steer(a);
  const move = (p: FighterView, q: FighterView): FighterView => ({ ...p, pos: mixVec(p.pos, q.pos, k), way: mixVec(p.way, q.way, k) });
  return steer({
    ...a, t: mix(a.t, b.t, k), clock: mix(a.clock, b.clock, k), replay: a.replay === null || b.replay === null ? a.replay : mix(a.replay, b.replay, k),
    fighters: [move(a.fighters[0], b.fighters[0]), move(a.fighters[1], b.fighters[1])],
    help: a.help && b.help && a.help.cover === b.help.cover && b.help.t >= a.help.t ? { ...a.help, t: mix(a.help.t, b.help.t, k) } : a.help,
  });
}
