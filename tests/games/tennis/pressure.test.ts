import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../../src/core/game.ts';
import { createRng } from '../../../src/core/rng.ts';
import { v3, type Vec3 } from '../../../src/core/vec.ts';
import { PHYS, simulate } from '../../../src/games/tennis/ball.ts';
import { isInCourt } from '../../../src/games/tennis/court.ts';
import { tennisMatch } from '../../../src/games/tennis/index.ts';
import { Match, type MatchConfig, type MatchEvent } from '../../../src/games/tennis/match.ts';
import { isOffBalance, OFF_BALANCE, strain, weakTarget } from '../../../src/games/tennis/pressure.ts';
import { solveLaunch, solveWeakLob } from '../../../src/games/tennis/shot.ts';

const DT = PHYS.dt;
type Hit = Extract<MatchEvent, { type: 'hit' }>;

function match(over: Partial<MatchConfig> = {}): Match {
  return new Match({ mode: 'singles', gamesToWin: 1, controllers: { 0: 'ai', 2: 'human' }, difficulty: 'normal', seed: 3, ...over });
}
const from = v3(0, 1, 11);
const WIDE = v3(-3.9, 0, -10.5);
const MIDDLE = v3(0, 0, -9);

/** Slot 0 has just hit the ball to `target`. */
function facing(target: Vec3, seed = 3): Match {
  const m = match({ seed });
  m.forTest_launch(0, solveLaunch(from, target, 'flat'));
  return m;
}
/** ... and slot 0 is off balance, with a weak lob on its way to slot 2. */
function lobbed(m = match()): Match {
  m.forTest_launch(0, solveWeakLob(v3(3, 1, 12), v3(1, 0, -4.8)), 'lob', 'offBalance');
  return m;
}

/** The human in slot 2 swings `late` s after the ideal moment; the hit it made, if any, and what came before. */
function swingAt(m: Match, late: number, power = 0.7, shot: 'flat' | 'lob' = 'flat'): Hit {
  while (m.view.contact!.inSec > -late) m.step(DT);
  m.input(2, { kind: 'swing', ageSec: 0, power, side: 'auto', shot });
  for (let i = 0; i < 60; i++) {
    const hit = m.step(DT).find((e): e is Hit => e.type === 'hit');
    if (hit) return hit;
  }
  throw new Error('no hit');
}

describe('tennis off balance', () => {
  it('is a long run without perfect timing; a smash counts as a longer one, a lob or a serve never does', () => {
    const far = OFF_BALANCE.run + 0.1;
    expect(isOffBalance(strain(far, 'flat', undefined), 'good')).toBe(true);
    expect(isOffBalance(strain(far, 'flat', undefined), 'perfect')).toBe(false);
    expect(isOffBalance(strain(far - 0.5, 'flat', undefined), 'weak')).toBe(false);
    expect(isOffBalance(strain(far - 0.5, 'smash', 'smash'), 'good')).toBe(true);
    expect(isOffBalance(strain(far + 3, 'lob', undefined), 'good')).toBe(false);
    expect(isOffBalance(strain(far + 3, 'serve', undefined), 'good')).toBe(false);
  });

  it('the weak lob clears the net and lands short and inside, from anywhere', () => {
    const rng = createRng(4);
    for (const [team, by] of [[0, 'human'], [0, 'pair'], [1, 'ai']] as const) {
      for (const x of [-6, 0, 6]) for (const z of [3, 12, 17]) for (const y of [0.3, 1.2]) {
        const at = v3(x, y, team === 0 ? z : -z);
        const target = weakTarget(at, team, by, rng);
        let landed: Vec3 | null = null;
        let net = false;
        simulate(solveWeakLob(at, target), 8, (_b, _t, ev) => {
          net ||= ev.some((e) => e.type === 'net');
          landed = ev.find((e) => e.type === 'bounce')?.pos ?? null;
          return landed !== null;
        });
        const where = `${by} from ${x}, ${y}, ${z}`;
        expect(net, where).toBe(false);
        expect(isInCourt(landed!, team === 0 ? 1 : 0, 'singles'), where).toBe(true);
        expect(Math.abs(landed!.z), where).toBeLessThan(10.3);
      }
    }
  });

  it('a stretched, mistimed return is a weak lob, says so, and gives the other side a chance', () => {
    const m = facing(WIDE);
    expect(swingAt(m, 0.1)).toMatchObject({ slot: 2, kind: 'offBalance' });
    expect(m.view.chance).toBe(0);
    const stumble = () => m.view.players.find((p) => p.slot === 2)!.stumble;
    expect(stumble()).toBeGreaterThan(0.8);
    for (let i = 0; i < 0.85 / DT; i++) m.step(DT);
    expect(stumble()).toBe(0);
  });

  it('perfect timing saves a stretched player, and an easy ball never puts one off balance', () => {
    const m = facing(WIDE);
    expect(swingAt(m, 0).kind).toBeUndefined();
    expect(m.view.chance).toBeNull();
    expect(swingAt(facing(MIDDLE), 0.1).kind).toBeUndefined();
  });
});

