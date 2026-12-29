import { describe, expect, it } from 'vitest';
import type { GameEvent, GameMatch, GameRules } from '../../src/core/game.ts';
import { farReach, lineReach, near, type Reach } from '../../src/core/reach.ts';
import { badmintonRules } from '../../src/games/badminton/index.ts';
import { tennisRules } from '../../src/games/tennis/index.ts';

const DT = 1 / 120;
type Swing = { power: number; side: 'fore' | 'back' | 'auto' };
const HARD: Swing = { power: 1, side: 'auto' };

/** Two people who swing at the ball as they see it: `off` s from the ideal moment, and it arrives `age` s later. */
interface Person { reach: Reach; age: number; off: (n: number) => number | null; swings?: (n: number) => (Swing & { after: number })[] }
const athome = (off = 0): Person => ({ reach: near(0), age: 0.02, off: () => off });

interface Hit { slot: number; quality: string; at: number; pos: unknown }

/** The first `hits` hits, with how long the match stood still before each. Slot 0 serves. */
function rally(game: GameRules, people: Record<number, Person>, hits: number, o: { sec?: number; each?: (m: GameMatch, t: number, stands: boolean) => void } = {}) {
  const m = game.createMatch({ mode: 'singles', length: game.id === 'tennis' ? 1 : 5, controllers: { 0: 'human', 2: 'human' }, difficulty: 'normal', seed: 4 });
  for (const [slot, p] of Object.entries(people)) m.setReach?.(Number(slot), p.reach);
  const due: { at: number; made: number; slot: number; s: Swing }[] = [];
  const out: Hit[] = [];
  const events: GameEvent[] = [];
  const stood: number[] = [0];
  let real = 0;
  let ball = '';
  let n = 0;
  let served = false;
  for (; real < (o.sec ?? 30) && out.length < hits; real += DT) {
    const v = m.view;
    if (v.serveWaitSlot !== null && !served) {
      served = true;
      const p = people[v.serveWaitSlot]!;
      // Badminton serves with the swing itself; tennis tosses first.
      due.push({ at: real + 0.5 + p.reach.delay + p.age, made: real + 0.5 + p.reach.delay, slot: v.serveWaitSlot, s: HARD });
    }
    if (v.serveWaitSlot === null) served = false;
    const c = v.contact;
    const key = c ? `${c.slot} ${c.pos.x} ${c.pos.z}` : '';
    if (c && key !== ball) {
      ball = key;
      const p = people[c.slot]!;
      const seen = real + c.inSec + p.reach.delay;
      const off = p.off(n);
      const all = p.swings?.(n) ?? (off === null ? [] : [{ ...HARD, after: off }]);
      for (const { after, ...s } of all) due.push({ at: seen + after + p.age, made: seen + after, slot: c.slot, s });
      n++;
    }
    for (const d of due.splice(0)) {
      if (d.at > real + 1e-9) due.push(d);
      else m.input(d.slot, { kind: 'swing', ageSec: real - d.made, ...d.s });
    }
    const before = JSON.stringify([v.ball, v.players.map((p) => p.pos), v.contact?.inSec, v.phase]);
    const ev = m.step(DT);
    const stands = JSON.stringify([m.view.ball, m.view.players.map((p) => p.pos), m.view.contact?.inSec, m.view.phase]) === before;
    if (stands && (v.phase === 'rally' || v.phase === 'toss')) stood[stood.length - 1]! += DT;
    events.push(...ev);
    for (const e of ev) {
      if (e.type !== 'hit') continue;
      out.push({ slot: e.slot, quality: e.quality, at: real, pos: e.pos });
      stood.push(0);
    }
    o.each?.(m, real, stands);
  }
  return { hits: out, events, stood, view: m.view };
}

const far = (delay: number, age: number, off = 0, stands = true): Person => ({ reach: { ...farReach(delay * 1000, age * 1000, stands), transit: 0.3 }, age, off: () => off });

