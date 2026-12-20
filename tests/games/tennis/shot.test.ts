import { describe, expect, it } from 'vitest';
import { simulate, type Ball, type BallEvent } from '../../../src/games/tennis/ball.ts';
import { COURT, isInCourt, isInServiceBox, serverX, type ServeSide } from '../../../src/games/tennis/court.ts';
import { createRng } from '../../../src/core/rng.ts';
import { SERVE_TIERS, SPEED_CAP, resolveHit, resolveServe, solveLaunch, type HitInput } from '../../../src/games/tennis/shot.ts';
import { dist2D, v3, type Vec3 } from '../../../src/core/vec.ts';

const base = (over: Partial<HitInput> = {}): HitInput => ({
  dt: 0,
  power: 0.7,
  side: 'auto',
  expectedSide: 'fore',
  shot: 'flat',
  hitPos: v3(1, 1, 11),
  team: 0,
  mode: 'singles',
  ...over,
});

/** Fly the ball until its first bounce or net touch. */
function flight(b: Ball): { first: BallEvent | null; apex: number } {
  let first: BallEvent | null = null;
  let apex = b.pos.y;
  simulate(b, 8, (s, _t, ev) => {
    apex = Math.max(apex, s.pos.y);
    if (ev.length > 0) {
      first = ev[0];
      return true;
    }
  });
  return { first, apex };
}

