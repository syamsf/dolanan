import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import { TableHand, type Blade } from '../../../src/games/shell/hands.ts';
import { JOBS, Move, type Job } from '../../../src/games/shell/moves.ts';
import { Work } from '../../../src/games/shell/work.ts';
import moves from './hand-moves.json' with { type: 'json' };
import uses from './hand-uses.json' with { type: 'json' };
import { DEG, ease, messages, SEC, sway, tilting, turned } from './readings.ts';

/** Moves the hand by these messages, as the match does, 100 times a second. */
function play(job: Job, all: readonly Blade[]): { move: Move; sec: number; opened: number; along: number[]; told: string[] } {
  const hand = new TableHand();
  const move = new Move(job);
  const along: number[] = [];
  const told: string[] = [];
  let opened = 0;
  let last = all[0]!.t - 10;
  let sec = Infinity;
  for (const m of all) {
    const x = hand.feed(m, move.part);
    if (x === null) continue;
    along.push(x);
    const what = move.to(x, (m.t - last) / SEC);
    last = m.t;
    if (what) told.push(what);
    if (what === 'open') opened++;
    if (what === 'done') sec = (m.t - all[0]!.t) / SEC;
  }
  return { move, sec, opened, along, told };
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

describe('a phone in each of these hands', () => {
  /** From `up` degrees, to the eye, and held there. */
  const look = (up: number, o = {}): Blade[] => tilting({ sec: 3, up: (t) => ease(t, 0.3, 0.8, up, 78), ...o });
  it.each([[0, 0, 0], [25, 0, 0], [45, 0, 0], [25, 120, 0], [25, -100, 0], [25, 0, 180], [25, 0, 90]])('a magnifier is lifted to the eye, from %i degrees, facing %i, rolled %i', (up, heading, roll) => {
    const { move, sec } = play('magnifier', look(up, { heading, roll: () => roll }));
    expect(move.done).toBe(true);
    expect(sec).toBeGreaterThan(0.9);
    expect(sec).toBeLessThan(2);
  });
  it('a magnifier has to be lifted, also by someone who holds the phone rather upright all the time', () => {
    for (const up of [0, 30, 45, 55]) expect(play('magnifier', tilting({ sec: 5, up: () => up })).move.k, `${up}`).toBe(0);
  });

  const drink = (o: { up?: number; heading?: number; tip?: number } = {}): Blade[] =>
    tilting({ sec: 5, heading: o.heading ?? 0, up: (t) => (t < 1 ? ease(t, 0.2, 0.9, o.up ?? 30, 80) : ease(t, 1.1, 1.8, 80, 80 - (o.tip ?? 75))) });
  it.each([[{}], [{ up: 0 }], [{ up: 70 }], [{ heading: 90 }], [{ heading: -160 }], [{ tip: 150 }]])('a glass is lifted and tipped %j', (o) => {
    const { move, sec, told } = play('tea', drink(o));
    expect(move.done).toBe(true);
    expect(sec).toBeGreaterThan(2);
    expect(sec).toBeLessThan(4);
    expect(told.filter((x) => x === 'stroke').length).toBeGreaterThan(3);
  });
  it('a glass that is lifted and only held is not drunk', () => {
    expect(play('tea', drink({ tip: 15 })).move.k).toBe(0);
  });

  /** One quick stroke, `metres` long, `off` degrees from the long side, at 0.5 s; then the top end sinks by `low` degrees. */
  const strike = (o: { off?: number; metres?: number; low?: number; heading?: number; up?: number } = {}): Blade[] => {
    const [w, off, metres] = [Math.PI / 0.24, (o.off ?? 90) / DEG, o.metres ?? 0.22];
    const tilt = tilting({ sec: 4, heading: o.heading ?? 0, up: (t) => (o.up ?? 35) - ease(t, 1.4, 2, 0, o.low ?? 45) });
    const push = messages(4, (t) => {
      const a = t > 0.5 && t < 0.74 ? (metres / 2) * w * w * Math.cos(w * (t - 0.5)) : 0;
      return { push: a * Math.cos(off), side: a * Math.sin(off) };
    });
    return tilt.map((m, i) => ({ ...m, g: push[i]!.g }));
  };
  it.each([[{}], [{ off: -90 }], [{ off: 60 }], [{ off: 0 }], [{ metres: 0.15 }], [{ heading: 140 }], [{ up: 0 }], [{ up: 70, low: 40 }]])('a match is struck, and its flame lowered %j', (o) => {
    const { move, told } = play('matches', strike(o));
    expect(told[0]).toBe('light');
    expect(told).not.toContain('blown');
    expect(move.done).toBe(true);
  });
  it('a flame that is not lowered lights nothing', () => {
    const { move, told } = play('matches', strike({ low: 8 }));
    expect(told).toEqual(['light']);
    expect(move.k).toBeCloseTo(0.3, 5);
  });
  it('the flame begins where the phone is', () => {
    const { move, along, told } = play('matches', strike().slice(0, 100));
    expect([told, move.part]).toEqual([['light'], 'flame']);
    for (const x of along.slice(-15)) expect(Math.abs(x)).toBeLessThan(0.1);
  });

  /** Down by `deg` in 0.13 s, and up again, twice. */
  const snaps = (deg: number, o: { heading?: number; up?: number; times?: number } = {}): Blade[] => tilting({
    sec: 3, heading: o.heading ?? 0,
    up: (t) => (o.up ?? 30) - Array.from({ length: o.times ?? 2 }, (_, i) => ease(t, 0.5 + i * 0.7, 0.63 + i * 0.7, 0, deg) - ease(t, 0.8 + i * 0.7, 1.1 + i * 0.7, 0, deg)).reduce((a, b) => a + b, 0),
  });
  it.each([[45, {}], [35, {}], [60, { heading: 200 }], [45, { up: 80 }], [45, { up: 0 }]])('cuffs are snapped shut, down by %i degrees, twice %j', (deg, o) => {
    const { move, told } = play('cuffs', snaps(deg, o));
    expect(told).toEqual(['snap', 'done']);
    expect(move.done).toBe(true);
  });
  it('one snap is half of it', () => {
    expect(play('cuffs', snaps(45, { times: 1 })).move.k).toBeCloseTo(0.5, 5);
  });

  const flick = (o: { up?: number; heading?: number; sec?: number } = {}): Blade[] => tilting({ sec: 2, heading: o.heading ?? 0, up: (t) => (o.up ?? 20) + ease(t, 0.5, 0.5 + (o.sec ?? 0.12), 0, 40) });
  it.each([[{}], [{ up: -20 }], [{ up: 45 }], [{ heading: 77 }]])('a coin is flicked up %j', (o) => {
    expect(play('coin', flick(o)).sec).toBeLessThan(0.8);
  });
  it('a coin does not fly when the hand rises slowly', () => {
    expect(play('coin', flick({ sec: 1 })).move.k).toBe(0);
  });

  const over = (o: { heading?: number; up?: number; to?: number; roll?: number; most?: number } = {}): Blade[] => tilting({
    sec: 3, heading: o.heading ?? 0, up: () => o.up ?? 30, roll: (t) => (o.roll ?? 0) + ease(t, 0.4, 1, 0, o.most ?? 180) - ease(t, 1.4, 2, 0, o.most ?? 180),
  });
  it.each([[{}], [{ heading: 130 }], [{ most: -180 }], [{ up: 0 }], [{ up: 55 }], [{ roll: 20 }], [{ most: 150 }]])('a card is turned over, and back %j', (o) => {
    const { move, sec, told } = play('card', over(o));
    expect(told).toEqual(['turned', 'done']);
    expect(move.done).toBe(true);
    expect(sec).toBeLessThan(2.2);
  });
  it('a card that is tilted to one side is not turned over', () => {
    expect(play('card', over({ most: 70 })).told).toEqual([]);
  });

  /** Out in 0.35 s, and back in 0.25. */
  const snatch = (metres: number, off = 0): Blade[] => {
    const bump = (t: number, from: number, sec: number): number => (t > from && t < from + sec ? Math.PI * 2 / sec ** 2 * Math.sin((2 * Math.PI * (t - from)) / sec) : 0);
    return messages(2, (t) => {
      const a = metres * (bump(t, 0.4, 0.35) - bump(t, 0.75, 0.25));
      return { push: a * Math.cos(off / DEG), side: a * Math.sin(off / DEG) };
    });
  };
  it.each([[0.25, 0], [0.18, 0], [0.4, 0], [0.25, 30], [0.25, -30]])('a glove reaches out %f m, %i degrees off, and snatches', (metres, off) => {
    const { move, told } = play('glove', snatch(metres, off));
    expect(told).toEqual(['snap', 'done']);
    expect(move.done).toBe(true);
  });

  it.each([[3, 0.14, 0], [4, 0.12, 45], [3, 0.16, 90], [2.2, 0.2, -30]])('a bottle is shaken %f times a second, %f m, %i degrees off', (hz, metres, off) => {
    const { move, sec } = play('remedy', sway({ hz, metres, off, sec: 4 }));
    expect(move.done).toBe(true);
    expect(sec).toBeGreaterThan(0.7);
    expect(sec).toBeLessThan(3);
  });

  it.each([[30, 0], [50, 40], [70, -60]])('a trap is laid by laying the phone down, from %i degrees up, facing %i', (up, heading) => {
    const all = tilting({ sec: 3, heading, up: (t) => ease(t, 0.3, 0.9, up, 2) });
    for (const job of ['mirror', 'cracker'] as const) {
      const { move, sec } = play(job, all);
      expect(move.done).toBe(true);
      expect(sec).toBeGreaterThan(1.5);
    }
  });
  it('a phone that lies there already has to be taken up first', () => {
    expect(play('mirror', tilting({ sec: 5 })).move.k).toBe(0);
  });
  it.each([[1.6, 35, 0], [2, 28, 40], [1.2, 45, 20]])('a screw is turned %f times a second, %i degrees to each side, held up %i', (hz, far, up) => {
    const { move, sec } = play('driver', tilting({ sec: 6, up: () => up, roll: (t) => far * Math.sin(2 * Math.PI * hz * t) }));
    expect(move.done).toBe(true);
    expect(sec).toBeGreaterThan(1);
    expect(sec).toBeLessThan(5);
  });
  it.each([['shaker', 3, 0.14, 0], ['shaker', 4, 0.12, 80], ['carbon', 2.5, 0.16, 90], ['chalk', 2.5, 0.12, 50], ['chalk', 3, 0.1, -20]] as const)('%s: %f times a second, %f m, %i degrees off', (job, hz, metres, off) => {
    const { move, sec } = play(job, sway({ hz, metres, off, sec: 6 }));
    expect(move.done).toBe(true);
    expect(sec).toBeGreaterThan(0.6);
    expect(sec).toBeLessThan(4.5);
  });
  it.each([0, 30])('a shell is pushed in, %i degrees off', (off) => {
    const push = (t: number): number => (t < 0.45 ? 0.14 * ((2 * Math.PI) / 0.45) / 0.45 * Math.sin((2 * Math.PI * t) / 0.45) : 0);
    const all = messages(1.5, (t) => ({ push: push(t - 0.3) * Number(t > 0.3) * Math.cos(off / DEG), side: push(t - 0.3) * Number(t > 0.3) * Math.sin(off / DEG) }));
    expect(play('spare', all).move.done).toBe(true);
  });
  it('a bell rings when it is swung to and fro, by nine hands of ten, however each does it', () => {
    const rng = createRng(12);
    const some = (a: number, b: number): number => a + (b - a) * rng();
    const all = Array.from({ length: 100 }, () => play('bell', sway({ hz: some(1.1, 2.6), metres: some(0.12, 0.35), off: some(-90, 90), sec: 5 })));
    const done = all.filter((x) => x.move.done);
    expect(done.length).toBeGreaterThanOrEqual(90);
    for (const { sec, told } of done) {
      expect(told).toHaveLength(4); // it rings each time, and the fourth ends it
      expect(sec).toBeGreaterThan(0.5);
    }
    expect(done.filter((x) => x.sec < 3.6).length).toBeGreaterThanOrEqual(90);
  });
  it('a bell does not ring when the phone is put down, or by one swing', () => {
    expect(play('bell', tilting({ sec: 3, up: (t) => ease(t, 0.5, 1.2, 50, 2) })).move.done).toBe(false);
    expect(play('bell', sway({ hz: 1.6, metres: 0.2, sec: 0.6 })).move.done).toBe(false);
  });
  it('a bag is pulled open to one side', () => {
    const pull = (t: number): number => (t < 0.7 ? 0.16 * ((2 * Math.PI) / 0.7) / 0.7 * Math.sin((2 * Math.PI * t) / 0.7) : 0);
    for (const to of [1, -1]) expect(play('bag', messages(1.6, (t) => ({ push: 0, side: to * pull(t) }))).move.done, `${to}`).toBe(true);
  });
  it.each([50, 80])('oil is poured by tipping the phone %i degrees', (far) => {
    const { move, sec } = play('oil', tilting({ sec: 4, up: (t) => ease(t, 0.3, 0.8, 60, 60 - far) }));
    expect(move.done).toBe(true);
    expect(sec).toBeLessThan(3.6);
  });
  it.each(['dice', 'chili'] as const)('%s: thrown with a flick', (job) => {
    expect(play(job, tilting({ sec: 1.5, up: (t) => 20 + ease(t, 0.5, 0.62, 0, 45) })).move.done).toBe(true);
  });
  it('no phone can feel a squeeze', () => {
    expect(play('doll', sway({ hz: 3, metres: 0.2, sec: 3 })).move.k).toBe(0);
  });

  /** Carried about: it sways a little, bounces with each step, and the one who carries it turns round. */
  const walk = tilting({ sec: 20, up: (t) => 30 + 7 * Math.sin(6 * t) + 3 * Math.sin(2.3 * t), roll: (t) => 6 * Math.sin(5 * t), push: (t) => 0.6 * Math.sin(12 * t) });
  const lies = tilting({ sec: 20 });
  it.each(JOBS.filter((j) => j !== 'pump'))('lying on a table or carried about does not do it: %s', (job) => {
    expect(play(job, lies).move.k).toBeLessThan(0.05);
    const { move, told } = play(job, walk);
    expect(move.done, told.join()).toBe(false);
  });
  it.each(JOBS.filter((j) => j !== 'card'))('turning it over once does nothing but turn a card: %s', (job) => {
    expect(play(job, over()).move.done).toBe(false);
  });

  it.each(['magnifier', 'tea', 'flame', 'cuffs', 'coin', 'card', 'glove', 'remedy', 'matches'] as const)('without news for 300 ms and more it keeps still, and nothing happens at once when there is some again: %s', (part) => {
    const hand = new TableHand();
    for (const m of tilting({ sec: 0.5, up: () => 30 })) hand.feed(m, part);
    const [, ...later] = tilting({ sec: 1.2, up: () => 55 }).filter((m) => m.t > SEC + 900);
    const all = later.map((m) => hand.feed(m, part)!);
    if (part === 'cuffs' || part === 'coin') for (const x of all) expect(Math.abs(x)).toBeLessThan(0.1);
    for (const x of all) expect(Number.isFinite(x)).toBe(true);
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

/** Real ones again, each until the game took it for done: when, how the phone is turned (thousandths), and what it felt, as it sent it. */
const USED = uses.map(({ job, step, moves: rows }) => ({ job: job as Job, all: rows.map(([t, w, x, y, z, ...g]): Blade => ({ t: SEC + t!, q: [w! / 1000, x! / 1000, y! / 1000, z! / 1000], step, g })) }));
describe('real hands use things', () => {
  /** As in the match: the thing is taken up first, and the hand goes no faster than one can see. */
  const done = (job: Job, all: readonly Blade[]): boolean => {
    const [hand, work] = [new TableHand(), new Work(0, job, 1)];
    let next = 0;
    for (let t = SEC; t < all.at(-1)!.t + 500; t += SEC / 120) {
      while (next < all.length && all[next]!.t <= t) {
        const x = hand.feed(all[next++]!, work.move.part);
        if (x !== null) work.reach(x);
      }
      work.step(1 / 120, true);
    }
    return work.move.done;
  };
  it('of every kind but the saw, the doll, which is pressed, and the oil and the bell, which nobody has recorded yet', () => {
    expect(new Set(USED.map((u) => u.job))).toEqual(new Set(JOBS.filter((j) => !['saw', 'pump', 'doll', 'oil', 'bell'].includes(j))));
  });
  it('at least 9 times in 10 as they meant to', () => {
    const missed = USED.filter(({ job, all }) => !done(job, all)).map((u) => u.job);
    expect(missed.length / USED.length, missed.join()).toBeLessThanOrEqual(0.1);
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
