import type { ContactView, CorePlayerView, GameView } from '../game.ts';
import type { Vec3 } from '../vec.ts';

/** `k` of the way from `a` to `b`. */
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
export const mixVec = (a: Vec3, b: Vec3, k: number): Vec3 => ({ x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), z: mix(a.z, b.z, k) });
/** Of something that is only sometimes there. */
export const mixOr = <T>(a: T | null, b: T | null, how: (a: T, b: T) => T): T | null => (a && b ? how(a, b) : a);

/**
 * A sport's own part of the picture (GameView.scene), `k` of the way between two moments. Places and running times are
 * mixed, all else is as in `a`. `newest`: the same as late as it is known, for what a player steers directly (`b` itself while that is
 * being worked out), and `here`: who plays in front of this screen, by slot.
 */
export type SceneBlend<S = unknown> = (a: S, b: S, k: number, newest: S, here?: readonly number[]) => S;

const samePlace = (a: Vec3, b: Vec3): boolean => a.x === b.x && a.y === b.y && a.z === b.z;

function player(a: CorePlayerView, b: CorePlayerView | undefined, k: number): CorePlayerView {
  if (!b) return a;
  return {
    ...a,
    pos: mixVec(a.pos, b.pos, k),
    // A swing runs up from 0 and a stumble down from 1; the other way it is another one, or over.
    swinging: b.swinging > a.swinging ? mix(a.swinging, b.swinging, k) : a.swinging,
    ...(a.stumble !== undefined && b.stumble !== undefined && b.stumble < a.stumble ? { stumble: mix(a.stumble, b.stumble, k) } : {}),
  };
}

function contact(a: ContactView, b: ContactView, k: number): ContactView {
  if (a.slot !== b.slot || !samePlace(a.pos, b.pos)) return a; // the next ball
  return {
    ...a,
    inSec: mix(a.inSec, b.inSec, k),
    ...(a.planned && b.planned && samePlace(a.planned.pos, b.planned.pos) ? { planned: { ...a.planned, inSec: mix(a.planned.inSec, b.planned.inSec, k) } } : {}),
  };
}

/** Everyone and everything goes to a new place at once: for the next serve, or the end. */
export const jumped = (a: GameView, b: GameView): boolean => (b.atServeBoundary && !a.atServeBoundary) || a.winner !== b.winner;

/** The match `k` of the way from one moment to the next. */
export function blendViews(a: GameView, b: GameView, k: number, newest: GameView = b, scene?: SceneBlend): GameView {
  // Match time runs on, also in a replay, for a screen that shows it from what it has seen itself.
  const time = {
    ...(a.clock !== undefined && b.clock !== undefined ? { clock: mix(a.clock, b.clock, k) } : {}),
    ...(a.replay && b.replay ? { replay: { ...a.replay, clock: mix(a.replay.clock, b.replay.clock, k) } } : {}),
  };
  const own = scene ? scene(a.scene, b.scene, k, newest.scene) : a.scene;
  if (jumped(a, b)) return { ...a, scene: own };
  return {
    ...a,
    ...time,
    players: a.players.map((p) => player(p, b.players.find((q) => q.slot === p.slot), k)),
    ball: mixOr(a.ball, b.ball, (p, q) => mixVec(p, q, k)),
    contact: mixOr(a.contact, b.contact, (p, q) => contact(p, q, k)),
    threat: mixOr(a.threat, b.threat, (p, q) => (p.slot === q.slot ? { ...p, inSec: mix(p.inSec, q.inSec, k) } : p)),
    scene: own,
  };
}
