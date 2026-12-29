import { describe, expect, it, vi } from 'vitest';
import type { GameConfig, GameEvent, GameMatch, GameView, PlayerInput } from '../../src/core/game.ts';
import { farReach } from '../../src/core/reach.ts';
import { MatchSession } from '../../src/core/session.ts';
import { REPLAY, Replays } from '../../src/core/replay.ts';
import { v3 } from '../../src/core/vec.ts';
import { BadmintonMatch } from '../../src/games/badminton/match.ts';
import { badminton, badmintonRules } from '../../src/games/badminton/index.ts';
import { solveShuttle } from '../../src/games/badminton/shots.ts';
import { behind, tennis, tennisRules } from '../../src/games/tennis/index.ts';
import { Match } from '../../src/games/tennis/match.ts';
import { solveLaunch } from '../../src/games/tennis/shot.ts';

const STEP = 1 / 60;
const PAUSE = 1.5;
type Hit = (x?: number, z?: number, smash?: boolean) => void;
interface Court { m: GameMatch; hit: Hit }

const cfg = (length: number, over: Partial<GameConfig> = {}): GameConfig => ({ mode: 'singles', length, controllers: { 0: 'human', 2: 'human' }, difficulty: 'normal', seed: 4, ...over });
/** Both players are people who stand and look on, so whatever `hit` hits comes down. */
const COURTS: [string, (over?: Partial<GameConfig>) => Court][] = [
  ['badminton', (over) => {
    const m = new BadmintonMatch(cfg(5, over));
    return { m, hit: (x = 2, z = -5.5, smash = true) => m.forTest_launch(0, solveShuttle(v3(0, 2.6, 3), v3(x, 0, z), 'smash'), smash ? 'smash' : undefined) };
  }],
  ['tennis', (over) => {
    const c = cfg(1, over);
    const inner = new Match({ ...c, gamesToWin: 1 });
    return { m: behind(inner), hit: (x = 3, z = -9, smash = true) => inner.forTest_launch(0, solveLaunch(v3(0, 2.6, 8), v3(x, 0, z), 'flat'), 'smash', smash ? 'smash' : undefined) };
  }],
];
const swing = (ageSec = 0): PlayerInput => ({ kind: 'swing', ageSec, power: 0.7, side: 'auto' });

