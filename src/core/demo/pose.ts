import type { CalDemo, DemoMotion } from '../calibration.ts';

/**
 * Swing demo poses for the calibration panel, in figure space: figure height 1, origin between the
 * feet, x to the player's right as seen from behind, y up (hip 0.5, shoulder 0.8, top of head 1.0).
 * The racket is in the right hand. A loop is: wind-up from rest to the swing's start, the swing
 * through its keyframes, then a pause that holds the follow-through and drifts back to rest.
 */

export interface P2 { x: number; y: number }
export interface DemoPose {
  shoulder: P2; elbow: P2; hand: P2; /** the racket head */ head: P2;
  /** The left (free) arm: it rests, except that a serve tosses with it. */
  offElbow: P2; offHand: P2;
  phase: 'windup' | 'swing' | 'pause';
}

/** Loop length per pace; pace changes only timing, never the path. */
export const LOOP_MS: Record<CalDemo['pace'], number> = { hard: 1400, normal: 1800, soft: 2400 };

const SHOULDER: P2 = { x: 0.12, y: 0.8 };
const UPPER_ARM = 0.17;
const FOREARM = 0.15;
const REACH = UPPER_ARM + FOREARM;
/** At rest the racket hangs from the right hand. */
const REST: Pose2 = { hand: { x: 0.2, y: 0.52 }, head: { x: 0.3, y: 0.25 } };

/** Loop fractions where the swing starts and ends, and where the pause starts drifting back to rest. */
const SWING_START = 0.35;
const SWING_END = 0.6;
const RETURN_START = 0.78;

interface Pose2 { hand: P2; head: P2 }
/** A keyframe: where the hand and the racket head are; `u` orders the keys and names the contact key. */
interface Key extends Pose2 { u: number }
interface Path { keys: Key[]; /** the `u` of the contact key */ contact: number }

const k = (u: number, hx: number, hy: number, rx: number, ry: number): Key => ({ u, hand: { x: hx, y: hy }, head: { x: rx, y: ry } });

// Seen from behind. Every hand stays within arm reach (0.32) of the shoulder at (0.12, 0.8), the
// hand-to-head distance (the racket, foreshortened) stays above 0.2, and the head's path runs on
// through the contact key instead of turning back there, so the swing reads as fastest at the hit.
const PATHS: Record<DemoMotion, Path> = {
  // Back-scratch (racket down the back), up on the right, over the top through contact high above,
  // and down on the left: one arc, so the head keeps moving through the hit.
  overhead: { keys: [k(0, 0.06, 0.92, 0.06, 0.62), k(0.2, 0.2, 0.98, 0.44, 0.92), k(0.35, 0.2, 1.08, 0.38, 1.3), k(0.5, 0.14, 1.11, 0.18, 1.4), k(0.65, 0.06, 1.06, -0.12, 1.28), k(0.8, 0.0, 0.82, -0.26, 0.88), k(1, -0.04, 0.56, -0.25, 0.4)], contact: 0.5 },
  'toss-serve': { keys: [k(0, 0.06, 0.92, 0.04, 0.6), k(0.2, 0.2, 0.98, 0.44, 0.92), k(0.35, 0.2, 1.08, 0.38, 1.32), k(0.5, 0.15, 1.11, 0.2, 1.42), k(0.65, 0.06, 1.06, -0.12, 1.3), k(0.8, 0.0, 0.82, -0.28, 0.88), k(1, -0.05, 0.56, -0.28, 0.42)], contact: 0.5 },
  // Racket back on the right, down to contact at waist height, across with the hand leading, and up
  // over the left shoulder.
  sidearm: { keys: [k(0, 0.4, 0.82, 0.64, 0.86), k(0.5, 0.32, 0.64, 0.56, 0.62), k(0.62, 0.0, 0.62, 0.24, 0.64), k(0.8, -0.12, 0.72, 0.0, 0.94), k(1, -0.14, 0.9, -0.32, 1.06)], contact: 0.5 },
  // Back and down to contact below the hip, along the bottom of the swing, then up on the left.
  underhand: { keys: [k(0, 0.32, 0.7, 0.52, 0.55), k(0.45, 0.26, 0.52, 0.38, 0.22), k(0.6, 0.14, 0.54, 0.12, 0.25), k(0.8, 0.06, 0.74, -0.18, 0.62), k(1, 0.04, 1.0, -0.12, 1.2)], contact: 0.45 },
  // High to low across the body.
  chop: { keys: [k(0, 0.3, 0.92, 0.5, 1.08), k(0.5, 0.34, 0.66, 0.57, 0.58), k(0.7, 0.2, 0.56, 0.22, 0.32), k(1, 0.0, 0.56, -0.28, 0.42)], contact: 0.5 },
  // Low to high across the body.
  brush: { keys: [k(0, 0.28, 0.5, 0.45, 0.22), k(0.45, 0.35, 0.64, 0.59, 0.56), k(0.7, 0.24, 0.8, 0.3, 1.06), k(1, -0.02, 0.95, -0.2, 1.17)], contact: 0.45 },
};

