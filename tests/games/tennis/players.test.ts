import { describe, expect, it } from 'vitest';
import { simulate, type Ball } from '../../../src/games/tennis/ball.ts';
import { solveLaunch } from '../../../src/games/tennis/shot.ts';
import {
  FRONT_MIN_NET,
  MOVE,
  chooseOwner,
  createPlayers,
  homePosition,
  movePlayers,
  predictContact,
  servePosition,
} from '../../../src/games/tennis/players.ts';
import { dist2D, v3 } from '../../../src/core/vec.ts';

const launch = (from: [number, number, number], to: [number, number, number]): Ball =>
  solveLaunch(v3(...from), v3(...to), 'flat');

describe('players', () => {
  it('singles players start at home', () => {
    const ps = createPlayers('singles');
    expect(ps).toHaveLength(2);
    expect(ps[0]!.pos.z).toBeCloseTo(11.5);
    expect(ps[1]!.slot).toBe(2);
    expect(ps[1]!.pos.z).toBeCloseTo(-11.5);
    expect(ps[0]!.role).toBe('single');
  });

  it('doubles formation: back on deuce side, front on ad side', () => {
    const ps = createPlayers('doubles');
    expect(ps.map((p) => p.slot)).toEqual([0, 1, 2, 3]);
    expect(ps[0]!.role).toBe('back');
    expect(ps[1]!.role).toBe('front');
    expect(homePosition(ps[0]!)).toMatchObject({ x: 1.5, z: 11.5 });
    expect(homePosition(ps[1]!)).toMatchObject({ x: -1.5, z: 4 });
    expect(homePosition(ps[2]!)).toMatchObject({ x: -1.5, z: -11.5 });
    expect(homePosition(ps[3]!)).toMatchObject({ x: 1.5, z: -4 });
  });

  it('servePosition stands just behind the baseline at serverX', () => {
    const p = createPlayers('singles')[0]!;
    const s = servePosition(p, 'deuce');
    expect(s.x).toBe(1);
    expect(s.z).toBeGreaterThan(11.885);
    expect(servePosition(createPlayers('singles')[1]!, 'deuce').x).toBe(-1);
  });

  it('predictContact finds a reachable contact for a ball hit toward the player', () => {
    const p = createPlayers('singles')[0]!;
    const c = predictContact(launch([0, 1, -10], [1, 0, 9]), p);
    expect(c).not.toBeNull();
    expect(c!.pos.z).toBeGreaterThan(0);
    expect(c!.pos.y).toBeGreaterThanOrEqual(MOVE.minHeight);
    expect(c!.pos.y).toBeLessThanOrEqual(MOVE.maxHeight);
    expect(c!.expectedSide).toBe('fore');
  });

  it('predictContact returns null for a ball landing in bounds but out of reach', () => {
    const p = createPlayers('singles')[0]!;
    p.pos = v3(-5.4, 0, 16);
    const ball = launch([4, 1, -3], [4, 0, 1]);
    expect(predictContact(ball, p)).toBeNull();
    p.pos = v3(3.5, 0, 3);
    expect(predictContact(ball, p)).not.toBeNull();
  });

  it('baseline single player contacts a deep groundstroke after the bounce', () => {
    const p = createPlayers('singles')[0]!;
    const ball = launch([0, 1, -10], [0, 0, 9]);
    let bounceT = Infinity;
    simulate(ball, 3, (_b, t, ev) => {
      if (ev.some((e) => e.type === 'bounce' && e.pos.z > 0)) {
        bounceT = t;
        return true;
      }
    });
    const c = predictContact(ball, p);
    expect(c).not.toBeNull();
    expect(c!.time).toBeGreaterThan(bounceT);
    expect(c!.pos.y).toBeGreaterThanOrEqual(MOVE.minHeight);
    expect(c!.pos.y).toBeLessThanOrEqual(MOVE.maxHeight);
  });

  it('front player near the net volleys before the bounce', () => {
    const front = createPlayers('doubles')[1]!;
    const ball = launch([0, 1, -10], [-1.5, 0, 6]);
    let bounceT = Infinity;
    simulate(ball, 3, (_b, t, ev) => {
      if (ev.some((e) => e.type === 'bounce' && e.pos.z > 0)) {
        bounceT = t;
        return true;
      }
    });
    const c = predictContact(ball, front);
    expect(c).not.toBeNull();
    expect(c!.time).toBeLessThan(bounceT);
  });

  it('front player never volleys within FRONT_MIN_NET of the net', () => {
    const front = createPlayers('doubles')[1]!;
    let found = 0;
    for (const tx of [-3, -1.5, 0, 1.5, 3]) {
      for (const tz of [2, 3, 4, 6, 8]) {
        const c = predictContact(launch([0, 1, -10], [tx, 0, tz]), front);
        if (!c) continue;
        found++;
        expect(Math.abs(c.pos.z), `target ${tx},${tz}`).toBeGreaterThanOrEqual(FRONT_MIN_NET);
      }
    }
    expect(found).toBeGreaterThan(10);
  });

  it('noVolley (serve return) only allows contacts after the bounce', () => {
    const front = createPlayers('doubles')[1]!;
    const ball = launch([0, 1, -10], [-1.5, 0, 6]);
    let bounceT = Infinity;
    simulate(ball, 3, (_b, t, ev) => {
      if (ev.some((e) => e.type === 'bounce' && e.pos.z > 0)) {
        bounceT = t;
        return true;
      }
    });
    expect(predictContact(ball, front)!.time).toBeLessThan(bounceT); // volleys by default
    expect(predictContact(ball, front, true)!.time).toBeGreaterThan(bounceT);
  });

  it('baseline player meets a groundstroke at or past the top of its bounce when it can', () => {
    const p = createPlayers('singles')[0]!;
    const ball = launch([0, 1, -10], [1, 0, 9]);
    const c = predictContact(ball, p)!;
    let vyAtContact = NaN;
    simulate(ball, c.time + 1e-6, (b, t) => {
      if (t >= c.time - 1e-9) {
        vyAtContact = b.vel.y;
        return true;
      }
    });
    expect(vyAtContact).toBeLessThanOrEqual(0);
  });

  it('predictContact lets out-balls go', () => {
    const p = createPlayers('singles')[0]!;
    expect(predictContact(launch([0, 1, -10], [0, 0, 13]), p)).toBeNull();
    expect(predictContact(launch([0, 1, -10], [4.9, 0, 6]), p)).toBeNull();
  });

  it('doubles owner is the earliest reachable teammate', () => {
    const team = createPlayers('doubles').filter((p) => p.team === 0);
    const owner = chooseOwner(team, launch([0, 1, -10], [1.5, 0, 3]));
    expect(owner?.player.role).toBe('front');
  });

  it('chooseOwner returns null when nobody can reach', () => {
    const team = createPlayers('doubles').filter((p) => p.team === 0);
    expect(chooseOwner(team, launch([0, 1, -10], [0, 0, -14]))).toBeNull();
  });

  it('movePlayers moves each player at its own speed', () => {
    const ps = createPlayers('singles');
    for (const p of ps) p.target = v3(0, 0, 0);
    movePlayers(ps, 0.1, (p) => (p.slot === 0 ? 5 : 2));
    expect(11.5 - ps[0]!.pos.z).toBeCloseTo(0.5);
    expect(ps[1]!.pos.z + 11.5).toBeCloseTo(0.2);
  });

  it('movePlayers never exceeds MOVE.speed', () => {
    const p = createPlayers('singles')[0]!;
    p.target = v3(-4, 0, 3);
    const dt = 1 / 60;
    for (let i = 0; i < 30; i++) {
      const before = { ...p.pos };
      movePlayers([p], dt);
      expect(dist2D(before, p.pos)).toBeLessThanOrEqual(MOVE.speed * dt + 1e-9);
    }
    p.target = v3(0, 0, 11.5);
    for (let i = 0; i < 300; i++) movePlayers([p], dt);
    expect(dist2D(p.pos, p.target)).toBeLessThan(1e-6);
  });
});