describe.each(COURTS)('a replay in %s', (id, court) => {
  /** Steps until `done`, for at most 20 s; how long that took. */
  const until = (m: GameMatch, done: (v: GameView) => boolean, ev: GameEvent[] = []): number => {
    let t = 0;
    for (; !done(m.view); t += STEP) {
      if (t > 20) throw new Error('never');
      ev.push(...m.step(STEP));
    }
    return t;
  };
  const again = (v: GameView): boolean => v.replay != null;
  const point = (v: GameView): boolean => v.phase === 'pointOver';
  const serve = (v: GameView): boolean => v.phase === 'serveWait';
  /** A replay that is due, `sec` into it. */
  const started = (sec: number, over?: Partial<GameConfig>): Court => {
    const c = court(over);
    c.hit();
    until(c.m, again);
    for (let t = 0; t < sec - 1e-9; t += STEP) c.m.step(STEP);
    return c;
  };

  it('comes after a smash that nobody got, once the usual pause is over, and shows it from before the hit to after the landing', () => {
    const { m, hit } = court();
    hit();
    until(m, point);
    expect(until(m, again)).toBeCloseTo(PAUSE, 1);
    const { replay } = m.view;
    expect(replay!.hit).toMatchObject({ slot: 0, pos: { y: 2.6 } });
    expect(replay!.down.pos.z).toBeLessThan(-4);
    const shown: number[] = [];
    const ev: GameEvent[] = [];
    while (again(m.view)) { shown.push(m.view.replay!.clock); ev.push(...m.step(STEP)); }
    expect(shown.length * STEP).toBeLessThan(3.05);
    expect(shown.length * STEP).toBeGreaterThan(2);
    expect(shown[0]).toBeCloseTo(replay!.hit.clock - REPLAY.before, 1);
    expect(shown.at(-1)).toBeCloseTo(replay!.down.clock + REPLAY.past, 1);
    expect(shown.every((t, i) => i === 0 || t > shown[i - 1]!)).toBe(true);
    expect(m.view.phase).toBe('serveWait');
    expect(ev.filter((e) => e.type !== 'toast')).toEqual([]);
  });

  it('tells the new score from its start, and the same one after it', () => {
    const { m } = started(0);
    const { points } = m.view.hudScore;
    expect(points).toEqual(id === 'tennis' ? ['15', '0'] : ['1', '0']);
    until(m, serve);
    expect(m.view.hudScore.points).toEqual(points);
  });

  it('is where and when the ball really came down', () => {
    const { m, hit } = court();
    hit();
    let down = 0;
    let at = v3(0, 0, 0);
    while (!again(m.view)) {
      const lands = m.step(STEP).some((e) => e.type === 'fx' && (e.name === 'floor' || e.name === 'bounce'));
      if ((lands || (id === 'badminton' && m.view.ball?.y === 0)) && down === 0) [down, at] = [m.view.clock!, m.view.ball!];
    }
    const { down: shown } = m.view.replay!;
    expect(Math.abs(shown.clock - down)).toBeLessThan(STEP + 1e-6);
    expect(Math.hypot(shown.pos.x - at.x, shown.pos.z - at.z)).toBeLessThan(0.5);
  });

  it('does not come after a hit that is no smash, nor when the ball was out', () => {
    for (const [x, z, smash] of [[1, -5, false], [9, -5, true]] as const) {
      const { m, hit } = court();
      hit(x, z, smash);
      until(m, point);
      const took = until(m, (v) => { expect(again(v)).toBe(false); return serve(v); });
      expect(took).toBeCloseTo(PAUSE, 1);
    }
  });

  it('is ended by a swing of anybody who plays, but not in its first moments', () => {
    for (const slot of [0, 2]) {
      const { m } = started(0.1);
      m.input(slot, swing());
      m.step(STEP);
      expect(again(m.view)).toBe(true);
      for (let t = 0; t < 0.3; t += STEP) m.step(STEP);
      m.input(slot, swing(0.25)); // made too soon, and only heard of now
      m.step(STEP);
      expect(again(m.view)).toBe(true);
      m.input(slot, swing());
      m.step(STEP);
      expect(m.view.phase).toBe('serveWait');
    }
  });

  it('goes straight on to the serve when it is ended, also between two steps of the match', () => {
    const { m } = started(1);
    m.input(0, swing());
    m.step(1e-6);
    expect(m.view.phase).toBe('serveWait');
  });

  it('is not ended by a computer, nor by somebody who does not play', () => {
    const { m } = started(1, { controllers: { 0: 'human', 2: 'ai' }, difficulty: 'easy' });
    m.input(2, swing());
    m.input(3, swing());
    m.step(STEP);
    expect(again(m.view)).toBe(true);
  });

  it('is not there for computers alone', () => {
    const { m } = court();
    m.setController(0, 'ai');
    m.setController(2, 'ai');
    for (let t = 0; t < 240 && m.view.winner === null; t += STEP) { m.step(STEP); expect(again(m.view)).toBe(false); }
  });

  it('is no time to serve, nor is the moment after it', () => {
    const tap: PlayerInput = id === 'tennis' ? { kind: 'serveReady', ageSec: 0 } : swing();
    const { m } = started(1);
    m.input(0, swing());
    m.step(STEP);
    const server = m.view.serveWaitSlot!;
    expect(server).toBe(0);
    m.input(server, tap); // the end of the same swing
    m.step(STEP);
    expect(m.view.phase).toBe('serveWait');
    for (let t = 0; t < 0.4; t += STEP) m.step(STEP);
    m.input(server, { ...tap, ageSec: 0.35 } as PlayerInput); // made in the replay, and late
    m.step(STEP);
    expect(m.view.phase).toBe('serveWait');
    m.input(server, tap);
    m.step(STEP);
    if (id === 'badminton') for (let t = 0; t < 0.3; t += STEP) m.step(STEP); // it may still be a wind-up
    expect(m.view.phase).not.toBe('serveWait');
  });

  it('goes by what someone at another screen sees', () => {
    const { m } = started(0.4);
    m.setReach!(2, farReach(300, 40, true));
    m.input(2, swing()); // they have seen a tenth of a second of it
    m.step(STEP);
    expect(again(m.view)).toBe(true);
    for (let t = 0; t < 0.3; t += STEP) m.step(STEP);
    m.input(2, swing());
    m.step(STEP);
    expect(again(m.view)).toBe(false);
  });

  it('stands still in a pause, and goes on after it, also when the computer plays for someone from then on', () => {
    const { m } = started(1);
    const { clock } = m.view.replay!;
    m.setPaused(true);
    for (let t = 0; t < 2; t += STEP) m.step(STEP);
    expect(m.view.replay!.clock).toBe(clock);
    m.setController(2, 'ai');
    m.setPaused(false);
    expect(until(m, serve)).toBeLessThan(2.1);
  });

  it('makes the end of the match wait', () => {
    const { m, hit } = court();
    const ev: GameEvent[] = [];
    let replays = 0;
    for (let i = 0; m.view.winner === null; i++) {
      hit(2, -5, i % 2 === 1);
      until(m, (v) => again(v) || serve(v) || v.winner !== null, ev);
      if (!again(m.view)) continue;
      replays++;
      expect(ev.some((e) => e.type === 'match')).toBe(false);
      until(m, (v) => !again(v), ev);
    }
    expect(replays).toBeGreaterThan(1);
    expect(ev.at(-1)).toMatchObject({ type: 'match', team: 0 });
  });
});

