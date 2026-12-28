import { describe, expect, it } from 'vitest';
import { byItself, JOBS, Move, type Job } from '../../../src/games/shell/moves.ts';
import { NINE } from '../../../src/games/shell/rules.ts';

/** What is lost again when the hand goes back. */
const LOSES: readonly Job[] = ['magnifier', 'mirror', 'cracker'];
/** Counted in strokes. */
const COUNTED: readonly Job[] = ['saw', 'remedy', 'driver', 'shaker', 'carbon', 'chalk'];

/** The whole of it by itself, `fps` steps a second: how long it took, and all that was said. */
function alone(job: Job, fps: number): { sec: number; said: string[]; ks: number[] } {
  const m = new Move(job);
  const said: string[] = [];
  const ks: number[] = [];
  let n = 0;
  let from = 0;
  while (!m.done && n < 10 * fps) {
    n++;
    const part = m.part;
    const what = m.to(byItself(part, (n - from) / fps), 1 / fps);
    if (what) said.push(what);
    if (m.part !== part) from = n; // each part has a time of its own
    ks.push(m.k);
  }
  return { sec: n / fps, said, ks };
}

describe('the saw', () => {
  it.each([30, 60, 144])('takes about two and a half seconds by itself, at %i steps a second', (fps) => {
    const { sec, said, ks } = alone('saw', fps);
    expect(sec).toBeGreaterThan(2.3);
    expect(sec).toBeLessThan(2.9);
    expect(ks.every((k, i) => k >= (ks[i - 1] ?? 0))).toBe(true);
    expect(said.at(-1)).toBe('done');
    expect(said.filter((s) => s === 'stroke').length).toBeGreaterThanOrEqual(11);
  });
  it('goes as far at any frame rate, give or take a stroke', () => {
    const at = [30, 60, 144].map((fps) => alone('saw', fps).ks[Math.round(1.5 * fps) - 1]!);
    expect(Math.max(...at) - Math.min(...at)).toBeLessThan(1 / 13);
  });
  it('is not sawn by a hand that only trembles, however long, nor does that help a stroke on', () => {
    const m = new Move('saw');
    for (let i = 0; i < 5000; i++) expect(m.to(i % 2 ? 0.14 : -0.14, 0.05)).toBeNull();
    expect(m.k).toBe(0);
  });
  it('counts the way the hand goes, both ways', () => {
    const m = new Move('saw');
    const to = (x: number): void => { m.to(x, 0.25); };
    to(1);
    for (const x of [-1, 1, -1, 1, -1]) to(x);
    expect(m.k).toBeGreaterThan(0.84);
    expect(m.k).toBeLessThan(0.86);
    expect(m.to(1, 0.25)).toBe('done');
    expect([m.k, m.done]).toEqual([1, true]);
  });
});

describe('the pump', () => {
  it.each([30, 60, 144])('takes about half a second by itself, at %i steps a second', (fps) => {
    const { sec, said } = alone('pump', fps);
    expect(sec).toBeGreaterThan(0.4);
    expect(sec).toBeLessThan(0.8);
    expect(said).toEqual(['open', 'done']);
  });
  it('opens at the back, once, and is done at the front', () => {
    const m = new Move('pump');
    expect([-0.3, -0.54, -0.56, -0.9, -0.4, -0.7, -0.19].map((x) => m.to(x, 0.02))).toEqual([null, null, 'open', null, null, null, null]);
    expect([m.opened, m.done]).toEqual([true, false]);
    expect(m.to(-0.17, 0.02)).toBe('done');
  });
  it('does not begin at the front', () => {
    const m = new Move('pump');
    for (const x of [0, 1, 0, 1]) expect(m.to(x, 0.02)).toBeNull();
    expect([m.k, m.done]).toEqual([0, false]);
  });
});

it('says nothing once it is done, and nothing in no time', () => {
  const m = new Move('saw');
  expect(m.to(1, 0)).toBeNull();
  expect(m.k).toBe(0);
  for (let i = 0; i < 20; i++) m.to(i % 2 ? 1 : -1, 0.1);
  expect(m.to(1, 0.1)).toBeNull();
  expect([m.k, m.done]).toEqual([1, true]);
});

