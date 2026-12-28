import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import { TableHand, type Blade } from '../../../src/games/shell/hands.ts';
import { Move, type Job } from '../../../src/games/shell/moves.ts';
import moves from './hand-moves.json' with { type: 'json' };
import { DEG, messages, SEC, sway, turned } from './readings.ts';

/** Moves the hand by these messages, as the match does, 100 times a second. */
function play(job: Job, all: readonly Blade[]): { move: Move; sec: number; opened: number; along: number[] } {
  const hand = new TableHand();
  const move = new Move(job);
  const along: number[] = [];
  let opened = 0;
  let last = all[0]!.t - 10;
  let sec = Infinity;
  for (const m of all) {
    const x = hand.feed(m, job);
    if (x === null) continue;
    along.push(x);
    const what = move.to(x, (m.t - last) / SEC);
    last = m.t;
    if (what === 'open') opened++;
    if (what === 'done') sec = (m.t - all[0]!.t) / SEC;
  }
  return { move, sec, opened, along };
}

describe('the hand', () => {
  it.each([['flat', [1, 0, 0, 0]], ['on its side', turned(90, 'y')], ['tilted', turned(40, 'x')]] as const)('follows strokes along the phone, held %s', (_, q) => {
    const { sec } = play('saw', sway({ hz: 2, metres: 0.2, sec: 5, q }));
    expect(sec).toBeGreaterThan(1.8);
    expect(sec).toBeLessThan(3.5);
  });
  it('forgives strokes that are not quite along it', () => {
    expect(play('saw', sway({ hz: 2, metres: 0.2, sec: 5, off: 25 })).sec).toBeLessThan(3.5);
  });
  it.each([45, -45, 60])('finds the way it goes, %i degrees away from the long side', (off) => {
    expect(play('saw', sway({ hz: 2, metres: 0.2, sec: 5, off })).sec).toBeLessThan(2.6);
  });
  it('is at + while the top end is forward', () => {
    const all = sway({ hz: 2, metres: 0.2, sec: 2 });
    const { along } = play('saw', all);
    // Where the hand really is, once it has settled: -cos(2 pi 2 t), + = forward.
    const both = along.map((x, i) => [x, -Math.cos(4 * Math.PI * (i + 1) / 100)] as const).slice(50, 150);
    const sum = (f: (p: readonly [number, number]) => number): number => both.reduce((n, p) => n + f(p), 0);
    expect(sum(([x, y]) => x * y) / Math.sqrt(sum(([x]) => x * x) * sum(([, y]) => y * y))).toBeGreaterThan(0.8);
  });
  it('sees a pump in one pull and push', () => {
    const pull = messages(1.2, (t) => ({ push: t < 0.5 ? -0.15 * ((2 * Math.PI) / 0.5) ** 2 * Math.cos((2 * Math.PI * t) / 0.5) / 2 : 0 }));
    const { move, opened, sec } = play('pump', pull);
    expect([move.done, opened]).toEqual([true, 1]);
    expect(sec).toBeLessThan(0.7);
  });
});

/** Real ones, by one person with one phone: only the push along its x y z, cm/s2, for every `step` ms. `still`: the hand did nothing. */
const REAL = moves.map((m) => ({
  ...m,
  /** When the hand began, s. */
  from: Math.max(0, m.push.findIndex((v) => Math.abs(v) > 200)) / 3 * m.step / SEC,
  all: messages((m.push.length / 3) * m.step / SEC, (t) => {
    const i = (Math.round(t * SEC / m.step) - 1) * 3;
    return { side: m.push[i]! / 100, push: m.push[i + 1]! / 100 };
  }),
}));
const real = (job: Job, still = false) => REAL.filter((m) => m.job === job && m.still === still).map((m, i) => [i + 1, m] as const);

describe('real hands', () => {
  it.each(real('saw'))('saw through it in a few strokes, whichever way the phone lies in them (%i)', (_, { from, all }) => {
    expect(play('saw', all).sec - from).toBeLessThan(4);
  });
  it.each(real('pump'))('pump with one pull and push, not two (%i)', (_, { from, all }) => {
    const { sec, opened } = play('pump', all);
    expect(opened).toBe(1);
    expect(sec - from).toBeLessThan(0.8);
  });
  it.each(real('pump', true))('do neither while they keep still (%i)', (_, { all }) => {
    expect(play('pump', all).opened).toBe(0);
    expect(play('saw', all).move.k).toBe(0);
  });
});

