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
  it('is weaker from someone out of breath, but a hard one is still harder than a soft one', () => {
    const tired = (power: number): number => { const { b, go } = still('tight'); Object.assign(b.two[0], { breath: 5, tired: true }); return landed(go(0.5, throwing('hook', power)))[0]!.hurt; };
    const well = (power: number): number => landed(still('tight').go(0.5, throwing('hook', power)))[0]!.hurt;
    expect(tired(1)).toBeLessThan(well(1) * 0.5);
    expect(tired(1)).toBeGreaterThan(tired(0.25) * 1.6); // 13 hard swings came to no more than a tap (2027-01-01)
    expect(tired(1)).toBeLessThan(well(0.6)); // it does pay to have breath
  });
  it('that took the last breath is made up for in some seconds, also by whoever goes on punching; not by whoever flails', () => {
    const until = (every: number): number => {
      const { b, go } = still('tight');
      b.two[0].breath = 3;
      go(0.5, throwing('hook', 1));
      expect(b.two[0].tired).toBe(true);
      let t = 0;
      for (; t < 20 && b.two[0].tired; t += every) go(every, throwing('hook', 0.8));
      return t;
    };
    expect(until(1)).toBeLessThan(10); // it was 20 s
    expect(until(1)).toBeGreaterThan(2);
    expect(until(0.5)).toBeGreaterThan(until(1) * 1.5);
  });
});

describe('a slow swing', () => {
  const swing = (way: 'left' | 'right', power: number, keyed = false): Partial<Input> => ({ punch: { kind: 'hook', hand: way === 'left' ? 'R' : 'L', power: 0.3 + power * 0.7, f: { way, x: way === 'left' ? -1 : 1, y: 0, power, ageSec: 0, ...(keyed ? { keyed: true as const } : {}) } } });
  it('the other way just before a quick one is how one winds up: one punch, and one breath', () => {
    for (const gap of [0.16, 0.25, 0.34]) { // as in the match of 2027-01-01, 16:51
      const { b, go } = still('tight');
      const e = [...go(gap, swing('left', 0.15)), ...go(0.6, swing('right', 0.7))];
      expect(landed(e).map((x) => x.hand), `${gap}`).toEqual(['L']);
      const alone = still('tight');
      alone.go(0.6, swing('right', 0.7));
      expect(b.two[0].breath).toBeGreaterThanOrEqual(alone.b.two[0].breath);
      expect(b.two[0].tired).toBe(false);
    }
  });
  it('is a soft punch if nothing follows, and so are two alike, and a quick one and then another', () => {
    const count = (a: Partial<Input>, c: Partial<Input>, gap: number): number => { const { go } = still('tight'); return landed([...go(gap, a), ...go(1, c)]).length; };
    expect(landed(still('tight').go(0.6, swing('left', 0.15)))).toHaveLength(1);
    expect(count(swing('left', 0.15), swing('left', 0.7), 0.35)).toBe(2);
    expect(count(swing('left', 0.15), swing('right', 0.2), 0.35)).toBe(2);
    expect(count(swing('left', 0.5), swing('right', 0.75), 0.35)).toBe(2);
  });
  it('comes later only from a hand, not from a key', () => {
    const at = (keyed: boolean): number => { const { go } = still('tight'); const e = go(0.1, swing('left', 0.15, keyed)).find((x) => x.type === 'swing'); return e?.type === 'swing' ? e.secs : 9; };
    expect(at(true)).toBeLessThan(0.22);
    expect(at(false)).toBeGreaterThan(0.34);
  });
});

describe('the computer', () => {
  it('covers more often against someone who throws nothing else', () => {
    const wide = (kinds: readonly Punch[]): number => {
      let [n, all] = [0, 0];
      for (let seed = 1; seed <= 12; seed++) {
        const { b, go } = fresh(1, seed);
        for (let i = 0; i < 30; i++) {
          Object.assign(b.two[1], { hp: 100, dizzy: 0 });
          Object.assign(b.two[0], { hp: 100, breath: 100 });
          b.brain[1].next = 9;
          b.left = 50;
          go(1, throwing(kinds[i % kinds.length]!, 0.3));
          if (i > 6) { all++; if (b.two[1].guard === 'wide') n++; }
        }
      }
      return n / all;
    };
    const [same, mixed] = [wide(['hook']), wide(['hook', 'straight', 'body', 'upper'])];
    expect(same).toBeGreaterThan(mixed + 0.1);
    expect(same).toBeGreaterThan(0.5);
    expect(same).toBeLessThan(0.8); // it stays worth a try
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
  it('shows who is out of breath as open, as they cannot guard; and then a soft one gets through', () => {
    const { b, go } = fresh(2);
    expect(b.opens(0)).toBeNull();
    Object.assign(b.two[1], { tired: true, breath: 1 });
    go(0.1);
    expect(b.opens(0)).toBe('now');
    expect(landed(go(0.8, throwing('hook', 0.3)))[0]).toMatchObject({ was: 'hit' });
  });
  it('fells whoever only stands there and guards, within a round', () => {
    const { b, go } = fresh(2);
    let t = 0;
    for (; t < 58 && b.two[1].downs === 0; t += 1) go(1, b.two[0].breath > 25 ? throwing('hook', 0.9) : {}); // and gets their breath back in between
    expect(t).toBeGreaterThan(8);
    expect(t).toBeLessThan(40);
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