/** Goes to each place in turn, `quick` reaches a second, and stays there for `rest` s, until something else is to be done. Returns all that was said. */
function goes(m: Move, places: readonly number[], quick: number, rest = 0): string[] {
  const said: string[] = [];
  const step = 1 / 120;
  let at = m.along;
  for (const to of places) {
    for (let left = rest; Math.abs(to - at) > 1e-9 || left > 1e-9;) {
      if (Math.abs(to - at) > 1e-9) at += Math.sign(to - at) * Math.min(Math.abs(to - at), quick * step);
      else left -= step;
      const part = m.part;
      const what = m.to(at, step);
      if (what) said.push(what);
      if (m.part !== part) return said;
    }
  }
  return said;
}

describe('each movement', () => {
  it.each(JOBS)('%s: is done by itself within 4 s, at any frame rate', (job) => {
    const all = [30, 60, 144].map((fps) => alone(job, fps));
    for (const { sec, said } of all) {
      expect(sec).toBeLessThan(4);
      expect(said.filter((s) => s === 'done')).toHaveLength(1);
    }
    const secs = all.map((a) => a.sec);
    expect(Math.max(...secs) - Math.min(...secs)).toBeLessThan(COUNTED.includes(job) ? 0.35 : 0.1);
  });
  it.each<[Job, number[], number, number]>([
    ['magnifier', [1], 2, 1], ['tea', [1], 2, 1.4], ['cuffs', [1, -1, 1, -1], 7, 0.1], ['coin', [-0.2, 1], 7, 0],
    ['card', [1, 0], 2, 0.2], ['glove', [1, -1], 2, 0], ['remedy', [1, -1, 1, -1, 1, -1, 1, -1, 1], 7, 0],
    ['saw', [1, -1, 1, -1, 1, -1, 1], 7, 0], ['pump', [-1, 0], 7, 0],
    ['mirror', [-1], 2, 1.2], ['cracker', [-1], 2, 1.2], ['driver', [1, -1, 1, -1, 1], 5, 0], ['shaker', [1, -1, 1, -1, 1, -1, 1], 7, 0], ['spare', [1], 2, 0.3], ['oil', [1], 2, 1.7], ['dice', [-0.2, 1], 7, 0],
    ['bag', [1], 1.2, 0.1], ['bag', [-1], 1.2, 0.1], ['carbon', [1, -1, 1, -1, 1, -1, 1], 7, 0], ['chili', [-0.2, 1], 7, 0], ['doll', [1], 20, 1.6], ['chalk', [1, -1, 1, -1, 1], 7, 0],
  ])('%s: is done by a finger', (job, places, quick, rest) => {
    const m = new Move(job);
    expect(goes(m, places, quick, rest).at(-1)).toBe('done');
  });
  it.each(JOBS)('%s: is not done by a hand that only trembles, nor by one that rests', (job) => {
    for (const far of [0, 0.1]) {
      const m = new Move(job);
      for (let n = 0; n < 60 * 120; n++) m.to(far * Math.sin((n / 120) * 2 * Math.PI * 8), 1 / 120);
      expect([m.done, m.part]).toEqual([false, job]);
    }
  });
  it.each(JOBS.filter((j) => !LOSES.includes(j)))('%s: never goes back, and is 1 once', (job) => {
    const { ks } = alone(job, 60);
    expect(ks.every((k, i) => k >= (ks[i - 1] ?? 0))).toBe(true);
    expect(ks.filter((k) => k === 1)).toHaveLength(1);
  });
});

it.each<[Job, number]>([['driver', 8], ['shaker', 11], ['oil', 7], ['bag', 4], ['carbon', 11], ['doll', 3], ['chalk', 9]])('%s: is heard %i times on the way, the last one being the end', (job, times) => {
  expect(alone(job, 120).said).toEqual([...Array<string>(times - 1).fill('stroke'), 'done']);
});
it('the screwdriver turns the screw to the right only', () => {
  const m = new Move('driver');
  goes(m, [-1], 5);
  expect(m.k).toBe(0);
  goes(m, [0], 5);
  const { k } = m;
  expect(k).toBeGreaterThan(0.15);
  goes(m, [-1], 5);
  expect(m.k).toBe(k);
});
it('a trap that is lifted again is not laid', () => {
  const m = new Move('mirror');
  goes(m, [-1], 5, 0.6);
  expect(m.k).toBeGreaterThan(0.5);
  goes(m, [0], 5, 0.5);
  expect([m.k, m.done]).toEqual([0, false]);
});
it('a spare shell has to stay in for a moment', () => {
  const m = new Move('spare');
  goes(m, [0.9, 0], 20);
  expect(m.done).toBe(false);
  expect(goes(m, [0.9], 5, 0.2)).toEqual(['done']);
});

