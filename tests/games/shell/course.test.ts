import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import { NormalCourse, RunCourse, type Fired } from '../../../src/games/shell/course.ts';
import { NORMAL } from '../../../src/games/shell/rules.ts';

const FIRED: Fired = { at: 'other', good: 0.5, first: false, wins: false, spent: 1, used: 0, lastLamp: false, gold: false, echoed: false, dare: null };

describe('the normal match', () => {
  it('is three rounds, and the third one decides', () => {
    const c = new NormalCourse('normal', 1, []);
    expect(c.begin().rules).toBe(NORMAL[1]);
    expect(c.called(true)).toEqual({ key: 'winRound', last: false });
    expect(c.next()).toBe('round');
    expect(c.next()).toBe('round');
    expect(c.round).toBe(3);
    expect(c.called(false)).toEqual({ key: 'loseMatch', last: true });
    expect(c.next()).toBe('over');
  });
  it('counts no shot, and has nothing to do with a record', () => {
    const c = new NormalCourse('normal', 1, []);
    expect(c.shot(FIRED)).toBeNull();
    expect(c.tipped()).toBeNull();
    expect(c.ending(true)).not.toHaveProperty('best');
  });
});

describe('a run', () => {
  const at = (own: ConstructorParameters<typeof RunCourse>[2] = {}): RunCourse => new RunCourse('normal', createRng(1), own);
  it('goes to the stall after a round, asks after a night, and is over with a round lost', () => {
    const c = at();
    c.begin();
    c.add(c.end(true, 2, 0)!, 'round');
    expect(c.next(true)).toBe('stall');
    c.run.round = 3;
    c.begin();
    c.add(c.end(true, 1, 0)!, 'round');
    expect(c.next(true)).toBe('ask');
    expect(c.run.won).toBe(1);
    c.goOn();
    expect(c.run).toMatchObject({ night: 2, round: 1 });
    expect(c.end(false, 0, 3)).toBeNull();
    expect(c.next(false)).toBe('over');
    expect(c.points).toBe(0);
    expect(c.ending(false).best).toEqual([{ key: 'points', value: 0 }, { key: 'night', value: 1 }]);
  });
  it('counts what went well, and forgets how many in a row at a lamp lost', () => {
    const c = at();
    const add = (): void => { c.add(c.shot(FIRED)!, 'shot'); };
    add();
    add();
    expect(c.run.streak).toBe(2);
    c.hit(0, true);
    expect(c.run.streak, 'the umbrella kept it').toBe(2);
    c.hit(1, false);
    expect(c.run.streak).toBe(0);
    add();
    expect(c.shot(null)).toBeNull();
    expect(c.run.streak).toBe(0);
    expect(c.points).toBeGreaterThan(0);
  });
  it('counts a shell tipped out only with the leftover tea', () => {
    expect(at().tipped(FIRED)).toBeNull();
    expect(at({ charms: [{ id: 'sisa', grown: 0 }] }).tipped(FIRED)!.total).toBeGreaterThan(0);
  });
  it('gives the player one thing more with the basket, and Dalang more from night to night', () => {
    expect(at().more[0]).toBe(0);
    expect(at({ charms: [{ id: 'keranjang', grown: 0 }] }).more[0]).toBe(1);
    expect(at({ night: 7 }).more[1]).toBeGreaterThan(at().more[1]!);
  });
});