describe('how far a player is', () => {
  it('is never more than half a second late, and allows 0.15 to 0.3 s for the way', () => {
    expect(farReach(130, 20, true)).toEqual({ delay: 0.13, transit: 0.15, waits: true, stands: true });
    expect(farReach(900, 900, false)).toEqual({ delay: 0.5, transit: 0.3, waits: true, stands: false });
    expect(farReach(-5, null, true).delay).toBe(0);
    expect(farReach(100, 120, true).transit).toBeCloseTo(0.2);
  });
  it('gives a phone that comes by the internet a quarter of a second at once, and 0.3 at most', () => {
    expect(lineReach(0.02, null, 0, false)).toEqual({ delay: 0.02, transit: 0.25, waits: false, stands: false });
    expect(lineReach(0, 60, 0.1, true)).toEqual({ delay: 0, transit: 0.25, waits: false, stands: true });
    expect(lineReach(0, 200, 0, true).transit).toBeCloseTo(0.28);
    expect(lineReach(0, 60, 0.27, true).transit).toBeCloseTo(0.27);
    expect(lineReach(0, 900, 0.9, true).transit).toBe(0.3);
  });
});

/** How long each of the first two balls gives the one at home until their next contact, as it leaves the racket of `p`. */
function timesLeft(game: GameRules, p: Person): number[] {
  const all = new Map<string, number>();
  rally(game, { 0: p, 2: athome() }, 5, {
    each: ({ view: { contact: c } }) => {
      if (c?.slot === 2 && !all.has(`${c.pos.x} ${c.pos.z}`)) all.set(`${c.pos.x} ${c.pos.z}`, c.inSec);
    },
  });
  return [...all.values()].slice(0, 2);
}

describe.each([badmintonRules, tennisRules])('a player at another screen ($id)', (game) => {
  it.each([0.1, 0.3, 0.5])('gets for a swing timed on what they saw, %f s late, what it gets at the laptop', (delay) => {
    for (const age of [0.05, 0.25]) {
      for (const off of [-0.2, -0.05, 0, 0.05, 0.2]) {
        const home = rally(game, { 0: athome(), 2: athome(off) }, 2).hits;
        const there = rally(game, { 0: athome(), 2: far(delay, age, off) }, 2).hits;
        expect(there.map((h) => [h.slot, h.quality])).toEqual(home.map((h) => [h.slot, h.quality]));
        expect(there.map((h) => h.pos)).toEqual(home.map((h) => h.pos));
      }
    }
  });

  it('leaves the other player the time they have at home', () => {
    const home = timesLeft(game, { ...athome(), age: 0 });
    expect(home.length).toBe(2);
    for (const [delay, age] of [[0.1, 0.05], [0.3, 0.25], [0.5, 0.29]] as const) {
      timesLeft(game, far(delay, age)).forEach((t, i) => expect(Math.abs(t - home[i]!)).toBeLessThan(0.02));
    }
  });

  it('is waited for once for each ball, for as long as the swing took', () => {
    const { stood, hits } = rally(game, { 0: athome(), 2: far(0.2, 0.1) }, 4);
    expect(hits.length).toBe(4);
    expect(stood[1]).toBeGreaterThan(0.27);
    expect(stood[1]).toBeLessThan(0.33);
    expect(stood[2]).toBeLessThan(0.02); // the ball at the one at the laptop
  });

  it('is not waited for when they swing early enough', () => {
    const { stood, hits } = rally(game, { 0: athome(), 2: far(0.1, 0.05, -0.2) }, 2);
    expect(hits.length).toBe(2);
    expect(stood[1]).toBeLessThan(0.02);
  });

  it('is waited for no longer than a swing may take, and then the point is played out', () => {
    const { stood, events } = rally(game, { 0: athome(), 2: { ...far(0.2, 0.1), off: () => null } }, 2, { sec: 12 });
    expect(stood[1]).toBeGreaterThan(0.7);
    expect(stood[1]).toBeLessThan(0.8); // window 0.25 + 0.2 late + 0.3 on its way
    expect(events.some((e) => e.type === 'point')).toBe(true);
  });

  it('may wave the racket back softly first', () => {
    const wave: Person = { ...far(0.2, 0.1), swings: () => [{ power: 0.3, side: 'back', after: -0.12 }, { power: 1, side: 'fore', after: 0.02 }] };
    const one: Person = { ...far(0.2, 0.1), swings: () => [{ power: 1, side: 'fore', after: 0.02 }] };
    const a = rally(game, { 0: athome(), 2: wave }, 2).hits;
    const b = rally(game, { 0: athome(), 2: one }, 2).hits;
    expect(a.length).toBe(2);
    expect(a[1]!.quality).toBe(b[1]!.quality);
  });

  it('can be taken over by the computer while the match stands still', () => {
    let done = false;
    const { events } = rally(game, { 0: athome(), 2: { ...far(0.2, 0.1), off: () => null } }, 3, {
      sec: 15,
      each: (m, _t, stands) => {
        if (done || !stands || m.view.contact?.slot !== 2) return;
        done = true;
        m.setController(2, 'ai');
      },
    });
    expect(done).toBe(true);
    expect(events.some((e) => e.type === 'point' || (e.type === 'hit' && e.slot === 2))).toBe(true);
  });

  it.each([0.1, 0.3, 0.5])('is not waited for when that is turned off, and what they swing counts the same, %f s late', (delay) => {
    for (const age of [0.12, 0.29]) {
      for (const off of [-0.2, -0.05, 0, 0.05, 0.2]) {
        const home = rally(game, { 0: athome(), 2: athome(off) }, 2).hits;
        const there = rally(game, { 0: athome(), 2: far(delay, age, off, false) }, 2);
        expect(there.hits.map((h) => [h.slot, h.quality]), `off ${off}, ${age} on its way`).toEqual(home.map((h) => [h.slot, h.quality]));
        expect(there.events.some((e) => e.type === 'swingMissed')).toBe(false);
        if (delay + off + age < 0.5) expect(Math.max(...there.stood), `off ${off}, ${age} on its way`).toBeLessThan(0.02); // later than that it may lie on the ground
      }
    }
  });

  it('changes nothing for people who are all at the laptop', () => {
    const plain = rally(game, { 0: athome(), 2: athome(0.03) }, 6);
    const said = rally(game, { 0: { ...athome(), reach: near(0) }, 2: { ...athome(0.03), reach: near(0) } }, 6);
    expect(said.hits).toEqual(plain.hits);
    expect(Math.max(...plain.stood)).toBeLessThan(0.02);
  });
});

