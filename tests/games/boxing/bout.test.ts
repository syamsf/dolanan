import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import { Bout, NONE, type BoutEvent, type Input } from '../../../src/games/boxing/bout.ts';
import { HANGS, LEVELS, PUNCHES, ROUND, STOPS, UP, type Guard, type Hand, type Punch } from '../../../src/games/boxing/rules.ts';
import { Strength } from '../../../src/games/boxing/strength.ts';

const DT = 1 / 60;
type Who = Input | null;
const fresh = (people: 1 | 2 = 1, seed = 1, rounds = 2): { b: Bout; go: (sec: number, me?: Partial<Input>, other?: Partial<Input>) => BoutEvent[] } => {
  const b = new Bout(LEVELS.normal, rounds, createRng(seed));
  const go = (sec: number, me: Partial<Input> = {}, other: Partial<Input> = {}): BoutEvent[] => {
    const all: BoutEvent[] = [];
    for (let t = 0; t < sec - 1e-6; t += DT) { all.push(...b.step(DT, [{ ...NONE, ...me }, people === 2 ? { ...NONE, ...other } : null] as [Who, Who])); [me, other] = [{ ...me, punch: null, beat: false }, { ...other, punch: null, beat: false }]; }
    return all;
  };
  go(ROUND.ready + 0.1);
  return { b, go };
};
/** In the fight against a computer that only stands there, covered like that. */
function still(guard: Guard, seed = 1): ReturnType<typeof fresh> {
  const f = fresh(1, seed);
  const go = (sec: number, me: Partial<Input> = {}): BoutEvent[] => { const all: BoutEvent[] = []; for (let t = 0; t < sec - 1e-6; t += DT) { f.b.brain[1].next = 9; f.b.brain[1].look = 9; f.b.two[1].guard = guard; f.b.two[1].dodged = Math.min(1, f.b.two[1].dodged); /* it slips nothing */ all.push(...f.go(DT, me)); me = { ...me, punch: null, beat: false }; } return all; };
  return { b: f.b, go };
}
const throwing = (kind: Punch, power = 0.6, hand?: Hand): Partial<Input> => ({ punch: { kind, power, ...(hand ? { hand } : {}) } });
const landed = (e: BoutEvent[], by = 0): Extract<BoutEvent, { type: 'land' }>[] => e.flatMap((x) => (x.type === 'land' && x.by === by ? [x] : []));
const KINDS = Object.keys(PUNCHES) as Punch[];

describe('a punch', () => {
  it('hurts more, and takes more breath, the harder it is', () => {
    const one = (power: number): [number, number] => { const { b, go } = still('tight'); const e = go(0.5, throwing('hook', power)); return [landed(e)[0]!.hurt, 100 - b.two[0].breath]; };
    const [soft, hard] = [one(0.25), one(1)];
    expect(hard[0] / soft[0]).toBeGreaterThan(2.8); // 1.7 was not felt (2027-01-01)
    expect(hard[0] / soft[0]).toBeLessThan(4);
    expect(hard[1]).toBeGreaterThan(soft[1] * 1.5);
  });
  it('is stopped by the guard that can be seen, and by no other', () => {
    for (const g of ['tight', 'wide', 'low'] as const) for (const kind of KINDS) {
      const { go } = still(g);
      expect(landed(go(0.5, throwing(kind)))[0]!.was, `${kind} at ${g}`).toBe(STOPS[g].includes(kind) ? 'guard' : 'hit');
    }
  });
  it('is never stopped because it is the same one again', () => {
    const { go } = still('tight');
    const all = Array.from({ length: 6 }, () => landed(go(1.2, throwing('hook', 0.3)))[0]!.was);
    expect(all.slice(0, 3)).toEqual(['hit', 'hit', 'hit']);
  });
  it('that comes a little too soon waits, and much too soon is none', () => {
    const { b, go } = still('tight');
    go(0.28, throwing('hook'));
    expect(go(0.6, throwing('straight')).some((e) => e.type === 'swing')).toBe(true);
    go(0.5);
    go(0.03, throwing('upper'));
    go(0.03, throwing('hook'));
    expect(go(1).filter((e) => e.type === 'swing')).toEqual([]);
    expect(b.two[0].punch).toBeNull();
  });
  it('is weak from someone out of breath, until they have it back', () => {
    const { b, go } = still('tight');
    b.two[0].breath = 3;
    go(0.5, throwing('hook', 1));
    expect(b.two[0].tired).toBe(true);
    expect(landed(go(0.5, throwing('hook', 1)))[0]!.hurt).toBeLessThan(1.5);
    go(3);
    expect(b.two[0].tired).toBe(false);
    expect(landed(go(0.5, throwing('hook', 1)))[0]!.hurt).toBeGreaterThan(2.5);
  });
});

