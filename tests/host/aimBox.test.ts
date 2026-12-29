import { afterEach, expect, it, vi } from 'vitest';
import { tabSecret } from '../../src/core/net.ts';
import { AimBox } from '../../src/host/aimBox.ts';

const AIM = { left: -25, middle: 35, right: 83 };
function store(first?: string) {
  const all = new Map<string, string>(first === undefined ? [] : [['aims', first]]);
  return { getItem: (k: string) => all.get(k) ?? null, setItem: (k: string, v: string) => { all.set(k, v); } };
}
afterEach(() => { vi.unstubAllGlobals(); });

it('keeps what a phone\u2019s aim is in a sport, also for the next visit', () => {
  const s = store();
  expect(new AimBox(() => s).keep('tennis', 'c1', AIM)).toBe(true);
  const box = new AimBox(() => s);
  expect([box.load('tennis', 'c1'), box.load('badminton', 'c1'), box.load('tennis', 'c2')]).toEqual([AIM, null, null]);
  const other = { left: -20, middle: 30, right: 80 };
  box.keep('tennis', 'c1', other);
  box.keep('badminton', 'c1', AIM);
  expect([box.load('tennis', 'c1'), box.load('badminton', 'c1')]).toEqual([other, AIM]);
  expect(box.keep('tennis', 'c1', null)).toBe(true);
  expect([box.load('tennis', 'c1'), box.load('badminton', 'c1')]).toEqual([null, AIM]);
});

it('keeps 50 phones, the ones used last', () => {
  const box = new AimBox(((s) => () => s)(store()));
  for (let i = 0; i < 50; i++) box.keep('tennis', `c${i}`, AIM);
  expect(box.load('tennis', 'c0')).toEqual(AIM); // used again
  box.keep('tennis', 'c50', AIM);
  expect([box.load('tennis', 'c0'), box.load('tennis', 'c1'), box.load('tennis', 'c50')]).toEqual([AIM, null, AIM]);
});

it('does without where nothing can be kept, or rubbish is', () => {
  const forbidden = new AimBox(() => { throw new Error('SecurityError'); });
  expect([forbidden.keep('tennis', 'c1', AIM), forbidden.load('tennis', 'c1')]).toEqual([false, null]);
  const full = new AimBox(() => ({ getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } }));
  expect(full.keep('tennis', 'c1', AIM)).toBe(false);
  for (const rubbish of ['', '{', 'null', '7', '[]', '{"c1":7}', '[["c1",null]]', '[["c1",{"tennis":{"left":"x","middle":1,"right":2}}]]', '[["c1",{"tennis":{"left":1,"middle":2}}]]', '[7,["c1"]]']) {
    const box = new AimBox(((s) => () => s)(store(rubbish)));
    expect(box.load('tennis', 'c1'), rubbish).toBeNull();
    expect(box.keep('tennis', 'c1', AIM), rubbish).toBe(true);
    expect(box.load('tennis', 'c1'), rubbish).toEqual(AIM);
  }
  const box = new AimBox(((s) => () => s)(store()));
  expect(box.keep('tennis', 'c1', { ...AIM, left: NaN })).toBe(false);
  expect(box.load('tennis', 'c1')).toBeNull();
});

it('a page has a secret of its own also where nothing can be kept', () => {
  vi.stubGlobal('sessionStorage', { getItem: () => { throw new Error('SecurityError'); }, setItem: () => { throw new Error('SecurityError'); } });
  const mine = tabSecret('host');
  expect(mine).toMatch(/^[0-9a-f]{32}$/);
  expect(tabSecret('host'), 'the same each time: it is how it gets its room back').toBe(mine);
  expect(tabSecret('screen')).not.toBe(mine);
});