describe('a hand that does nothing', () => {
  it('does nothing when it is tilted now and then, and that leaves a little push behind', () => {
    const all = messages(60, (t) => ({ push: Math.floor(t / 3) % 2 ? 0.5 : -0.5 }));
    expect(play('saw', all).move.done).toBe(false);
    expect(play('pump', all).opened).toBe(0);
  });
  it.each([0, 8, -15])('does nothing on a table, nor when it only holds the phone, with readings that are %i off', (offset) => {
    const rng = createRng(3);
    const still = messages(20, () => ({ push: (offset + (rng() * 2 - 1) * 20) / 100 }));
    expect(play('saw', still).move.k).toBeLessThan(0.02);
    expect(play('pump', still).opened).toBe(0);
  });
  it.each([0.5, 1, 2])('saws nothing in a minute when it is restless, at up to %s m/s2', (most) => {
    const w = 2 * Math.PI;
    const all = messages(60, (t) => ({ push: most * (0.5 * Math.sin(1.5 * w * t) + 0.3 * Math.sin(3.1 * w * t + 1) + 0.2 * Math.sin(6 * w * t + 2)) }));
    expect(play('saw', all).move.k).toBeLessThan(0.02);
    expect(play('pump', all).opened).toBe(0);
  });
  it.each(['x', 'y', 'z'] as const)('is not moved by turning the phone about its %s, nor by the little sway of walking', (axis) => {
    const w = 2 * Math.PI;
    const all = messages(5, (t) => ({ push: -0.01 * w * w * Math.sin(w * t), turn: { [axis]: 60 * w * Math.cos(w * t) }, q: turned(60 * Math.sin(w * t), axis) }));
    expect(play('saw', all).move.k).toBeLessThan(0.15);
    expect(play('pump', all).opened).toBe(0);
  });
});

describe('the news', () => {
  it('that stops leaves the hand where it is, and goes on from there', () => {
    const all = sway({ hz: 2, metres: 0.2, sec: 3 });
    const hand = new TableHand();
    const before = all.filter((m) => m.t < SEC + 1130);
    let last = 0;
    for (const m of before) last = hand.feed(m, 'saw')!;
    const next = hand.feed(all.find((m) => m.t >= SEC + 1530)!, 'saw')!;
    expect(Math.abs(last)).toBeGreaterThan(0.1);
    expect(Math.abs(next - last)).toBeLessThan(0.05);
  });
  it('starts anew with each job', () => {
    const all = sway({ hz: 2, metres: 0.2, sec: 3 });
    const hand = new TableHand();
    for (const m of all.slice(0, 110)) hand.feed(m, 'saw');
    expect(hand.feed(all[110]!, null)).toBeNull();
    expect(Math.abs(hand.feed(all[111]!, 'pump')!)).toBeLessThan(0.05);
  });
  it('that is old, or came twice, counts for nothing', () => {
    const all = sway({ hz: 2, metres: 0.2, sec: 1 });
    const hand = new TableHand();
    for (const m of all.slice(0, 50)) hand.feed(m, 'saw');
    expect(hand.feed(all[49]!, 'saw')).toBeNull();
    expect(hand.feed(all[20]!, 'saw')).toBeNull();
    const twice = new TableHand();
    for (const m of all.slice(0, 50)) twice.feed(m, 'saw');
    expect(hand.feed(all[50]!, 'saw')).toBe(twice.feed(all[50]!, 'saw'));
  });
  it('never says more than an arm can reach', () => {
    const wild = messages(3, (t) => ({ push: 90 * Math.sin(9 * t) }));
    for (const x of play('saw', wild).along) expect(Math.abs(x)).toBeLessThanOrEqual(1.25);
  });
});

it('turns made up for tests are of length 1', () => {
  expect(Math.hypot(...turned(60, 'z'))).toBeCloseTo(1);
  expect(DEG).toBeCloseTo(57.2958, 3);
});
