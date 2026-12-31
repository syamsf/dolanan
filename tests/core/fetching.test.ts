import { afterEach, describe, expect, it, vi } from 'vitest';
import { untilFetched } from '../../src/core/fetching.ts';
import { again, NoCode } from '../../src/core/fetching.ts';

describe('untilFetched', () => {
  afterEach(() => vi.restoreAllMocks());

  it('has a sport with nothing to load at once', async () => {
    expect(await untilFetched({ name: 'Bowling' }, () => true, () => { throw new Error('nothing failed'); })).toBe(true);
  });

  it('says so when it fails, and tries again by itself until it is there', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let tries = 0;
    let failed = 0;
    const load = (): Promise<void> => (++tries < 3 ? Promise.reject(new Error('offline')) : Promise.resolve());
    expect(await untilFetched({ name: 'Tennis', load }, () => true, () => failed++, 1)).toBe(true);
    expect([tries, failed]).toEqual([3, 2]);
  });

  it('gives up once another is wanted, also when that is while it loads', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let wanted = true;
    let tries = 0;
    const offline = { name: 'Tennis', load: () => { tries++; return Promise.reject(new Error('offline')); } };
    expect(await untilFetched(offline, () => wanted, () => { wanted = false; }, 1)).toBe(false);
    expect(tries).toBe(1);
    wanted = true;
    expect(await untilFetched({ name: 'Tennis', load: async () => { wanted = false; } }, () => wanted, () => {})).toBe(false);
  });
});

it('loads the page again when the code of a game cannot be fetched a second time, and not for its other files', async () => {
  let loads = 0;
  again.load = async () => { loads++; };
  const after = (n: number, err: Error): (() => Promise<void>) => { let k = 0; return async () => { if (k++ < n) throw err; }; };
  await untilFetched({ name: 'X', load: after(1, new NoCode('x')) }, () => true, () => {}, 1);
  expect(loads).toBe(0);
  await untilFetched({ name: 'X', load: after(2, new NoCode('x')) }, () => true, () => {}, 1);
  expect(loads).toBe(1);
  await untilFetched({ name: 'X', load: after(5, new Error('a picture')) }, () => true, () => {}, 1);
  expect(loads).toBe(1);
  again.load = null;
});
