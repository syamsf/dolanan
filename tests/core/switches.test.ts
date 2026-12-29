import { describe, expect, it } from 'vitest';
import { loadSwitch, saveSwitch } from '../../src/core/switches.ts';

const kept = () => {
  const all = new Map<string, string>();
  return { all, store: () => ({ getItem: (k: string) => all.get(k) ?? null, setItem: (k: string, v: string) => void all.set(k, v) }) };
};

describe('what is turned on or off in this browser', () => {
  it('begins as it is for everyone: fps and ping are shown, and the match does not stand still for swings', () => {
    const { store } = kept();
    expect(loadSwitch(store, 'showStats')).toBe(true);
    expect(loadSwitch(store, 'standStill')).toBe(false);
    expect(loadSwitch(store, 'slowCard')).toBe(false);
    expect(loadSwitch(store, 'slowMatch')).toBe(false);
  });

  it('is kept, each by itself, and nonsense is as if nothing was kept', () => {
    const { all, store } = kept();
    saveSwitch(store, 'showStats', false);
    saveSwitch(store, 'standStill', true);
    expect([loadSwitch(store, 'showStats'), loadSwitch(store, 'standStill')]).toEqual([false, true]);
    saveSwitch(store, 'showStats', true);
    expect([loadSwitch(store, 'showStats'), loadSwitch(store, 'standStill')]).toEqual([true, true]);
    for (const k of all.keys()) all.set(k, 'nonsense');
    expect([loadSwitch(store, 'showStats'), loadSwitch(store, 'standStill')]).toEqual([true, false]);
  });

  it('works without storage', () => {
    const blocked = (): never => { throw new DOMException('blocked', 'SecurityError'); };
    expect([loadSwitch(blocked, 'showStats'), loadSwitch(blocked, 'standStill')]).toEqual([true, false]);
    expect(() => saveSwitch(blocked, 'standStill', true)).not.toThrow();
  });
});
