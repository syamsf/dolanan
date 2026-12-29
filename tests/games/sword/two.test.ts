import { describe, expect, it } from 'vitest';
import type { BladeInput, GameEvent, StrikeFacts, SwordInput } from '../../../src/core/game.ts';
import { farReach, near, type Reach } from '../../../src/core/reach.ts';
import { createRng } from '../../../src/core/rng.ts';
import { SwordMatch, type SwordView } from '../../../src/games/sword/match.ts';
import { coverFor } from '../../../src/games/sword/ai.ts';
import { facing } from '../../../src/games/sword/rules.ts';

const DT = 1 / 120;
const ray = (line: number): { x: number; y: number } => ({ x: Math.cos((line * Math.PI) / 180), y: Math.sin((line * Math.PI) / 180) });
/** How someone holds their phone: along a line, or pointing at the other one. */
type Holds = number | null;
interface Person { reach: Reach; /** how old their news is when it comes, s */ age: number; holds: (t: number) => Holds; swings?: readonly { at: number; line?: number; stab?: true }[]; /** says nothing any more from then on */ until?: number }

/** Two people with phones; times in s of the fight, by the moment things are really done. */
function duel(people: readonly [Person, Person], sec: number, each: (m: SwordMatch, t: number) => void = () => {}) {
  const m = new SwordMatch({ mode: 'singles', length: 2, controllers: { 0: 'human', 2: 'human' }, difficulty: 'normal', seed: 1 });
  const slots = [0, 2] as const;
  people.forEach((p, i) => m.setReach(slots[i]!, p.reach));
  const blade = (line: Holds): BladeInput => ({ kind: 'blade', way: line === null ? { x: 0, y: 0, z: -1 } : { ...ray(line), z: 0 }, spin: { x: 0, y: 0, z: 0 }, speed: 10, sweep: null, aimed: true, ageSec: 0 });
  while ((m.view.scene as SwordView).phase === 'salute') {
    slots.forEach((s) => m.input(s, blade(null)));
    m.step(DT);
  }
  const post: { made: number; due: number; slot: number; p: SwordInput }[] = [];
  const events: { t: number; e: GameEvent }[] = [];
  const steps = Math.round(sec / DT);
  for (let k = 0; k < steps; k++) {
    const t = k * DT;
    people.forEach((p, i) => {
      if (p.until !== undefined && t >= p.until) return;
      const say = (q: SwordInput): void => { post.push({ made: t, due: t + p.age, slot: slots[i]!, p: q }); };
      say(blade(p.holds(t)));
      for (const s of p.swings ?? []) if (Math.abs(s.at - t) < DT / 2) say(s.stab ? { kind: 'stab', strength: 0.5 } : { kind: 'cut', ...ray(s.line!), strength: 0.5 });
    });
    for (const q of post.splice(0)) {
      if (q.due > t + 1e-9) post.push(q);
      else m.input(q.slot, { ...q.p, ageSec: t - q.made } as SwordInput);
    }
    each(m, t);
    for (const e of m.step(DT)) events.push({ t, e });
  }
  const strikes = events.flatMap(({ t, e }) => (e.type === 'strike' ? [{ t, ...e.strike }] : [])) as (StrikeFacts & { t: number })[];
  return { m, events, strikes };
}
const home = (over: Partial<Person> = {}): Person => ({ reach: near(0.02), age: 0.03, holds: () => null, ...over });
const far = (over: Partial<Person> = {}): Person => ({ reach: { ...farReach(200, 200, true), transit: 0.3 }, age: 0.25, holds: () => null, ...over });
const came = (r: { strikes: StrikeFacts[] }): string[] => r.strikes.map((s) => `${s.slot} ${s.came}`);

