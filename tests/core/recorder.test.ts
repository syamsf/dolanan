import { describe, expect, it } from 'vitest';
import type { GameView } from '../../src/core/game.ts';
import type { SwingFacts } from '../../src/core/matchlog.ts';
import { MatchRecorder } from '../../src/core/recorder.ts';

const at = { x: 1, y: 0, z: -3 };
const swing = (over: Partial<SwingFacts> = {}): SwingFacts => ({ ageSec: 0.03, power: 0.7, side: 'fore', ...over });
const view = (over: Partial<GameView> = {}): GameView => ({
  phase: 'rally', serveWaitSlot: null, atServeBoundary: false, paused: false, players: [], scoreLabel: '', hudScore: { games: null, points: ['1', '0'], serving: 0 },
  resultLabel: '1\u20130', winner: null, ball: null, contact: null, landing: null, threat: null, scene: null, ...over,
});
const human = (s: number): boolean => s === 0;

function start(): MatchRecorder {
  const r = new MatchRecorder({
    game: 'badminton', mode: 'singles', length: 11, difficulty: 'normal', seed: 1, rules: {}, screenDelayMs: 30,
    players: [{ slot: 0, kind: 'phone', phoneId: 'p-1', name: 'Sam', aim: null }, { slot: 2, kind: 'ai', phoneId: null, name: 'AI', aim: null }],
  });
  return r;
}
const struck = (r: MatchRecorder, slot: number, time: number, over = {}): void =>
  r.struck({ slot, ai: slot !== 0, at: time, serve: false, shot: 'clear', quality: 'good', timing: 0.01, target: at, ...over });
const faced = (r: MatchRecorder, slot: number, since: number, contact: number): void =>
  r.faced({ slot, ai: slot !== 0, since, at: contact, run: 2, height: 1.5 });
const finish = (r: MatchRecorder) => r.frame(view({ atServeBoundary: true }), 0.016, 16, human)!;

