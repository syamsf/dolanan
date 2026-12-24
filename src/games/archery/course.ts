import { createRng } from '../../core/rng.ts';
import { v3, type Vec3 } from '../../core/vec.ts';
import { FULL_SPEED, ground, placeAt, wayAt, type Arrow } from './flight.ts';

/** The face, from its middle to its edge, m: ten rings. */
export const RADIUS = 0.8;
const RING = RADIUS / 10;
/** Arrows at each target. */
export const ARROWS = 3;

/** From easy to hard: how far, m, the wind from and to, m/s, and how far it goes to either side, m. */
const STAGES = [
  { dist: 15, wind: [0, 0], sway: 0 },
  { dist: 25, wind: [0, 2], sway: 0 },
  { dist: 30, wind: [1, 3], sway: 1.2 },
  { dist: 40, wind: [2, 5], sway: 0 },
] as const;
/** There and back, s. */
const SWAY_SEC = 12;
/** Never where the sight starts: this far to one side, degrees, and with its middle this high, m. */
const PLACE = { side: [3, 9], y: [1.5, 2.6] } as const;
const RAD = Math.PI / 180;

/** `yaw`: to the side of straight ahead, degrees, + = right. `y`: the height of its middle. `winds`: for each arrow, m/s, + = to the right. */
export interface Target { dist: number; yaw: number; y: number; sway: number; winds: readonly number[] }

/** The targets of a match, the same for everyone in it. */
export function course(seed: number, count: number): Target[] {
  const rng = createRng(seed ^ 0x5a77);
  const from = ([a, b]: readonly [number, number]): number => a + (b - a) * rng();
  const side = (): number => (rng() < 0.5 ? -1 : 1);
  const tenth = (v: number): number => Math.round(v * 10) / 10 + 0; // + 0: never -0
  return STAGES.slice(0, count).map(({ dist, wind, sway }) => ({
    dist, sway,
    yaw: side() * from(PLACE.side),
    y: from(PLACE.y),
    winds: Array.from({ length: ARROWS }, () => tenth(side() * from(wind))),
  }));
}

/** The target's own right, as the archer sees it: it faces them. */
const rightOf = (t: Target): Vec3 => v3(Math.cos(t.yaw * RAD), 0, Math.sin(t.yaw * RAD));

/** Where its middle is, `clock` s into the match. */
export function centreAt(t: Target, clock: number): Vec3 {
  const aside = t.sway * Math.sin((2 * Math.PI * clock) / SWAY_SEC);
  const r = rightOf(t);
  return v3(Math.sin(t.yaw * RAD) * t.dist + r.x * aside, t.y, -Math.cos(t.yaw * RAD) * t.dist + r.z * aside);
}

/** `t`: s after it left. `dx`, `dy`: from the middle, to the archer's right and up, m. */
export interface Hit { t: number; dx: number; dy: number; points: number }

/** An arrow on a line counts for the ring inside it. */
export const pointsAt = (miss: number): number => (miss > RADIUS + 1e-9 ? 0 : 10 - Math.max(0, Math.ceil(miss / RING - 1e-9) - 1));

/** Where an arrow that leaves `clock` s into the match crosses the target's plane; null when it does not get there. */
export function crossing(a: Arrow, target: Target, clock: number): Omit<Hit, 'points'> | null {
  // Along the line from the archer to the target the wind only pushes a little, so this closes in fast.
  const n = v3(Math.sin(target.yaw * RAD), 0, -Math.cos(target.yaw * RAD));
  let t = target.dist / FULL_SPEED;
  for (let i = 0; i < 12; i++) {
    const [p, v] = [placeAt(a, t), wayAt(a, t)];
    const speed = v.x * n.x + v.z * n.z;
    if (speed <= 1) return null; // away from it, or nearly straight up
    t += (target.dist - (p.x * n.x + p.z * n.z)) / speed;
  }
  const p = placeAt(a, t);
  if (!(t > 0) || p.y <= ground(p.z)) return null;
  const c = centreAt(target, clock + t);
  const r = rightOf(target);
  return { t, dx: (p.x - c.x) * r.x + (p.z - c.z) * r.z, dy: p.y - c.y };
}

/** What it does to the target; null when it goes past. */
export function shoot(a: Arrow, target: Target, clock: number): Hit | null {
  const at = crossing(a, target, clock);
  const points = at ? pointsAt(Math.hypot(at.dx, at.dy)) : 0;
  return at && points > 0 ? { ...at, points } : null;
}
