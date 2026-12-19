import { simulate, type Ball } from './ball.ts';
import { COURT, isInCourt, serverX, teamOfZ, type CourtMode, type ServeSide } from './court.ts';
import { dist2D, v3, type Vec3 } from './vec.ts';

export const MOVE = { speed: 6.5, reach: 1.0, minHeight: 0.3, maxHeight: 2.0 } as const;

const BACK_Z = 11.5;
const FRONT_Z = 4.0;
const PAIR_X = 1.5;
const LOOKAHEAD = 3;
const TIE = 0.05;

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

export function predictContact(ball: Ball, p: Player): Contact | null {
  const mode: CourtMode = p.role === 'single' ? 'singles' : 'doubles';
  let contact: Contact | null = null;
  let outBounce = false;
  simulate(ball, LOOKAHEAD, (b, t, ev) => {
    if (!contact && teamOfZ(b.pos.z) === p.team && b.pos.y >= MOVE.minHeight && b.pos.y <= MOVE.maxHeight) {
      const need = Math.max(0, dist2D(p.pos, b.pos) - MOVE.reach);
      if (need <= MOVE.speed * t) {
        const fore = p.team === 0 ? b.pos.x >= p.pos.x : b.pos.x <= p.pos.x;
        contact = { time: t, pos: { ...b.pos }, expectedSide: fore ? 'fore' : 'back' };
      }
    }
    for (const e of ev) {
      if (e.type === 'net') return true;
      if (teamOfZ(e.pos.z) === p.team) {
        outBounce = !isInCourt(e.pos, p.team, mode);
        return true;
      }
    }
    return false;
  });
  return outBounce ? null : contact;
}

export function chooseOwner(
  teamPlayers: Player[],
  ball: Ball,
): { player: Player; contact: Contact } | null {
  let best: { player: Player; contact: Contact } | null = null;
  for (const player of teamPlayers) {
    const contact = predictContact(ball, player);
    if (!contact) continue;
    if (!best) {
      best = { player, contact };
      continue;
    }
    const dt = contact.time - best.contact.time;
    const nearer = dist2D(player.pos, contact.pos) < dist2D(best.player.pos, best.contact.pos);
    if (dt < -TIE || (Math.abs(dt) <= TIE && nearer)) best = { player, contact };
  }
  return best;
}

export function movePlayers(players: Player[], dt: number): void {
  for (const p of players) {
    const d = dist2D(p.pos, p.target);
    const step = MOVE.speed * dt;
    if (d <= step) {
      p.pos.x = p.target.x;
      p.pos.z = p.target.z;
    } else {
      p.pos.x += ((p.target.x - p.pos.x) / d) * step;
      p.pos.z += ((p.target.z - p.pos.z) / d) * step;
    }
  }
}