describe('MatchRecorder', () => {
  it('gives a point back once, when the next serve is due', () => {
    const r = start();
    struck(r, 2, 1, { serve: true });
    r.point(1, 'in', 2);
    expect(r.frame(view(), 0.016, 16, human)).toBeNull();
    expect(finish(r).point).toMatchObject({ no: 1, server_slot: 2, winner_team: 1, reason: 'in', hits: 1, seconds: 1, score_after: '1-0' });
    expect(finish(r)).toBeNull();
  });

  it('tells no swing, too early, out of reach and too late apart', () => {
    const outcome = (act: (r: MatchRecorder) => void): unknown => {
      const r = start();
      struck(r, 2, 1, { serve: true });
      faced(r, 0, 1, 2);
      act(r);
      r.point(1, 'in', 2.4);
      const row = finish(r).shots.find((s) => s.slot === 0)!;
      return [row.outcome, row.timing_ms, row.early_swings, row.extra_swings];
    };
    expect(outcome(() => {})).toEqual(['none', null, 0, 0]);
    expect(outcome((r) => { r.swung(0, 'early', -0.6, swing(), 1.4); r.swung(0, 'early', -0.4, swing(), 1.6); })).toEqual(['early', -400, 2, 0]);
    expect(outcome((r) => { r.swung(0, 'early', -0.4, swing(), 1.6); r.swung(0, 'counted', 0.1, swing(), 2.1); r.swung(0, 'extra', null, swing(), 2.2); })).toEqual(['missed', 100, 1, 1]);
    expect(outcome((r) => r.swung(0, 'late', 0.3, swing(), 2.3))).toEqual(['late', 300, 0, 0]);
    expect(outcome((r) => r.swung(0, 'lag', 0.1, swing(), 2.5))).toEqual(['lag', 100, 0, 0]);
  });

  it('takes a late swing that arrives after the point', () => {
    const r = start();
    struck(r, 2, 1, { serve: true });
    faced(r, 0, 1, 2);
    r.point(1, 'in', 2.3);
    r.swung(0, 'late', 0.4, swing(), 2.5);
    expect(finish(r).shots.at(-1)).toMatchObject({ outcome: 'late', timing_ms: 400 });
  });

  it('counts one late swing, and leaves an earlier hit alone when they swing at a dead ball', () => {
    const r = start();
    struck(r, 2, 1, { serve: true });
    faced(r, 0, 1, 2);
    struck(r, 0, 2);
    faced(r, 2, 2, 3);
    struck(r, 2, 3);
    faced(r, 0, 3, 4);
    r.point(0, 'net', 3.5);
    r.swung(0, 'late', 0.6, swing(), 4.6);
    expect(finish(r).shots.filter((s) => s.slot === 0)).toMatchObject([{ outcome: 'hit' }]);
    struck(r, 2, 11, { serve: true });
    faced(r, 0, 11, 12);
    r.point(1, 'in', 12.1);
    r.swung(0, 'lag', 0.1, swing(), 12.3);
    r.swung(0, 'late', 0.9, swing(), 12.9);
    expect(finish(r).shots.at(-1)).toMatchObject({ outcome: 'lag', timing_ms: 100, extra_swings: 1 });
  });

  it('has no chance for a ball that never got there', () => {
    const r = start();
    struck(r, 2, 1, { serve: true });
    faced(r, 0, 1, 2);
    r.point(0, 'net', 1.5);
    const { shots, point } = finish(r);
    expect(shots.map((s) => s.slot)).toEqual([2]);
    expect(shots[0]!.landed).toBe('net');
    expect(point.reason).toBe('net');
  });

  it('keeps one chance when the net changes who plays the ball', () => {
    const r = start();
    struck(r, 2, 1, { serve: true });
    faced(r, 0, 1, 2);
    r.swung(0, 'early', -0.5, swing(), 1.5);
    faced(r, 0, 1, 2.2);
    struck(r, 0, 2.2);
    r.point(0, 'in', 3);
    expect(finish(r).shots.filter((s) => s.slot === 0)).toMatchObject([{ at_s: 2.2, time_s: 1.2, early_swings: 1, outcome: 'hit' }]);
  });

  it('keeps the warning and the swing through a net cord, and none of it when the AI stands in', () => {
    const play = (after: (r: MatchRecorder) => void): object => {
      const r = start();
      faced(r, 2, 0, 1);
      r.frame(view({ threat: { slot: 2, inSec: 0.1 } }), 0.016, 16, human);
      struck(r, 2, 1, { shot: 'smash', kind: 'smash' });
      faced(r, 0, 1, 1.5);
      r.frame(view(), 0.016, 16, human);
      r.swung(0, 'counted', -0.1, swing(), 1.43);
      after(r);
      r.point(1, 'in', 2);
      return finish(r).shots.at(-1)!;
    };
    expect(play((r) => faced(r, 0, 1, 1.7))).toMatchObject({ warned: true, early_swings: 1, power: 0.7, outcome: 'early' });
    expect(play((r) => r.planned({ slot: 0, timing: 0.05, shot: 'lift', fooled: false }))).toMatchObject({ by_ai: true, power: null, side: null, delay_ms: null, timing_ms: null });
  });

  it('keeps a serve swing that missed the toss', () => {
    const r = start();
    r.swung(0, 'serve', -0.4, swing(), 1);
    r.serveMissed({ slot: 0, ai: false, at: 1, timing: -0.4 });
    r.swung(0, 'serve', 0.02, swing({ power: 0.9 }), 4);
    struck(r, 0, 4, { serve: true });
    r.point(0, 'in', 5);
    expect(finish(r).shots).toMatchObject([{ serve: true, outcome: 'early', timing_ms: -400, power: 0.7 }, { serve: true, outcome: 'hit', power: 0.9 }]);
  });

  it('marks the smash that was warned of', () => {
    const r = start();
    struck(r, 0, 1, { serve: true });
    faced(r, 2, 1, 2);
    r.frame(view({ threat: { slot: 2, inSec: 0.3 } }), 0.016, 16, human);
    struck(r, 2, 2, { shot: 'smash', kind: 'smash' });
    faced(r, 0, 2, 2.5);
    r.frame(view(), 0.016, 16, human);
    struck(r, 0, 2.5, { kind: 'save', shot: 'lift' });
    faced(r, 2, 2.5, 3.5);
    r.point(0, 'in', 3.6);
    expect(finish(r).shots.map((s) => [s.slot, s.warned, s.faced_kind])).toEqual([[0, false, null], [2, false, null], [0, true, 'smash'], [2, false, 'save']]);
  });

  it('notes a fault and a serve taken again', () => {
    const r = start();
    struck(r, 0, 1, { serve: true });
    faced(r, 2, 1, 2);
    r.serveAgain('fault', 1.5);
    struck(r, 0, 5, { serve: true });
    r.point(1, 'doubleFault', 5.5);
    const { shots, point } = finish(r);
    expect(shots.map((s) => [s.slot, s.landed])).toEqual([[0, 'fault'], [0, 'fault']]);
    expect(point).toMatchObject({ reason: 'doubleFault', hits: 1, seconds: 0.5 });
  });

  it('keeps by which way each phone mostly came, and nothing of who has none', () => {
    const r = start();
    expect(r.head().players.map((p) => p.line)).toEqual([null, null]);
    for (const way of ['server', 'relay', 'direct', 'relay'] as const) r.went(0, way);
    r.went(3, 'direct'); // nobody of this match
    expect(r.head().players.map((p) => p.line)).toEqual(['relay', null]);
  });

  it('keeps how long this computer\u2019s own way to the server took', () => {
    const r = start();
    expect(r.head()).toMatchObject({ host_ms_median: null, host_ms_high: null });
    for (let i = 1; i <= 21; i++) r.own(i * 10);
    expect(r.head()).toMatchObject({ host_ms_median: 110, host_ms_high: 190 });
  });

  it('sums up the match: delays, drops, AI help, pauses, frame rate and the answer', () => {
    const r = start();
    for (let i = 1; i <= 20; i++) r.swung(0, 'stray', null, swing({ ageSec: i / 100 }), i);
    for (let i = 0; i < 90; i++) r.frame(view(), 0.016, 16, human);
    for (let i = 0; i < 10; i++) r.frame(view({ paused: true }), 0.05, 100, () => false);
    r.left(0);
    r.felt(0, 'hard');
    const h = r.head();
    expect(h).toMatchObject({ ended: 'cut', paused_s: 0.5, fps_median: 63, fps_low: 10, winner: null, seconds: 1.9 });
    expect(h.players[0]).toMatchObject({ kind: 'phone', phone_id: 'p-1', delay_ms_median: 100, delay_ms_high: 190, disconnects: 1, ai_took_over_s: 0.5, felt: 'hard' });
    expect(h.players[1]).toMatchObject({ kind: 'ai', delay_ms_median: null, ai_took_over_s: 0, felt: null });
    r.frame(view({ winner: 0 }), 0.016, 16, human);
    expect(r.head()).toMatchObject({ ended: 'finished', winner: 0, screen_delay_ms: 30 });
  });
});
