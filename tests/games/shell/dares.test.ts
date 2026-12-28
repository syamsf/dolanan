import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import { breaks, kept, offers, type Dare } from '../../../src/games/shell/dares.ts';

const N = 20_000;
const all = (o: Parameters<typeof offers>[0]): (Dare | null)[] => { const rng = createRng(5); return Array.from({ length: N }, () => offers(o, rng)); };

describe('a dare', () => {
  it('is offered about every other time, either one as often', () => {
    const got = all({ load: 2, things: 1 });
    const n = (d: Dare): number => got.filter((x) => x === d).length / N;
    expect(n('self') + n('bare')).toBeCloseTo(0.55, 1);
    expect(n('self')).toBeCloseTo(n('bare'), 1);
  });
  it.each([[{ load: 1, things: 9 }], [{ load: 2, things: 0 }], [{ load: 5, things: 0 }]])('is not with %j', (o) => { expect(all(o).every((x) => x === null)).toBe(true); });
  it.each<[Dare, Parameters<typeof breaks>[1], boolean]>([
    ['self', { do: 'shoot', self: true }, false], ['self', { do: 'shoot', self: false }, true], ['self', { do: 'use' }, false],
    ['bare', { do: 'shoot', self: true }, false], ['bare', { do: 'shoot', self: false }, false], ['bare', { do: 'use' }, true],
  ])('%s, and then %j: broken %s', (d, act, is) => { expect(breaks(d, act)).toBe(is); });
  it('is over with the first shot, or with the load', () => {
    expect([kept('self', 'shot'), kept('bare', 'shot'), kept('self', 'load'), kept('bare', 'load')]).toEqual([null, 'bare', null, null]);
  });
});
