import { gaussian, type Rng } from '../../core/rng.ts';
import { v3, type Vec3 } from '../../core/vec.ts';
import { BCOURT, netHeightAt, type BadmintonMode } from './court.ts';
import { EASE, simulateShuttle, type Shuttle } from './shuttle.ts';

export type BShot = 'smash' | 'clear' | 'drive' | 'lift' | 'drop' | 'serveShort' | 'serveLong';

/** Swing tip angle, degrees: at or above `over` reads overhead, below `under` underhand. */
export const TIP = { over: 35, under: -20 } as const;
export const POWER = { smash: 0.6, lift: 0.5, serveLong: 0.6 } as const;
/** Contact heights, m. */
export const HEIGHT = { overhead: 2.2, underhand: 1.0, smashMin: 2.0 } as const;
/** Launch speed caps, m/s. */
export const CAP: Record<BShot, number> = {
  smash: 65 * EASE,
  drive: 35 * EASE,
  clear: 55 * EASE,
  lift: 50 * EASE,
  drop: 18 * EASE,
  serveShort: 12 * EASE,
  serveLong: 40 * EASE,
};
export const BHIT = { window: 0.25, perfect: 0.06, good: 0.15 } as const;

/** Landing depth past the net on the receiver's side, as [power 0, power 1]. */
export const ZONE: Record<BShot, [number, number]> = {
  smash: [3.0, 5.0],
  clear: [5.6, 6.4],
  drive: [3.5, 5.5],
  lift: [5.4, 6.4],
  drop: [0.6, 2.2],
  serveShort: [2.0, 2.6],
  serveLong: [5.0, 5.9],
};

export type BQuality = 'perfect' | 'good' | 'weak';

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * clamp(t, 0, 1);

/** Where the racket meets the shuttle: above the head, in front of the body, or below the hip. */
export type Zone = 'overhead' | 'middle' | 'underhand';
/** Within this many metres of a height line, the phone's tip decides the zone. */
export const NEAR = 0.25;

/** The zone the phone's tip alone says. */
export function tipZone(tip: number): Zone {
  return tip >= TIP.over ? 'overhead' : tip < TIP.under ? 'underhand' : 'middle';
}

/**
 * The zone for a hit. The shuttle's height decides, as it does in the real game: calibration found
 * no phone signal that tells an underhand swing from a waist one. Only within NEAR of a height line
 * does the tip choose, between the two zones on either side of it. With no tip, the lines alone.
 */
export function hitZone(tip: number | undefined, contactY: number): Zone {
  if (tip === undefined) return contactY > HEIGHT.overhead ? 'overhead' : contactY < HEIGHT.underhand ? 'underhand' : 'middle';
  if (contactY >= HEIGHT.overhead + NEAR) return 'overhead';
  if (contactY <= HEIGHT.underhand - NEAR) return 'underhand';
  if (contactY > HEIGHT.overhead - NEAR) return tip >= TIP.over ? 'overhead' : 'middle';
  if (contactY < HEIGHT.underhand + NEAR) return tip < TIP.under ? 'underhand' : 'middle';
  return 'middle';
}

/** The shot for a zone and power; a smash also needs the contact high enough. */
export function shotFor(zone: Zone, power: number, contactY: number): BShot {
  if (zone === 'overhead') return power >= POWER.smash && contactY >= HEIGHT.smashMin ? 'smash' : 'clear';
  if (zone === 'underhand') return power >= POWER.lift ? 'lift' : 'drop';
  return 'drive';
}

/** Shot from the swing tip, power and contact height. */
export function pickShot(tip: number | undefined, power: number, contactY: number): BShot {
  return shotFor(hitZone(tip, contactY), power, contactY);
}

/** The widest shots land so far inside the sideline, m. */
export const EDGE = 0.4;

/** Timing sets the lateral aim as in tennis: early cross-court, late down the line. */
export function dirX(dt: number, hitX: number, team: 0 | 1, halfWidth: number): number {
  const s = Math.abs(hitX) < 0.5 ? (team === 0 ? 1 : -1) : Math.sign(hitX);
  return s * clamp(dt / 0.15, -1, 1) * (halfWidth - EDGE);
}

/** Where `steer` (-1 the hitter's left, 1 their right) sends it, up to `wide` from the middle. */
export const steerX = (steer: number, team: 0 | 1, wide: number): number => (team === 0 ? 1 : -1) * clamp(steer, -1, 1) * wide;

