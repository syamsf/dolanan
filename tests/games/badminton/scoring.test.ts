import { describe, expect, it } from 'vitest';
import {
  createBScore,
  receiverSlot,
  rallyWon,
  scoreLabel,
  serveCourt,
  serverSlot,
  type BScore,
} from '../../../src/games/badminton/scoring.ts';

const at = (target: 5 | 11 | 15 | 21, a: number, b: number, serving: 0 | 1 = 0): BScore => ({
  ...createBScore(target, 'singles'),
  points: [a, b],
  servingTeam: serving,
});

describe('badminton scoring', () => {
  it('rally scoring: the winner of a rally serves next', () => {
    const s = rallyWon(createBScore(21, 'singles'), 1);
    expect(s.points).toEqual([0, 1]);
    expect(s.servingTeam).toBe(1);
  });

  it('is pure', () => {
    const s = createBScore(21, 'doubles');
    const copy = structuredClone(s);
    rallyWon(s, 0);
    expect(s).toEqual(copy);
  });

  it('deuce and caps', () => {
    expect(rallyWon(at(21, 20, 20), 0).winner).toBeNull();
    expect(rallyWon(at(21, 21, 20), 0).winner).toBe(0);
    expect(rallyWon(at(21, 29, 29), 0).winner).toBe(0);
    expect(rallyWon(at(11, 14, 14), 0).winner).toBe(0);
    expect(rallyWon(at(15, 20, 20), 0).winner).toBe(0);
    expect(rallyWon(at(15, 19, 19), 0).winner).toBeNull();
  });

  it('a quick match to 5: two clear, 7 at most', () => {
    expect(rallyWon(at(5, 4, 3), 0).winner).toBe(0);
    expect(rallyWon(at(5, 4, 4), 0).winner).toBeNull();
    expect(rallyWon(at(5, 5, 4), 0).winner).toBe(0);
    expect(rallyWon(at(5, 6, 6), 1).winner).toBe(1);
  });

  it('wins at target with a two point lead', () => {
    expect(rallyWon(at(21, 20, 20), 0).winner).toBeNull();
    expect(rallyWon(at(21, 20, 10), 0).winner).toBe(0);
    expect(rallyWon(at(21, 21, 20), 0).points).toEqual([22, 20]);
  });

  it('serve court follows the serving team points', () => {
    expect(serveCourt(at(21, 0, 0))).toBe('right');
    expect(serveCourt(at(21, 5, 2))).toBe('left');
    expect(serveCourt(at(21, 5, 2, 1))).toBe('right');
  });

  it('singles server and receiver are slots 0 and 2', () => {
    const s = createBScore(21, 'singles');
    expect(serverSlot(s, 'singles')).toBe(0);
    expect(receiverSlot(s, 'singles')).toBe(2);
    const t = rallyWon(s, 1);
    expect(serverSlot(t, 'singles')).toBe(2);
    expect(receiverSlot(t, 'singles')).toBe(0);
  });

  it('doubles: serving side winning swaps its courts and the same player serves from the other court', () => {
    const s = createBScore(21, 'doubles');
    expect(serverSlot(s, 'doubles')).toBe(0);
    expect(receiverSlot(s, 'doubles')).toBe(2);
    const t = rallyWon(s, 0);
    expect(t.rightSlot).toEqual([1, 2]);
    expect(serveCourt(t)).toBe('left');
    expect(serverSlot(t, 'doubles')).toBe(0);
    // slot 0 now stands in the court matching the new score
    expect(t.rightSlot[0]).not.toBe(0);
    // diagonal receiver: team 1's left player (slot 3)
    expect(receiverSlot(t, 'doubles')).toBe(3);
    const u = rallyWon(t, 0);
    expect(u.rightSlot).toEqual([0, 2]);
    expect(serverSlot(u, 'doubles')).toBe(0);
    expect(serveCourt(u)).toBe('right');
  });

  it('doubles: receiving side winning serves with no swap from its own parity court', () => {
    const s = createBScore(21, 'doubles');
    const t = rallyWon(s, 1);
    expect(t.servingTeam).toBe(1);
    expect(t.rightSlot).toEqual([0, 2]);
    expect(serveCourt(t)).toBe('left');
    expect(serverSlot(t, 'doubles')).toBe(3);
    expect(receiverSlot(t, 'doubles')).toBe(1);
    const u = rallyWon(t, 0);
    expect(u.servingTeam).toBe(0);
    expect(u.rightSlot).toEqual([0, 2]);
    expect(serveCourt(u)).toBe('left');
    expect(serverSlot(u, 'doubles')).toBe(1);
    expect(receiverSlot(u, 'doubles')).toBe(3);
  });

  it('label puts the serving side first', () => {
    expect(scoreLabel(at(21, 12, 14, 1))).toBe('14\u201312');
    expect(scoreLabel(at(21, 12, 14, 0))).toBe('12\u201314');
  });
});
