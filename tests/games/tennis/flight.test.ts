import { describe, expect, it } from 'vitest';
import { PHYS, type Ball } from '../../../src/games/tennis/ball.ts';
import { DEAD_AFTER, Flight, type FlightEvent, type FlightOutcome } from '../../../src/games/tennis/flight.ts';
import { v3 } from '../../../src/core/vec.ts';

/** Launch `ball` for team 0 at t = 0 and step until the rules decide (or `maxSec` passes). */
function play(ball: Ball, maxSec = 20): { out: FlightOutcome | null; t: number; ev: FlightEvent[] } {
  const f = new Flight('singles');
  f.launch(0, 0, ball);
  const ev: FlightEvent[] = [];
  for (let i = 0; i < maxSec / PHYS.dt; i++) {
    const out = f.step(ball, i * PHYS.dt, ev);
    if (out) return { out, t: i * PHYS.dt, ev };
  }
  return { out: null, t: maxSec, ev };
}

describe('flight rules: dead balls (Review Focus 5)', () => {
  it('a ball that bounces in, then leaves the world before a second bounce: point to the hitter, dead', () => {
    // Team 0 smashes steeply into team 1's court; the high, fast bounce carries it past z = -30.
    const { out, ev } = play({ pos: v3(0, 3, -6), vel: v3(0, -10, -20), spin: 0 });
    expect(ev).toEqual([{ type: 'bounce', pos: expect.anything(), inside: true }]);
    expect(out).toEqual({ kind: 'point', team: 0, reason: 'dead' });
  });

  it('4 s without a hit or bounce: the team on whose side the ball lies loses, dead', () => {
    const f = new Flight('singles');
    // High up and drifting (not slow enough for isBallDead): no events in a step.
    const ball: Ball = { pos: v3(0, 50, -5), vel: v3(0, 0, -1), spin: 0 };
    f.launch(0, 0, ball);
    expect(f.step(ball, DEAD_AFTER - 0.1, [])).toBeNull();
    expect(f.step(ball, DEAD_AFTER + 0.1, [])).toEqual({ kind: 'point', team: 0, reason: 'dead' });
  });

  it('a rolling ball counts one bounce, not a double bounce, and ends dead within 10 s', () => {
    const { out, t, ev } = play({ pos: v3(0, 0.05, -5), vel: v3(0, -0.5, -3), spin: 0 });
    expect(ev.filter((e) => e.type === 'bounce')).toHaveLength(1);
    expect(out).toEqual({ kind: 'point', team: 0, reason: 'dead' });
    expect(t).toBeLessThan(10);
  });

  it('a ball that hits the net and drops back: point to the receiver, net', () => {
    const { out, ev } = play({ pos: v3(0, 0.6, 0.5), vel: v3(0, 0.1, -3), spin: 0 });
    expect(ev[0]).toEqual({ type: 'net' });
    expect(out).toEqual({ kind: 'point', team: 1, reason: 'net' });
  });
});
