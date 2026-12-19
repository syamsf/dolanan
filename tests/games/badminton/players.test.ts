import { describe, expect, it } from 'vitest';
import { v3 } from '../../../src/core/vec.ts';
import { courtSign } from '../../../src/games/badminton/court.ts';
import {
  BMOVE,
  chooseOwner,
  createBPlayers,
  homePosition,
  predictContact,
  servePositions,
} from '../../../src/games/badminton/players.ts';
import { createBScore, rallyWon } from '../../../src/games/badminton/scoring.ts';
import { solveShuttle } from '../../../src/games/badminton/shots.ts';

describe('badminton players', () => {
  it('creates the right slots per mode', () => {
    expect(createBPlayers('singles').map((p) => p.slot)).toEqual([0, 2]);
    expect(createBPlayers('doubles').map((p) => p.slot)).toEqual([0, 1, 2, 3]);
  });

  it('singles homes are centred', () => {
    const s = createBScore(21, 'singles');
    for (const p of createBPlayers('singles')) {
      const h = homePosition(p, 'singles', s);
      expect(h.x).toBe(0);
      expect(Math.abs(h.z)).toBe(3.5);
    }
  });

  it('doubles homes are on opposite x signs per team, following rightSlot', () => {
    let s = createBScore(21, 'doubles');
    const ps = createBPlayers('doubles');
    for (let i = 0; i < 2; i++) {
      for (const team of [0, 1] as const) {
        const [a, b] = ps.filter((p) => p.team === team).map((p) => homePosition(p, 'doubles', s));
        expect(Math.sign(a.x)).toBe(-Math.sign(b.x));
        const right = ps.find((p) => p.slot === s.rightSlot[team])!;
        expect(Math.sign(homePosition(right, 'doubles', s).x)).toBe(courtSign(team, 'right'));
      }
      s = rallyWon(s, 0); // serving side swaps courts
    }
  });

  it('doubles serve positions put the server partner in the other half', () => {
    const s = createBScore(21, 'doubles');
    const ps = createBPlayers('doubles');
    const pos = servePositions(ps, s, 'doubles');
    // team 0 serves from the right (slot 0, +x); partner 1 is on -x at depth 4.2
    expect(pos.get(0)).toEqual(v3(1.525, 0, 2.2));
    expect(pos.get(1)!.x).toBeLessThan(0);
    expect(pos.get(1)!.z).toBeCloseTo(4.2);
    // receiver slot 2 diagonal (team 1 right = -x) at depth 2.4; partner on +x
    expect(pos.get(2)).toEqual(v3(-1.525, 0, -2.4));
    expect(pos.get(3)!.x).toBeGreaterThan(0);
    expect(pos.get(3)!.z).toBeCloseTo(-2.4);
  });

  it('singles serve positions use the diagonal service courts', () => {
    const s = createBScore(21, 'singles');
    const pos = servePositions(createBPlayers('singles'), s, 'singles');
    expect(pos.get(0)!.x).toBeGreaterThan(0);
    expect(pos.get(2)!.x).toBeLessThan(0);
  });

  it('chooseOwner picks the partner whose half holds the contact; forcedSlot overrides', () => {
    const ps = createBPlayers('doubles');
    const s = createBScore(21, 'doubles');
    for (const p of ps) {
      const h = homePosition(p, 'doubles', s);
      p.pos = h;
      p.target = { ...h };
    }
    const shuttle = solveShuttle(v3(0, 1, 4), v3(1.8, 0, -4.5), 'clear');
    const owner = chooseOwner(ps, shuttle, 'doubles');
    expect(owner.team).toBe(1);
    expect(owner.pos.x).toBeGreaterThan(0);
    expect(chooseOwner(ps, shuttle, 'doubles', 2).slot).toBe(2);
  });

  it('predictContact finds a reachable contact on the player side', () => {
    const [p] = createBPlayers('singles').filter((q) => q.team === 1);
    const shuttle = solveShuttle(v3(0, 1, 4), v3(0, 0, -5.8), 'clear');
    const c = predictContact(shuttle, p)!;
    expect(c).not.toBeNull();
    expect(c.pos.y).toBeGreaterThanOrEqual(BMOVE.minHeight);
    expect(c.pos.y).toBeLessThanOrEqual(BMOVE.maxHeight);
    expect(c.pos.z).toBeLessThan(0);
  });

  it('predictContact is null when the shuttle is out of reach', () => {
    const [p] = createBPlayers('singles').filter((q) => q.team === 1);
    p.pos = v3(-3, 0, -6.5);
    const shuttle = solveShuttle(v3(0, 2.6, 1), v3(2.5, 0, -2), 'smash');
    expect(predictContact(shuttle, p)).toBeNull();
  });
});
