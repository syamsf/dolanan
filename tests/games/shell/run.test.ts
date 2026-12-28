import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import { BLACK, HOOKS, type CharmId } from '../../../src/games/shell/charms.ts';
import { ITEMS, newTable, shoot, startRound, type RoundRules } from '../../../src/games/shell/rules.ts';
import { accept, endRound, goOn, missed, moreThings, newRun, nextOwn, nextRound, roundCount, type Run, tempts, wentWell } from '../../../src/games/shell/run.ts';

const start = (seed = 1): Run => newRun(createRng(seed));
const wears = (r: Run, ...ids: CharmId[]): Run => { r.charms = ids.map((id) => ({ id, grown: 0 })); return r; };
/** Wins the rounds that are left of this night, with so many lamps lit and things left. */
function night(r: Run, left = 0, seed = 5): void {
  const rng = createRng(seed);
  for (let end = false; !end;) {
    nextRound(r, rng);
    end = endRound(r, roundCount(r, 0), { left, saved: false });
  }
}
const SHOT = { at: 'other', good: 1, spent: 0, used: 0, lastLamp: false, first: false, wins: false, gold: false, echoed: false, dare: null } as const;

describe('a round', () => {
  it('has 2 to 4 lamps, 1 to 5 of all things a load, and nothing given', () => {
    const [rng, r] = [createRng(3), start()];
    const all: RoundRules[] = Array.from({ length: 1000 }, () => nextRound(r, rng).rules);
    expect([...new Set(all.map((x) => x.lamps))].sort()).toEqual([2, 3, 4]);
    expect([...new Set(all.map((x) => x.given))].sort()).toEqual([1, 2, 3, 4, 5]);
    for (const x of all) expect(x).toMatchObject({ kinds: ITEMS, loads: [], dark: false, keep: true });
  });
  it('has the mask only when it is the third', () => {
    const r = start();
    const masks = [1, 2, 3].map(() => { const { rules } = nextRound(r, createRng(1)); endRound(r, roundCount(r, 0), { left: 0, saved: false }); return rules.masks; });
    expect(masks).toEqual([[], [], r.masks]);
  });
  it('has what was bought for it, and only it', () => {
    const r = start();
    r.bought = { things: ['tea', 'saw'], lamp: true };
    expect(nextRound(r, createRng(1)).more).toMatchObject({ lamps: 1, things: ['tea', 'saw'] });
    expect(nextRound(r, createRng(1)).more).toMatchObject({ lamps: 0, things: [] });
  });
});

describe('gold and own shells', () => {
  it('gold comes from the second round of the first night on', () => {
    const r = start();
    const gold: boolean[] = [];
    for (let i = 0; i < 5; i++) {
      gold.push(nextRound(r, createRng(i)).rules.gold);
      if (endRound(r, roundCount(r, 0), { left: 0, saved: false })) goOn(r, createRng(i));
    }
    expect(gold).toEqual([false, true, true, true, true]);
  });
  it('one of the own ones, by chance, goes into each load, and stays', () => {
    const [r, rng] = [start(), createRng(2)];
    expect(nextOwn(r, rng)).toBeNull();
    r.own = ['salt', 'salt', 'echo'];
    const got = Array.from({ length: 3000 }, () => nextOwn(r, rng));
    expect(got.filter((x) => x === 'salt').length / 3000).toBeCloseTo(2 / 3, 1);
    expect([new Set(got).size, r.own]).toEqual([2, ['salt', 'salt', 'echo']]);
  });
});

describe('a bad bargain', () => {
  it('is offered 4 times in 10, each black charm as often, while there is a hook free, and once', () => {
    const [r, rng] = [start(), createRng(4)];
    const got = Array.from({ length: 6000 }, () => tempts(r, rng));
    expect(got.filter((x) => x !== null).length / 6000).toBeCloseTo(0.4, 1);
    for (const id of BLACK) expect(got.filter((x) => x === id).length / 6000).toBeCloseTo(0.4 / 3, 1);
    wears(r, 'kendang', 'gong', 'payon', 'korek', 'batik');
    expect(r.charms).toHaveLength(HOOKS);
    expect(Array.from({ length: 200 }, () => tempts(r, rng)).every((x) => x === null)).toBe(true);
    wears(r, 'kendang');
    accept(r, 'sumur');
    expect([r.charms.map((c) => c.id), r.debt]).toEqual([['kendang', 'sumur'], 1]);
    expect(Array.from({ length: 200 }, () => tempts(r, rng)).every((x) => x === null)).toBe(true);
  });
  it('costs a lamp in every round from then on, but never the last one', () => {
    const [r, rng] = [start(), createRng(9)];
    accept(r, 'gerhana');
    for (let i = 0; i < 40; i++) {
      r.bought.lamp = i % 3 === 0;
      const { rules, more } = nextRound(r, rng);
      const t = newTable([0, 2], rules);
      startRound(t, rules, more);
      const want = rules.lamps - 1 + (i % 3 === 0 ? 1 : 0);
      expect(t.seats.map((s) => [s.lamps, s.max])).toEqual([[want, want], [rules.lamps, rules.lamps]]);
      expect(want).toBeGreaterThanOrEqual(1);
      if (endRound(r, roundCount(r, 0), { left: 0, saved: false })) goOn(r, rng);
    }
    expect(r.debt).toBe(1);
  });
  it('the well gives four things more at every load, and the basket one', () => {
    const r = start();
    expect(moreThings(r)).toBe(0);
    accept(r, 'sumur');
    expect(moreThings(r)).toBe(4);
    wears(r, 'sumur', 'keranjang');
    expect(moreThings(r)).toBe(5);
  });
});

