import type { Lane } from '../../core/aim.ts';
import type { ShotType, SwingSide } from '../../shared/protocol.ts';
import { simulate, type Ball } from './ball.ts';
import { COURT, netHeightAt, serverX, type CourtMode, type ServeSide } from './court.ts';
import { gaussian, type Rng } from '../../core/rng.ts';
import { v3, type Vec3 } from '../../core/vec.ts';

export const HIT = { window: 0.25, perfect: 0.06, good: 0.15 } as const;
export const SERVE = { window: 0.3, perfect: 0.08, good: 0.18, noise: 0.8 } as const;

/**
 * Serve flight by timing quality: a flatter path and a higher speed cap reward a well-timed toss. Even the best one leaves the
 * receiver 0.65 s: people need about 0.75 s, and at 50 m/s they had 0.5 s.
 */
export const SERVE_TIERS = {
  perfect: { clearance: 0.2, cap: 40 },
  good: { clearance: 0.3, cap: 38 },
  weak: { clearance: 0.6, cap: 28 },
} as const;
/** Launch speed caps, m/s. */
export const SPEED_CAP = { rally: 38, serve: 40 } as const;

/** Racket-face aim, read only by calibration's aim steps: this many degrees counts as full left or right. */
export const AIM = { fullDeg: 50 } as const;

export type Quality = 'perfect' | 'good' | 'weak';
export type Timing = 'early' | 'ontime' | 'late';

export interface HitInput {
  /** swing time − ideal contact, s */
  dt: number;
  power: number;
  side: SwingSide;
  expectedSide: 'fore' | 'back';
  shot: ShotType;
  hitPos: Vec3;
  team: 0 | 1;
  mode: CourtMode;
  /** The player's learned aim (core/aim.ts): picks the direction instead of timing. */
  lane?: Lane;
  /** Hit a weak lob down hard, whatever `shot` says: towards this sideline (-1 or 1) unless a lane is given. */
  smash?: -1 | 1;
}

export interface HitResult {
  quality: Quality;
  timing: Timing;
  target: Vec3;
  launch: Ball;
}

/** Flight shape: clear the net by `clearance` metres, or peak at `apex` metres. */
type Shape = { clearance: number; spin: number } | { apex: number; spin: number };

const SHAPES: Record<ShotType, Shape> = {
  flat: { clearance: 0.6, spin: 0 },
  topspin: { clearance: 1.0, spin: 1 },
  slice: { clearance: 0.35, spin: -0.8 },
  lob: { apex: 7.0, spin: 0.3 },
};

/** Depth past the net, as [power 0, power 1]. */
const DEPTH: Record<ShotType, [number, number]> = {
  flat: [6.0, 10.5],
  topspin: [7.5, 11.0],
  slice: [5.0, 9.0],
  lob: [9.0, 11.2],
};

/** A smash skims the net, and a weak lob is a short one that hangs. */
export const SMASH = { shape: { clearance: 0.12, spin: 0.3 }, depth: [8, 10], cap: 44 } as const;
const WEAK_LOB: Shape = { apex: 5.0, spin: 0 };

/** Where each lane sends the ball across the court: the hitter's left, middle or right. */
const LANE_X: Record<Lane, number> = { left: -1, middle: 0, right: 1 };
/** How far toward the sideline a lane aims, as a share of the timing aim's widest. */
const LANE_REACH = 0.75;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * clamp(t, 0, 1);

function timingOf(dt: number, band: number): Timing {
  return dt < -band ? 'early' : dt > band ? 'late' : 'ontime';
}

