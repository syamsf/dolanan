import { describe, expect, it } from 'vitest';
import { Held, OwnLine, Trips } from '../../src/core/ownLine.ts';

describe('round trips', () => {
  it('have a middle and a worst tenth, of the last ones only', () => {
    const t = new Trips(10);
    expect([t.n, t.median(), t.high()]).toEqual([0, null, null]);
    for (const ms of [900, 900, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]) t.add(ms);
    expect([t.n, t.median(), t.high()]).toEqual([10, 50, 100]);
    t.clear();
    expect(t.n).toBe(0);
  });
});

it('a word stands only once it has been so for 5 s, and goes in the same way', () => {
  const h = new Held(false);
  expect([h.tell(true, 0), h.tell(true, 4999), h.tell(true, 5000)]).toEqual([false, false, true]);
  expect([h.tell(false, 6000), h.tell(true, 8000), h.tell(false, 9000), h.tell(false, 13_999), h.tell(false, 14_000)]).toEqual([true, true, true, true, false]);
});

/** One question a second, answered after `ms`, with a picture every 16 ms; what it says in the end. A page that takes longer for a picture only hears of the answer after it. */
function after(ms: readonly number[], picture = 16) {
  const own = new OwnLine();
  let now = 0;
  let said = false;
  const run = (till: number): void => { for (; now < till; now += picture) own.frame(now); };
  ms.forEach((m, i) => {
    const heard = i * 1000 + (picture > 16 ? Math.ceil(m / picture) * picture : m);
    run(heard);
    own.answered(i * 1000, heard);
    said = own.unsteady(heard);
  });
  return { own, said, now: () => now };
}
const steady = (n: number, ms: number): number[] => Array.from({ length: n }, () => ms);
/** Every fifth one takes `more` longer. */
const wobbly = (n: number, ms: number, more: number): number[] => steady(n, ms).map((x, i) => (i % 5 === 0 ? x + more : x));

describe('this computer\u2019s own way to the server', () => {
  it('is the middle of the last answers, once there are a few', () => {
    expect(after(steady(4, 31)).own.ms).toBeNull();
    expect(after(steady(5, 31)).own.ms).toBe(31);
  });
  it('is unsteady when the worst tenth takes 30 ms more, or all of it 120 ms', () => {
    expect([after(steady(40, 31)).said, after(wobbly(40, 40, 29)).said, after(wobbly(40, 40, 30)).said]).toEqual([false, false, true]);
    expect([after(steady(40, 119)).said, after(steady(40, 120)).said]).toEqual([false, true]);
  });
  it('is not judged by a few answers, nor by one that was late', () => {
    expect(after(wobbly(19, 40, 90)).said).toBe(false);
    expect(after([...steady(39, 31), 900]).said).toBe(false);
  });
  it('is not to blame when the page itself was busy', () => {
    const slow = after(wobbly(40, 40, 90), 200); // 5 pictures a second
    expect([slow.said, slow.own.ms]).toEqual([false, null]);
  });
  it('is not judged by an answer to a page that nobody looked at', () => {
    const own = new OwnLine();
    own.frame(0);
    expect(own.answered(1000, 1300)).toBeNull();
    own.frame(1310);
    own.frame(1326);
    expect(own.answered(1000, 1330), 'asked before it was seen again').toBeNull();
    expect(own.answered(1320, 1340)).toBe(20);
  });
  it('begins anew after the line was lost', () => {
    const { own } = after(wobbly(40, 40, 90));
    own.clear();
    expect([own.ms, own.high, own.unsteady(60_000)]).toEqual([null, null, false]);
  });
});
