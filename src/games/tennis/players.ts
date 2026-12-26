import { simulate, type Ball } from './ball.ts';
import { COURT, isInCourt, serverX, teamOfZ, type CourtMode, type ServeSide } from './court.ts';
import { dist2D, v3, type Vec3 } from '../../core/vec.ts';

export const MOVE = { speed: 6.5, reach: 1.0, minHeight: 0.3, maxHeight: 2.0 } as const;

const BACK_Z = 11.5;
const FRONT_Z = 4.0;
const PAIR_X = 1.5;
const LOOKAHEAD = 3;
const TIE = 0.05;
/** Front players volley no closer to the net than this (|z|, m): flush-net volleys become unreturnable rockets. */
export const FRONT_MIN_NET = 1.5;

/** Nobody runs further than this, m, to meet a serve at the top of its bounce rather than as it passes them. */
export const SERVE_RUN = 6;

export interface Player {
  slot: number;
  team: 0 | 1;
  pos: Vec3;
  target: Vec3;
  role: 'back' | 'front' | 'single';
}

export interface Contact {
  /** seconds from now */
  time: number;
  pos: Vec3;
  expectedSide: 'fore' | 'back';
}

/** Slots 0,1 = team 0; 2,3 = team 1. Slots 0 and 2 are 'back', 1 and 3 are 'front'. */
export function createPlayers(mode: CourtMode): Player[] {
  const make = (slot: number, role: Player['role']): Player => {
    const p: Player = { slot, team: slot < 2 ? 0 : 1, pos: v3(0, 0, 0), target: v3(0, 0, 0), role };
    p.pos = homePosition(p);
    p.target = { ...p.pos };
    return p;
  };
  return mode === 'singles'
    ? [make(0, 'single'), make(2, 'single')]
    : [make(0, 'back'), make(1, 'front'), make(2, 'back'), make(3, 'front')];
}

export function homePosition(p: Player): Vec3 {
  const zSign = p.team === 0 ? 1 : -1;
  if (p.role === 'single') return v3(0, 0, zSign * BACK_Z);
  const deuce = serverX(p.team, 'deuce');
  const x = (p.role === 'back' ? deuce : -deuce) * PAIR_X;
  return v3(x, 0, zSign * (p.role === 'back' ? BACK_Z : FRONT_Z));
}

/** Just behind the baseline at the serving x. */
export function servePosition(p: Player, side: ServeSide): Vec3 {
  return v3(serverX(p.team, side), 0, (p.team === 0 ? 1 : -1) * (COURT.halfLength + 0.5));
}

/** Contacts at least `minTime` s away, by a player who sets off after `delay` s, runs at `speed` m/s and goes at most `maxRun` m. */
export interface Limits { minTime?: number; maxRun?: number; delay?: number; speed?: number }

/**
 * Predict where `p` can hit the ball. Meant to be called right after a hit, before
 * the ball has bounced on the player's side: the first bounce there is treated as
 * the ball's landing spot (out -> null) and the second bounce ends the search.
 * 'front' players take the earliest reachable contact (volleys allowed); 'back' and
 * 'single' players prefer a contact after the bounce: the first reachable one at or past the
 * bounce's apex, else the earliest reachable one. `noVolley` (serve returns) allows only contacts
 * after the bounce, and those not at the net meet a serve whose apex is a long run away where it passes nearest.
 * `limits` narrows them further.
 */
export function predictContact(ball: Ball, p: Player, noVolley = false, { minTime = 0, maxRun = Infinity, delay = 0, speed = MOVE.speed }: Limits = {}): Contact | null {
  const mode: CourtMode = p.role === 'single' ? 'singles' : 'doubles';
  /** At the net this would be right after the bounce, with hardly any time to swing. */
  const passing = noVolley && p.role !== 'front';
  let pre: Contact | null = null;
  let post: Contact | null = null;
  /** First reachable post-bounce point at or past the bounce's apex: height barely changes with timing error there. */
  let postTop: Contact | null = null;
  let bounces = 0;
  let outBounce = false;
  simulate(ball, LOOKAHEAD, (b, t, ev) => {
    const slot = bounces === 0 ? 'pre' : 'post';
    if (
      t >= minTime &&
      dist2D(p.pos, b.pos) <= maxRun &&
      (slot === 'pre' ? !pre && !noVolley : !post || (!postTop && (b.vel.y <= 0 || (passing && dist2D(p.pos, b.pos) < dist2D(p.pos, post.pos))))) &&
      teamOfZ(b.pos.z) === p.team &&
      (p.role !== 'front' || Math.abs(b.pos.z) >= FRONT_MIN_NET) &&
      b.pos.y >= MOVE.minHeight &&
      b.pos.y <= MOVE.maxHeight &&
      Math.max(0, dist2D(p.pos, b.pos) - MOVE.reach) <= speed * Math.max(0, t - delay)
    ) {
      const fore = p.team === 0 ? b.pos.x >= p.pos.x : b.pos.x <= p.pos.x;
      const c: Contact = { time: t, pos: { ...b.pos }, expectedSide: fore ? 'fore' : 'back' };
      if (slot === 'pre') pre = c;
      else if (!post || b.vel.y > 0) post = c;
      if (slot === 'post' && b.vel.y <= 0) postTop = c;
    }
    for (const e of ev) {
      if (e.type === 'net') return true;
      if (teamOfZ(e.pos.z) !== p.team) continue;
      bounces++;
      if (bounces === 1 && !isInCourt(e.pos, p.team, mode)) {
        outBounce = true;
        return true;
      }
      if (bounces >= 2) return true;
    }
    return false;
  });
  if (outBounce) return null;
  const first = pre as Contact | null;
  const top = postTop as Contact | null;
  const second = top && !(passing && dist2D(p.pos, top.pos) > SERVE_RUN) ? top : (post as Contact | null);
  if (p.role === 'front') return first && second ? (first.time <= second.time ? first : second) : (first ?? second);
  return second ?? first;
}

/**
 * The teammate with the earliest reachable contact (ties within TIE go to the nearer one). A serve (`noVolley`)
 * is for the player at the back: the one at the net takes it only when the other can't get there.
 */
export function chooseOwner(
  teamPlayers: Player[],
  ball: Ball,
  noVolley = false,
  limits: Limits = {},
): { player: Player; contact: Contact } | null {
  let best: { player: Player; contact: Contact } | null = null;
  for (const player of teamPlayers) {
    const contact = predictContact(ball, player, noVolley, limits);
    if (!contact) continue;
    if (!best || (noVolley && best.player.role === 'front')) {
      best = { player, contact };
      continue;
    }
    if (noVolley && player.role === 'front') continue;
    const dt = contact.time - best.contact.time;
    const nearer = dist2D(player.pos, contact.pos) < dist2D(best.player.pos, best.contact.pos);
    if (dt < -TIE || (Math.abs(dt) <= TIE && nearer)) best = { player, contact };
  }
  return best;
}

/** Move each player toward its target at `speedOf(p)` m/s (default MOVE.speed). */
export function movePlayers(players: Player[], dt: number, speedOf: (p: Player) => number = () => MOVE.speed): void {
  for (const p of players) {
    const d = dist2D(p.pos, p.target);
    const step = speedOf(p) * dt;
    if (d <= step) {
      p.pos.x = p.target.x;
      p.pos.z = p.target.z;
    } else {
      p.pos.x += ((p.target.x - p.pos.x) / d) * step;
      p.pos.z += ((p.target.z - p.pos.z) / d) * step;
    }
  }
}