export function resolveHit(h: HitInput, rng: Rng): HitResult | null {
  const ad = Math.abs(h.dt);
  if (ad > HIT.window) return null;

  let quality: Quality = ad <= HIT.perfect ? 'perfect' : ad <= HIT.good ? 'good' : 'weak';
  let power = h.power;
  if (h.side !== 'auto' && h.side !== h.expectedSide) {
    quality = 'weak';
    power *= 0.5;
  }

  const halfWidth = h.mode === 'singles' ? COURT.singlesHalfWidth : COURT.doublesHalfWidth;
  // Near the centre line, use the hitter's swing side in world x: team 0 faces −z
  // so its forehand is +x; team 1 faces +z so its forehand is −x.
  // A learned aim lane picks the hitter's own left, middle or right (team 0's right is +x). Without
  // one, timing aims: early goes cross-court, late down the line. (The racket-face angle did not
  // follow the intended direction in calibration; the swing direction does, per player.)
  const foreSign = h.team === 0 ? 1 : -1;
  const s = Math.abs(h.hitPos.x) < 0.5 ? (h.expectedSide === 'fore' ? foreSign : -foreSign) : Math.sign(h.hitPos.x);
  let x = h.lane
    ? foreSign * LANE_X[h.lane] * LANE_REACH * (halfWidth - 0.6)
    : h.smash ? h.smash * LANE_REACH * (halfWidth - 0.6)
    : s * clamp(h.dt / 0.15, -1, 1) * (halfWidth - 0.6);

  const [d0, d1] = h.smash ? SMASH.depth : DEPTH[h.shot];
  let depth = lerp(d0, d1, power);
  if (power > 0.9 && quality !== 'perfect') depth += 1.5;

  if (quality === 'weak') {
    x += gaussian(rng) * 1.2;
    depth += gaussian(rng) * 1.0;
  }

  const target = v3(x, 0, h.team === 0 ? -depth : depth);
  return {
    quality,
    timing: timingOf(h.dt, HIT.perfect),
    target,
    launch: h.smash ? solveShape(h.hitPos, target, SMASH.shape, SMASH.cap) : solveShape(h.hitPos, target, SHAPES[h.shot], SPEED_CAP.rally),
  };
}

export function resolveServe(
  dtFromApex: number,
  power: number,
  from: Vec3,
  team: 0 | 1,
  side: ServeSide,
  rng: Rng,
): HitResult | null {
  const ad = Math.abs(dtFromApex);
  if (ad > SERVE.window) return null;
  const quality: Quality = ad <= SERVE.perfect ? 'perfect' : ad <= SERVE.good ? 'good' : 'weak';

  const sign = -Math.sign(serverX(team, side));
  let x = (sign * COURT.singlesHalfWidth) / 2;
  const depth = lerp(COURT.serviceLine * 0.5, COURT.serviceLine - 0.4, power);
  let z = team === 0 ? -depth : depth;
  if (quality === 'weak') {
    x += gaussian(rng) * SERVE.noise;
    z += gaussian(rng) * SERVE.noise;
  }

  const tier = SERVE_TIERS[quality];
  const target = v3(x, 0, z);
  return {
    quality,
    timing: timingOf(dtFromApex, SERVE.perfect),
    target,
    launch: solveShape(from, target, { clearance: tier.clearance, spin: 0 }, tier.cap),
  };
}

/** Find a launch whose first bounce lands on `target` with the shot's flight shape. */
export function solveLaunch(from: Vec3, target: Vec3, shot: ShotType): Ball {
  return solveShape(from, target, SHAPES[shot], SPEED_CAP.rally);
}

/** The launch of an off-balance player's short lob. */
export const solveWeakLob = (from: Vec3, target: Vec3): Ball => solveShape(from, target, WEAK_LOB, SPEED_CAP.rally);

// ---------------------------------------------------------------------------
// Solver

const SOLVE = {
  maxOuter: 30,
  maxInner: 24,
  landTol: 0.2,
  innerTol: 0.05,
  shapeTol: 0.03,
  minSpeed: 1,
  maxTime: 6,
  /** Non-lob shapes never peak higher than this; it wins over net clearance. */
  maxApex: 8,
  /** Clearance shrinks linearly within this distance of the net ... */
  nearNetRamp: 3,
  /** ... down to this fraction of the shape's clearance. */
  minClearanceScale: 0.15,
} as const;

interface Flight {
  ball: Ball;
  /** Horizontal distance from `from` to the first bounce; shorter if the net stops it. */
  reach: number;
  net: boolean;
  /** Height above the required net-crossing height, or null if it never crossed. */
  crossMargin: number | null;
  apex: number;
  /** Set by solveSpeed: the net ruled out every speed that would land on target. */
  netBlocked: boolean;
}

function makeBall(from: Vec3, ux: number, uz: number, elev: number, speed: number, spin: number): Ball {
  const h = Math.cos(elev) * speed;
  return { pos: { ...from }, vel: v3(h * ux, Math.sin(elev) * speed, h * uz), spin };
}