describe('someone a punch comes at', () => {
  /** What comes of a punch of the computer's while they do that. `late`: they begin to so long before it lands. */
  function faces(kind: Punch, hand: Hand, heavy: boolean, does: Partial<Input>, late = 0.5): { e: BoutEvent[]; b: Bout } {
    const { b, go } = still('tight');
    b.throws(1, { kind, hand, wind: 0.7, ...(heavy ? { heavy: true } : {}) }, heavy ? 0.95 : 0.4);
    return { e: [...go(0.7 - late), ...go(late + 0.15, does)], b };
  }
  const came = (...a: Parameters<typeof faces>): string => { const { e } = faces(...a); return e.some((x) => x.type === 'past') ? 'past' : landed(e, 1)[0]!.was; };
  it('stops a light one by doing nothing, and never a heavy one', () => {
    for (const kind of KINDS) { expect(came(kind, 'R', false, {})).toBe('guard'); expect(came(kind, 'R', true, {})).toBe('hit'); }
  });
  it('slips it to a side, but not into a hook', () => {
    for (const s of [-1, 1]) for (const kind of ['straight', 'upper', 'body'] as const) expect(came(kind, 'R', true, { slip: s })).toBe('past');
    expect(came('hook', 'R', true, { slip: 1 })).toBe('past'); // the right hand comes from their left
    expect(came('hook', 'R', true, { slip: -1 })).toBe('hit');
    expect(came('hook', 'L', true, { slip: -1 })).toBe('past');
  });
  it('ducks under straights and hooks, and under nothing that comes from below', () => {
    expect((['straight', 'hook', 'upper', 'body'] as const).map((k) => came(k, 'R', true, { duck: true }))).toEqual(['past', 'past', 'hit', 'hit']);
  });
  it('finds the other one open after it, longer after a late one, and hits harder then', () => {
    const [soon, late] = [faces('straight', 'R', true, { slip: 1 }, 0.6).b, faces('straight', 'R', true, { slip: 1 }, 0.25).b];
    expect(late.two[1].open).toBeGreaterThan(soon.two[1].open + 0.3);
    const { b, e } = faces('straight', 'R', true, { slip: 1 }, 0.25);
    void e;
    const hit: BoutEvent[] = [];
    b.two[1].guard = 'tight';
    for (let i = 0; i < 40; i++) hit.push(...b.step(DT, [{ ...NONE, punch: i === 2 ? { kind: 'straight', power: 0.6 } : null }, null]));
    expect(landed(hit)[0]).toMatchObject({ was: 'hit', counter: true });
  });
  it('does not hang over to a side for ever', () => {
    const { b, go } = still('tight');
    go(0.5, { slip: 1 });
    expect(b.two[0].slip).toBeGreaterThan(0.9);
    go(HANGS + 0.3, { slip: 1 });
    expect(Math.abs(b.two[0].slip)).toBeLessThan(0.1);
    go(0.1, { slip: 0 });
    go(0.3, { slip: 1 });
    expect(b.two[0].slip).toBeGreaterThan(0.9);
  });
  it('gets no breath back down there, and low punches come', () => {
    const { b, go } = fresh();
    b.two[0].breath = 30;
    const e = go(6, { duck: true });
    expect(e.flatMap((x) => (x.type === 'tell' ? [x.kind] : [])).slice(1).filter((k) => k === 'upper' || k === 'body').length).toBeGreaterThan(0);
    const calm = still('tight');
    calm.b.two[0].breath = 30;
    calm.go(1, { duck: true });
    expect(calm.b.two[0].breath).toBeLessThan(45);
  });
});