describe.each([['at home', home, home], ['the one who swings far away', far, home], ['the one who guards far away', home, far], ['both far away', far, far]] as const)('two phones, %s', (_, a, b) => {
  it('meet the guard of the moment the swing was made', () => {
    // Upright, then level: a swing along the first one is made just before, and one just after.
    const holds = (t: number): Holds => (t < 1 ? 90 : 0);
    expect(came(duel([a({ swings: [{ at: 0.97, line: 90 }] }), b({ holds })], 2))).toEqual(['0 hit']);
    expect(came(duel([a({ swings: [{ at: 0.97, line: 0 }] }), b({ holds })], 2))).toEqual(['0 blocked']);
    expect(came(duel([a({ swings: [{ at: 1.03, line: 90 }] }), b({ holds })], 2))).toEqual(['0 blocked']);
  });

  it('are judged no later than the news can take, and never before it is there', () => {
    const r = duel([a({ swings: [{ at: 1, line: 0 }] }), b({ holds: () => 90 })], 2);
    const [age, wait] = [Math.max(a().age, b().age), 0.15];
    expect(r.strikes).toHaveLength(1);
    expect(r.strikes[0]!.t).toBeGreaterThanOrEqual(1 + wait - 2 * DT);
    expect(r.strikes[0]!.t).toBeLessThanOrEqual(1 + wait + age + 3 * DT);
  });

  it('meet when both swing within 0.15 s, and one after the other when not', () => {
    expect(came(duel([a({ swings: [{ at: 1, line: 0 }] }), b({ swings: [{ at: 1.1, line: 90 }] })], 2))).toEqual(['0 clash', '2 clash']);
    // The first one hits; what the other one does right after that comes too late.
    expect(came(duel([a({ swings: [{ at: 1, line: 0 }] }), b({ swings: [{ at: 1.2, line: 90 }] })], 2))).toEqual(['0 hit']);
    expect(came(duel([a({ swings: [{ at: 1.2, line: 0 }] }), b({ swings: [{ at: 1, line: 90 }] })], 2))).toEqual(['2 hit']);
    // The first one is blocked, and is open to the second.
    expect(came(duel([a({ swings: [{ at: 1, line: 0 }] }), b({ holds: () => 90, swings: [{ at: 1.5, line: 0 }] })], 2.2))).toEqual(['0 blocked', '2 counter']);
  });

  it('can guard again before the next swing can come', () => {
    const r = duel([a({ swings: [1, 1.36, 1.72].map((at) => ({ at, line: at === 1 ? 90 : 0 })) }), b({ holds: () => 90 })], 2.6);
    expect(came(r)[0]).toBe('0 hit');
    expect(came(r)[1]).toBe('0 blocked');
  });

  it('can swing again as soon after a hit as a hand can, but not sooner', () => {
    const second = (at: number): string[] => came(duel([a({ swings: [{ at: 1, line: 0 }] }), b({ swings: [{ at, line: 90 }] })], 2.2));
    expect(second(1.34)).toEqual(['0 hit']);
    for (const at of [1.37, 1.4, 1.43]) expect(second(at), `${at}`).toEqual(['0 hit', '2 hit']);
  });

  it('are not held up by a phone that has fallen silent', () => {
    const r = duel([a({ swings: [{ at: 1, line: 0 }] }), b({ holds: () => 90, until: 0.9 })], 2);
    expect(came(r)).toEqual(['0 blocked']);
    expect(r.strikes[0]!.t).toBeLessThanOrEqual(1 + 0.15 + Math.max(0.3, a().age) + 3 * DT);
  });

  it('settle a swing at someone whom the computer has just replaced', () => {
    let gone = false;
    const r = duel([a({ swings: [{ at: 1, line: 0 }] }), b({ holds: () => 90, until: 1.02 })], 1.6, (m, t) => {
      if (!gone && t >= 1.05 + a().age) { gone = true; m.setController(2, 'ai'); }
    });
    expect(came(r).filter((s) => s.startsWith('0'))).toEqual(['0 blocked']);
  });
});

it('nobody is free sooner after a block because their news comes late', () => {
  const free = (age: number): number => {
    for (let at = 1.6; at < 2.6; at += 0.02) {
      const r = duel([home({ age, swings: [{ at: 1, line: 0 }, { at, line: 90 }] }), home({ holds: () => 90 })], 3);
      if (r.strikes.length > 1) return at - r.strikes[0]!.t;
    }
    return NaN;
  };
  const [quick, late] = [free(0.02), free(0.3)];
  expect(quick).toBeGreaterThan(0.9);
  expect(Math.abs(quick - late)).toBeLessThan(0.04);
});

