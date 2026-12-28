import type { CameraPose, GameView } from './game.ts';
import { add, scale, v3, type Vec3 } from './vec.ts';

/** How fast the camera closes the gap to where it should be, 1/s: about 95% of it in 0.6 s. */
const RATE = 5;

/** An end of the court: 0 is the near one, 1 the far one, to someone looking from behind side 0. */
export type Side = 0 | 1;

/** A picture of the match from behind `side`: `solo` follows its player, `broadcast` stays put, `half` is for half a screen. `slot`: who alone sits in front of it, in a sport that is seen from each one's own place. */
export interface View { side: Side; camera: 'solo' | 'broadcast' | 'half'; slot?: number }

/** The whole court in one picture. */
export const FULL_VIEW: readonly View[] = [{ side: 0, camera: 'broadcast' }];

/** The shape a `half` camera is made for: half of a 16:9 screen. */
export const HALF_ASPECT = 8 / 9;

export const sideOf = (slot: number): Side => (slot < 2 ? 0 : 1);

/** Where `p` would be if the court were turned to have `side` in front. Turning twice gives `p` again. */
export const turn = (p: Vec3, side: Side): Vec3 => (side === 0 ? p : v3(0 - p.x, p.y, 0 - p.z)); // 0 -: never a negative zero

export const turnPose = (c: CameraPose, side: Side): CameraPose => ({ pos: turn(c.pos, side), look: turn(c.look, side), fov: c.fov });

/**
 * What the camera behind `side` follows, on the court turned to have that side in front: its player, or as
 * deep as their next contact when that is further back, so the camera sets off with the opponent's hit and the timing
 * ring is in view. For a pair, as deep as the deepest and halfway between the outermost of both and that contact.
 */
export function focusOn(view: GameView, side: Side): Vec3 {
  const own = view.players.filter((p) => p.team === side).map((p) => turn(p.pos, side));
  if (own.length === 0) return v3(0, 0, 0);
  const next = view.contact;
  const all = next && sideOf(next.slot) === side && !next.swung ? [...own, turn(next.pos, side)] : own;
  const xs = (own.length > 1 ? all : own).map((p) => p.x);
  return v3((Math.min(...xs) + Math.max(...xs)) / 2, own[0]!.y, Math.max(...all.map((p) => p.z)));
}

/** `fov` as it is, or on a picture narrower than `least` the one that shows as much from side to side. */
export function widen(fov: number, aspect: number, least: number): number {
  if (aspect >= least) return fov;
  return (Math.atan((Math.tan((fov * Math.PI) / 360) * least) / aspect) * 360) / Math.PI;
}

/** One frame of the camera easing from `from` towards `to`, the same at any frame rate. */
export function easePose(from: CameraPose, to: CameraPose, dt: number): CameraPose {
  const k = 1 - Math.exp(-RATE * dt);
  const mix = (a: Vec3, b: Vec3): Vec3 => add(scale(a, 1 - k), scale(b, k));
  return { pos: mix(from.pos, to.pos), look: mix(from.look, to.look), fov: from.fov + (to.fov - from.fov) * k };
}
