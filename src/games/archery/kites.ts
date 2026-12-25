import { createRng } from '../../core/rng.ts';
import { v3, type Vec3 } from '../../core/vec.ts';
import { HEDGE, type Kind, type Target } from './course.ts';
import { EYE, reach, type Arrow } from './flight.ts';

/** One small kite hides at each target, and is worth as much as the middle of it. Nothing speaks of them until one is hit. */

/** An arrow this close to its middle has it, m. */
export const KITE_RADIUS = 0.3;
const DEG = 180 / Math.PI;

/** Where one can hide, m; render/range.ts has the trees, arches and boards they are at. */
export const PLACES: readonly Vec3[] = [
  // in front of a tree's leaves
  v3(-17.7, 8.3, -68.1), v3(-13.9, 8.6, -66), v3(-3.4, 8.7, -67), v3(3, 8.2, -67.9), v3(10.6, 8.4, -66), v3(17.3, 9.2, -67.4),
  // looking over the edge of the bank
  v3(-9, 6.7, -66.9), v3(7.9, 6.7, -66.9), v3(17.5, 6.7, -66.9),
  // under an arch
  v3(-13.6, 8.2, -46.4), v3(13.6, 8.2, -46.4), v3(-12.6, 9.1, -33.4), v3(12.6, 9.1, -33.4),
  // on the boards
  v3(-14, 1.42, -51.35), v3(-6.5, 1.42, -51.35), v3(5.5, 1.42, -51.35), v3(15, 1.42, -51.35),
];

/** What may be in front of something, from the target's middle to its left, with the pinwheel, and to its right, m. */
const WIDE: Record<Kind, { left: number; right: number }> = {
  still: { left: 2.6, right: 1.2 }, slide: { left: 3.8, right: 2.4 }, swing: { left: 4.5, right: 3.1 }, balloons: { left: 4.5, right: 3.3 }, hedge: { left: 1.2, right: 1.2 },
};
/** Over the hedge the archer sees nothing that is lower than this, m for each m away from the eye. */
const OVER = (HEDGE.high + 0.35 - EYE) / (HEDGE.at - HEDGE.deep / 2);

/** Whether what stands there can come between it and the archer. */
function behind(place: Vec3, t: Target): boolean {
  const aside = Math.tan(Math.atan2(place.x, -place.z) - t.yaw / DEG);
  if (t.kind === 'hedge' && Math.abs(aside * HEDGE.at) < HEDGE.half + 0.8 && place.y - EYE < OVER * Math.hypot(place.x, place.z) + KITE_RADIUS) return true;
  const { left, right } = WIDE[t.kind];
  return aside * t.dist > -left && aside * t.dist < right;
}

/** One for each target of a match, each time somewhere else. */
export function kitesOf(seed: number, targets: readonly Target[]): Vec3[] {
  const rng = createRng(seed ^ 0x6b17e);
  const free = [...PLACES];
  return targets.map((t) => {
    const fit = free.filter((p) => !behind(p, t));
    const place = fit[Math.floor(rng() * fit.length)]!;
    free.splice(free.indexOf(place), 1);
    return place;
  });
}

/** When an arrow has the kite, s after it left; null when it goes past. */
export function hitsKite(a: Arrow, kite: Vec3): number | null {
  const yaw = Math.atan2(kite.x, -kite.z) * DEG;
  const at = reach(a, yaw, Math.hypot(kite.x, kite.z));
  return at && Math.hypot(at.pos.x - kite.x, at.pos.y - kite.y, at.pos.z - kite.z) <= KITE_RADIUS ? at.t : null;
}