it('a swing counts again 0.35 s after the computer\u2019s hit, too', () => {
  let [soon, after] = [0, 0];
  for (let seed = 1; seed <= 12; seed++) {
    for (const wait of [0.3, 0.38]) {
      const m = new SwordMatch({ mode: 'singles', length: 2, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'hard', seed });
      let hitAt: number | null = null;
      for (let k = 0; k < 120 * 12; k++) {
        m.input(0, { kind: 'blade', way: { x: 0, y: 0, z: -1 }, spin: { x: 0, y: 0, z: 0 }, speed: 10, sweep: null, aimed: true, ageSec: 0 });
        if (hitAt !== null && k * DT >= hitAt + wait) { m.input(0, { kind: 'cut', x: 1, y: 0, strength: 0.5, ageSec: 0 }); hitAt = Infinity; }
        for (const e of m.step(DT)) {
          if (e.type !== 'strike') continue;
          if (e.strike.ai && e.strike.came === 'hit') hitAt ??= k * DT;
          else if (!e.strike.ai) wait < 0.35 ? soon++ : after++;
        }
      }
    }
  }
  expect(soon).toBe(0);
  expect(after).toBe(12);
});

it('the computer\u2019s cut is judged by the way it came, however late the news of the guard', () => {
  let cuts = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const rng = createRng(seed);
    const m = new SwordMatch({ mode: 'singles', length: 3, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'easy', seed });
    m.setReach(0, { delay: 0.45, transit: 0.3, waits: true, stands: true });
    const ways: { t: number; cover: number }[] = [];
    for (let k = 0; k < 120 * 20; k++) {
      // Waves the sword about: then the computer cuts again and again.
      m.input(0, { kind: 'blade', way: { x: 0, y: 0, z: -1 }, spin: { x: 0, y: 0, z: 0 }, speed: 400, sweep: null, aimed: true, ageSec: 0.35 });
      if (k % 45 === 0) m.input(0, { kind: 'cut', ...ray(180 * rng()), strength: 0, ageSec: 0.35 });
      for (const e of m.step(DT)) {
        const { help } = m.view.scene as SwordView;
        if (e.type === 'fx' && e.name === 'whoosh' && (e.data as { team: number }).team === 1) ways.push({ t: k * DT, cover: help!.cover! });
        if (e.type !== 'strike' || !e.strike.ai) continue;
        cuts++;
        // By then it may be on its way with the next one.
        const landed = k * DT - e.strike.ageSec - 0.45;
        expect(ways.findLast((w) => w.t < landed)!.cover).toBe(coverFor(ray(e.strike.line!)));
      }
    }
  }
  expect(cuts).toBeGreaterThan(50);
});

describe('someone who sees the match late', () => {
  it('does not get past a guard that was right when it was made, nor past one that they saw', () => {
    // They saw it 0.2 s late: when they swing along what they see, it is already another guard.
    const holds = (t: number): Holds => (t < 1 ? 90 : 0);
    expect(came(duel([far({ swings: [{ at: 1.1, line: 90 }] }), home({ holds })], 2))).toEqual(['0 blocked']);
    expect(came(duel([far({ swings: [{ at: 1.1, line: 0 }] }), home({ holds })], 2)), 'along the real one, across the one they see').toEqual(['0 blocked']);
    expect(came(duel([far({ swings: [{ at: 1.3, line: 0 }] }), home({ holds })], 2))).toEqual(['0 hit']);
    // At home both are the same.
    expect(came(duel([home({ swings: [{ at: 1.1, line: 0 }] }), home({ holds })], 2))).toEqual(['0 hit']);
  });

  it('cannot stab past either guard', () => {
    const holds = (t: number): Holds => (t < 1 ? 90 : null);
    expect(came(duel([far({ swings: [{ at: 1.1, stab: true }] }), home({ holds })], 2))).toEqual(['0 blocked']);
    expect(came(duel([far({ swings: [{ at: 1.3, stab: true }] }), home({ holds })], 2))).toEqual(['0 hit']);
  });

  it('can stop the computer\u2019s cut by what they see', () => {
    const blocked = { near: 0, far: 0, all: 0 };
    for (let seed = 1; seed <= 12; seed++) {
      for (const [who, delay, age] of [['near', 0.02, 0.03], ['far', 0.3, 0.2]] as const) {
        const m = new SwordMatch({ mode: 'singles', length: 2, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'hard', seed });
        m.setReach(0, { delay, transit: 0.3, waits: true, stands: true });
        const seen: SwordView[] = [];
        const post: { made: number; line: number }[] = [];
        for (let k = 0; k < 120 * 12; k++) {
          const v = m.view.scene as SwordView;
          seen.push(v);
          // Holds the sword across the cut from the moment they see it wind up, and level otherwise.
          const w = seen[Math.max(0, seen.length - 1 - Math.round(delay / DT))]!.fighters[1];
          const comes = w.guard === null && w.stun === 0 && w.hurt === 0;
          post.push({ made: k * DT, line: comes ? facing((Math.atan2(w.way.y, w.way.x) * 180) / Math.PI) + 90 : 0 });
          while (post[0] && post[0].made + age <= k * DT) {
            const { made, line } = post.shift()!;
            m.input(0, { kind: 'blade', way: { ...ray(line), z: 0 }, spin: { x: 0, y: 0, z: 0 }, speed: 10, sweep: null, aimed: true, ageSec: k * DT - made });
          }
          for (const e of m.step(DT)) if (e.type === 'strike' && e.strike.ai) { blocked[who] += Number(e.strike.came === 'blocked'); blocked.all += 0.5; }
        }
      }
    }
    expect(blocked.all).toBeGreaterThan(15);
    expect(Math.abs(blocked.near - blocked.far)).toBeLessThanOrEqual(0.2 * blocked.all);
  });
});