/** `dt`: swing time − ideal contact, s. */
export function qualityOf(dt: number): BQuality {
  const off = Math.abs(dt);
  return off <= BHIT.perfect ? 'perfect' : off <= BHIT.good ? 'good' : 'weak';
}

export interface ShotInput {
  /** swing time − ideal contact, s */
  dt: number;
  power: number;
  tip?: number;
  hitPos: Vec3;
  team: 0 | 1;
  mode: BadmintonMode;
  /** Where the player sends it, -1 their left to 1 their right; absent = the timing says. */
  steer?: number;
  /** Chosen by the caller (AI or serve): skips pickShot. */
  shot?: BShot;
}

export interface ShotResult {
  quality: BQuality;
  shot: BShot;
  target: Vec3;
  launch: Shuttle;
}

export function resolveShot(input: ShotInput, rng: Rng): ShotResult | null {
  if (Math.abs(input.dt) > BHIT.window) return null;
  const quality = qualityOf(input.dt);

  const shot = input.shot ?? pickShot(input.tip, input.power, input.hitPos.y);
  const halfWidth = input.mode === 'singles' ? BCOURT.singlesHalfWidth : BCOURT.doublesHalfWidth;
  let x = input.steer === undefined ? dirX(input.dt, input.hitPos.x, input.team, halfWidth) : steerX(input.steer, input.team, halfWidth - EDGE);
  let stray = 0;
  if (quality === 'weak') {
    x += gaussian(rng) * 0.8;
    stray = gaussian(rng) * 0.6;
  }
  const play = (s: BShot): ShotResult => {
    const [d0, d1] = ZONE[s];
    const depth = Math.max(0.3, lerp(d0, d1, input.power) + stray);
    const target = v3(x, 0, input.team === 0 ? -depth : depth);
    return { quality, shot: s, target, launch: solveShuttle(input.hitPos, target, s) };
  };
  const res = play(shot);
  // Low and close to the net no flat shot gets over, however well timed: play it from underneath. (The AI's planAiShot knows this.)
  if (input.shot === undefined && shot === 'drive' && !clearsNet(res.launch)) return play(shotFor('underhand', input.power, input.hitPos.y));
  return res;
}

// ---------------------------------------------------------------------------
// Launch solver

interface Band {
  /** Elevation range scanned, degrees. */
  from: number;
  to: number;
  /** Required apex height, m (lower bound) or cap (upper bound). */
  minApex?: number;
  maxApex?: number;
  /** Which feasible elevation wins: the flattest flight or the steepest downward one. */
  prefer: 'flattest' | 'steepest';
}

const BANDS: Record<BShot, Band> = {
  smash: { from: -1, to: -60, prefer: 'steepest' },
  drive: { from: -10, to: 30, maxApex: 2.5, prefer: 'flattest' },
  clear: { from: 15, to: 75, minApex: 5.1, prefer: 'flattest' },
  lift: { from: 15, to: 80, minApex: 4.1, prefer: 'flattest' },
  drop: { from: -5, to: 70, prefer: 'flattest' },
  serveShort: { from: -5, to: 70, prefer: 'flattest' },
  serveLong: { from: 10, to: 75, minApex: 3.5, prefer: 'flattest' },
};

const SOLVE = {
  step: 2,
  bisect: 22,
  maxTime: 10,
  netMargin: 0.08,
  landTol: 0.15,
} as const;

interface Flight {
  /** Floor contact on the target side of a clear flight; otherwise null (net or short). */
  land: Vec3 | null;
  /** Ground distance covered; short if the net stopped it. */
  reach: number;
  crossMargin: number;
  apex: number;
}

function launchOf(from: Vec3, ux: number, uz: number, elevDeg: number, speed: number): Shuttle {
  const e = (elevDeg * Math.PI) / 180;
  const h = Math.cos(e) * speed;
  return { pos: { ...from }, vel: v3(h * ux, Math.sin(e) * speed, h * uz) };
}

