import { describe, expect, it } from 'vitest';
import { GamePicker } from '../../src/core/picker.ts';

/** A sport whose loading is finished, or fails, when the test says so. */
function slow(id: string) {
  let done = (): void => {};
  let fail = (): void => {};
  const loaded = new Promise<void>((yes, no) => { done = yes; fail = () => no(new Error('offline')); });
  return { id, name: id === 'bowling' ? 'Bowling' : id, load: () => loaded, done, fail };
}
const settle = (): Promise<void> => new Promise((r) => setTimeout(r));

function picker() {
  const used: string[] = [];
  let changes = 0;
  const p = new GamePicker<{ id: string; name: string; load?: () => Promise<void> }>((g) => used.push(g.id), () => changes++);
  return { p, used, changes: () => changes };
}

describe('GamePicker', () => {
  it('uses a sport with nothing to load at once', () => {
    const { p, used } = picker();
    p.pick({ id: 'tennis', name: 'Tennis' });
    expect(used).toEqual(['tennis']);
    expect(p.loading).toBeNull();
  });

  it('uses one that loads only once it has, and says so meanwhile', async () => {
    const { p, used, changes } = picker();
    const bowling = slow('bowling');
    p.pick(bowling);
    expect(used).toEqual([]);
    expect(p.loading?.id).toBe('bowling');
    expect(p.note).toEqual({ key: 'getting', parts: { game: 'Bowling' } });
    expect(changes()).toBe(1);
    bowling.done();
    await settle();
    expect(used).toEqual(['bowling']);
    expect(p.note).toBeNull();
  });

  it('forgets about it when another is picked meanwhile', async () => {
    const { p, used } = picker();
    const bowling = slow('bowling');
    p.pick(bowling);
    p.pick({ id: 'tennis', name: 'Tennis' });
    bowling.done();
    await settle();
    expect(used).toEqual(['tennis']);
    expect(p.loading).toBeNull();
  });

  it('keeps the old sport when loading fails, says so, and can try again', async () => {
    const { p, used, changes } = picker();
    const bowling = slow('bowling');
    p.pick(bowling);
    bowling.fail();
    await settle();
    expect(used).toEqual([]);
    expect(p.loading).toBeNull();
    expect(p.note).toEqual({ key: 'notLoaded', parts: { game: 'Bowling' } });
    expect(changes()).toBe(2);
    p.pick({ ...bowling, load: async () => {} });
    await settle();
    expect(used).toEqual(['bowling']);
    expect(p.note).toBeNull();
  });
});

describe('GamePicker.drop', () => {
  it('stays with the one from before, and says nothing about it', async () => {
    const { p, used } = picker();
    const bowling = slow('bowling');
    p.pick(bowling);
    p.drop();
    expect([p.loading, p.note]).toEqual([null, null]);
    bowling.done();
    await settle();
    expect(used).toEqual([]);
  });
});
