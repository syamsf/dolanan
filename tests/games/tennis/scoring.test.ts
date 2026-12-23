import { describe, expect, it } from 'vitest';
import { createScore, gamesLabel, pointLabel, pointWon, serveSide, teamPoints, type Score } from '../../../src/games/tennis/scoring.ts';

function play(s: Score, teams: Array<0 | 1>): Score {
  let cur = s;
  for (const t of teams) cur = pointWon(cur, t).score;
  return cur;
}

describe('scoring', () => {
  it('four straight points win a game', () => {
    const s = play(createScore(2, 'singles'), [0, 0, 0]);
    const r = pointWon(s, 0);
    expect(r.gameWonBy).toBe(0);
    expect(r.matchWonBy).toBeNull();
    expect(r.score.games).toEqual([1, 0]);
    expect(r.score.points).toEqual([0, 0]);
    expect(r.score.serverSlot).toBe(2);
  });

  it('deuce and advantage', () => {
    let s = play(createScore(2, 'singles'), [0, 1, 0, 1, 0, 1]);
    expect(pointLabel(s)).toBe('Deuce');
    s = pointWon(s, 0).score;
    expect(pointLabel(s)).toBe('Adv A');
    s = pointWon(s, 1).score;
    expect(pointLabel(s)).toBe('Deuce');
    s = pointWon(s, 1).score;
    expect(pointLabel(s)).toBe('Adv B');
    const r = pointWon(s, 1);
    expect(r.gameWonBy).toBe(1);
  });

  it('labels show the server first', () => {
    const s = play(createScore(2, 'singles'), [0, 1, 1]);
    expect(pointLabel(s)).toBe('15-30');
    const s2 = play(createScore(2, 'singles'), [0, 0, 0, 0, 1]);
    expect(s2.serverSlot).toBe(2);
    expect(pointLabel(s2)).toBe('15-0');
    expect(gamesLabel(s2)).toBe('A 1 - 0 B');
  });

  it('serve side alternates', () => {
    const s = createScore(2, 'singles');
    expect(serveSide(s)).toBe('deuce');
    expect(serveSide(pointWon(s, 0).score)).toBe('ad');
  });

  it('doubles serve order 0,2,1,3,0', () => {
    let s = createScore(3, 'doubles');
    const seen = [s.serverSlot];
    for (let g = 0; g < 4; g++) {
      s = play(s, g % 2 === 0 ? [0, 0, 0, 0] : [1, 1, 1, 1]);
      seen.push(s.serverSlot);
    }
    expect(seen).toEqual([0, 2, 1, 3, 0]);
  });

  it('best of 3 (gamesToWin 2) ends at 2 games', () => {
    let s = createScore(2, 'singles');
    s = play(s, [0, 0, 0, 0]);
    const r = pointWon(play(s, [0, 0, 0]), 0);
    expect(r.gameWonBy).toBe(0);
    expect(r.matchWonBy).toBe(0);
    expect(r.score.winner).toBe(0);
  });

  it('pointWon after match over leaves score unchanged', () => {
    const s = play(createScore(1, 'singles'), [0, 0, 0, 0]);
    expect(s.winner).toBe(0);
    const r = pointWon(s, 1);
    expect(r.score).toEqual(s);
    expect(r.gameWonBy).toBeNull();
    expect(r.matchWonBy).toBeNull();
  });

  it('does not mutate input', () => {
    const s = createScore(2, 'singles');
    const copy = structuredClone(s);
    pointWon(s, 0);
    expect(s).toEqual(copy);
  });
});

describe('teamPoints', () => {
  const at = (a: number, b: number): Score => ({ ...createScore(1, 'singles'), points: [a, b] });
  it('names each team\'s points, team A first whoever serves', () => {
    expect(teamPoints(at(0, 0))).toEqual(['0', '0']);
    expect(teamPoints(at(1, 3))).toEqual(['15', '40']);
    expect(teamPoints({ ...at(2, 0), serverSlot: 2 })).toEqual(['30', '0']);
  });
  it('shows 40 each at deuce and AD for the team ahead', () => {
    expect(teamPoints(at(3, 3))).toEqual(['40', '40']);
    expect(teamPoints(at(5, 5))).toEqual(['40', '40']);
    expect(teamPoints(at(4, 3))).toEqual(['AD', '40']);
    expect(teamPoints(at(5, 6))).toEqual(['40', 'AD']);
  });
});
