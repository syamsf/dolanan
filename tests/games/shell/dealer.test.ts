import { describe, expect, it } from 'vitest';
import { decide } from '../../../src/games/shell/dealer.ts';
import { make, phase, run, see, turnOf, until } from './play.ts';

describe('Dalang', () => {
  it('shoots where it is most likely to be good for him', () => {
    expect([decide(0.6, 0).self, decide(0.4, 0).self, decide(1, 0.9).self, decide(0, 0).self]).toEqual([false, true, false, true]);
  });
  it('tosses a coin at even odds', () => {
    expect(decide(0.5, 0.2).self).not.toBe(decide(0.5, 0.8).self);
  });
  it('waits longer the less sure he is, and it shows', () => {
    const secs = [1, 0.8, 0.6, 0.5].map((p) => decide(p, 0).sec);
    expect(secs[0]).toBeCloseTo(1.2);
    expect(secs[3]).toBeCloseTo(2.5);
    expect([...secs].sort((a, b) => a - b)).toEqual(secs);
    expect([decide(0, 0), decide(1, 0), decide(0.75, 0), decide(0.6, 0), decide(0.5, 0)].map((d) => d.mood)).toEqual(['sure', 'sure', 'sure', 'think', 'think']);
  });
  it('does not know what he cannot know: with the unseen shells in another order he does the same', () => {
    // The first shell is fired at him; what is left of the same shells lies in another order.
    const plays = (rest: ('live' | 'blank')[], seed: number): string => {
      const m = make({ seed, load: [['blank', ...rest]] });
      until(m, turnOf(0));
      m.input(0, { kind: 'choose', what: 'at:2' });
      until(m, turnOf(2));
      const moods: string[] = [];
      let sec = 0;
      while (phase('turn')(see(m))) { m.step(1 / 60); sec++; moods.push(see(m).mood, see(m).say.key); }
      return JSON.stringify([see(m).aim, sec, moods]);
    };
    const asked = new Set<string>();
    for (let seed = 0; seed < 60; seed++) {
      const a = plays(['live', 'live', 'blank', 'blank'], seed);
      expect(plays(['blank', 'blank', 'live', 'live'], seed)).toBe(a);
      asked.add(JSON.stringify(JSON.parse(a)[0]));
    }
    expect(asked.size).toBe(2); // sometimes himself, sometimes you
  }, 30_000);
  it('does not hang on to the gun', () => {
    const m = make({ load: [['blank', 'live', 'live', 'blank', 'live']] });
    until(m, turnOf(0));
    m.input(0, { kind: 'choose', what: 'at:2' });
    until(m, turnOf(2));
    run(m, 2.6);
    expect(phase('turn')(see(m))).toBe(false);
  });
});