function fly(s: Shuttle, from: Vec3): Flight {
  let apex = s.pos.y;
  let crossMargin = Infinity;
  let reach = 0;
  let hitNet = false;
  let prev = { ...s.pos };
  simulateShuttle(s, SOLVE.maxTime, (b, _t, ev) => {
    apex = Math.max(apex, b.pos.y);
    if (prev.z !== 0 && Math.sign(b.pos.z) !== Math.sign(prev.z) && b.pos.z !== prev.z) {
      const f = prev.z / (prev.z - b.pos.z);
      const cx = prev.x + (b.pos.x - prev.x) * f;
      const cy = prev.y + (b.pos.y - prev.y) * f;
      crossMargin = Math.min(crossMargin, cy - netHeightAt(cx));
    }
    prev = { ...b.pos };
    if (ev.some((e) => e.type === 'net')) hitNet = true;
  });
  reach = Math.hypot(s.pos.x - from.x, s.pos.z - from.z);
  return { land: hitNet ? null : { ...s.pos }, reach: hitNet ? 0 : reach, crossMargin, apex };
}

const clearsNet = (s: Shuttle): boolean => fly({ pos: { ...s.pos }, vel: { ...s.vel } }, s.pos).land !== null;

/** Bisect launch speed so the shuttle covers `dist` along the ground; at the cap if that is still short. */
function speedFor(from: Vec3, ux: number, uz: number, dist: number, elev: number, cap: number) {
  const at = (v: number) => fly(launchOf(from, ux, uz, elev, v), from);
  let hi = cap;
  let fHi = at(hi);
  if (fHi.reach < dist - SOLVE.landTol) return { speed: hi, flight: fHi };
  let lo = 0.5;
  let best = { speed: hi, flight: fHi };
  for (let i = 0; i < SOLVE.bisect; i++) {
    const mid = (lo + hi) / 2;
    const f = at(mid);
    if (Math.abs(f.reach - dist) < Math.abs(best.flight.reach - dist)) best = { speed: mid, flight: f };
    if (f.reach < dist) lo = mid;
    else {
      hi = mid;
      fHi = f;
    }
  }
  return best;
}

/**
 * Find a launch from `from` that lands on `target` for the given shot: the elevation is
 * scanned across the shot's band (smash downward, drive flat, clear and lift high, drop
 * soft) and the speed bisected for the distance, within the shot's speed cap. If nothing
 * meets the shape and net clearance, the closest landing is returned.
 */
export function solveShuttle(from: Vec3, target: Vec3, shot: BShot): Shuttle {
  const dx = target.x - from.x;
  const dz = target.z - from.z;
  const dist = Math.hypot(dx, dz);
  const ux = dist > 1e-6 ? dx / dist : 0;
  const uz = dist > 1e-6 ? dz / dist : from.z > 0 ? -1 : 1;
  const band = BANDS[shot];
  const crosses = Math.sign(from.z) !== Math.sign(target.z);
  const dir = Math.sign(band.to - band.from);

  type Pick = { elev: number; speed: number };
  // Tier 0 meets the whole shape; tier 1 drops the apex requirement (a target beyond
  // what the speed cap can reach with that arc); then the closest landing wins.
  let found: Pick | null = null;
  let closest: (Pick & { err: number }) | null = null;
  const consider = (elev: number, tier: 0 | 1): boolean => {
    const r = speedFor(from, ux, uz, dist, elev, CAP[shot]);
    const f = r.flight;
    const err = Math.abs(f.reach - dist);
    const netPenalty = crosses && f.crossMargin < SOLVE.netMargin ? 100 : 0;
    if (!closest || err + netPenalty < closest.err) closest = { elev, speed: r.speed, err: err + netPenalty };
    if (err > SOLVE.landTol || f.land === null) return false;
    if (crosses && f.crossMargin < SOLVE.netMargin) return false;
    if (tier === 0) {
      if (band.minApex !== undefined && f.apex < band.minApex) return false;
      if (band.maxApex !== undefined && f.apex > band.maxApex) return false;
    }
    found = { elev, speed: r.speed };
    return true;
  };
  const elevations: number[] = [];
  for (let e = band.from; dir > 0 ? e <= band.to : e >= band.to; e += dir * SOLVE.step) elevations.push(e);
  if (band.prefer === 'steepest') elevations.reverse();
  for (const tier of [0, 1] as const) {
    if (tier === 1 && band.minApex === undefined && band.maxApex === undefined) break;
    if (elevations.some((e) => consider(e, tier))) break;
  }
  const pick = (found ?? closest) as unknown as Pick;
  return launchOf(from, ux, uz, pick.elev, pick.speed);
}
