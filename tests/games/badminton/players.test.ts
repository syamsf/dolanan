import { describe, expect, it } from 'vitest';
import { v3 } from '../../../src/core/vec.ts';
import { courtSign } from '../../../src/games/badminton/court.ts';
import {
  BMOVE,
  chooseOwner,
  createBPlayers,
  homePosition,
  humanContact,
  predictContact,
  servePositions,
} from '../../../src/games/badminton/players.ts';
import { createBScore, rallyWon } from '../../../src/games/badminton/scoring.ts';
import { BHIT, solveShuttle, ZONE } from '../../../src/games/badminton/shots.ts';
import { simulateShuttle } from '../../../src/games/badminton/shuttle.ts';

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

  it('a serve is met on its way down and off the net, with time to react and the whole hit window before it lands', () => {
    for (const mode of ['singles', 'doubles'] as const) {
      const ps = createBPlayers(mode);
      const at = servePositions(ps, createBScore(21, mode), mode);
      const receiver = ps.find((p) => p.slot === 2)!;
      receiver.pos = at.get(2)!;
      const from = at.get(0)!;
      for (const shot of ['serveShort', 'serveLong'] as const) {
        for (const k of [0, 0.25, 0.5, 0.75, 1]) {
          const depth = ZONE[shot][0] + (ZONE[shot][1] - ZONE[shot][0]) * k;
          const serve = solveShuttle(v3(from.x, 1.0, from.z), v3(receiver.pos.x, 0, -depth), shot);
          const c = humanContact(serve, receiver)!;
          let landsAt = 0;
          simulateShuttle({ pos: { ...serve.pos }, vel: { ...serve.vel } }, 4, (_s, t) => { landsAt = t; });
          const name = `${mode} ${shot} ${k}`;
          expect(c.time, name).toBeGreaterThanOrEqual(0.5);
          expect(-c.pos.z, name).toBeGreaterThanOrEqual(1.2);
          expect(c.time + BHIT.window, name).toBeLessThan(landsAt);
        }
      }
    }
  });

  it('a human meets smashes and drives late enough to react, still above the floor', () => {
    const p = createBPlayers('singles').find((q) => q.slot === 0)!;
    for (const [shot, y] of [['smash', 2.6], ['drive', 1.5]] as const) {
      for (const depth of ZONE[shot]) {
        const flight = solveShuttle(v3(-0.8, y, -4.5), v3(1, 0, depth), shot);
        const c = humanContact(flight, p)!;
        const name = `${shot} ${depth}`;
        expect(predictContact(flight, p)!.time, name).toBeLessThan(0.4); // the earliest point: too soon
        expect(c.time, name).toBeGreaterThan(0.4);
        expect(c.pos.y, name).toBeGreaterThan(0.45);
      }
    }
  });

  it('a human is asked for a drive 0.6 s after it was hit or later, unless it comes down before that', () => {
    const p = createBPlayers('singles').find((q) => q.slot === 0)!;
    for (const from of [2, 3.5, 5]) {
      for (const depth of ZONE.drive) {
        const flight = solveShuttle(v3(-0.8, 1.5, -from), v3(1, 0, depth), 'drive');
        const c = humanContact(flight, p)!;
        const low = c.pos.y < 0.56;
        expect(c.time >= 0.6 || low, `from ${from} to ${depth}: ${c.time.toFixed(2)} s, ${c.pos.y.toFixed(2)} m`).toBe(true);
        expect(c.time).toBeGreaterThan(0.45);
      }
    }
  });
});
