import { describe, expect, it } from 'vitest';
import { BLACK, CHARMS, type Charm, type CharmId } from '../../../src/games/shell/charms.ts';
import { countAt, countSec, countShot, countWon, type GoodShot, type Step } from '../../../src/games/shell/score.ts';

const SHOT: GoodShot = { at: 'other', good: 1, spent: 0, used: 0, streak: 1, lastLamp: false, first: false, wins: false, gold: false, echoed: false, dare: null };
const hung = (...ids: CharmId[]): Charm[] => ids.map((id) => ({ id, grown: 0 }));
const steps = (s: Partial<GoodShot>, charms: Charm[]): Step[] => countShot({ ...SHOT, ...s }, charms).steps;

describe('each charm', () => {
  // the charm, a shot it works on, what it does, and one it does not
  it.each<[CharmId, Partial<GoodShot>, Omit<Step, 'charm'>, Partial<GoodShot>, number?]>([
    ['kendang', { at: 'self' }, { mul: 2 }, { at: 'other' }],
    ['kentongan', { at: 'other' }, { mul: 2 }, { at: 'self' }],
    ['kelereng', { spent: 3 }, { add: 30 }, { spent: 0 }],
    ['kerupuk', { used: 2 }, { add: 50 }, { used: 0 }],
    ['angklung', { streak: 4 }, { mul: 4 }, { streak: 0 }],
    ['kunang', { lastLamp: true }, { times: 2 }, { lastLamp: false }],
    ['payon', { first: true }, { times: 2 }, { first: false }],
    ['gong', { wins: true }, { times: 3 }, { wins: false }],
  ])('%s', (id, on, does, off) => {
    expect(steps(on, hung(id))).toEqual([{ charm: id, ...does }]);
    expect(steps(off, hung(id))).toEqual([]);
  });
  it('that grows counts as much as it has grown', () => {
    expect(steps({}, [{ id: 'celengan', grown: 35 }, { id: 'batik', grown: 2 }])).toEqual([{ charm: 'celengan', add: 35 }, { charm: 'batik', mul: 2 }]);
    expect(steps({}, hung('celengan', 'batik'))).toEqual([]);
  });
  it.each(['keranjang', 'payung', 'korek', 'sisa'] as const)('%s never counts', (id) => {
    expect(steps({ at: 'self', spent: 3, used: 3, streak: 3, lastLamp: true, first: true, wins: true }, hung(id))).toEqual([]);
  });
  it('is one of fifteen', () => { expect(new Set(CHARMS).size).toBe(15); });
  it('a black one is not among those for sale: the eclipse counts each good shot three times, the other two never', () => {
    expect(CHARMS.filter((id) => (BLACK as readonly CharmId[]).includes(id))).toEqual([]);
    for (const at of ['self', 'other'] as const) expect(steps({ at }, hung(...BLACK))).toEqual([{ charm: 'gerhana', times: 3 }]);
    expect(steps({}, hung('cermin', 'gerhana'))).toEqual([{ charm: 'cermin', times: 3 }, { charm: 'gerhana', times: 3 }]);
    for (const id of ['sumur', 'lintah'] as const) expect(steps({}, hung('cermin', id))).toEqual([]);
  });
});

it('works from left to right, so that the order matters', () => {
  const s = { ...SHOT, at: 'self', good: 0.4, first: true } as const;
  expect(countShot(s, hung('kendang', 'payon'))).toMatchObject({ base: 50, mul: 3, total: 500 });
  expect(countShot(s, hung('payon', 'kendang')).total).toBe(400);
});

describe('the mirror', () => {
  it('does what the charm at its right does', () => {
    expect(steps({ at: 'self' }, hung('cermin', 'kendang'))).toEqual([{ charm: 'cermin', mul: 2 }, { charm: 'kendang', mul: 2 }]);
    expect(steps({}, [{ id: 'cermin', grown: 0 }, { id: 'celengan', grown: 20 }])).toEqual([{ charm: 'cermin', add: 20 }, { charm: 'celengan', add: 20 }]);
  });
  it.each<[string, CharmId[]]>([['before one that does not count', ['cermin', 'keranjang']], ['as the last', ['kelereng', 'cermin']], ['alone', ['cermin']], ['when that one has nothing to say', ['cermin', 'kendang']]])('does nothing %s', (_, ids) => {
    expect(steps({}, hung(...ids))).toEqual([]);
  });
});

it('counts five charms in 2.5 s, and a great many points right', () => {
  const c = countShot({ at: 'self', good: 0.2, spent: 7, used: 5, streak: 12, lastLamp: true, first: true, wins: true, gold: false, echoed: false, dare: null }, hung('kelereng', 'angklung', 'cermin', 'gong', 'kunang'));
  expect(c.total).toBe((50 + 70) * (5 + 12) * 3 * 3 * 2);
  expect(countSec(c)).toBeLessThanOrEqual(2.5);
  expect(countAt(c, countSec(c))).toEqual({ points: 120, mul: 306, done: 5, total: c.total });
  const big = countWon({ pot: 6_172_639, lamps: 0, double: true });
  expect(big.total).toBe((6_172_639 + 200) * 2);
  expect(countSec(big)).toBeLessThanOrEqual(2.5);
});

it('gives 200 for a round won and 100 a lamp, and doubles all of it', () => {
  expect(countWon({ pot: 500, lamps: 3, double: false })).toEqual({ base: 500, mul: 1, steps: [{ charm: 'roundWon', add: 200 }, { charm: 'lampsLit', add: 300 }], total: 1000 });
  const c = countWon({ pot: 500, lamps: 3, double: true });
  expect([c.steps.at(-1), c.total]).toEqual([{ charm: 'doubled', times: 2 }, 2000]);
});