/** The backhand sidearm swings across from the body's left to a high finish on the right. */
const BACKHAND_SIDEARM: Path = {
  keys: [k(0, -0.02, 0.72, -0.38, 0.78), k(0.5, 0.12, 0.64, -0.14, 0.68), k(0.75, 0.3, 0.7, 0.3, 0.95), k(1, 0.36, 0.86, 0.55, 1.06)],
  contact: 0.5,
};

const pathOf = (demo: Pick<CalDemo, 'motion' | 'side'>): Path =>
  demo.motion === 'sidearm' && demo.side === 'back' ? BACKHAND_SIDEARM : PATHS[demo.motion];

const smooth = (u: number): number => u * u * (3 - 2 * u);
const lerp = (a: P2, b: P2, u: number): P2 => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });
const wrapAngle = (r: number): number => (r > Math.PI ? r - 2 * Math.PI : r < -Math.PI ? r + 2 * Math.PI : r);
const racketAngle = (p: Pose2): number => Math.atan2(p.head.y - p.hand.y, p.head.x - p.hand.x);
const racketLength = (p: Pose2): number => Math.hypot(p.head.x - p.hand.x, p.head.y - p.hand.y);
const fromRacket = (hand: P2, ang: number, len: number): Pose2 => ({ hand, head: { x: hand.x + Math.cos(ang) * len, y: hand.y + Math.sin(ang) * len } });

/** Blends two poses: the hand moves straight, the racket turns about it (the short way round) and changes length. */
function mix(a: Pose2, b: Pose2, u: number): Pose2 {
  const angA = racketAngle(a);
  const lenA = racketLength(a);
  return fromRacket(lerp(a.hand, b.hand, u), angA + wrapAngle(racketAngle(b) - angA) * u, lenA + (racketLength(b) - lenA) * u);
}

/**
 * A path as a smooth curve: racket head x and y and hand x and y, each a cubic Hermite spline through
 * the keys. The curve parameter `v` runs 0..1 by the distance the racket head travels, so equal steps
 * of `v` move it about equally far and its speed follows the swing's ease.
 */
interface Curve { v: number[]; tracks: number[][]; /** `v` at the contact key */ contact: number }

function buildCurve(path: Path): Curve {
  const keys = path.keys;
  const dist = [0];
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1]!;
    const b = keys[i]!;
    dist.push(dist[i - 1]! + Math.hypot(b.head.x - a.head.x, b.head.y - a.head.y) + 1e-6);
  }
  const total = dist[dist.length - 1]!;
  const v = dist.map((d) => d / total);
  const tracks = [keys.map((q) => q.head.x), keys.map((q) => q.head.y), keys.map((q) => q.hand.x), keys.map((q) => q.hand.y)];
  const ci = keys.findIndex((q) => q.u === path.contact);
  return { v, tracks, contact: v[ci]! };
}

function hermite(v: number[], vals: number[], t: number): number {
  const n = v.length;
  let i = 0;
  while (i < n - 2 && t > v[i + 1]!) i++;
  const slope = (j: number): number =>
    j === 0 ? (vals[1]! - vals[0]!) / (v[1]! - v[0]!)
      : j === n - 1 ? (vals[j]! - vals[j - 1]!) / (v[j]! - v[j - 1]!)
        : (vals[j + 1]! - vals[j - 1]!) / (v[j + 1]! - v[j - 1]!);
  const span = v[i + 1]! - v[i]!;
  const x = Math.min(Math.max((t - v[i]!) / span, 0), 1);
  const x2 = x * x;
  const x3 = x2 * x;
  return (2 * x3 - 3 * x2 + 1) * vals[i]! + (x3 - 2 * x2 + x) * span * slope(i) + (-2 * x3 + 3 * x2) * vals[i + 1]! + (x3 - x2) * span * slope(i + 1);
}

