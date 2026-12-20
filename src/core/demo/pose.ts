import type { CalDemo, DemoMotion } from '../calibration.ts';

/**
 * Swing demo poses for the calibration panel, in figure space: figure height 1, origin between the
 * feet, x to the player's right as seen from behind, y up (hip 0.5, shoulder 0.8, top of head 1.0).
 * The racket is in the right hand. A loop is: wind-up from rest to the swing's start, the swing
 * through its keyframes, then a pause that holds the follow-through and drifts back to rest.
 */

export interface P2 { x: number; y: number }
export interface DemoPose { shoulder: P2; elbow: P2; hand: P2; /** the racket head */ head: P2; phase: 'windup' | 'swing' | 'pause' }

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
/** A keyframe at swing progress `u` (0..1): where the hand and the racket head are. */
interface Key extends Pose2 { u: number }
interface Path { keys: Key[]; /** swing progress of contact; one of the keys */ contact: number }

const k = (u: number, hx: number, hy: number, rx: number, ry: number): Key => ({ u, hand: { x: hx, y: hy }, head: { x: rx, y: ry } });

// Seen from behind. Every hand stays within arm reach (0.32) of the shoulder at (0.12, 0.8), and
// the hand-to-head distance (the racket, foreshortened) stays above 0.2.
const PATHS: Record<DemoMotion, Path> = {
  // Back-scratch (racket down the back), reach up to contact high above, then down across the body.
  overhead: { keys: [k(0, 0.06, 0.92, 0.06, 0.62), k(0.3, 0.2, 1.02, 0.26, 1.28), k(0.5, 0.18, 1.1, 0.22, 1.38), k(0.75, 0.06, 0.78, -0.12, 0.55), k(1, -0.04, 0.56, -0.25, 0.4)], contact: 0.5 },
  'toss-serve': { keys: [k(0, 0.06, 0.92, 0.04, 0.6), k(0.3, 0.18, 1.04, 0.22, 1.3), k(0.5, 0.16, 1.11, 0.2, 1.4), k(0.75, 0.04, 0.78, -0.14, 0.55), k(1, -0.05, 0.56, -0.28, 0.42)], contact: 0.5 },
  // Racket back and up on the right, contact at waist height, follow-through over the left shoulder.
  sidearm: { keys: [k(0, 0.32, 0.84, 0.55, 0.97), k(0.5, 0.38, 0.68, 0.62, 0.64), k(0.75, 0.16, 0.6, -0.08, 0.68), k(1, -0.05, 0.74, -0.3, 0.95)], contact: 0.5 },
  // Low and back, contact below the hip, finish high in front.
  underhand: { keys: [k(0, 0.28, 0.56, 0.45, 0.33), k(0.45, 0.24, 0.52, 0.36, 0.22), k(1, 0.1, 1.0, 0.02, 1.26)], contact: 0.45 },
  // High to low across the body.
  chop: { keys: [k(0, 0.3, 0.92, 0.5, 1.08), k(0.5, 0.34, 0.66, 0.57, 0.58), k(1, 0.0, 0.56, -0.28, 0.42)], contact: 0.5 },
  // Low to high across the body.
  brush: { keys: [k(0, 0.3, 0.56, 0.5, 0.35), k(0.45, 0.35, 0.64, 0.59, 0.56), k(1, -0.02, 0.95, -0.2, 1.17)], contact: 0.45 },
};

/** The backhand sidearm swings across from the body's left to a high finish on the right. */
const BACKHAND_SIDEARM: Path = {
  keys: [k(0, -0.02, 0.72, -0.38, 0.78), k(0.5, 0.1, 0.65, -0.12, 0.66), k(0.75, 0.3, 0.7, 0.3, 0.95), k(1, 0.36, 0.86, 0.55, 1.06)],
  contact: 0.5,
};

const pathOf = (demo: Pick<CalDemo, 'motion' | 'side'>): Path =>
  demo.motion === 'sidearm' && demo.side === 'back' ? BACKHAND_SIDEARM : PATHS[demo.motion];

const smooth = (u: number): number => u * u * (3 - 2 * u);
const lerp = (a: P2, b: P2, u: number): P2 => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });
/** Blends two poses: the hand moves straight, the racket turns about it (the short way round) and changes length. */
function mix(a: Pose2, b: Pose2, u: number): Pose2 {
  const hand = lerp(a.hand, b.hand, u);
  const angA = Math.atan2(a.head.y - a.hand.y, a.head.x - a.hand.x);
  const angB = Math.atan2(b.head.y - b.hand.y, b.head.x - b.hand.x);
  let turn = angB - angA;
  if (turn > Math.PI) turn -= 2 * Math.PI;
  if (turn < -Math.PI) turn += 2 * Math.PI;
  const ang = angA + turn * u;
  const lenA = Math.hypot(a.head.x - a.hand.x, a.head.y - a.hand.y);
  const lenB = Math.hypot(b.head.x - b.hand.x, b.head.y - b.hand.y);
  const len = lenA + (lenB - lenA) * u;
  return { hand, head: { x: hand.x + Math.cos(ang) * len, y: hand.y + Math.sin(ang) * len } };
}

/** Hand and racket head along a path at swing progress u, eased within each segment. */
function along(path: Path, u: number): Pose2 {
  const keys = path.keys;
  if (u <= keys[0]!.u) return keys[0]!;
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1]!;
    const b = keys[i]!;
    if (u <= b.u) return mix(a, b, smooth((u - a.u) / (b.u - a.u)));
  }
  return keys[keys.length - 1]!;
}

/** Loop fraction of contact for a motion (the backhand sidearm contacts at the same fraction). */
export function contactT(motion: DemoMotion): number {
  return SWING_START + (SWING_END - SWING_START) * PATHS[motion].contact;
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
  return { shoulder: SHOULDER, elbow: elbowFor(SHOULDER, hand), hand, head: p.head, phase };
}

/** Top-view aim arrow: 0 = straight ahead, negative = left. */
export function aimAngleDeg(aim: NonNullable<CalDemo['aim']>): number {
  return aim === 'left' ? -30 : aim === 'right' ? 30 : 0;
}
