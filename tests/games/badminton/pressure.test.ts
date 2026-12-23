import { describe, expect, it } from 'vitest';
import type { GameEvent, HitKind } from '../../../src/core/game.ts';
import { createRng } from '../../../src/core/rng.ts';
import { v3, type Vec3 } from '../../../src/core/vec.ts';
import { isInCourt } from '../../../src/games/badminton/court.ts';
import { BadmintonMatch } from '../../../src/games/badminton/match.ts';
import { DROPS, isDropSwing, isOffBalance, strain, weakTarget } from '../../../src/games/badminton/pressure.ts';
import { solveShuttle } from '../../../src/games/badminton/shots.ts';
import { SHUTTLE, simulateShuttle } from '../../../src/games/badminton/shuttle.ts';

type Hit = Extract<GameEvent, { type: 'hit' }>;
const DT = SHUTTLE.dt;
const playerZ = (m: BadmintonMatch, slot: number): number => m.view.players.find((p) => p.slot === slot)!.pos.z;

/** Slot 0 is the AI, slot 2 a human, and slot 0 has just hit the shuttle to `target`. */
function facing(target: Vec3, shot: 'clear' | 'smash' = 'clear', seed = 3): BadmintonMatch {
  const m = new BadmintonMatch({ mode: 'singles', length: 11, controllers: { 0: 'ai', 2: 'human' }, difficulty: 'normal', seed });
  m.forTest_launch(0, solveShuttle(v3(0, 2.6, 3), target, shot), shot === 'smash' ? 'smash' : undefined);
  return m;
}

/** The human in slot 2 swings `late` s after the ideal moment; returns the hit it made. */
function swingAt(m: BadmintonMatch, late: number, o: { power?: number; drop?: boolean } = {}): Hit {
  while (m.view.contact!.inSec > -late) m.step(DT);
  m.input(2, { kind: 'swing', ageSec: 0, power: o.power ?? 0.7, side: 'auto', ...(o.drop ? { drop: true } : {}) });
  for (let i = 0; i < 60; i++) {
    const hit = m.step(DT).find((e) => e.type === 'hit');
    if (hit?.type === 'hit') return hit;
  }
  throw new Error('no hit');
}

const CORNER = v3(2.3, 0, -6.4);
const MIDDLE = v3(0, 0, -5);