it('the same fight comes out the same from both sides', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const rng = createRng(seed);
    const someone = (make: typeof home | typeof far): Person => {
      const lines = Array.from({ length: 12 }, () => (rng() < 0.2 ? null : 45 * Math.floor(rng() * 4)));
      const swings = Array.from({ length: 5 }, (_, i) => (rng() < 0.2 ? { at: 0.3 + i * 0.5 + rng() * 0.1, stab: true as const } : { at: 0.3 + i * 0.5 + rng() * 0.1, line: 180 * rng() }));
      return make({ holds: (t) => lines[Math.floor(t / 0.3)] ?? null, swings });
    };
    const [p, q] = [someone(home), someone(far)];
    const list = (r: ReturnType<typeof duel>, turned: boolean): string[] => r.strikes.map((s) => `${turned ? 2 - s.slot : s.slot} ${s.came} ${s.t.toFixed(3)}`).sort();
    expect(list(duel([p, q], 3), false)).toEqual(list(duel([q, p], 3), true));
  }
});

it.each(['round and round', 'from side to side'])('waving the sword %s does not beat someone who guards and answers', (how) => {
  let won = 0;
  const games = 100;
  for (let seed = 0; seed < games; seed++) {
    const rng = createRng(500 + seed);
    const m = new SwordMatch({ mode: 'singles', length: 2, controllers: { 0: 'human', 2: 'human' }, difficulty: 'normal', seed });
    const blade = (line: number, sweeps: boolean): BladeInput => ({
      kind: 'blade', way: sweeps ? { x: 0, y: 0, z: -1 } : { ...ray(line), z: 0 }, spin: { x: 0, y: 0, z: 0 }, speed: sweeps ? 400 : 20, sweep: sweeps ? ray(line) : null, aimed: true, ageSec: 0.04,
    });
    let [wait, line, rest, guard, stunned] = [0.4, 0, 0, 90, 0];
    let [last, gap] = [0, 0];
    for (let k = 0; k < 60 * 300 && m.view.winner === null; k++) {
      const v = m.view.scene as SwordView;
      // One goes round and round ...
      if (how === 'round and round') line += 300 / 60;
      m.input(0, blade(line, true));
      if ((wait -= 1 / 60) <= 0) {
        wait = 0.36 + rng() * 0.1;
        last = line;
        m.input(0, { kind: 'cut', ...ray(line), strength: 0.3 + rng() * 0.7, ageSec: 0.04 });
      }
      // ... and one holds a guard for a while, half of the time across the last swing they saw. They swing when the other is stunned, 0.3 s after that, and once in a while at someone without a guard.
      if ((rest -= 1 / 60) <= 0) { rest = 0.6 + rng(); guard = rng() < 0.5 ? facing(last) + 90 : 45 * Math.floor(rng() * 4); }
      m.input(2, blade(guard, false));
      stunned = v.fighters[0].stun > 0 ? stunned + 1 / 60 : 0;
      const answers = stunned > 0.3 && stunned < 0.3 + 1.5 / 60;
      gap -= 1 / 60;
      const tries = stunned === 0 && v.fighters[1].stun === 0 && gap <= 0 && rng() < 1 / 60;
      if (tries) gap = 0.8;
      if (answers || tries) m.input(2, { kind: 'cut', ...ray(answers ? 0 : 180 * rng()), strength: 0.6, ageSec: 0.04 });
      m.step(1 / 60);
    }
    won += Number(m.view.winner === 0);
  }
  expect(won).toBeLessThanOrEqual(0.35 * games);
});
