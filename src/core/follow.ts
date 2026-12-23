import type { CameraPose, GameView } from './game.ts';
import { add, scale, v3, type Vec3 } from './vec.ts';

/** How fast the camera closes the gap to where it should be, 1/s: about 95% of it in 0.6 s. */
const RATE = 5;

/**
 * What a solo camera follows: the player in slot 0, or as deep as their next contact when that is
 * further back, so the camera sets off with the opponent's hit and the timing ring is in view.
 */
export function soloFocus(view: GameView): Vec3 {
  const me = view.players.find((p) => p.slot === 0)?.pos ?? v3(0, 0, 0);
  const next = view.contact;
  return next?.slot === 0 && !next.swung ? { ...me, z: Math.max(me.z, next.pos.z) } : me;
}

/** One frame of the camera easing from `from` towards `to`, the same at any frame rate. */
export function easePose(from: CameraPose, to: CameraPose, dt: number): CameraPose {
  const k = 1 - Math.exp(-RATE * dt);
  const mix = (a: Vec3, b: Vec3): Vec3 => add(scale(a, 1 - k), scale(b, k));
  return { pos: mix(from.pos, to.pos), look: mix(from.look, to.look), fov: from.fov + (to.fov - from.fov) * k };
}
