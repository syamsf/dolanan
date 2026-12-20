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
 * The name a player's aim is kept under, or null when it would not be theirs alone: a default
 * "Player N" name, or a name another player in the lobby also uses.
 */
export function aimName(players: readonly { clientId: string; name: string }[], clientId: string): string | null {
  const me = players.find((p) => p.clientId === clientId);
  if (!me || /^Player \d+$/.test(me.name)) return null;
  return players.some((p) => p.clientId !== clientId && p.name === me.name) ? null : me.name;
}

type KeyValue = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };

/** Profiles per game and player name, in the host browser's storage. Storage errors read as no profile. */
export class AimStore {
  constructor(private readonly storage: KeyValue) {}

  private key(game: string, name: string): string { return `aim:${game}:${name}`; }

  get(game: string, name: string): AimProfile | null {
    try {
      const raw = this.storage.getItem(this.key(game, name));
      if (raw === null) return null;
      const o: unknown = JSON.parse(raw);
      if (typeof o !== 'object' || o === null) return null;
      const r = o as Record<string, unknown>;
      return LANES.every((l) => typeof r[l] === 'number' && Number.isFinite(r[l])) ? { left: r.left as number, middle: r.middle as number, right: r.right as number } : null;
    } catch {
      return null;
    }
  }

  set(game: string, name: string, profile: AimProfile): void {
    try { this.storage.setItem(this.key(game, name), JSON.stringify(profile)); } catch { /* storage full or blocked: aim stays by timing */ }
  }

  clear(game: string, name: string): void {
    try { this.storage.removeItem(this.key(game, name)); } catch { /* nothing to clear */ }
  }
}

export type AimLearned = ReturnType<typeof learnAim>;

/** After calibration: keep a learned profile, drop one whose aims came out too close, keep the old one when nothing was learned. */
export function rememberAim(store: AimStore, game: string, name: string, learned: AimLearned): void {
  if (learned === null) return;
  if ('profile' in learned) store.set(game, name, learned.profile);
  else store.clear(game, name);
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
