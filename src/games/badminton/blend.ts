import { mixVec } from '../../core/online/blend.ts';
import type { BadmintonSceneView } from './match.ts';

/** The scene draws only the shuttle itself; before a serve it is put into a hand at once. */
export function blendBadminton(a: BadmintonSceneView, b: BadmintonSceneView, k: number): BadmintonSceneView {
  if (!a.shuttle || !b.shuttle || (b.phase === 'serveWait' && a.phase !== b.phase)) return a;
  const [d, e] = [a.decoys, b.decoys];
  return {
    ...a,
    ...(d && e && d.length === e.length ? { decoys: d.map((s, i) => ({ ...s, pos: mixVec(s.pos, e[i]!.pos, k) })) } : {}),
    shuttle: { ...a.shuttle, pos: mixVec(a.shuttle.pos, b.shuttle.pos, k) },
  };
}
