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
const RACKET = 0.3;
const REST: P2 = { x: 0.25, y: 0.35 };

/** Loop fractions where the swing starts and ends, and where the pause starts drifting back to rest. */
const SWING_START = 0.35;
const SWING_END = 0.6;
const RETURN_START = 0.78;

/** A racket-head keyframe at swing progress `u` (0..1). */
interface Key { u: number; x: number; y: number }
interface Path { keys: Key[]; /** swing progress of contact; one of the keys */ contact: number }

// Every key stays within the arm-plus-racket reach (0.62) of the shoulder.
const PATHS: Record<DemoMotion, Path> = {
  overhead: {
    keys: [{ u: 0, x: 0.05, y: 0.85 }, { u: 0.3, x: 0.2, y: 1.15 }, { u: 0.5, x: 0.25, y: 1.32 }, { u: 0.75, x: 0.0, y: 0.7 }, { u: 1, x: -0.25, y: 0.45 }],
    contact: 0.5,
  },
  'toss-serve': {
    keys: [{ u: 0, x: 0.0, y: 0.85 }, { u: 0.3, x: 0.15, y: 1.2 }, { u: 0.5, x: 0.2, y: 1.38 }, { u: 0.75, x: -0.1, y: 0.7 }, { u: 1, x: -0.3, y: 0.42 }],
    contact: 0.5,
  },
  sidearm: {
    keys: [{ u: 0, x: 0.6, y: 0.65 }, { u: 0.5, x: 0.3, y: 0.65 }, { u: 1, x: -0.4, y: 0.72 }],
    contact: 0.5,
  },
  underhand: {
    keys: [{ u: 0, x: 0.4, y: 0.45 }, { u: 0.45, x: 0.3, y: 0.25 }, { u: 1, x: 0.0, y: 1.05 }],
    contact: 0.45,
  },
  chop: {
    keys: [{ u: 0, x: 0.45, y: 1.0 }, { u: 0.5, x: 0.3, y: 0.6 }, { u: 1, x: -0.3, y: 0.42 }],
    contact: 0.5,
  },
  brush: {
    keys: [{ u: 0, x: 0.45, y: 0.35 }, { u: 0.45, x: 0.3, y: 0.55 }, { u: 1, x: -0.2, y: 1.05 }],
    contact: 0.45,
  },
};

/** The backhand sidearm swings across from the body's left. */
const BACKHAND_SIDEARM: Path = {
  keys: [{ u: 0, x: -0.42, y: 0.66 }, { u: 0.5, x: -0.05, y: 0.66 }, { u: 1, x: 0.5, y: 0.78 }],
  contact: 0.5,
};

const pathOf = (demo: Pick<CalDemo, 'motion' | 'side'>): Path =>
  demo.motion === 'sidearm' && demo.side === 'back' ? BACKHAND_SIDEARM : PATHS[demo.motion];

const smooth = (u: number): number => u * u * (3 - 2 * u);
const lerp = (a: P2, b: P2, u: number): P2 => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });

/** The racket head along a path at swing progress u, eased within each segment. */
function along(path: Path, u: number): P2 {
  const k = path.keys;
  if (u <= k[0]!.u) return k[0]!;
  for (let i = 1; i < k.length; i++) {
    const a = k[i - 1]!;
    const b = k[i]!;
    if (u <= b.u) return lerp(a, b, smooth((u - a.u) / (b.u - a.u)));
  }
  return k[k.length - 1]!;
}

/** Loop fraction of contact for a motion (the backhand sidearm contacts at the same fraction). */
export function contactT(motion: DemoMotion): number {
  return SWING_START + (SWING_END - SWING_START) * PATHS[motion].contact;
}

/** Elbow of a two-segment arm from `s` to `h`, bent outward (to the player's right and down). */
function elbowFor(s: P2, h: P2): P2 {
  const dx = h.x - s.x;
  const dy = h.y - s.y;
  const d = Math.max(1e-6, Math.min(Math.hypot(dx, dy), UPPER_ARM + FOREARM - 1e-6));
  const a = (UPPER_ARM * UPPER_ARM - FOREARM * FOREARM + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, UPPER_ARM * UPPER_ARM - a * a));
  const ux = dx / d;
  const uy = dy / d;
  // The perpendicular that points right-and-down of the shoulder→hand line.
  const px = uy;
  const py = -ux;
  const sign = px + -py >= 0 ? 1 : -1;
  return { x: s.x + ux * a + sign * px * off, y: s.y + uy * a + sign * py * off };
}

export function demoPose(demo: CalDemo, t: number): DemoPose {
  const f = ((t % 1) + 1) % 1;
  const path = pathOf(demo);
  const start = path.keys[0]!;
  const end = path.keys[path.keys.length - 1]!;
  let head: P2;
  let phase: DemoPose['phase'];
  if (f < SWING_START) {
    phase = 'windup';
    head = lerp(REST, start, smooth(f / SWING_START));
  } else if (f < SWING_END) {
    phase = 'swing';
    head = along(path, (f - SWING_START) / (SWING_END - SWING_START));
  } else {
    phase = 'pause';
    head = f < RETURN_START ? end : lerp(end, REST, smooth((f - RETURN_START) / (1 - RETURN_START)));
  }
  // The hand sits on the shoulder→head line, one racket length short of the head (within arm reach).
  const dx = head.x - SHOULDER.x;
  const dy = head.y - SHOULDER.y;
  const dist = Math.max(1e-6, Math.hypot(dx, dy));
  const reach = Math.min(UPPER_ARM + FOREARM, Math.max(0.05, dist - RACKET));
  const hand: P2 = { x: SHOULDER.x + (dx / dist) * reach, y: SHOULDER.y + (dy / dist) * reach };
  return { shoulder: SHOULDER, elbow: elbowFor(SHOULDER, hand), hand, head, phase };
}

/** Top-view aim arrow: 0 = straight ahead, negative = left. */
export function aimAngleDeg(aim: NonNullable<CalDemo['aim']>): number {
  return aim === 'left' ? -30 : aim === 'right' ? 30 : 0;
}
