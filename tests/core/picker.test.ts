import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GamePicker } from '../../src/core/picker.ts';

interface G { id: string; name: string; load?: () => Promise<void> }
/** A game whose files come when the test says so; `fail`: this time they do not. */
function slow(id: string) {
  const asked: { done(): void; fail(): void }[] = [];
  const load = vi.fn(() => new Promise<void>((yes, no) => { asked.push({ done: yes, fail: () => no(new Error('offline')) }); }));
  return { id, name: id, load, done: () => asked.at(-1)!.done(), fail: () => asked.at(-1)!.fail() };
}
const flush = (): Promise<unknown> => vi.advanceTimersByTimeAsync(0);

beforeEach(() => { vi.useFakeTimers(); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

function picker(first: G = { id: 'tennis', name: 'tennis' }) {
  const changed = vi.fn();
  return { p: new GamePicker<G>(first, changed), changed };
}

describe('GamePicker', () => {
  it('counts a pick at once', () => {
    const { p, changed } = picker();
    const golf = slow('golf');
    p.pick(golf);
    expect([p.chosen.id, p.note, changed.mock.calls.length, golf.load.mock.calls.length]).toEqual(['golf', { key: 'getting', parts: { game: 'golf' } }, 1, 0]);
    p.pick(golf);
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('fetches one of ten that are clicked quickly, when it is quiet', async () => {
    const { p } = picker();
    const ten = Array.from({ length: 10 }, (_, i) => slow(`g${i}`));
    for (const g of ten) { p.pick(g); await vi.advanceTimersByTimeAsync(100); }
    await vi.advanceTimersByTimeAsync(499);
    expect(ten.map((g) => g.load.mock.calls.length)).toEqual(Array(10).fill(0));
    await vi.advanceTimersByTimeAsync(1);
    expect(ten.map((g) => g.load.mock.calls.length)).toEqual([...Array(9).fill(0), 1]);
    ten[9]!.done();
    await flush();
    expect(p.note).toBeNull();
  });

  it('fetches at once, and only once, when it is waited for', async () => {
    const { p, changed } = picker();
    const golf = slow('golf');
    p.pick(golf);
    const here = [p.whenHere(), p.whenHere()];
    await vi.advanceTimersByTimeAsync(5000);
    expect(golf.load).toHaveBeenCalledTimes(1);
    golf.done();
    expect(await Promise.all(here)).toEqual([true, true]);
    expect([p.note, changed.mock.calls.length]).toEqual([null, 2]);
    expect(await p.whenHere()).toBe(true);
    p.pick({ id: 'tennis', name: 'tennis' });
    p.pick(golf); // it is here already
    expect(p.note).toBeNull();
    await vi.advanceTimersByTimeAsync(5000);
    expect(golf.load).toHaveBeenCalledTimes(1);
  });

  it('has a game with nothing to load at once', async () => {
    const { p } = picker();
    expect([p.note, await p.whenHere()]).toEqual([null, true]);
    p.pick({ id: 'darts', name: 'darts' });
    expect([p.note, await p.whenHere()]).toEqual([null, true]);
  });

  it('tries again every 3 s for as long as it is chosen, and says so', async () => {
    const { p } = picker();
    const golf = slow('golf');
    p.pick(golf);
    const here = p.whenHere();
    await flush();
    golf.fail();
    await flush();
    expect(p.note).toEqual({ key: 'retrying', parts: { game: 'golf' } });
    await vi.advanceTimersByTimeAsync(2999);
    expect(golf.load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    golf.fail();
    await vi.advanceTimersByTimeAsync(3000);
    golf.done();
    expect(await here).toBe(true);
    expect([p.note, golf.load.mock.calls.length]).toEqual([null, 3]);
  });

  it('lets whoever waits go when another is picked, and the old files change nothing', async () => {
    const { p, changed } = picker();
    const [golf, darts] = [slow('golf'), slow('darts')];
    p.pick(golf);
    const here = p.whenHere();
    p.pick(darts);
    expect(await here).toBe(false);
    const calls = changed.mock.calls.length;
    golf.done();
    await flush();
    expect([p.chosen.id, p.note, changed.mock.calls.length]).toEqual(['darts', { key: 'getting', parts: { game: 'darts' } }, calls]);
  });

  it('lets them go when they do not want to wait any more, and still gets it ready', async () => {
    const { p } = picker();
    const golf = slow('golf');
    p.pick(golf);
    const here = p.whenHere();
    p.letGo();
    expect(await here).toBe(false);
    golf.done();
    await flush();
    expect([p.chosen.id, p.note, golf.load.mock.calls.length]).toEqual(['golf', null, 1]);
  });
});
