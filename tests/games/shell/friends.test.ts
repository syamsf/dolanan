import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import { FriendsCourse } from '../../../src/games/shell/course.ts';
import { beginner, newTable, NORMAL, startRound } from '../../../src/games/shell/rules.ts';

describe('who wins between two', () => {
  const course = (seed = 1): FriendsCourse => new FriendsCourse(createRng(seed), ['Ann', 'Budi']);
  it('two to nothing ends it after round 2', () => {
    const c = course();
    expect(c.begin()).toMatchObject({ rules: NORMAL[1], call: { key: 'roundCall', parts: { r: 1 } }, say: { key: 'f_begins' } });
    expect(c.called(1)).toEqual({ key: 'f_round', parts: { name: 'Budi' }, last: false });
    expect([c.end(1, 2, 0), c.next(1), c.round, c.wins]).toEqual([null, 'round', 2, [0, 1]]);
    expect(c.begin().rules).toBe(NORMAL[2]);
    expect(c.called(1)).toEqual({ key: 'f_match', parts: { name: 'Budi' }, last: true });
    expect([c.next(1), c.wins]).toEqual(['over', [0, 2]]);
    expect(c.ending(1).ending).toEqual({ title: { key: 'f_match', parts: { name: 'Budi' } }, lines: [{ key: 'f_score', parts: { name: 'Budi', n: 2, name2: 'Ann', m: 0 } }] });
    expect([0, 1].map((i) => c.farewell(i))).toEqual([{ key: 'f_endLose', parts: { n: 0, m: 2 } }, { key: 'f_endWin', parts: { n: 2, m: 0 } }]);
  });
  it('at one each the third round decides, with the dark', () => {
    const c = course();
    c.begin();
    c.next(0);
    c.begin();
    expect([c.called(1).last, c.next(1), c.round]).toEqual([false, 'round', 3]);
    expect(c.begin().rules).toMatchObject({ dark: true });
    expect([c.called(0).last, c.next(0), c.wins]).toEqual([true, 'over', [2, 1]]);
  });
  it('round 1 begins by lot, each as often, and then whoever lost the last one', () => {
    const first = Array.from({ length: 2000 }, (_, seed) => course(seed).begin().first!);
    const share = first.filter((x) => x === 0).length / 2000;
    expect(share).toBeGreaterThan(0.45);
    expect(share).toBeLessThan(0.55);
    for (const by of [0, 1]) {
      const c = course();
      c.begin();
      c.next(by);
      expect(c.begin()).toMatchObject({ first: 1 - by, say: { key: 'f_begins', parts: { name: ['Ann', 'Budi'][1 - by] } } });
    }
  });
  it('counts no points', () => {
    const c = course();
    expect([c.points, c.shot({} as never), c.tipped({} as never), c.charms, c.more]).toEqual([0, null, null, [], []]);
  });
});

it('who begins a load is the first seat, unless a round says otherwise', () => {
  const t = newTable([0, 2]);
  expect(beginner(t)).toBe(0);
  startRound(t, NORMAL[2], {}, 1);
  expect(beginner(t)).toBe(2);
  startRound(t, NORMAL[2]);
  expect(beginner(t)).toBe(0);
});