describe('nights', () => {
  it('have seven masks before one comes again, and never the same twice in a row', () => {
    for (let seed = 0; seed < 60; seed++) {
      const [r, rng] = [start(seed), createRng(seed + 100)];
      const masks = Array.from({ length: 21 }, () => { const { masks: all } = r; night(r); goOn(r, rng); return all; }).flat();
      for (const from of [0, 7, 14]) expect(new Set(masks.slice(from, from + 7)).size).toBe(7);
      masks.forEach((m, i) => { if (i > 0) expect(m).not.toBe(masks[i - 1]); });
    }
  });
  it('double what one has, from the second on', () => {
    const r = start();
    night(r);
    expect([r.pot, r.won, r.night]).toEqual([600, 1, 1]);
    goOn(r, createRng(1));
    expect([r.night, r.round, r.pot]).toEqual([2, 1, 600]);
    night(r);
    expect([r.pot, r.won]).toEqual([(600 + 600) * 2, 2]);
  });
});

describe('points', () => {
  it('come from shots that go well, and a row of them is broken by one that does not', () => {
    const r = wears(start(), 'angklung');
    expect([wentWell(r, SHOT), wentWell(r, SHOT)].map((c) => c.steps)).toEqual([[{ charm: 'angklung', mul: 1 }], [{ charm: 'angklung', mul: 2 }]]);
    missed(r);
    expect(wentWell(r, SHOT).steps).toEqual([{ charm: 'angklung', mul: 1 }]);
  });
  it('and with the round', () => {
    const r = wears(start(), 'angklung');
    wentWell(r, SHOT);
    endRound(r, roundCount(r, 1), { left: 0, saved: false });
    expect(wentWell(r, SHOT).steps).toEqual([{ charm: 'angklung', mul: 1 }]);
  });
  it('200 for a round, 100 a lamp', () => {
    const r = start();
    r.pot = 50;
    const c = roundCount(r, 3);
    endRound(r, c, { left: 0, saved: false });
    expect([c.total, r.pot]).toEqual([550, 550]);
  });
});

describe('charms that remember', () => {
  it('the piggy bank gets 5 for each thing that is left at the end of a round', () => {
    const r = wears(start(), 'celengan');
    night(r, 3);
    expect(r.charms[0]!.grown).toBe(45);
  });
  it('batik counts the bosses that were beaten since it was bought', () => {
    const r = start();
    night(r);
    goOn(r, createRng(1));
    wears(r, 'batik');
    night(r);
    expect(r.charms[0]!.grown).toBe(1);
  });
});

describe('the umbrella', () => {
  const table = (r: Run, lamps: number) => {
    const { rules, more } = nextRound(r, createRng(1));
    const t = newTable([0, 2], rules);
    startRound(t, { ...rules, lamps }, more);
    return t;
  };
  const hit = (t: ReturnType<typeof table>, sawn: boolean) => {
    t.shells = [{ id: 1, kind: 'live', turned: false, spare: null, sort: null }];
    t.sawn = sawn;
    return shoot(t, 2, 0, createRng(1));
  };
  it('saves one lamp a night, also the last one', () => {
    const r = wears(start(), 'payung');
    const t = table(r, 1);
    expect(hit(t, false)).toMatchObject({ lost: 0, saved: true, out: false });
    expect(hit(t, false)).toMatchObject({ lost: 1, saved: false, out: true });
  });
  it('saves one of two', () => {
    expect(hit(table(wears(start(), 'payung'), 4), true)).toMatchObject({ lost: 1, saved: true });
  });
  it('is open again the next night, not the next round', () => {
    const r = wears(start(), 'payung');
    endRound(r, roundCount(r, 0), { left: 0, saved: hit(table(r, 4), false).saved });
    expect(nextRound(r, createRng(1)).more.umbrella).toBe(false);
    night(r);
    goOn(r, createRng(1));
    expect(nextRound(r, createRng(1)).more.umbrella).toBe(true);
  });
  it('is nobody\u2019s who has none', () => { expect(nextRound(start(), createRng(1)).more).toMatchObject({ umbrella: false, lighter: false }); });
});