describe.each([badmintonRules, tennisRules])('a phone that comes by the internet, at the first screen ($id)', (game) => {
  const online = (person: boolean, off = 0, delay = 0): Person => ({ reach: lineReach(delay, 60, 0, person), age: 0.24, off: () => off });
  const lags = (events: GameEvent[]): number => events.filter((e) => e.type === 'swingMissed' && e.why === 'lag').length;

  it.each([true, false])('a swing 0.24 s on its way counts from the first ball, and as much as at home (a person across: %s)', (person) => {
    for (const off of [-0.2, -0.05, 0, 0.05, 0.2]) {
      const home = rally(game, { 0: athome(), 2: athome(off) }, 2);
      const there = rally(game, { 0: athome(), 2: online(person, off) }, 2);
      expect(there.hits.map((h) => [h.slot, h.quality]), `off ${off}`).toEqual(home.hits.map((h) => [h.slot, h.quality]));
      expect(lags(there.events)).toBe(0);
    }
    const both = rally(game, { 0: online(person), 2: online(person) }, 6);
    expect(both.hits.length).toBe(6);
    expect(lags(both.events)).toBe(0);
  });

  it('counts with a late picture as well', () => {
    const { hits, events } = rally(game, { 0: online(true, 0, 0.1), 2: online(true, 0, 0.1) }, 4);
    expect(hits.length).toBe(4);
    expect(lags(events)).toBe(0);
  });

  it('against a person leaves them the time they have at home', () => {
    const home = timesLeft(game, { ...athome(), age: 0 });
    expect(home.length).toBe(2);
    timesLeft(game, online(true)).forEach((t, i) => expect(Math.abs(t - home[i]!)).toBeLessThan(0.02));
  });

  it('against the computer the match never stands still', () => {
    const { stood, hits } = rally(game, { 0: online(false), 2: online(false) }, 6);
    expect(hits.length).toBe(6);
    expect(Math.max(...stood)).toBeLessThan(0.02);
    expect(Math.max(...rally(game, { 0: online(true), 2: online(true) }, 6).stood)).toBeGreaterThan(0.2);
  });
});
