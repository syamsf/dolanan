import type { BadmintonMode, ServeCourt } from './court.ts';

export type BTarget = 5 | 11 | 15 | 21;

export interface BScore {
  target: BTarget;
  cap: number;
  points: [number, number];
  servingTeam: 0 | 1;
  /** doubles: which slot of each team stands in its right court; singles: the team's only slot */
  rightSlot: [number, number];
  winner: 0 | 1 | null;
}

const CAPS = { 5: 7, 11: 15, 15: 21, 21: 30 } as const;

/** Team 0 serves first from the right court. Slots 0,1 are team 0; 2,3 are team 1. */
export function createBScore(target: BTarget, _mode: BadmintonMode): BScore {
  return {
    target,
    cap: CAPS[target],
    points: [0, 0],
    servingTeam: 0,
    rightSlot: [0, 2],
    winner: null,
  };
}

/** Pure: returns a new score. The serving side swaps courts (doubles); a receiving-side win just takes the serve. */
export function rallyWon(s: BScore, team: 0 | 1): BScore {
  const points: [number, number] = [s.points[0], s.points[1]];
  points[team] += 1;
  const rightSlot: [number, number] = [s.rightSlot[0], s.rightSlot[1]];
  if (team === s.servingTeam) rightSlot[team] = partnerOf(team, rightSlot[team]);
  const lead = points[team] - points[1 - team];
  const won = (points[team] >= s.target && lead >= 2) || points[team] === s.cap;
  return { ...s, points, servingTeam: team, rightSlot, winner: won ? team : null };
}

/** The other slot of the team (team 0: 0+1, team 1: 2+3). Singles never calls this with a partner. */
function partnerOf(team: 0 | 1, slot: number): number {
  return team === 0 ? 1 - slot : 5 - slot;
}

/** Even serving-team points serve from the right court, odd from the left. */
export function serveCourt(s: BScore): ServeCourt {
  return s.points[s.servingTeam] % 2 === 0 ? 'right' : 'left';
}

function slotInCourt(s: BScore, team: 0 | 1, court: ServeCourt): number {
  const right = s.rightSlot[team];
  return court === 'right' ? right : partnerOf(team, right);
}

export function serverSlot(s: BScore, mode: BadmintonMode): number {
  return mode === 'singles' ? s.servingTeam * 2 : slotInCourt(s, s.servingTeam, serveCourt(s));
}

/** The receiving team's slot in the diagonal court, which carries the same name as the server's. */
export function receiverSlot(s: BScore, mode: BadmintonMode): number {
  const team = (1 - s.servingTeam) as 0 | 1;
  return mode === 'singles' ? team * 2 : slotInCourt(s, team, serveCourt(s));
}

export function scoreLabel(s: BScore): string {
  return `${s.points[s.servingTeam]}\u2013${s.points[1 - s.servingTeam]}`;
}
