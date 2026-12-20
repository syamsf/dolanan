import type { SwingSide } from '../shared/protocol.ts';

/**
 * Aim from the swing's direction: where the racket points at contact (the phone's `point`), learned
 * per player in calibration. Game-neutral: a game decides what a lane means on its court.
 */
export type Lane = 'left' | 'middle' | 'right';
export const LANES: readonly Lane[] = ['left', 'middle', 'right'];
/** A player's learned direction for each aim, degrees from the forward anchor. */
export type AimProfile = Record<Lane, number>;

/** Aims closer than this cannot be told apart reliably, so the profile is not used. */
export const MIN_SEPARATION_DEG = 20;
/** A swing farther than this from every learned aim is not one of them: it aims by timing. */
export const MAX_LANE_DEG = 60;
/** Swings needed per aim to learn it. */
const MIN_SAMPLES = 2;

const wrap = (d: number): number => {
  const r = ((d + 180) % 360 + 360) % 360 - 180;
  return r === -180 ? 180 : r;
};
const apart = (a: number, b: number): number => Math.abs(wrap(a - b));

/** The median direction, measured around the samples' circular mean so the ±180° seam does not split them. */
function medianDeg(points: number[]): number {
  const ref = Math.atan2(
    points.reduce((s, p) => s + Math.sin((p * Math.PI) / 180), 0),
    points.reduce((s, p) => s + Math.cos((p * Math.PI) / 180), 0),
  ) * (180 / Math.PI);
  const sorted = [...points].sort((a, b) => wrap(a - ref) - wrap(b - ref));
  const mid = sorted.length >> 1;
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return wrap(ref + (wrap(sorted[mid - 1]! - ref) + wrap(sorted[mid]! - ref)) / 2);
}

/**
 * Learns a profile from calibration swings labelled with the aim they were meant for. Null when an
 * aim has too few swings; `tooClose` names the first pair of aims under MIN_SEPARATION_DEG apart.
 */
export function learnAim(samples: { lane: Lane; point: number }[]): { profile: AimProfile } | { tooClose: [Lane, Lane] } | null {
  const by = (lane: Lane) => samples.filter((s) => s.lane === lane).map((s) => s.point);
  if (LANES.some((l) => by(l).length < MIN_SAMPLES)) return null;
  const profile: AimProfile = { left: medianDeg(by('left')), middle: medianDeg(by('middle')), right: medianDeg(by('right')) };
  for (let i = 0; i < LANES.length; i++) {
    for (let j = i + 1; j < LANES.length; j++) {
      const a = LANES[i]!, b = LANES[j]!;
      if (apart(profile[a], profile[b]) < MIN_SEPARATION_DEG) return { tooClose: [a, b] };
    }
  }
  return { profile };
}

/** The lane nearest to `point` in the player's profile. Forehands only: the profile is learned from them. */
export function aimLane(profile: AimProfile | null, point: number | undefined, side: SwingSide): Lane | undefined {
  if (!profile || point === undefined || side !== 'fore') return undefined;
  let best: Lane = 'middle';
  for (const l of LANES) if (apart(point, profile[l]) < apart(point, profile[best])) best = l;
  return apart(point, profile[best]) <= MAX_LANE_DEG ? best : undefined;
}

/**
 * Each phone's aim per game as this host knows it: loaded from the database through the relay, or
 * learned here by calibration. Unknown reads as none, so a match aims by timing until it is known.
 */
export class AimCache {
  private readonly aims = new Map<string, AimProfile | null>();

  private key(game: string, phoneId: string): string { return `${game}:${phoneId}`; }

  /** Whether this host has its answer for the phone already, from the database or a calibration. */
  known(game: string, phoneId: string): boolean { return this.aims.has(this.key(game, phoneId)); }

  get(game: string, phoneId: string): AimProfile | null { return this.aims.get(this.key(game, phoneId)) ?? null; }

  /**
   * The database's answer. It never replaces one already known, so a late reply cannot undo a
   * calibration. A failed load is not an answer: the phone stays unknown and is asked about again.
   */
  loaded(game: string, phoneId: string, profile: AimProfile | null, failed = false): void {
    if (!failed && !this.known(game, phoneId)) this.aims.set(this.key(game, phoneId), profile);
  }

  /** What a calibration on this host just learned: a profile, or null when it dropped one. */
  learned(game: string, phoneId: string, profile: AimProfile | null): void {
    this.aims.set(this.key(game, phoneId), profile);
  }
}

export type AimLearned = ReturnType<typeof learnAim>;

/** After calibration: the profile to keep, null to drop one whose aims came out too close, or undefined to keep the old one when nothing was learned. */
export function aimToSave(learned: AimLearned): AimProfile | null | undefined {
  if (learned === null) return undefined;
  return 'profile' in learned ? learned.profile : null;
}

/** A signed whole-degree label: −25°, +35°. */
export const deg = (v: number): string => {
  const r = Math.round(v);
  return `${r < 0 ? '\u2212' : '+'}${Math.abs(r)}\u00b0`;
};

/** The calibration summary's aim line; null when no aim step was swung. */
export function aimText(learned: AimLearned, tried: boolean): string | null {
  if (learned === null) return tried ? 'aim: not enough forehands to learn: matches aim by timing' : null;
  if ('tooClose' in learned) return `aim: ${learned.tooClose[0]} and ${learned.tooClose[1]} too close to tell apart: matches aim by timing`;
  const p = learned.profile;
  return `aim: left ${deg(p.left)}  middle ${deg(p.middle)}  right ${deg(p.right)} \u2713`;
}