describe.each([badmintonRules, tennisRules])('a whole match of $id with a person', (game) => {
  /** Someone who serves when asked and always swings just in time. */
  const played = (): { events: GameEvent[]; replays: number; sec: number } => {
    const m = game.createMatch(cfg(game.lengths[0]!.value, { controllers: { 0: 'human', 2: 'ai' }, difficulty: 'easy', seed: 9 }));
    const events: GameEvent[] = [];
    let [replays, was, sec] = [0, false, 0];
    for (; m.view.winner === null && sec < 1500; sec += STEP) {
      const { contact: c, serveWaitSlot, replay } = m.view;
      if (serveWaitSlot === 0) m.input(0, game.serve === 'toss' ? { kind: 'serveReady', ageSec: 0 } : swing());
      if (c?.slot === 0 && !c.swung && c.inSec <= 0) m.input(0, { kind: 'swing', ageSec: -c.inSec, power: 1, side: 'auto' });
      if (replay && !was) replays++;
      was = !!replay;
      events.push(...m.step(STEP));
    }
    return { events, replays, sec };
  };

  it('goes the same way with and without replays, only longer', () => {
    const a = played();
    const over = vi.spyOn(Replays.prototype, 'over').mockImplementation(() => {});
    const b = played();
    over.mockRestore();
    expect(a.replays).toBeGreaterThan(0);
    expect(b.replays).toBe(0);
    const told = (ev: GameEvent[]) => ev.map((e) => (e.type === 'hit' ? `${e.slot} ${e.label}` : e.type === 'point' || e.type === 'match' ? `${e.type} ${e.team}` : e.type));
    expect(told(a.events)).toEqual(told(b.events));
    expect(a.sec).toBeGreaterThan(b.sec + 1);
    expect(a.sec).toBeLessThan(b.sec + 3.1 * a.replays);
  });
});

describe('the phone after a replay', () => {
  it.each([tennis, badminton])('is asked to serve only once a serve counts, so no toss is lost: $id', (game) => {
    let skipped = 0;
    for (let seed = 1; seed < 9; seed++) {
      const s = new MatchSession(game, cfg(game.lengths[0]!.value, { controllers: { 0: 'human', 2: 'ai' }, difficulty: 'easy', seed }), { 0: 'A' });
      let shown = 0;
      let after = false;
      for (let t = 0; t < 300 && s.view.winner === null; t += STEP) {
        const { serveWaitSlot, contact, replay } = s.view;
        const asked = s.phoneState(0).prompt !== null;
        if (serveWaitSlot === 0 && asked) {
          s.input(0, game.serve === 'toss' ? { kind: 'serveReady', ageSec: 0 } : { ...swing(), power: 1 } as PlayerInput);
          s.step(STEP);
          if (after && game.serve === 'toss') { skipped++; expect(s.view.phase).toBe('toss'); }
          after = false;
          continue;
        }
        if (contact?.slot === 0 && !contact.swung && contact.inSec <= -0.03) s.input(0, { ...swing(-contact.inSec), power: 1 } as PlayerInput);
        shown = replay ? shown + STEP : 0;
        if (shown > 0.6) { s.input(0, swing()); after = true; }
        s.step(STEP);
      }
    }
    if (game.serve === 'toss') expect(skipped).toBeGreaterThan(0);
  });
});
