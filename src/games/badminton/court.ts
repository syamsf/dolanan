import type { Vec3 } from '../../core/vec.ts';

/** Metres. x across, y up, z along the court; the net is at z = 0. Team 0 owns z > 0. */
export const BCOURT = {
  halfLength: 6.7,
  doublesHalfWidth: 3.05,
  singlesHalfWidth: 2.59,
  shortService: 1.98,
  doublesLongService: 5.94,
  netCenter: 1.524,
  netPost: 1.55,
} as const;

export type BadmintonMode = 'singles' | 'doubles';
export type ServeCourt = 'right' | 'left';

/** Net top height: linear from the centre to the posts at the doubles width. */
export function netHeightAt(x: number): number {
  const f = Math.min(Math.abs(x) / BCOURT.doublesHalfWidth, 1);
  return BCOURT.netCenter + (BCOURT.netPost - BCOURT.netCenter) * f;
}

const halfWidth = (mode: BadmintonMode): number =>
  mode === 'singles' ? BCOURT.singlesHalfWidth : BCOURT.doublesHalfWidth;

/** Distance from the net into the given team's half (negative on the other side). */
const depthOf = (p: Vec3, team: 0 | 1): number => (team === 0 ? p.z : -p.z);

/** Inside the receiving team's half of the court for the mode. */
export function isInCourt(p: Vec3, receivingTeam: 0 | 1, mode: BadmintonMode): boolean {
  const depth = depthOf(p, receivingTeam);
  return depth >= 0 && depth <= BCOURT.halfLength && Math.abs(p.x) <= halfWidth(mode);
}

/** World-x sign of a team's right or left court. Team 0's right is +x, team 1's right is -x. */
export function courtSign(team: 0 | 1, court: ServeCourt): 1 | -1 {
  const rightSign = team === 0 ? 1 : -1;
  return court === 'right' ? rightSign : (-rightSign as 1 | -1);
}

/**
 * Diagonal service court. `court` is the receiver's court, which is diagonal to the
 * server's and so carries the same name. The centre line counts as in.
 */
export function isInServiceCourt(
  p: Vec3,
  receivingTeam: 0 | 1,
  court: ServeCourt,
  mode: BadmintonMode,
): boolean {
  if (p.x * courtSign(receivingTeam, court) < 0) return false;
  if (Math.abs(p.x) > halfWidth(mode)) return false;
  const longLine = mode === 'singles' ? BCOURT.halfLength : BCOURT.doublesLongService;
  const depth = depthOf(p, receivingTeam);
  return depth >= BCOURT.shortService && depth <= longLine;
}