describe('down and up again', () => {
  const knocked = (): ReturnType<typeof still> & { e: BoutEvent[] } => { const f = still('tight'); f.b.two[1].state = 'stagger'; f.b.two[1].since = 0; return { ...f, e: f.go(0.4, throwing('hook', 1)) }; };
  it('takes someone dizzy and a hard punch', () => {
    const { b, e } = knocked();
    expect(e.some((x) => x.type === 'down' && x.who === 1)).toBe(true);
    expect(b.phase).toBe('down');
    const f = still('tight');
    f.b.two[1].state = 'stagger';
    f.b.two[1].since = 0;
    f.go(0.4, throwing('hook', 0.3));
    expect(f.b.phase).toBe('fight');
  });
  it('gets dizzy of clean hits', () => {
    const { b, go } = still('tight');
    let n = 0;
    while (b.two[1].state === 'up' && n++ < 20) { b.two[1].shell = 0; b.two[0].breath = 100; go(0.5, throwing('hook', 1)); }
    expect(n).toBeGreaterThan(3);
    expect(n).toBeLessThan(13);
  });
  it('goes on after the count, and ends the third time', () => {
    const { b, go } = knocked();
    for (let i = 0; i < 60 * 12 && b.phase !== 'fight'; i++) go(DT);
    expect(b.phase).toBe('fight');
    b.two[1].downs = 2;
    b.two[1].state = 'stagger';
    b.two[1].since = 0;
    go(0.4, throwing('hook', 1));
    go(14);
    expect([b.phase, b.winner, b.how]).toEqual(['over', 0, 'ko']);
  });
  it('needs so many punches of a person, and more the next time; without them it is over', () => {
    const down = (downs: number, every: number): Bout => {
      const { b, go } = still('tight');
      Object.assign(b.two[0], { downs, hp: 0.1 });
      b.throws(1, { kind: 'hook', hand: 'R', wind: 0.2, heavy: true }, 0.95);
      go(0.3);
      expect(b.phase).toBe('down');
      for (let t = 0; t < 12 && b.phase === 'down'; t += every) go(every, { beat: true });
      return b;
    };
    expect(down(0, 0.5).phase).toBe('fight');
    expect(down(1, 0.5).phase).toBe('fight');
    expect(UP.first + 2 * UP.more).toBeLessThan(15);
    const b = down(0, 1.6);
    expect([b.winner, b.how]).toEqual([1, 'ko']);
  });
});

