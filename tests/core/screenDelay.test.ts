import { describe, expect, it } from 'vitest';
import { ScreenDelayTest, loadScreenDelay, saveScreenDelay, screenDelayMs } from '../../src/core/screenDelay.ts';

describe('the screen delay setting', () => {
  it('goes from 0 to 200 ms in steps of 10', () => {
    expect([-30, 0, 14, 15, 200, 999, NaN].map(screenDelayMs)).toEqual([0, 0, 10, 20, 200, 200, 0]);
  });

  it('is kept in the browser, and is 0 when nothing usable is there', () => {
    const kept = new Map<string, string>();
    const store = () => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
    expect(loadScreenDelay(store)).toBe(0);
    saveScreenDelay(store, 40);
    expect(loadScreenDelay(store)).toBe(40);
    for (const k of kept.keys()) kept.set(k, 'nonsense');
    expect(loadScreenDelay(store)).toBe(0);
  });

  it('works without storage', () => {
    const blocked = (): never => { throw new DOMException('blocked', 'SecurityError'); };
    expect(loadScreenDelay(blocked)).toBe(0);
    expect(() => saveScreenDelay(blocked, 40)).not.toThrow();
  });
});

describe('measuring the screen delay', () => {
  const START = 5000;
  const END = START + 20 * 1500;
  const at = (beat: number, late: number, power = 0.8, side: 'fore' | 'back' = 'fore') => ({ ms: START + beat * 1500 + late, power, side });
  /** Swings on beats 1, 2, 3 ..., each `late[i]` ms after it. */
  const swings = (late: number[]): ScreenDelayTest => {
    const t = new ScreenDelayTest(START);
    late.forEach((ms, i) => t.swing('sam', at(i + 1, ms)));
    return t;
  };

  it('takes the middle of eight swings after two to find the rhythm', () => {
    expect(swings([400, -300, 60, 80, 70, 90, 60, 80, 70]).result(END)).toBeNull();
    const t = swings([400, -300, 60, 80, 70, 90, 60, 80, 70, 500, 500]);
    expect(t.done).toBe(8);
    expect(t.result(END)).toBe(80);
  });

  it('is 0 for somebody who swings a little ahead of the picture', () => {
    expect(swings([0, 0, -40, -30, -50, -20, -40, -30, -10, -40]).result(END)).toBe(0);
  });

  it('gives no number when the swings are uneven, or too far off to be the screen', () => {
    expect(swings([0, 0, -200, 150, 0, 220, -180, 90, -90, 200]).result(END)).toBe('unsure');
    expect(swings(new Array(10).fill(300)).result(END)).toBe('unsure'); // waits for the rings to meet, then swings
    expect(swings(new Array(10).fill(-250)).result(END)).toBe('unsure');
  });

  it('counts the real swing, not the wind-up before it, also on the last beat', () => {
    const t = new ScreenDelayTest(START);
    for (let beat = 1; beat <= 10; beat++) {
      t.swing('sam', at(beat, -170, 0.3, 'back'));
      expect(t.result(START + beat * 1500 + 60)).toBeNull();
      t.swing('sam', at(beat, 80));
      t.swing('sam', at(beat, 400, 0.4, 'back')); // the arm coming back
    }
    expect(t.result(END)).toBe(80);
  });

  it('is not held up by somebody else who swung first', () => {
    const t = new ScreenDelayTest(START);
    t.swing('alex', at(1, 0));
    t.swing('alex', at(3, 200));
    for (let beat = 3; beat <= 10; beat++) t.swing('sam', at(beat, 50));
    t.swing('alex', at(11, 200));
    expect(t.result(END)).toBe(50);
  });

  it('closes the ring on every beat', () => {
    const t = new ScreenDelayTest(START);
    expect(t.ring(START)).toBe(1);
    expect(t.ring(START + 750)).toBeCloseTo(0.5);
    expect(t.ring(START + 1499)).toBeLessThan(0.01);
    expect(t.ring(START - 10)).toBeLessThan(0.01); // a frame can be stamped just before the start
  });
});
