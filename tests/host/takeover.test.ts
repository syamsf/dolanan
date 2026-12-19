import { describe, expect, it } from 'vitest';
import { Takeover } from '../../src/host/takeover.ts';

describe('Takeover', () => {
  it('a human leaving pauses; after 10 s the slot goes to the AI and the pause ends', () => {
    const t = new Takeover([0, 2]);
    t.leave(0, 1000);
    expect(t.paused).toBe(true);
    expect(t.waiting()).toEqual([{ slot: 0, deadline: 11_000 }]);
    expect(t.tick(10_999)).toEqual([]);
    expect(t.paused).toBe(true);
    expect(t.tick(11_000)).toEqual([0]);
    expect(t.paused).toBe(false);
    expect(t.isHuman(0)).toBe(false);
  });

  it('rejoining before the deadline unpauses and keeps the slot human', () => {
    const t = new Takeover([0]);
    t.leave(0, 0);
    t.rejoin(0);
    expect(t.paused).toBe(false);
    expect(t.isHuman(0)).toBe(true);
    expect(t.tick(20_000)).toEqual([]);
    expect(t.promote('serveWait')).toEqual([]);
  });

  it('rejoining after the takeover returns the slot to the human at the next serveWait only', () => {
    const t = new Takeover([0]);
    t.leave(0, 0);
    t.tick(10_000);
    t.rejoin(0);
    expect(t.isHuman(0)).toBe(false);
    expect(t.promote('rally')).toEqual([]);
    expect(t.promote('pointOver')).toEqual([]);
    expect(t.promote('serveWait')).toEqual([0]);
    expect(t.isHuman(0)).toBe(true);
    expect(t.promote('serveWait')).toEqual([]);
  });

  it('stays paused while any player is still awaited', () => {
    const t = new Takeover([0, 1, 2]);
    t.leave(0, 0);
    t.leave(2, 4000);
    t.rejoin(0);
    expect(t.paused).toBe(true);
    expect(t.tick(14_000)).toEqual([2]);
    expect(t.paused).toBe(false);
  });

  it('leaving an AI slot does nothing; leaving while a return is pending cancels it without pausing', () => {
    const t = new Takeover([0]);
    t.leave(2, 0);
    expect(t.paused).toBe(false);
    t.leave(0, 0);
    t.tick(10_000);
    t.rejoin(0);
    t.leave(0, 12_000);
    expect(t.paused).toBe(false);
    expect(t.promote('serveWait')).toEqual([]);
  });

  it('a new phone taking an AI slot mid-match becomes human at the next serveWait', () => {
    const t = new Takeover([0]);
    t.rejoin(1);
    expect(t.isPending(1)).toBe(true);
    expect(t.promote('serveWait')).toEqual([1]);
  });

  it('a second leave of an awaited player keeps the original deadline', () => {
    const t = new Takeover([0]);
    t.leave(0, 0);
    t.leave(0, 5000);
    expect(t.waiting()).toEqual([{ slot: 0, deadline: 10_000 }]);
  });
});
