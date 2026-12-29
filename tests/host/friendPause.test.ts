import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FriendPause } from '../../src/host/friendPause.ts';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it('fetches one of ten that the host clicks through, when it is quiet', () => {
  const fetch = vi.fn();
  const p = new FriendPause(fetch);
  for (let i = 0; i < 10; i++) { p.told(`g${i}`); vi.advanceTimersByTime(100); }
  p.told('g9'); // it is told again whenever anything else changes
  vi.advanceTimersByTime(499);
  expect(fetch).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(fetch.mock.calls).toEqual([['g9']]);
  p.told('g9');
  vi.advanceTimersByTime(5000);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('waits no longer when the match begins, or the one that is there is chosen again', () => {
  const fetch = vi.fn();
  const p = new FriendPause(fetch);
  p.told('g1');
  p.drop();
  vi.advanceTimersByTime(5000);
  expect(fetch).not.toHaveBeenCalled();
  p.told('g1');
  vi.advanceTimersByTime(600);
  expect(fetch).toHaveBeenCalledTimes(1);
});
