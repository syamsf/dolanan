import { describe, expect, it } from 'vitest';
import type { GameConfig, GameEvent } from '../../../src/core/game.ts';
import { MatchSession } from '../../../src/core/session.ts';
import { tennisRules } from '../../../src/games/tennis/index.ts';

const DT = 1 / 60;
const cfg = (seed: number, over: Partial<GameConfig> = {}): GameConfig =>
  ({ mode: 'doubles', pair: true, length: 1, controllers: { 0: 'human', 1: 'human', 2: 'ai', 3: 'ai' }, difficulty: 'normal', seed, ...over });
const session = (seed = 1): MatchSession => new MatchSession(tennisRules, cfg(seed), { 0: 'Ann' });

/** One phone, in slot 0, plays for `sec` s, swinging `late` s after each ideal moment. */
function play(s: MatchSession, sec: number, late = 0.04, each: (ev: GameEvent[]) => void = () => {}): void {
  for (let i = 0; i < sec / DT && s.view.winner === null; i++) {
    const { serveWaitSlot, contact: c } = s.view;
    if (serveWaitSlot === 0 || serveWaitSlot === 1) s.input(0, { kind: 'serveReady' });
    else if (c && c.slot < 2 && !c.swung && c.inSec <= -late) s.input(0, { kind: 'swing', ageSec: 0, power: 0.7, side: 'auto' });
    each(s.step(DT));
  }
}

describe('solo 2v2', () => {
  it('one phone serves and hits for both players, in whole matches', () => {
    const hits = [0, 0, 0, 0];
    const serves = new Set<number>();
    let done = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const s = session(seed);
      play(s, 900, 0.04, (ev) => {
        const server = s.view.serveWaitSlot;
        if (server === 0 || server === 1) {
          serves.add(server);
          expect(s.phoneState(0).prompt).toBe(s.view.serveLater ? null : 'serve'); // not just after a replay
        }
        for (const e of ev) if (e.type === 'hit') hits[e.slot]!++;
      });
      if (s.view.winner !== null) done++;
    }
    expect(done).toBe(6);
    expect(serves.size).toBeGreaterThan(0);
    expect(Math.min(...hits.slice(0, 2))).toBeGreaterThan(20);
  });

  it('asks the phone to serve for its second player too', () => {
    const s = new MatchSession(tennisRules, cfg(1, { length: 3 }), { 0: 'Ann' });
    const served = new Set<number>();
    play(s, 900, 0.04, () => { const w = s.view.serveWaitSlot; if (w !== null && w < 2 && s.phoneState(0).prompt === 'serve') served.add(w); });
    expect([...served].sort()).toEqual([0, 1]);
  });

  it('leaves time to react to nearly every ball, unlike a volley at the net', () => {
    const times: number[] = [];
    for (let seed = 1; seed <= 10; seed++) {
      const s = session(seed);
      play(s, 120, 0.04, (ev) => {
        const c = s.view.contact;
        if (ev.some((e) => e.type === 'hit' && e.slot >= 2 && e.label !== 'POWER SERVE') && c && c.slot < 2) times.push(c.inSec);
      });
    }
    expect(times.length).toBeGreaterThan(100);
    expect(times.filter((t) => t < 0.55).length / times.length).toBeLessThan(0.1);
  });

  it('leaves time to react to a smash, and gives the ball to the player who has it easier', () => {
    const times: number[] = [];
    for (const difficulty of ['normal', 'hard'] as const) for (let seed = 1; seed <= 12; seed++) {
      const s = new MatchSession(tennisRules, { ...cfg(seed), difficulty }, { 0: 'Ann' });
      play(s, 120, 0.09, (ev) => {
        const c = s.view.contact;
        if (ev.some((e) => e.type === 'hit' && e.slot >= 2 && e.kind === 'smash') && c && c.slot < 2) times.push(c.inSec);
      });
    }
    expect(times.length).toBeGreaterThan(20);
    expect(times.filter((t) => t < 0.5).length / times.length).toBeLessThan(0.05);
  }, 20_000);

  it('two people in doubles still get the quick balls at the net', () => {
    const quick = (pair: boolean): number => {
      let n = 0;
      let all = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const s = new MatchSession(tennisRules, { ...cfg(seed), pair }, { 0: 'Ann', 1: 'Bo' });
        for (let i = 0; i < 90 / DT && s.view.winner === null; i++) {
          const { serveWaitSlot: w, contact: c } = s.view;
          if (w === 0 || w === 1) s.input(pair ? 0 : w, { kind: 'serveReady' });
          else if (c && c.slot < 2 && !c.swung && c.inSec <= 0) s.input(pair ? 0 : c.slot, { kind: 'swing', ageSec: 0, power: 0.7, side: 'auto' });
          const ev = s.step(DT);
          const next = s.view.contact;
          if (!ev.some((e) => e.type === 'hit' && e.slot >= 2) || !next || next.slot >= 2) continue;
          all++;
          if (next.inSec < 0.5) n++;
        }
      }
      return n / all;
    };
    expect(quick(false)).toBeGreaterThan(2 * quick(true));
    expect(quick(true)).toBeLessThan(0.12);
  });

  it('a phone that drops out hands over both players, and gets both back at the next serve', () => {
    const s = session(2);
    play(s, 1.5);
    s.left(0);
    s.step(DT);
    expect(s.view.paused).toBe(true);
    expect(s.waitingFor()).toMatchObject({ name: 'Ann' });
    for (let i = 0; i < 10.1 / DT; i++) s.step(DT);
    expect([s.view.paused, s.isHuman(0), s.isHuman(1)]).toEqual([false, false, false]);
    const team = new Set<number>();
    for (let i = 0; i < 60 / DT && s.view.winner === null; i++) for (const e of s.step(DT)) if (e.type === 'hit' && e.slot < 2) team.add(e.slot);
    expect(team.size).toBeGreaterThan(0); // the AI plays on for them
    const back = session(2);
    back.left(0);
    for (let i = 0; i < 10.1 / DT; i++) back.step(DT);
    back.joined(0, 'Ann');
    for (let i = 0; i < 60 / DT && !back.isHuman(0); i++) back.step(DT);
    expect([back.isHuman(0), back.isHuman(1)]).toEqual([true, true]);
  });

  it('a swing that arrives once the ball is past still goes to the player it was for', () => {
    let named = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const s = session(seed);
      let last: number | null = null;
      let due = 0;
      for (let i = 0; i < 60 / DT && s.view.winner === null; i++) {
        const { serveWaitSlot: w, contact: c, phase } = s.view;
        if (w === 0 || w === 1) s.input(0, { kind: 'serveReady' });
        else if (phase === 'toss' && c && c.slot < 2 && c.inSec <= 0 && !c.swung) s.input(0, { kind: 'swing', ageSec: 0, power: 0.7, side: 'auto' });
        else if (phase === 'rally' && c && c.slot < 2) { last = c.slot; due = c.inSec; }
        if (last !== null && due < -0.45) {
          s.input(0, { kind: 'swing', ageSec: 0.45, power: 0.7, side: 'auto' });
          for (const e of s.step(DT)) if (e.type === 'swingMissed') { expect([e.slot, e.why]).toEqual([last, 'lag']); named++; }
          last = null;
          due = 0;
        } else s.step(DT);
      }
    }
    expect(named).toBeGreaterThan(3);
  });
});