describe('off balance', () => {
  it('is a long run without perfect timing; a smash counts as a longer one', () => {
    expect(isOffBalance(strain(3, false), 'good')).toBe(true);
    expect(isOffBalance(strain(3, false), 'weak')).toBe(true);
    expect(isOffBalance(strain(3, false), 'perfect')).toBe(false);
    expect(isOffBalance(strain(2.5, false), 'good')).toBe(false);
    expect(isOffBalance(strain(2.5, true), 'good')).toBe(true);
  });

  it('the weak shot lands inside, and can be hit from above', () => {
    const rng = createRng(4);
    for (const [team, by, near, far] of [[0, 'human', 5.2, 6], [1, 'ai', 2.7, 3.5]] as const) {
      for (const x of [-2.5, 0, 2.5]) {
        const from = v3(x, 1.2, team === 0 ? 6 : -6);
        const target = weakTarget(from, team, by, rng);
        const depth = team === 0 ? -target.z : target.z;
        expect(depth).toBeGreaterThanOrEqual(near);
        expect(depth).toBeLessThanOrEqual(far);
        expect(isInCourt(target, team === 0 ? 1 : 0, 'singles')).toBe(true);
        let highestOver = 0;
        simulateShuttle(solveShuttle(from, target, 'lift'), 6, (s) => {
          if (Math.sign(s.pos.z) === Math.sign(target.z) && Math.abs(s.pos.z) > 1.2) highestOver = Math.max(highestOver, s.pos.y);
        });
        expect(highestOver).toBeGreaterThan(2.6);
      }
    }
  });

  it('a stretched, mistimed return is weak, says so, and gives the other side a chance', () => {
    const m = facing(CORNER);
    const hit = swingAt(m, 0.1);
    expect(hit).toMatchObject({ slot: 2, kind: 'offBalance', label: 'OFF BALANCE', hard: false });
    expect(m.view.chance).toBe(0);
    const stumble = () => m.view.players.find((p) => p.slot === 2)!.stumble!;
    expect(stumble()).toBeGreaterThan(0.8);
    for (let i = 0; i < 0.85 / DT; i++) m.step(DT);
    expect(stumble()).toBe(0);
  });

  it('perfect timing saves a stretched player, and an easy ball never puts one off balance', () => {
    const saved = facing(CORNER);
    expect(swingAt(saved, 0).kind).not.toBe('offBalance');
    expect(saved.view.chance).toBeNull();
    expect(swingAt(facing(MIDDLE), 0.1).kind).not.toBe('offBalance');
  });

  it('a human who stumbled still gets a fair swing at whatever comes back', () => {
    let weak = 0;
    let lost = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const m = new BadmintonMatch({ mode: 'singles', length: 11, controllers: { 0: 'ai', 2: 'human' }, difficulty: 'hard', seed });
      let stumbled = false;
      let swung = false;
      let owed = false; // a hit, after a stumble
      for (let i = 0; i < 120 * 60 && m.view.winner === null; i++) {
        const c = m.view.contact;
        if (m.view.serveWaitSlot === 2 || (c?.slot === 2 && !c.swung && c.inSec <= -0.1 && !swung)) {
          m.input(2, { kind: 'swing', ageSec: 0, power: 0.7, side: 'auto' });
          swung = true;
        }
        for (const e of m.step(DT)) {
          if (e.type === 'point') {
            if (owed) lost++;
            owed = stumbled = false;
          }
          if (e.type !== 'hit') continue;
          swung = false;
          owed = false;
          if (e.slot === 2) stumbled = e.kind === 'offBalance';
          else if (stumbled && m.view.landing) {
            weak++;
            owed = true;
            expect(m.view.contact, `seed ${seed}`).toMatchObject({ slot: 2 });
            expect(m.view.contact!.inSec, `seed ${seed}`).toBeGreaterThan(0.33);
          }
        }
      }
    }
    expect(weak).toBeGreaterThan(10);
    expect(lost / weak).toBeLessThan(0.05); // swung 0.1 s late, nearly all still come back
  });

  /** How often a player hits two off-balance shots in a row within a rally. */
  function twiceRunning(human: boolean): { weak: number; twice: number } {
    const out = { weak: 0, twice: 0 };
    for (let seed = 1; seed <= 9; seed++) {
      const m = new BadmintonMatch({ mode: 'singles', length: 11, controllers: { 0: human ? 'human' : 'ai', 2: 'ai' }, difficulty: 'normal', seed });
      let last: Record<number, HitKind | undefined> = {};
      for (let i = 0; i < 120 / DT && m.view.winner === null; i++) {
        const c = m.view.contact;
        if (m.view.serveWaitSlot === 0 && human) m.input(0, { kind: 'swing', ageSec: 0, power: 0.7, side: 'auto' });
        if (human && c?.slot === 0 && !c.swung && c.inSec <= -0.1) m.input(0, { kind: 'swing', ageSec: 0, power: 0.7, side: 'auto' });
        for (const e of m.step(DT)) {
          if (e.type === 'point') last = {};
          if (e.type !== 'hit' || (human && e.slot !== 0)) continue;
          if (e.kind === 'offBalance') {
            out.weak++;
            if (last[e.slot] === 'offBalance') out.twice++;
          }
          last[e.slot] = e.kind;
        }
      }
    }
    return out;
  }

  it('beats an AI stretched twice running, so setting it up wins the rally', () => {
    const ai = twiceRunning(false);
    expect(ai.weak).toBeGreaterThan(30);
    expect(ai.twice).toBe(0);
  });

  it('never takes the second shot away from a human', () => {
    expect(twiceRunning(true).twice).toBeGreaterThan(0);
  });

  it('a serve return is never off balance', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const m = new BadmintonMatch({ mode: 'singles', length: 11, controllers: { 0: 'ai', 2: 'human' }, difficulty: 'normal', seed });
      while (m.view.phase !== 'rally') m.step(DT);
      expect(swingAt(m, 0.12).kind).not.toBe('offBalance');
    }
  });
});

