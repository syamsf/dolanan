import { describe, expect, it } from 'vitest';
import { simulateShuttle, SHUTTLE, stepShuttle, type ShuttleEvent } from '../../../src/games/badminton/shuttle.ts';
import { netHeightAt } from '../../../src/games/badminton/court.ts';
import { v3 } from '../../../src/core/vec.ts';

const speed = (s: { vel: { x: number; y: number; z: number } }) => Math.hypot(s.vel.x, s.vel.y, s.vel.z);

describe('shuttle flight', () => {
  it('reaches terminal velocity when dropped', () => {
    const s = { pos: v3(0, 10, 0), vel: v3(0, 0, 0) };
    // It reaches the floor (and stops) before 3 s, so read the speed just before impact.
    let last = 0;
    simulateShuttle(s, 3, (sh, _t, ev) => {
      if (!ev.some((e) => e.type === 'floor')) last = Math.abs(sh.vel.y);
    });
    expect(Math.abs(last - 5.69)).toBeLessThan(0.1);
  });

  it('a smash decelerates hard', () => {
    const a = (15 * Math.PI) / 180;
    const s = { pos: v3(0, 2.5, 6), vel: v3(0, 40 * Math.sin(a), -40 * Math.cos(a)) };
    let t15 = Infinity;
    simulateShuttle(s, 0.5, (sh, t) => {
      if (speed(sh) < 15) {
        t15 = t;
        return true;
      }
    });
    expect(t15).toBeLessThan(0.5);
  });

  it('descends steeper than it launched', () => {
    const a = (15 * Math.PI) / 180;
    const s = { pos: v3(0, 2.5, 6), vel: v3(0, 40 * Math.sin(a), -40 * Math.cos(a)) };
    let descent = 0;
    simulateShuttle(s, 10, (sh, _t, ev) => {
      if (ev.some((e) => e.type === 'floor')) return;
      descent = Math.atan2(-sh.vel.y, Math.hypot(sh.vel.x, sh.vel.z));
    });
    expect(s.pos.y).toBe(0);
    expect(descent).toBeGreaterThan(a);
  });

  it('a low shot hits the net and falls on the hitter side', () => {
    const s = { pos: v3(0, 1.0, 2), vel: v3(0, 0, -10) };
    const events: ShuttleEvent[] = [];
    simulateShuttle(s, 5, (_s, _t, ev) => void events.push(...ev));
    expect(events.some((e) => e.type === 'net')).toBe(true);
    const floor = events.find((e) => e.type === 'floor');
    expect(floor?.type === 'floor' && floor.pos.z).toBeGreaterThan(0);
  });

  it('clipping the tape emits netCord and carries over', () => {
    const s = { pos: v3(0, netHeightAt(0) - 0.02 + 0.0007, 0.01), vel: v3(0, 0, -10) };
    const events: ShuttleEvent[] = [];
    simulateShuttle(s, 5, (_s, _t, ev) => void events.push(...ev));
    expect(events.some((e) => e.type === 'netCord')).toBe(true);
    expect(events.some((e) => e.type === 'net')).toBe(false);
    const floor = events.find((e) => e.type === 'floor');
    expect(floor?.type === 'floor' && floor.pos.z).toBeLessThan(0);
  });

  it('clears the net untouched above the top', () => {
    const s = { pos: v3(0, 2.5, 0.01), vel: v3(0, 0, -5) };
    const ev = stepShuttle(s, SHUTTLE.dt);
    expect(ev).toEqual([]);
    expect(s.pos.z).toBeLessThan(0.01);
  });
});