describe('a bout', () => {
  const run = (seed: number): string => { const b = new Bout(LEVELS.hard, 2, createRng(seed)); let t = 0; for (; t < 400 && b.winner === null; t += DT) b.step(DT, [null, null]); return `${b.winner} ${b.how} ${t.toFixed(2)} ${b.two.map((k) => k.hp.toFixed(3)).join(' ')}`; };
  it('of two computers comes to its end, the same way for the same seed', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) { expect(run(seed)).toBe(run(seed)); expect(run(seed)).toMatch(/^[01] (ko|points)/); }
  });
  it('is the same from both corners for two people', () => {
    const from = (i: 0 | 1, kind: Punch, does: Partial<Input>): string => { const { b, go } = fresh(2); const p = { ...NONE, ...throwing(kind, 0.9, 'R') }; go(0.3, i ? does : {}, i ? {} : does); const e = i ? go(0.7, does, p) : go(0.7, p, does); return JSON.stringify(e.map((x) => ({ ...x, by: 'by' in x ? (x.by === i ? 'me' : 'other') : null }))) + b.two[1 - i]!.hp.toFixed(6); };
    for (const kind of KINDS) for (const does of [{}, { slip: 1 }, { slip: -1 }, { duck: true }]) expect(from(0, kind, does)).toBe(from(1, kind, does));
  });
  it('lets a person see a heavy punch of another person come', () => {
    const { b, go } = fresh(2);
    go(DT, throwing('hook', 1));
    expect(b.two[0].punch!.wind).toBeGreaterThan(0.38);
  });
  it('goes on for whoever leaves while winding up, ducking or lying down', () => {
    for (const state of ['up', 'down'] as const) {
      const b = new Bout(LEVELS.normal, 2, createRng(3));
      for (let i = 0; i < 200; i++) b.step(DT, [{ ...NONE, load: 'hook', duck: true }, null]);
      if (state === 'down') { b.two[0].hp = 0.1; b.throws(1, { kind: 'upper', hand: 'R', wind: 0.1, heavy: true }, 0.95); for (let i = 0; i < 20; i++) b.step(DT, [{ ...NONE, duck: true }, null]); expect(b.phase).toBe('down'); }
      for (let t = 0; t < 300 && b.winner === null; t += DT) b.step(DT, [null, null]);
      expect(b.winner).not.toBeNull();
    }
  });
  it('stays in the ring, and never ends up inside each other', () => {
    const b = new Bout(LEVELS.hard, 2, createRng(8));
    for (let t = 0; t < 200 && b.winner === null; t += DT) { b.step(DT, [null, null]); for (const k of b.two) expect(Math.max(Math.abs(k.x), Math.abs(k.z))).toBeLessThan(2.95); if (b.phase === 'fight') expect(Math.hypot(b.two[0].x - b.two[1].x, b.two[0].z - b.two[1].z)).toBeGreaterThan(0.7); }
  });
});

describe('how hard a hand was', () => {
  const swing = (power: number): Parameters<Strength['of']>[0] => ({ way: 'left', x: -1, y: 0, power, ageSec: 0 }), push = (power: number): Parameters<Strength['of']>[0] => ({ ...swing(power), way: 'up', push: true });
  /** What someone who punches like that gets in the end. */
  const after = (all: number[], of: typeof swing, then: number): number => { const s = new Strength(); for (let i = 0; i < 30; i++) s.of(of(all[i % all.length]!)); return s.of(of(then)); };
  it('goes from a tap to all they have', () => {
    for (const of of [swing, push]) { const s = new Strength(); expect(s.of(of(0.1))).toBe(0.25); expect(s.of(of(1))).toBeGreaterThan(0.9); }
  });
  it('is told by their own strongest: most of their punches are neither all nor nothing', () => {
    // The swings of two matches: half of them had been the strongest there is.
    const real = [0.73, 0.66, 0.83, 0.45, 0.09, 0.44, 0.24, 0.84, 0.61, 0.36, 0.41, 0.69, 0.12, 0.42], s = new Strength(), got = [...real, ...real].map((x) => s.of(swing(x)));
    expect(got.filter((x) => x > 0.97).length).toBeLessThan(got.length * 0.3);
    expect(got.filter((x) => x < 0.45).length).toBeGreaterThan(got.length * 0.15);
    expect(got.filter((x) => x >= 0.65).length).toBeGreaterThan(got.length * 0.3);
  });
  it('lets a weaker hand hit hard as well, and a stronger one softly', () => {
    for (const of of [swing, push]) {
      expect(after([0.2, 0.3, 0.45], of, 0.45)).toBeGreaterThan(0.75);
      expect(after([0.5, 0.8, 1], of, 0.4)).toBeLessThan(0.65);
    }
  });
  it('is said by a key itself', () => { expect(new Strength().of({ ...swing(0.5), keyed: true })).toBeCloseTo(0.625); });
});

it('stands still for a moment as something lands, longer for a hard one', () => {
  const stops = (power: number): number => { const { b, go } = still('tight'); let most = 0; go(DT, throwing('hook', power)); for (let i = 0; i < 40; i++) { go(DT); most = Math.max(most, b.stop); } return most; };
  expect(stops(0.25)).toBeLessThan(0.025);
  expect(stops(1)).toBeGreaterThan(0.06);
});