describe('resolveHit', () => {
  it('|dt| > 0.25 misses', () => {
    expect(resolveHit(base({ dt: 0.26 }), createRng(1))).toBeNull();
    expect(resolveHit(base({ dt: -0.26 }), createRng(1))).toBeNull();
  });

  it('quality bands', () => {
    expect(resolveHit(base({ dt: 0.03 }), createRng(1))?.quality).toBe('perfect');
    expect(resolveHit(base({ dt: 0.1 }), createRng(1))?.quality).toBe('good');
    expect(resolveHit(base({ dt: 0.2 }), createRng(1))?.quality).toBe('weak');
  });

  it('timing labels', () => {
    expect(resolveHit(base({ dt: -0.1 }), createRng(1))?.timing).toBe('early');
    expect(resolveHit(base({ dt: 0.02 }), createRng(1))?.timing).toBe('ontime');
    expect(resolveHit(base({ dt: 0.1 }), createRng(1))?.timing).toBe('late');
  });

  it('wrong side forces weak', () => {
    const r = resolveHit(base({ dt: 0, side: 'back', expectedSide: 'fore' }), createRng(1));
    expect(r?.quality).toBe('weak');
    const ok = resolveHit(base({ dt: 0, side: 'fore', expectedSide: 'fore' }), createRng(1));
    expect(ok?.quality).toBe('perfect');
  });

  it('early forehand from right side goes cross-court, late goes down the line', () => {
    const early = resolveHit(base({ dt: -0.12, hitPos: v3(2, 1, 11) }), createRng(1));
    expect(early!.target.x).toBeLessThan(0);
    const late = resolveHit(base({ dt: 0.12, hitPos: v3(2, 1, 11) }), createRng(1));
    expect(late!.target.x).toBeGreaterThan(0);
  });

  it('centre-line hitter aims by world-x forehand side for each team', () => {
    // dt > 0 (late) sends the ball toward s; s comes from the swing side near x = 0.
    const t0Fore = resolveHit(base({ dt: 0.12, hitPos: v3(0, 1, 11), team: 0, expectedSide: 'fore' }), createRng(1))!;
    const t0Back = resolveHit(base({ dt: 0.12, hitPos: v3(0, 1, 11), team: 0, expectedSide: 'back' }), createRng(1))!;
    const t1Fore = resolveHit(base({ dt: 0.12, hitPos: v3(0, 1, -11), team: 1, expectedSide: 'fore' }), createRng(1))!;
    const t1Back = resolveHit(base({ dt: 0.12, hitPos: v3(0, 1, -11), team: 1, expectedSide: 'back' }), createRng(1))!;
    expect(t0Fore.target.x).toBeGreaterThan(0);
    expect(t0Back.target.x).toBeLessThan(0);
    expect(t1Fore.target.x).toBeLessThan(0);
    expect(t1Back.target.x).toBeGreaterThan(0);
  });

  describe('a learned aim lane', () => {
    const rng = () => createRng(1);
    const x = (over: Partial<HitInput>) => resolveHit(base(over), rng())!.target.x;
    const edge = 0.75 * (COURT.singlesHalfWidth - 0.6);

    it('sends the ball to the hitter\u2019s own left, middle or right', () => {
      // Team 0 faces \u2212z, so its right is +x; team 1 faces +z, so its right is \u2212x.
      expect(x({ lane: 'left' })).toBeCloseTo(-edge, 9);
      expect(x({ lane: 'middle' })).toBeCloseTo(0, 9);
      expect(x({ lane: 'right' })).toBeCloseTo(edge, 9);
      expect(x({ lane: 'left', team: 1, hitPos: v3(1, 1, -11) })).toBeCloseTo(edge, 9);
    });

    it('replaces timing for the direction, not for the quality', () => {
      expect(x({ lane: 'left', dt: -0.1 })).toBeCloseTo(x({ lane: 'left', dt: 0.1 }), 9);
      expect(resolveHit(base({ lane: 'left', dt: 0.1 }), rng())!.quality).toBe('good');
    });

    it('a mistimed hit still sprays off the lane', () => {
      expect(x({ lane: 'middle', dt: 0.2 })).not.toBeCloseTo(0, 3);
    });
  });

  it('targets the opponent half for both teams', () => {
    expect(resolveHit(base({ team: 0 }), createRng(1))!.target.z).toBeLessThan(0);
    expect(resolveHit(base({ team: 1, hitPos: v3(-1, 1, -11) }), createRng(1))!.target.z).toBeGreaterThan(0);
  });

  it('weak-shot noise is deterministic with a seed', () => {
    const a = resolveHit(base({ dt: 0.2 }), createRng(99))!;
    const b = resolveHit(base({ dt: 0.2 }), createRng(99))!;
    expect(a.target).toEqual(b.target);
  });

  it('perfect flat shot lands in the opponent court and clears the net', () => {
    const r = resolveHit(base({ dt: 0 }), createRng(1))!;
    expect(r.quality).toBe('perfect');
    const { first } = flight(r.launch);
    expect(first).not.toBeNull();
    expect(first!.type).toBe('bounce');
    expect(isInCourt(first!.pos, 1, 'singles')).toBe(true);
  });

  it('perfect shots of every type land in for both teams', () => {
    for (const shot of ['flat', 'topspin', 'slice', 'lob'] as const) {
      for (const team of [0, 1] as const) {
        const z = team === 0 ? 11 : -11;
        const r = resolveHit(base({ shot, team, hitPos: v3(-1.5, 0.9, z) }), createRng(3))!;
        const { first } = flight(r.launch);
        expect(first?.type, `${shot} team ${team}`).toBe('bounce');
        expect(isInCourt(first!.pos, team === 0 ? 1 : 0, 'singles'), `${shot} team ${team}`).toBe(true);
      }
    }
  });

  it('good volleys from right at the net clear it and land in, for both teams', () => {
    for (const team of [0, 1] as const) {
      const z = team === 0 ? 0.3 : -0.3;
      for (const shot of ['flat', 'topspin', 'slice', 'lob'] as const) {
        for (const y of [1.0, 1.2, 1.5]) {
          for (const dt of [-0.12, 0.1]) {
            const r = resolveHit(base({ shot, team, dt, power: 0.6, hitPos: v3(0.8, y, z) }), createRng(2))!;
            expect(r.quality).toBe('good');
            const { first } = flight(r.launch);
            const label = `${shot} team ${team} y ${y} dt ${dt}`;
            expect(first?.type, label).toBe('bounce');
            expect(isInCourt(first!.pos, team === 0 ? 1 : 0, 'singles'), label).toBe(true);
          }
        }
      }
    }
  });

  /** 200 seeded perfect/good hits across the court; near-net hitters volley at >= 1.0 m. */
  function sweep(): { input: HitInput; flight: ReturnType<typeof flight> }[] {
    const rng = createRng(2024);
    const shots = ['flat', 'topspin', 'slice', 'lob'] as const;
    const out: { input: HitInput; flight: ReturnType<typeof flight> }[] = [];
    for (let i = 0; i < 200; i++) {
      const team = (i % 2) as 0 | 1;
      const mode = i % 4 < 2 ? 'singles' : 'doubles';
      const hw = mode === 'singles' ? COURT.singlesHalfWidth : COURT.doublesHalfWidth;
      const near = i % 5 === 0;
      const zAbs = near ? 0.1 + rng() * 2 : 1 + rng() * 13;
      const y = near ? 1.0 + rng() * 0.8 : 0.3 + rng() * 1.5;
      const hitPos = v3((rng() * 2 - 1) * hw, y, team === 0 ? zAbs : -zAbs);
      const input = base({
        shot: shots[(i >> 1) % 4],
        team,
        mode,
        hitPos,
        dt: (rng() * 2 - 1) * 0.15,
        power: rng() * 0.9,
        expectedSide: rng() < 0.5 ? 'fore' : 'back',
      });
      out.push({ input, flight: flight(resolveHit(input, rng)!.launch) });
    }
    return out;
  }
  const swept = sweep();

  it('seeded sweep: perfect/good shots from anywhere land in the opponent court', () => {
    for (const { input, flight: f } of swept) {
      const label = JSON.stringify(input);
      expect(f.first?.type, label).toBe('bounce');
      expect(isInCourt(f.first!.pos, input.team === 0 ? 1 : 0, input.mode), label).toBe(true);
    }
  });

  it('seeded sweep: no non-lob shot peaks above 8 m', () => {
    for (const { input, flight: f } of swept) {
      if (input.shot !== 'lob') expect(f.apex, JSON.stringify(input)).toBeLessThanOrEqual(8);
    }
  });

  it('rally shots never launch faster than SPEED_CAP.rally, even put-aways from the net', () => {
    const speed = (b: Ball) => Math.hypot(b.vel.x, b.vel.y, b.vel.z);
    let fastest = 0;
    for (const team of [0, 1] as const) {
      for (const zAbs of [0.3, 1, 3, 8, 12]) {
        for (const y of [0.5, 1.2, 2.0]) {
          for (const shot of ['flat', 'topspin', 'slice', 'lob'] as const) {
            const hitPos = v3(0.8, y, team === 0 ? zAbs : -zAbs);
            const r = resolveHit(base({ shot, team, hitPos, power: 0.9, dt: 0.12 }), createRng(4))!;
            fastest = Math.max(fastest, speed(r.launch));
          }
        }
      }
    }
    expect(fastest).toBeLessThanOrEqual(SPEED_CAP.rally + 1e-9);
    expect(fastest).toBeGreaterThan(SPEED_CAP.rally - 5); // the cap binds, it isn't just never reached
  });

  it('lob apex above 5 m', () => {
    const r = resolveHit(base({ shot: 'lob' }), createRng(1))!;
    expect(flight(r.launch).apex).toBeGreaterThan(5);
    expect(r.launch.spin).toBeCloseTo(0.3);
  });
});

