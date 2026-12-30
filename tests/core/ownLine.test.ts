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
  it('is unsteady when the worst tenth takes 30 ms more, but not for being far away', () => {
    expect([after(steady(40, 31)).said, after(wobbly(40, 40, 29)).said, after(wobbly(40, 40, 30)).said]).toEqual([false, false, true]);
    expect(after(steady(40, 200)).said, 'nothing that helps an unsteady one helps here').toBe(false);
  });
  it('is not judged by a few answers, nor by one that was late', () => {
    expect(after(wobbly(19, 40, 90)).said).toBe(false);
    expect(after([...steady(39, 31), 900]).said).toBe(false);
  });
  it('is not to blame when the page itself was busy', () => {
    const slow = after(wobbly(40, 40, 90), 200); // 5 pictures a second
    expect([slow.said, slow.own.ms]).toEqual([false, null]);
  });
  it('is not to blame either when each picture takes a little too long, and an answer now and then has to wait for one', () => {
    for (const picture of [33, 40, 60]) for (const base of [31, 45, 60]) {
      const own = new OwnLine();
      let said = false;
      for (let i = 0, now = 0; now < 90_000; i++) {
        now += picture; // the page is busy all the time: it hears of an answer after the picture in which it came
        own.frame(now);
        const asked = Math.floor(now / 1000) * 1000 + ((i * 7) % picture);
        if (Math.floor((now - picture) / 1000) !== Math.floor(now / 1000)) own.answered(asked, asked + Math.ceil(base / picture) * picture + ((i * 13) % 3 === 0 ? picture : 0));
        said ||= own.unsteady(now);
      }
      expect(said, `${picture} ms a picture, ${base} ms there and back`).toBe(false);
    }
  });
  it('is not judged while something large comes over it, nor for a second after', () => {
    const own = new OwnLine();
    for (let now = 0; now <= 3000; now += 16) own.frame(now);
    own.distract(2900);
    expect([own.answered(2800, 2990), own.answered(2950, 2990)]).toEqual([null, 40]);
  });
  it('knows whether anybody looks at the page, and has for a while', () => {
    const own = new OwnLine();
    const run = (from: number, to: number): void => { for (let t = from; t <= to; t += 16) own.frame(t); };
    run(0, 2990);
    expect(own.watched(2990)).toBe(false);
    run(3006, 5000);
    expect([own.watched(5000), own.watched(9000)]).toEqual([true, false]);
    run(9000, 11_000);
    expect(own.watched(11_000), 'just back').toBe(false);
    run(11_016, 12_100);
    expect(own.watched(12_100)).toBe(true);
  });
  it('is calm only when it is known to be: else it may be what makes a phone look bad', () => {
    expect([after(steady(19, 31)).own.calm, after(steady(20, 31)).own.calm]).toEqual([false, true]);
    expect(after(steady(40, 31).map((x, i) => (i > 30 && i % 4 === 0 ? x + 60 : x))).own.calm, 'two late ones of thirty are not unsteady yet').toBe(false);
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
