import { dist2D, v3, type Vec3 } from '../../core/vec.ts';
import { BCOURT, courtSign, type BadmintonMode } from './court.ts';
import { receiverSlot, serveCourt, serverSlot, type BScore } from './scoring.ts';
import { simulateShuttle, type Shuttle } from './shuttle.ts';

export const BMOVE = { speed: 6.0, reach: 1.2, minHeight: 0.1, maxHeight: 3.0 } as const;

const HOME_DEPTH = 3.5;
const RECEIVER_DEPTH = 2.4;
const SERVER_DEPTH = 2.2;
const SERVER_PARTNER_DEPTH = 4.2;
const LOOKAHEAD = 4;
/**
 * Where a human is asked to meet the shuttle: `time` s or more after the hit, so there is time to
 * see it and swing, and `net` m or more past the net, but not after it has fallen below `height` m.
 */
export const COMFORT = { time: 0.65, net: 1.2, height: 0.5 } as const;

export interface BPlayer {
  slot: number;
  team: 0 | 1;
  pos: Vec3;
  target: Vec3;
}

/** Slots 0,1 = team 0 (z > 0); 2,3 = team 1. Singles uses slots 0 and 2. */
export function createBPlayers(mode: BadmintonMode): BPlayer[] {
  const slots = mode === 'singles' ? [0, 2] : [0, 1, 2, 3];
  return slots.map((slot) => ({
    slot,
    team: slot < 2 ? 0 : 1,
    pos: v3(0, 0, (slot < 2 ? 1 : -1) * HOME_DEPTH),
    target: v3(0, 0, (slot < 2 ? 1 : -1) * HOME_DEPTH),
  }));
}

const zAt = (team: 0 | 1, depth: number): number => (team === 0 ? depth : -depth);
const halfWidthOf = (mode: BadmintonMode): number =>
  mode === 'singles' ? BCOURT.singlesHalfWidth : BCOURT.doublesHalfWidth;
/** Centre x of the half (or singles service court) on the given side of the team's court. */
const halfCentre = (team: 0 | 1, court: 'right' | 'left', mode: BadmintonMode): number =>
  courtSign(team, court) * (halfWidthOf(mode) / 2);

/** Singles: centre. Doubles: centre of the half the player currently stands in (from rightSlot). */
export function homePosition(p: BPlayer, mode: BadmintonMode, score: BScore): Vec3 {
  if (mode === 'singles') return v3(0, 0, zAt(p.team, HOME_DEPTH));
  const court = score.rightSlot[p.team] === p.slot ? 'right' : 'left';
  return v3(halfCentre(p.team, court, mode), 0, zAt(p.team, HOME_DEPTH));
}

/** Where every player stands for the serve, by slot. */
export function servePositions(
  players: BPlayer[],
  score: BScore,
  mode: BadmintonMode,
): Map<number, Vec3> {
  const out = new Map<number, Vec3>();
  const court = serveCourt(score);
  const other = court === 'right' ? 'left' : 'right';
  const server = serverSlot(score, mode);
  const receiver = receiverSlot(score, mode);
  for (const p of players) {
    if (p.slot === server) {
      out.set(p.slot, v3(halfCentre(p.team, court, mode), 0, zAt(p.team, SERVER_DEPTH)));
    } else if (p.slot === receiver) {
      out.set(p.slot, v3(halfCentre(p.team, court, mode), 0, zAt(p.team, RECEIVER_DEPTH)));
    } else {
      const serving = p.team === score.servingTeam;
      const depth = serving ? SERVER_PARTNER_DEPTH : RECEIVER_DEPTH;
      out.set(p.slot, v3(halfCentre(p.team, other, mode), 0, zAt(p.team, depth)));
    }
  }
  return out;
}

export interface BContact {
  /** seconds from now */
  time: number;
  pos: Vec3;
}

/**
 * The earliest point where the shuttle is on p's side, within hitting height, and p
 * can get there at BMOVE.speed (plus reach). Null if there is none.
 */
export function predictContact(shuttle: Shuttle, p: BPlayer): BContact | null {
  const sim: Shuttle = { ...shuttle, pos: { ...shuttle.pos }, vel: { ...shuttle.vel } };
  let found: BContact | null = null;
  simulateShuttle(sim, LOOKAHEAD, (s, t) => {
    const depth = p.team === 0 ? s.pos.z : -s.pos.z;
    if (depth < 0 || s.pos.y < BMOVE.minHeight || s.pos.y > BMOVE.maxHeight) return;
    if (dist2D(s.pos, p.pos) <= BMOVE.speed * t + BMOVE.reach) {
      found = { time: t, pos: { ...s.pos } };
      return true;
    }
  });
  return found;
}

/**
 * The contact a human is asked to hit. predictContact's earliest point is often at the net, 0.2 s
 * after a smash, a drive or a serve: too soon to react to. So the shuttle is let come: the first
 * reachable point on its way down that meets COMFORT, or the last one before it falls too low.
 */
export function humanContact(shuttle: Shuttle, p: BPlayer, soonest: number = COMFORT.time): BContact | null {
  const sim: Shuttle = { ...shuttle, pos: { ...shuttle.pos }, vel: { ...shuttle.vel } };
  let found: BContact | null = null;
  simulateShuttle(sim, LOOKAHEAD, (s, t) => {
    const depth = p.team === 0 ? s.pos.z : -s.pos.z;
    if (depth < 0 || s.pos.y < BMOVE.minHeight || s.pos.y > BMOVE.maxHeight) return;
    if (dist2D(s.pos, p.pos) > BMOVE.speed * t + BMOVE.reach) return;
    if (found && s.pos.y < COMFORT.height) return true;
    found = { time: t, pos: { ...s.pos } };
    return s.vel.y <= 0 && depth >= COMFORT.net && t >= soonest;
  });
  return found;
}

/** Where the shuttle comes down (the floor, or the end of the lookahead). */
function landing(shuttle: Shuttle): Vec3 {
  const sim: Shuttle = { ...shuttle, pos: { ...shuttle.pos }, vel: { ...shuttle.vel } };
  simulateShuttle(sim, LOOKAHEAD, () => {});
  return sim.pos;
}

/**
 * Who plays the shuttle. Singles: the receiving team's player. Doubles: the partner whose
 * half (x sign of their position) holds the predicted contact, ties to the closer one.
 * `forcedSlot` (the diagonal receiver on a serve) overrides.
 */
export function chooseOwner(
  players: BPlayer[],
  shuttle: Shuttle,
  mode: BadmintonMode,
  forcedSlot?: number,
): BPlayer {
  if (forcedSlot !== undefined) {
    const forced = players.find((p) => p.slot === forcedSlot);
    if (forced) return forced;
  }
  const dir = shuttle.vel.z !== 0 ? shuttle.vel.z : -shuttle.pos.z;
  const team: 0 | 1 = dir < 0 ? 1 : 0;
  const side = players.filter((p) => p.team === team);
  if (mode === 'singles' || side.length === 1) return side[0];

  let at: Vec3 | null = null;
  let best = Infinity;
  for (const p of side) {
    const c = predictContact(shuttle, p);
    if (c && c.time < best) {
      best = c.time;
      at = c.pos;
    }
  }
  at ??= landing(shuttle);
  const target = at;
  const inHalf = side.filter((p) => Math.sign(p.pos.x) === Math.sign(target.x));
  const pool = inHalf.length === 1 ? inHalf : side;
  return pool.reduce((a, b) => (dist2D(b.pos, target) < dist2D(a.pos, target) ? b : a));
}