function fly(ball: Ball, from: Vec3, clearance: number): Flight {
  let reach = Infinity;
  let net = false;
  let crossMargin: number | null = null;
  let apex = ball.pos.y;
  let prev = { ...ball.pos };
  simulate(ball, SOLVE.maxTime, (b, _t, ev) => {
    apex = Math.max(apex, b.pos.y);
    if (crossMargin === null && prev.z !== 0 && Math.sign(b.pos.z) !== Math.sign(prev.z)) {
      const f = prev.z / (prev.z - b.pos.z);
      const cx = prev.x + (b.pos.x - prev.x) * f;
      const cy = prev.y + (b.pos.y - prev.y) * f;
      crossMargin = cy - (netHeightAt(cx) + clearance);
    }
    prev = { ...b.pos };
    const e = ev[0];
    if (!e) return false;
    net = e.type === 'net';
    reach = Math.hypot(e.pos.x - from.x, e.pos.z - from.z);
    return true;
  });
  return { ball, reach, net, crossMargin, apex, netBlocked: false };
}

/** Bisect speed at a fixed elevation so the first bounce is `dist` away. */
function solveSpeed(
  from: Vec3,
  ux: number,
  uz: number,
  dist: number,
  elev: number,
  spin: number,
  clearance: number,
  maxSpeed: number,
): Flight {
  const at = (speed: number) => fly(makeBall(from, ux, uz, elev, speed, spin), from, clearance);
  let lo: number = SOLVE.minSpeed;
  let hi = maxSpeed;
  let best = at(hi);
  if (!best.net && best.reach < dist) return best; // cannot reach even at max speed
  let sawNet = best.net;
  for (let i = 0; i < SOLVE.maxInner; i++) {
    const mid = (lo + hi) / 2;
    const f = at(mid);
    sawNet ||= f.net;
    if (Math.abs(f.reach - dist) < Math.abs(best.reach - dist)) best = f;
    if (!f.net && Math.abs(f.reach - dist) < SOLVE.innerTol) return f;
    if (f.net || f.reach < dist) lo = mid;
    else hi = mid;
  }
  // Slow enough to land on target means too slow to clear the net at this elevation.
  best.netBlocked = sawNet && Math.abs(best.reach - dist) > SOLVE.landTol;
  return best;
}

function solveShape(from: Vec3, target: Vec3, shape: Shape, maxSpeed: number): Ball {
  const dx = target.x - from.x;
  const dz = target.z - from.z;
  const dist = Math.hypot(dx, dz);
  const ux = dist > 1e-6 ? dx / dist : 0;
  const uz = dist > 1e-6 ? dz / dist : from.z > 0 ? -1 : 1;
  // Volleys near the net only need a fraction of the shape's clearance.
  const nearNetScale = clamp(Math.abs(from.z) / SOLVE.nearNetRamp, SOLVE.minClearanceScale, 1);
  const clearance = 'clearance' in shape ? shape.clearance * nearNetScale : COURT.ballRadius;
  const speedFor = (elev: number) => solveSpeed(from, ux, uz, dist, elev, shape.spin, clearance, maxSpeed);

  // A shot that never crosses the net has no clearance to meet: just hit the target.
  const crossesNet = Math.sign(from.z) !== Math.sign(target.z);
  if ('clearance' in shape && !crossesNet) return speedFor(0).ball;

  // Signed shape error: positive means the elevation is too high.
  const shapeErr = (f: Flight): number => {
    if (f.net || f.netBlocked || f.reach < dist - SOLVE.landTol) return -Infinity; // too low / cannot reach
    if ('apex' in shape) return f.apex - shape.apex;
    if (f.apex > SOLVE.maxApex) return f.apex - SOLVE.maxApex; // too high, whatever the clearance
    return f.crossMargin ?? -Infinity;
  };
  // Lower is better. Priority: within the apex cap, then landing on target without
  // touching the net, then matching the shape.
  const score = (f: Flight): number => {
    const land = Math.abs(f.reach - dist);
    const err = Math.abs(shapeErr(f));
    const overCap = !('apex' in shape) && f.apex > SOLVE.maxApex ? 10_000 + f.apex : 0;
    return overCap + (f.net || land > SOLVE.landTol ? 1000 + land : 0) + (Number.isFinite(err) ? err : 100);
  };

  let lo = 'apex' in shape ? 0.2 : -0.7;
  // Up to ~86° so hitters right at the net can still rise over it.
  let hi = 'apex' in shape ? 1.4 : 1.5;
  let best: Flight | null = null;
  for (let i = 0; i < SOLVE.maxOuter; i++) {
    const f = speedFor((lo + hi) / 2);
    if (!best || score(f) < score(best)) best = f;
    const err = shapeErr(f);
    if (Math.abs(err) < SOLVE.shapeTol && score(f) < 1000) break;
    if (err < 0) lo = (lo + hi) / 2;
    else hi = (lo + hi) / 2;
  }
  return (best as Flight).ball;
}
