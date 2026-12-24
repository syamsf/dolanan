import { mixVec } from '../../core/online/blend.ts';
import type { BadmintonSceneView } from './match.ts';

/** The scene draws only the shuttle itself; before a serve it is put into a hand at once. */
export function blendBadminton(a: BadmintonSceneView, b: BadmintonSceneView, k: number): BadmintonSceneView {
  if (!a.shuttle || !b.shuttle || (b.phase === 'serveWait' && a.phase !== b.phase)) return a;
  return { ...a, shuttle: { pos: mixVec(a.shuttle.pos, b.shuttle.pos, k), vel: a.shuttle.vel } };
}
