import { createRng } from '../../core/rng.ts';
import { v3, type Vec3 } from '../../core/vec.ts';
import { reach, type Arrow } from './flight.ts';

/** The face, from its middle to its edge, m: ten rings. */
export const RADIUS = 0.8;
const RING = RADIUS / 10;
/** Arrows at each target. */
export const ARROWS = 3;

/** What stands there: the usual target, one that slides from side to side, one that swings on ropes, one behind a hedge, or balloons. */
export type Kind = 'still' | 'slide' | 'swing' | 'hedge' | 'balloons';

/** From easy to hard: how far, m, and what may stand there. wind.ts has the wind at each distance. */
const STAGES: readonly { dist: number; kinds: readonly Kind[] }[] = [
  { dist: 15, kinds: ['still'] },
  { dist: 25, kinds: ['still', 'balloons'] },
  { dist: 30, kinds: ['hedge', 'swing', 'slide'] },
  { dist: 40, kinds: ['still'] },
];
/** How far a moving one goes to either side, m, and there and back, s. */
const ASIDE = 1.2;
const PERIOD = { slide: 12, swing: 6 } as const;
/** The ropes of the swinging one hang from this height, m. */
export const BEAM = 4.5;
/** Never where the sight starts: this far to one side, degrees, and with its middle this high, m. */
const PLACE = { side: [3, 9], y: [1.5, 2.6] } as const;
/** Half way to the target behind it: where its middle is, how deep, high and, to either side, wide it is, m. */
export const HEDGE = { at: 15, deep: 0.8, high: 2, half: 5 } as const;
/** So low is the target behind it, m. */
const BEHIND_HEDGE = 1.1;
/** The balloons: how far from middle to edge, m, and their points. */
const SIZES = [{ r: 0.42, points: 5 }, { r: 0.42, points: 5 }, { r: 0.3, points: 8 }, { r: 0.3, points: 8 }, { r: 0.19, points: 10 }] as const;
/** Between the balloons, and how much higher or lower than the middle of all they are, m. */
const BALLOONS = { y: 2, apart: 1.05, off: [0.1, 0.55] } as const;
/** How far each m/s of wind pushes a balloon aside, and how far and how fast it bobs, m and rad/s. */
const LEAN = 0.09;
const BOB = { by: 0.07, fast: 1.4 } as const;
const RAD = Math.PI / 180;

/** From the middle of all of them, to the archer's right and up, m. */
export interface Balloon { x: number; y: number; r: number; points: number }
/** `yaw`: to the side of straight ahead, degrees, + = right. `y`: the height of its middle. `sway`: how far it goes to either side, m. */
export interface Target { kind: Kind; dist: number; yaw: number; y: number; sway: number; balloons?: readonly Balloon[] }

/** The targets of a match, the same for everyone in it. */
export function course(seed: number, count: number): Target[] {
  const rng = createRng(seed ^ 0x5a77);
  const from = ([a, b]: readonly [number, number]): number => a + (b - a) * rng();
  const side = (): number => (rng() < 0.5 ? -1 : 1);
  return STAGES.slice(0, count).map(({ dist, kinds }) => {
    const kind = kinds[Math.floor(rng() * kinds.length)]!;
    const yaw = side() * from(PLACE.side);
    const y = from(PLACE.y);
    if (kind === 'hedge') return { kind, dist, yaw, y: BEHIND_HEDGE, sway: 0 };
    if (kind !== 'balloons') return { kind, dist, yaw, y, sway: kind === 'still' ? 0 : ASIDE };
    const sizes = [...SIZES];
    let up = side();
    const balloons = SIZES.map((_, i): Balloon => {
      const [size] = sizes.splice(Math.floor(rng() * sizes.length), 1);
      up = -up; // each higher than one beside it and lower than the other
      return { x: (i - 2) * BALLOONS.apart, y: up * from(BALLOONS.off), ...size! };
    });
    return { kind, dist, yaw, y: BALLOONS.y, sway: 0, balloons };
  });
}

/** The target's own right, as the archer sees it: it faces them. */
export const rightOf = (t: Target): Vec3 => v3(Math.cos(t.yaw * RAD), 0, Math.sin(t.yaw * RAD));
/** `aside` m to the right of straight down the range to it, and `y` m high. */
function beside(t: Target, aside: number, y: number): Vec3 {
  const r = rightOf(t);
  return v3(Math.sin(t.yaw * RAD) * t.dist + r.x * aside, y, -Math.cos(t.yaw * RAD) * t.dist + r.z * aside);
}

/** Where its middle is, `clock` s into the match. */
export function centreAt(t: Target, clock: number): Vec3 {
  const aside = t.sway === 0 ? 0 : t.sway * Math.sin((2 * Math.PI * clock) / (t.kind === 'swing' ? PERIOD.swing : PERIOD.slide));
  // On ropes it rises to both sides.
  const rope = BEAM - t.y;
  return beside(t, aside, t.kind === 'swing' ? t.y + rope - Math.sqrt(rope * rope - aside * aside) : t.y);
}

/** Where the middle of a balloon is, `clock` s into the match, in that much wind. */
export function balloonAt(t: Target, i: number, clock: number, wind: number): Vec3 {
  const b = t.balloons![i]!;
  return beside(t, b.x + wind * LEAN, t.y + b.y + BOB.by * Math.sin(clock * BOB.fast + i * 2.1));
}

/** `t`: s after it left. `dx`, `dy`: from the middle, to the archer's right and up, m. */
export interface Hit { t: number; dx: number; dy: number; points: number }

/** An arrow on a line counts for the ring inside it. */
export const pointsAt = (miss: number): number => (miss > RADIUS + 1e-9 ? 0 : 10 - Math.max(0, Math.ceil(miss / RING - 1e-9) - 1));

/** Where an arrow that leaves `clock` s into the match crosses the target's plane, from its middle, or from `spot`, which may move too; null when it does not get there. */
export function crossing(a: Arrow, target: Target, clock: number, spot = (sec: number): Vec3 => centreAt(target, clock + sec)): Omit<Hit, 'points'> | null {
  const at = reach(a, target.yaw, target.dist);
  if (!at) return null;
  const { t, pos: p } = at;
  const c = spot(t);
  const r = rightOf(target);
  return { t, dx: (p.x - c.x) * r.x + (p.z - c.z) * r.z, dy: p.y - c.y };
}

/** What it does to the usual target; null when it goes past. */
export function shoot(a: Arrow, target: Target, clock: number): Hit | null {
  const at = crossing(a, target, clock);
  const points = at ? pointsAt(Math.hypot(at.dx, at.dy)) : 0;
  return at && points > 0 ? { ...at, points } : null;
}
