import { describe, expect, it } from 'vitest';
import { SwingSense } from '../../src/core/steer.ts';

/** A level swing: pointing `head`, its tip going round to the left (a forehand) or to the right. */
const fore = (head: number, side: 'fore' | 'back' = 'fore') => ({ side, tip: 0, head, way: head - 90 });
const back = (head: number, side: 'fore' | 'back' = 'back') => ({ side, tip: 0, head, way: head + 90 });
const used = (...at: number[]): SwingSense => {
  const s = new SwingSense();
  for (const a of at) s.read(fore(a));
  return s;
};

describe('SwingSense', () => {
  it('goes left and right of the middle of the last swings', () => {
    expect(used(40, 40, 40).read(fore(85)).steer).toBeCloseTo(1);
    expect(used(40, 40, 40).read(fore(17.5)).steer).toBeCloseTo(-0.5);
    expect(used(40, 40, 40).read(fore(150)).steer).toBe(1);
  });

  it('goes straight until it knows the middle', () => {
    const s = new SwingSense();
    expect([0, 60, -60].map((a) => s.read(fore(a)).steer)).toEqual([0, 0, 0]);
    expect(s.read(fore(45)).steer).toBeCloseTo(1);
  });

  it('works across the back of the compass', () => {
    expect(used(175, -175, 180).read(fore(-157.5)).steer).toBeCloseTo(0.5);
  });

  it('finds a new middle when the player or the compass turns', () => {
    const s = used(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    for (let i = 0; i < 12; i++) s.read(fore(120));
    expect(s.read(fore(120)).steer).toBeCloseTo(0);
  });

  it('reads the side from the swing, whichever side of the phone is in front', () => {
    const s = new SwingSense();
    expect(s.read(fore(0, 'back')).side).toBe('fore');
    expect(s.read(back(0, 'fore')).side).toBe('back');
    expect(s.read(fore(0, 'fore')).side).toBe('fore');
  });

  it('on a steep swing goes by how the phone was held last', () => {
    const steep = { side: 'back', tip: 80, head: 5, way: 0 } as const;
    expect(new SwingSense().read(steep).side).toBe('back');
    const s = new SwingSense();
    s.read(fore(0, 'back')); // held the other way round
    expect(s.read(steep).side).toBe('fore');
  });

  it('has one middle for forehand, backhand and overhead', () => {
    const s = used(40, 40, 40);
    expect(s.read(back(-70)).steer).toBeCloseTo(0);
    expect(s.read({ side: 'fore', tip: 80, head: 170, way: -50 }).steer).toBeCloseTo(0);
    expect(s.read({ side: 'fore', tip: 80, head: 170, way: -27.5 }).steer).toBeCloseTo(0.5);
  });

  it('sends an overhead where its tip travels, though that hardly goes to either side of the racket', () => {
    // The racket points forward or, further back in the swing, the opposite way; which side of it the tip passes is chance.
    for (const head of [-50, 130]) for (const off of [-20, -4, 4, 20]) for (const side of ['fore', 'back'] as const) {
      const s = used(40, 40, 40);
      expect(s.read({ side, tip: 60, head: head + off, way: -50 })).toEqual({ side, steer: expect.closeTo(0) });
      expect(s.read({ side, tip: 50, head: head + 22.5 + off, way: -27.5 }).steer).toBeCloseTo(0.5);
      expect(s.read({ side: 'back', tip: 80, head: 0, way: 0 }).side).toBe('back'); // nor does it say how the phone is held
    }
  });

  it('does not count the arm going back before a swing', () => {
    const s = new SwingSense();
    for (let i = 0, t = 0; i < 12; i++, t += 2000) {
      s.read({ ...back(60), t, power: 0.4 });
      expect(s.read({ ...fore(60), t: t + 300, power: 0.9 }).steer).toBeCloseTo(0);
    }
    expect(s.read({ ...fore(105), t: 30000, power: 0.9 }).steer).toBeCloseTo(1);
  });

  it('says nothing about a phone that says nothing, and leaves a keyboard alone', () => {
    expect(new SwingSense().read({ side: 'back', tip: 10 })).toEqual({ side: 'back' });
    expect(new SwingSense().read({ side: 'auto' })).toEqual({ side: 'auto' });
  });
});