describe('the magnifier', () => {
  it('has to be held up', () => {
    const m = new Move('magnifier');
    goes(m, [1], 5, 0.5);
    const { k } = m;
    expect(k).toBeGreaterThan(0.5);
    goes(m, [0], 5, 0.2);
    expect(m.k).toBeLessThan(k);
    expect(goes(m, [1], 5, 1).at(-1)).toBe('done');
  });
});

describe('the matches', () => {
  it('are lit by one quick stroke, to either side, and not by a slow one', () => {
    for (const to of [1, -1]) {
      const m = new Move('matches');
      expect(goes(m, [to], 2)).toEqual([]);
      expect(goes(m, [-to], 8)).toEqual(['light']);
      expect(m.part).toBe('flame');
      expect(m.along).toBe(0);
    }
  });
  const lit = (): Move => { const m = new Move('matches'); goes(m, [-0.5, 1], 8); return m; };
  it('light the lamp when the flame is lowered gently', () => {
    const m = lit();
    expect(goes(m, [0, -0.8], 1.5, 1)).toEqual(['done']);
  });
  it('go out when it is swept down, and are struck again', () => {
    const m = lit();
    goes(m, [0], 1, 0.4);
    expect(goes(m, [-1], 9)).toEqual(['blown']);
    expect([m.part, m.k]).toEqual(['matches', 0]);
    expect(goes(m, [-0.5, 1], 8)).toContain('light');
  });
});

it('the coin goes higher the harder it is thrown', () => {
  const [soft, hard] = [4.5, 14].map((quick) => { const m = new Move('coin'); goes(m, [-0.5, 1], quick); return m; }) as [Move, Move];
  expect([soft.done, hard.done]).toEqual([true, true]);
  expect(hard.force).toBeGreaterThan(soft.force + 0.2);
  expect(hard.force).toBeLessThanOrEqual(1);
});
it('the handcuffs snap twice, with the hand up in between', () => {
  const m = new Move('cuffs');
  expect(goes(m, [0.5, -0.5], 8, 0.1)).toEqual(['snap']);
  expect(goes(m, [-1], 8)).toEqual([]);
  expect(goes(m, [0.2, -1], 8)).toEqual(['snap', 'done'].slice(1));
});
it('the card is known when it lies as before', () => {
  const m = new Move('card');
  expect(goes(m, [0.7, 0], 3)).toEqual([]);
  expect(goes(m, [1], 3)).toEqual(['turned']);
  expect(goes(m, [0], 3)).toEqual(['done']);
});

/** What is alike as long as it is only one number: the phone's readings tell these apart (hands.test.ts). */
it('says which movements finish which others', () => {
  const alike: string[] = [];
  const nine = JOBS.filter((j) => j === 'pump' || NINE.includes(j)); // the twelve are alike in many more ways
  for (const job of nine) for (const other of nine) {
    if (job === other) continue;
    const m = new Move(other);
    for (let n = 1; n <= 360 && !m.done; n++) m.to(byItself(job, n / 120), 1 / 120);
    if (m.done) alike.push(`${job} > ${other}`);
  }
  expect(alike).toEqual([
    'magnifier > tea', 'tea > magnifier', 'matches > magnifier', 'matches > tea', 'matches > coin',
    'saw > cuffs', 'saw > coin', 'saw > card', 'saw > glove', 'saw > remedy', 'saw > pump',
    'coin > magnifier', 'coin > tea', 'card > magnifier', 'glove > coin', 'glove > card',
    'remedy > saw', 'remedy > cuffs', 'remedy > coin', 'remedy > glove', 'remedy > pump',
  ]);
});
