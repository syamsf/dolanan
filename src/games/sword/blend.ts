import { mix, mixVec } from '../../core/online/blend.ts';
import type { FighterView, SwordView } from './match.ts';

export function blendSword(a: SwordView, b: SwordView, k: number): SwordView {
  if (a.round !== b.round || a.phase !== b.phase) return a;
  const move = (p: FighterView, q: FighterView): FighterView => ({ ...p, pos: mixVec(p.pos, q.pos, k), way: mixVec(p.way, q.way, k) });
  return {
    ...a, t: mix(a.t, b.t, k), clock: mix(a.clock, b.clock, k),
    fighters: [move(a.fighters[0], b.fighters[0]), move(a.fighters[1], b.fighters[1])],
    help: a.help && b.help && a.help.cover === b.help.cover && b.help.t >= a.help.t ? { ...a.help, t: mix(a.help.t, b.help.t, k) } : a.help,
  };
}
