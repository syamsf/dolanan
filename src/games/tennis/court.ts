import type { Vec3 } from '../../core/vec.ts';

export const COURT = {
  halfLength: 11.885,
  singlesHalfWidth: 4.115,
  doublesHalfWidth: 5.485,
  serviceLine: 6.4,
  netCenter: 0.914,
  netPost: 1.07,
  ballRadius: 0.033,
} as const;

export type CourtMode = 'singles' | 'doubles';
export type ServeSide = 'deuce' | 'ad';

/** Net height at lateral position x: linear from centre to post. */
export function netHeightAt(x: number): number {
  const k = Math.min(Math.abs(x) / COURT.doublesHalfWidth, 1);
  return COURT.netCenter + (COURT.netPost - COURT.netCenter) * k;
}

/** z > 0 belongs to team 0. */
export function teamOfZ(z: number): 0 | 1 {
  return z > 0 ? 0 : 1;
}

/** Whether p lies in the receiving team's half (lines count as in). */
export function isInCourt(p: Vec3, receivingTeam: 0 | 1, mode: CourtMode): boolean {
  const hw = mode === 'singles' ? COURT.singlesHalfWidth : COURT.doublesHalfWidth;
  if (Math.abs(p.x) > hw) return false;
  const depth = receivingTeam === 0 ? p.z : -p.z;
  return depth >= 0 && depth <= COURT.halfLength;
}

/** Server stands at x = +-1.0; deuce is the server's right. */
export function serverX(team: 0 | 1, side: ServeSide): number {
  const deuceSign = team === 0 ? 1 : -1;
  return side === 'deuce' ? deuceSign : -deuceSign;
}

/** Diagonal service box, always singles width. */
export function isInServiceBox(p: Vec3, receivingTeam: 0 | 1, side: ServeSide): boolean {
  const serverTeam: 0 | 1 = receivingTeam === 0 ? 1 : 0;
  const boxSign = -Math.sign(serverX(serverTeam, side));
  if (p.x * boxSign < 0 || Math.abs(p.x) > COURT.singlesHalfWidth) return false;
  const depth = receivingTeam === 0 ? p.z : -p.z;
  return depth >= 0 && depth <= COURT.serviceLine;
}