describe('solveLaunch', () => {
  it('hits within 0.3 m of a target 20 m away', () => {
    const from = v3(0, 1, 10);
    const target = v3(2, 0, -9.9);
    expect(dist2D(from, target)).toBeCloseTo(20, 0);
    const { first } = flight(solveLaunch(from, target, 'flat'));
    expect(first?.type).toBe('bounce');
    expect(dist2D(first!.pos, target)).toBeLessThan(0.3);
  });

  it('topspin clears the net higher than flat', () => {
    const from = v3(0, 1, 11);
    const target = v3(0, 0, -9);
    const crossing = (b: Ball): number => {
      let y = NaN;
      simulate(b, 8, (s) => {
        if (s.pos.z <= 0) {
          y = s.pos.y;
          return true;
        }
      });
      return y;
    };
    const flat = crossing(solveLaunch(from, target, 'flat'));
    const top = crossing(solveLaunch(from, target, 'topspin'));
    expect(flat).toBeGreaterThan(COURT.netCenter + 0.4);
    expect(top).toBeGreaterThan(flat);
  });
});

describe('resolveServe', () => {
  it('misses when |dtFromApex| > 0.3', () => {
    expect(resolveServe(0.31, 0.5, v3(1, 2.6, 12.2), 0, 'deuce', createRng(1))).toBeNull();
  });

  it('serve quality bands', () => {
    const from = v3(1, 2.6, 12.2);
    expect(resolveServe(0.05, 0.5, from, 0, 'deuce', createRng(1))?.quality).toBe('perfect');
    expect(resolveServe(0.15, 0.5, from, 0, 'deuce', createRng(1))?.quality).toBe('good');
    expect(resolveServe(0.25, 0.5, from, 0, 'deuce', createRng(1))?.quality).toBe('weak');
  });

  const cases: [0 | 1, ServeSide][] = [
    [0, 'deuce'],
    [0, 'ad'],
    [1, 'deuce'],
    [1, 'ad'],
  ];
  for (const [team, side] of cases) {
    it(`perfect serve lands in the correct box (team ${team}, ${side})`, () => {
      const z = team === 0 ? COURT.halfLength + 0.3 : -(COURT.halfLength + 0.3);
      const from: Vec3 = v3(serverX(team, side), 2.6, z);
      for (const power of [0, 0.5, 1]) {
        const r = resolveServe(0, power, from, team, side, createRng(5))!;
        expect(r.quality).toBe('perfect');
        const { first } = flight(r.launch);
        expect(first?.type).toBe('bounce');
        const receiver: 0 | 1 = team === 0 ? 1 : 0;
        expect(isInServiceBox(first!.pos, receiver, side), `power ${power}`).toBe(true);
      }
    });
  }

  it('serves never launch faster than SPEED_CAP.serve', () => {
    const speed = (b: Ball) => Math.hypot(b.vel.x, b.vel.y, b.vel.z);
    for (const y of [1.8, 2.7, 3.2]) {
      const r = resolveServe(0, 1, v3(1, y, 12.2), 0, 'deuce', createRng(1))!;
      expect(speed(r.launch)).toBeLessThanOrEqual(SPEED_CAP.serve + 1e-9);
    }
  });

  it('harder serves are faster', () => {
    const from = v3(1, 2.6, 12.2);
    const soft = resolveServe(0, 0, from, 0, 'deuce', createRng(1))!;
    const hard = resolveServe(0, 1, from, 0, 'deuce', createRng(1))!;
    const speed = (b: Ball) => Math.hypot(b.vel.x, b.vel.y, b.vel.z);
    expect(speed(hard.launch)).toBeGreaterThan(speed(soft.launch));
  });
});