describe('the drop shot', () => {
  it('is any swing with the button, or a gentle one from above', () => {
    expect(isDropSwing(true, 1, 0.5)).toBe(true);
    expect(isDropSwing(false, 0.3, 2.5)).toBe(true);
    expect(isDropSwing(false, 0.4, 2.5)).toBe(false);
    expect(isDropSwing(false, 0.3, 1.5)).toBe(false);
  });

  it('a hard swing with the button lands just over the net', () => {
    const m = facing(MIDDLE);
    const hit = swingAt(m, 0, { power: 0.9, drop: true });
    expect(hit).toMatchObject({ kind: 'drop', label: 'DROP SHOT', hard: false });
    expect(m.view.landing!.pos.z).toBeGreaterThan(0.4);
    expect(m.view.landing!.pos.z).toBeLessThan(2.4);
  });

  it('is decided by the real swing, not by the wind-up before it', () => {
    const m = facing(MIDDLE);
    while (m.view.contact!.inSec > 0.15) m.step(DT);
    m.input(2, { kind: 'swing', ageSec: 0, power: 0.4, side: 'back' });
    for (let i = 0; i < 0.12 / DT; i++) m.step(DT);
    m.input(2, { kind: 'swing', ageSec: 0, power: 0.9, side: 'fore', drop: true });
    let hit: Hit | undefined;
    for (let i = 0; i < 60 && !hit; i++) hit = m.step(DT).find((e): e is Hit => e.type === 'hit');
    expect(hit?.kind).toBe('drop');
  });

  it('the rival is never fooled by two drops running, though it returned the first', () => {
    let fooled = 0;
    let rested = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const m = new BadmintonMatch({ mode: 'singles', length: 11, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'easy', seed });
      let before = false;
      for (let i = 0; i < 90 / DT && m.view.winner === null; i++) {
        const c = m.view.contact;
        if (m.view.serveWaitSlot === 0 || (c?.slot === 0 && !c.swung && c.inSec <= 0)) m.input(0, { kind: 'swing', ageSec: 0, power: 0.7, side: 'auto', drop: true });
        const ev = m.step(DT);
        const mine = ev.some((e) => e.type === 'hit' && e.slot === 0);
        if (ev.some((e) => e.type === 'point')) before = false;
        if (!mine) continue;
        const now = ev.some((e) => e.type === 'fx' && e.name === 'fooled');
        if (now) fooled++;
        if (before) {
          rested++;
          expect(now, `seed ${seed}`).toBe(false);
        }
        before = now;
      }
    }
    expect(fooled).toBeGreaterThan(30);
    expect(rested).toBeGreaterThan(10);
  });

  it('a fooled rival sets off later', () => {
    const moved = { fooled: [] as number[], not: [] as number[] };
    for (let seed = 1; seed <= 30; seed++) {
      const m = facing(MIDDLE, 'clear', seed);
      while (m.view.contact!.inSec > 0) m.step(DT);
      m.input(2, { kind: 'swing', ageSec: 0, power: 0.7, side: 'auto', drop: true });
      let ev: GameEvent[] = [];
      for (let k = 0; k < 60 && !ev.some((e) => e.type === 'hit'); k++) ev = m.step(DT);
      const was = playerZ(m, 0);
      for (let t = 0; t < 0.55; t += DT) m.step(DT);
      moved[ev.some((e) => e.type === 'fx' && e.name === 'fooled') ? 'fooled' : 'not'].push(Math.abs(playerZ(m, 0) - was));
    }
    expect(moved.fooled.length).toBeGreaterThan(5);
    expect(Math.max(...moved.fooled)).toBeLessThan(0.05);
    expect(Math.min(...moved.not)).toBeGreaterThan(0.4);
  });

  it('the rival comes forward once drops repeat', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const m = facing(MIDDLE, 'clear', seed);
      let rest = 0;
      for (let i = 1; i <= DROPS.wary + 1; i++) {
        if (i > 1) m.forTest_launch(0, solveShuttle(v3(0, 2.6, 3), MIDDLE, 'clear'));
        while (m.view.contact!.inSec > 0) m.step(DT);
        rest = playerZ(m, 0);
        m.input(2, { kind: 'swing', ageSec: 0, power: 0.7, side: 'auto', drop: true });
        for (let k = 0; k < 60 && !m.step(DT).some((e) => e.type === 'hit'); k++);
      }
      expect(rest, `seed ${seed}`).toBeCloseTo(DROPS.depth, 1);
    }
  });
});

it('names what each hit was, and a perfect return of a smash is a save', () => {
  const save = swingAt(facing(v3(-0.5, 0, -4), 'smash'), 0);
  expect(save).toMatchObject({ kind: 'save', label: 'GREAT SAVE!' });
  expect(swingAt(facing(MIDDLE), 0, { power: 0.9 })).toMatchObject({ kind: 'smash' satisfies HitKind, label: 'SMASH!', hard: true });
  expect(swingAt(facing(MIDDLE), 0, { power: 0.5 })).not.toHaveProperty('kind');
});
