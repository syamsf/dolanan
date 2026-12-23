export interface Score {
  gamesToWin: 1 | 2 | 3;
  mode: 'singles' | 'doubles';
  points: [number, number];
  games: [number, number];
  serverSlot: number;
  servesTaken: number; // index into the serve order
  winner: 0 | 1 | null;
}

const SINGLES_ORDER = [0, 2];
const DOUBLES_ORDER = [0, 2, 1, 3];
const POINT_NAMES = ['0', '15', '30', '40'];

function serveOrder(mode: Score['mode']): number[] {
  return mode === 'singles' ? SINGLES_ORDER : DOUBLES_ORDER;
}

export function createScore(gamesToWin: 1 | 2 | 3, mode: 'singles' | 'doubles'): Score {
  return {
    gamesToWin,
    mode,
    points: [0, 0],
    games: [0, 0],
    serverSlot: serveOrder(mode)[0],
    servesTaken: 0,
    winner: null,
  };
}

export function pointWon(
  s: Score,
  team: 0 | 1,
): { score: Score; gameWonBy: 0 | 1 | null; matchWonBy: 0 | 1 | null } {
  if (s.winner !== null) return { score: s, gameWonBy: null, matchWonBy: null };

  const other = team === 0 ? 1 : 0;
  const points: [number, number] = [s.points[0], s.points[1]];
  points[team] += 1;

  if (points[team] < 4 || points[team] - points[other] < 2) {
    return { score: { ...s, points }, gameWonBy: null, matchWonBy: null };
  }

  const games: [number, number] = [s.games[0], s.games[1]];
  games[team] += 1;
  const matchWonBy = games[team] >= s.gamesToWin ? team : null;
  const order = serveOrder(s.mode);
  const servesTaken = s.servesTaken + 1;
  return {
    score: {
      ...s,
      points: [0, 0],
      games,
      servesTaken,
      serverSlot: order[servesTaken % order.length],
      winner: matchWonBy,
    },
    gameWonBy: team,
    matchWonBy,
  };
}

/** Each team's points for the scoreboard, team A first. */
export function teamPoints(s: Score): [string, string] {
  const [a, b] = s.points;
  if (a >= 3 && b >= 3) return [a > b ? 'AD' : '40', b > a ? 'AD' : '40'];
  return [POINT_NAMES[a]!, POINT_NAMES[b]!];
}

export function pointLabel(s: Score): string {
  const [a, b] = s.points;
  if (a >= 3 && b >= 3) {
    if (a === b) return 'Deuce';
    return a > b ? 'Adv A' : 'Adv B';
  }
  const serverTeam = s.serverSlot < 2 ? 0 : 1;
  const sp = s.points[serverTeam];
  const rp = s.points[serverTeam === 0 ? 1 : 0];
  return `${POINT_NAMES[sp]}-${POINT_NAMES[rp]}`;
}

export function gamesLabel(s: Score): string {
  return `A ${s.games[0]} - ${s.games[1]} B`;
}

export function serveSide(s: Score): 'deuce' | 'ad' {
  return (s.points[0] + s.points[1]) % 2 === 0 ? 'deuce' : 'ad';
}