const curves = new Map<Path, Curve>();
const curveOf = (path: Path): Curve => {
  let c = curves.get(path);
  if (!c) curves.set(path, (c = buildCurve(path)));
  return c;
};

/**
 * Hand and racket head at swing time s (0..1). One ease over the whole swing: the racket starts
 * from rest, speeds up all the way to contact (contact comes at s = the curve's contact `v`), then
 * slows into the follow-through, so it is fastest at the hit.
 */
function along(path: Path, s: number): Pose2 {
  const c = curveOf(path);
  const vc = c.contact;
  const v = s <= vc ? vc * (s / vc) ** 3 : 1 - (1 - vc) * ((1 - s) / (1 - vc)) ** 3;
  const [rx, ry, hx, hy] = c.tracks.map((vals) => hermite(c.v, vals, v)) as [number, number, number, number];
  return { hand: { x: hx, y: hy }, head: { x: rx, y: ry } };
}

/** Loop fraction of contact for a motion and side. */
export function contactT(motion: DemoMotion, side: CalDemo['side'] = 'fore'): number {
  return SWING_START + (SWING_END - SWING_START) * curveOf(pathOf({ motion, side })).contact;
}

/** Elbow of a two-segment arm from `s` to `h` (within reach), bent outward: to the player's right, else down. */
function elbowFor(s: P2, h: P2): P2 {
  const dx = h.x - s.x;
  const dy = h.y - s.y;
  const d = Math.min(Math.max(Math.hypot(dx, dy), UPPER_ARM - FOREARM + 1e-3), REACH);
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const a = (UPPER_ARM * UPPER_ARM - FOREARM * FOREARM + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, UPPER_ARM * UPPER_ARM - a * a));
  // The two perpendiculars are (uy, -ux) and (-uy, ux): take the one pointing right, or down if neither does.
  const sign = Math.abs(uy) > 1e-6 ? Math.sign(uy) : ux >= 0 ? 1 : -1;
  return { x: s.x + ux * a + sign * uy * off, y: s.y + uy * a - sign * ux * off };
}

export function demoPose(demo: CalDemo, t: number): DemoPose {
  const f = ((t % 1) + 1) % 1;
  const path = pathOf(demo);
  const first = path.keys[0]!;
  const last = path.keys[path.keys.length - 1]!;
  let p: Pose2;
  let phase: DemoPose['phase'];
  if (f < SWING_START) {
    phase = 'windup';
    p = mix(REST, first, smooth(f / SWING_START));
  } else if (f < SWING_END) {
    phase = 'swing';
    p = along(path, (f - SWING_START) / (SWING_END - SWING_START));
  } else {
    phase = 'pause';
    p = f < RETURN_START ? last : mix(last, REST, smooth((f - RETURN_START) / (1 - RETURN_START)));
  }
  // Keep the hand within arm reach (the keyframes already are; blends between them stay close).
  const dx = p.hand.x - SHOULDER.x;
  const dy = p.hand.y - SHOULDER.y;
  const dist = Math.hypot(dx, dy);
  const hand = dist > REACH ? { x: SHOULDER.x + (dx / dist) * REACH, y: SHOULDER.y + (dy / dist) * REACH } : p.hand;
    // The toss: the free hand rises through the wind-up and is back at rest by contact.
  const tossEnd = contactT(demo.motion, demo.side);
  const lift = demo.motion === 'toss-serve' && f < tossEnd ? Math.sin(Math.PI * (f / tossEnd)) : 0;
  return {
    shoulder: SHOULDER, elbow: elbowFor(SHOULDER, hand), hand, head: p.head,
    offElbow: { x: -0.17 + 0.02 * lift, y: 0.65 + 0.35 * lift },
    offHand: { x: -0.19 + 0.08 * lift, y: 0.5 + 0.7 * lift },
    phase,
  };
}

/** Top-view aim arrow: 0 = straight ahead, negative = left. */
export function aimAngleDeg(aim: NonNullable<CalDemo['aim']>): number {
  return aim === 'left' ? -30 : aim === 'right' ? 30 : 0;
}