describe('the tennis smash', () => {
  it('is any firm swing at a weak lob, towards one side or the other', () => {
    const sides = { left: 0, right: 0 };
    for (let seed = 1; seed <= 20; seed++) {
      const m = lobbed(match({ seed }));
      expect(m.view.chance).toBe(2);
      const hit = swingAt(m, 0);
      expect(hit).toMatchObject({ kind: 'smash', quality: 'perfect' });
      expect(hit.speed).toBeGreaterThan(18);
      expect(Math.abs(m.view.landing!.pos.x)).toBeGreaterThan(2);
      sides[m.view.landing!.pos.x < 0 ? 'left' : 'right']++;
    }
    expect(Math.min(sides.left, sides.right)).toBeGreaterThan(4);
  });

  it('is not one when the swing is soft, or the ball was no weak lob; how the phone was tilted does not matter', () => {
    expect(swingAt(lobbed(), 0, 0.2).kind).toBeUndefined();
    expect(swingAt(lobbed(), 0, 0.8, 'lob').kind).toBe('smash');
    expect(swingAt(facing(MIDDLE), 0, 0.9).kind).toBeUndefined();
  });

  it('a perfect return of one is a save', () => {
    const m = match();
    m.forTest_launch(0, solveLaunch(v3(0, 1.8, 6), MIDDLE, 'flat'), 'smash', 'smash');
    expect(swingAt(m, 0).kind).toBe('save');
  });

  it('is named by the game events, with a warning before the AI plays one', () => {
    const seen = { labels: new Set<string>(), warned: 0, smashes: 0 };
    for (let seed = 1; seed <= 6; seed++) {
      const m = tennisMatch({ mode: 'singles', length: 1, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed });
      let warned = false;
      for (let i = 0; i < 90 * 60 && m.view.winner === null; i++) {
        const c = m.view.contact;
        if (m.view.serveWaitSlot === 0) m.input(0, { kind: 'serveReady' });
        const late = Math.floor(i / 700) % 4 ? 0.08 : 0; // now and then perfect
        if (c?.slot === 0 && !c.swung && c.inSec <= -late) m.input(0, { kind: 'swing', ageSec: 0, power: 0.7, side: 'auto' });
        warned = m.view.threat !== null;
        for (const e of m.step(1 / 60) as GameEvent[]) {
          if (e.type !== 'hit' || !e.kind) continue;
          seen.labels.add(e.label);
          if (e.kind !== 'smash') continue;
          expect(e.hard).toBe(true);
          if (e.slot === 0) continue;
          seen.smashes++;
          if (warned) seen.warned++;
        }
      }
    }
    expect(seen.smashes).toBeGreaterThan(10);
    expect(seen.warned).toBe(seen.smashes);
    expect([...seen.labels]).toEqual(expect.arrayContaining(['OFF BALANCE', 'SMASH!', 'GREAT SAVE!']));
  });
});

describe('set up twice running', () => {
  /** What became of the balls that found a player stretched right after a weak shot of theirs. */
  function twice(late: number) {
    const m = facing(WIDE);
    swingAt(m, 0.1); // weak: slot 2 stumbles, and gets back while the lob is up
    for (let i = 0; i < 1.8 / DT; i++) m.step(DT);
    m.forTest_launch(0, solveLaunch(v3(0, 1.8, 6), v3(3.6, 0, -9.5), 'flat'), 'smash', 'smash');
    const c = m.view.contact!;
    expect(c.slot).toBe(2); // they still get their swing
    expect(c.inSec).toBeGreaterThan(0.5);
    const hit = swingAt(m, late);
    const ev: MatchEvent[] = [];
    for (let i = 0; i < 4 / DT && !ev.some((e) => e.type === 'point' || e.type === 'hit'); i++) ev.push(...m.step(DT));
    return { hit, ev };
  }

  it('a person is saved by perfect timing and otherwise hits the net', () => {
    expect(twice(0).hit.kind).toBe('save');
    const { hit, ev } = twice(0.1);
    expect(hit.kind).toBe('offBalance');
    expect(ev).toContainEqual({ type: 'point', team: 0, reason: 'net' });
  });

  it('people always get time to react, also to a smash', () => {
    const times: number[] = [];
    for (let seed = 1; seed <= 24; seed++) {
      const m = match({ controllers: { 0: 'human', 2: 'ai' }, difficulty: seed % 2 ? 'hard' : 'normal', seed });
      for (let i = 0; i < 90 * 60 && m.view.score.winner === null; i++) {
        const c = m.view.contact;
        if (m.view.phase === 'serveWait' && m.view.serverSlot === 0) m.input(0, { kind: 'serveReady' });
        if (c?.slot === 0 && !c.swung && c.inSec <= -0.08) m.input(0, { kind: 'swing', ageSec: 0, power: 0.7, side: 'auto', shot: 'flat' });
        for (const e of m.step(1 / 60)) {
          if (e.type !== 'hit' || e.slot !== 2 || e.kind !== 'smash') continue;
          const down = m.view.landing;
          if (down && isInCourt(down.pos, 0, 'singles')) times.push(m.view.contact?.inSec ?? 0); // 0: out of reach
        }
      }
    }
    expect(times.length).toBeGreaterThan(60);
    expect(times.filter((t) => t < 0.5).length / times.length).toBeLessThan(0.03);
    expect(Math.min(...times)).toBeGreaterThan(0.33);
  });

  it('two Hard AIs do not rally for ever', () => {
    let hits = 0;
    let points = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const m = match({ controllers: { 0: 'ai', 2: 'ai' }, difficulty: 'hard', seed });
      for (let i = 0; i < 240 * 60 && m.view.score.winner === null; i++) for (const e of m.step(1 / 60)) {
        if (e.type === 'hit') hits++;
        if (e.type === 'point') points++;
      }
    }
    expect(points).toBeGreaterThan(12);
    expect(hits / points).toBeLessThan(30);
  });
});