describe('serve speed tiers', () => {
  const from = v3(serverX(0, 'deuce'), 2.66, COURT.halfLength + 0.3);
  const speedAt = (dt: number, power: number) => {
    const r = resolveServe(dt, power, from, 0, 'deuce', createRng(7))!;
    return { r, speed: Math.hypot(r.launch.vel.x, r.launch.vel.y, r.launch.vel.z) };
  };

  it('exports the tier table', () => {
    expect(SERVE_TIERS.perfect).toEqual({ clearance: 0.05, cap: 50 });
    expect(SERVE_TIERS.good).toEqual({ clearance: 0.3, cap: 38 });
    expect(SERVE_TIERS.weak).toEqual({ clearance: 0.6, cap: 28 });
  });

  it('power 0.9: perfect > good > weak', () => {
    const p = speedAt(0, 0.9).speed;
    const g = speedAt(0.15, 0.9).speed;
    const w = speedAt(0.25, 0.9).speed;
    expect(p).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(w);
    expect(p).toBeLessThanOrEqual(50);
    expect(p).toBeGreaterThanOrEqual(40);
  });

  it('power 0.3: perfect >= good >= weak', () => {
    const p = speedAt(0, 0.3).speed;
    const g = speedAt(0.15, 0.3).speed;
    const w = speedAt(0.25, 0.3).speed;
    expect(p).toBeGreaterThanOrEqual(g);
    expect(g).toBeGreaterThanOrEqual(w);
  });

  it('perfect and good serves bounce inside the receiver service box', () => {
    for (const dt of [0, 0.15]) {
      const { r } = speedAt(dt, 0.9);
      const { first } = flight(r.launch);
      expect(first?.type).toBe('bounce');
      expect(isInServiceBox(first!.pos, 1, 'deuce'), `dt ${dt}`).toBe(true);
    }
  });
});
