import { describe, expect, it } from 'vitest';
import type { CalInput } from '../../../src/core/calibration.ts';
import { tennisCalibration as cal } from '../../../src/games/tennis/calibration.ts';
import { tennisRules } from '../../../src/games/tennis/index.ts';
import { MatchSession } from '../../../src/core/session.ts';

const step = (id: string) => cal.steps.find((s) => s.id === id)!;
const input = (o: Partial<CalInput>): CalInput => ({ power: 0.5, side: 'fore', toss: false, ...o });

describe('tennisCalibration', () => {
  it('lists 9 steps in order', () => {
    expect(cal.steps.map((s) => s.id)).toEqual([
      'forehand', 'backhand', 'lob', 'slice', 'topspin', 'serve', 'aim-left', 'aim-middle', 'aim-right',
    ]);
    expect(cal.steps.map((s) => s.count)).toEqual([4, 4, 4, 4, 4, 3, 5, 5, 5]);
    expect(step('serve').kind).toBe('serve');
    expect(cal.steps.filter((s) => s.kind === 'swing')).toHaveLength(8);
    expect(Object.keys(cal.thresholds)).toEqual(['AIM']);
  });
  it('reads side steps', () => {
    expect(cal.read(step('forehand'), input({ side: 'back' }))).toEqual({ label: 'back', ok: false });
    expect(cal.read(step('forehand'), input({ side: 'fore' }))).toEqual({ label: 'fore', ok: true });
    expect(cal.read(step('backhand'), input({ side: 'back' }))).toEqual({ label: 'back', ok: true });
  });
  it('reads shot steps', () => {
    expect(cal.read(step('slice'), input({ shot: 'slice' }))).toEqual({ label: 'slice', ok: true });
    expect(cal.read(step('lob'), input({ shot: 'flat' }))).toEqual({ label: 'flat', ok: false });
    expect(cal.read(step('topspin'), input({}))).toEqual({ label: '?', ok: false });
  });
  it('reads serve', () => {
    expect(cal.read(step('serve'), input({ toss: true }))).toEqual({ label: 'toss ✓', ok: true });
    expect(cal.read(step('serve'), input({ toss: false }))).toEqual({ label: 'no toss', ok: false });
  });
  it('reads aim steps', () => {
    expect(cal.read(step('aim-left'), input({ aim: -20 }))).toEqual({ label: 'left', ok: true });
    expect(cal.read(step('aim-middle'), input({ aim: 5 }))).toEqual({ label: 'middle', ok: true });
    expect(cal.read(step('aim-right'), input({ aim: 8 }))).toEqual({ label: 'middle', ok: false });
    expect(cal.read(step('aim-right'), input({ aim: 20 }))).toEqual({ label: 'right', ok: true });
    expect(cal.read(step('aim-left'), input({}))).toEqual({ label: 'timing', ok: false });
  });
  it('is on the game', () => {
    expect(tennisRules.calibration).toBe(cal);
  });
});

describe('calibration backdrop', () => {
  it('a new match waits for the serve, so the frozen court behind the panel has no ball in play', () => {
    const s = new MatchSession(tennisRules, { mode: 'doubles', length: 1, controllers: {}, difficulty: 'hard', seed: 1 }, {});
    expect(s.view.phase).toBe('serveWait'); // held by the server, not served
  });
});

describe('tennis calibration demos', () => {
  it('labels every step with its demo', () => {
    const d = (motion: string, side: string, pace: string, aim?: string) => ({ motion, side, pace, ...(aim ? { aim } : {}) });
    const want: Record<string, object> = {
      forehand: d('sidearm', 'fore', 'normal'),
      backhand: d('sidearm', 'back', 'normal'),
      lob: d('underhand', 'fore', 'normal'),
      slice: d('chop', 'fore', 'normal'),
      topspin: d('brush', 'fore', 'normal'),
      serve: d('toss-serve', 'fore', 'normal'),
      'aim-left': d('sidearm', 'fore', 'hard', 'left'),
      'aim-middle': d('sidearm', 'fore', 'hard', 'middle'),
      'aim-right': d('sidearm', 'fore', 'hard', 'right'),
    };
    expect(Object.fromEntries(cal.steps.map((s) => [s.id, s.demo]))).toEqual(want);
  });
  it('teaches matches to aim by swing direction', () => {
    expect(cal.aims ?? false).toBe(true);
  });
});
