import { describe, expect, it } from 'vitest';
import type { CalInput } from '../../../src/core/calibration.ts';
import { badminton } from '../../../src/games/badminton/index.ts';
import { MatchSession } from '../../../src/core/session.ts';
import { badmintonCalibration as cal } from '../../../src/games/badminton/calibration.ts';

const step = (id: string) => cal.steps.find((s) => s.id === id)!;
const input = (o: Partial<CalInput>): CalInput => ({ power: 0.5, side: 'auto', toss: false, ...o });

describe('badmintonCalibration', () => {
  it('lists 10 steps in order', () => {
    expect(cal.steps.map((s) => s.id)).toEqual([
      'serve-short', 'serve-long', 'overhead-hard', 'overhead-soft', 'waist',
      'underhand-hard', 'underhand-soft', 'aim-left', 'aim-middle', 'aim-right',
    ]);
    expect(cal.steps.map((s) => s.count)).toEqual([4, 4, 4, 4, 4, 4, 4, 5, 5, 5]);
    expect(cal.steps.every((s) => s.kind === 'swing')).toBe(true);
    expect(Object.keys(cal.thresholds)).toEqual(['TIP', 'POWER', 'HEIGHT']);
  });
  it('reads shot steps', () => {
    expect(cal.read(step('overhead-hard'), input({ tip: 60, power: 0.8 }))).toEqual({ label: 'smash', ok: true });
    expect(cal.read(step('overhead-hard'), input({ tip: 60, power: 0.3 }))).toEqual({ label: 'clear', ok: false });
    expect(cal.read(step('waist'), input({ tip: 10 }))).toEqual({ label: 'drive', ok: true });
    expect(cal.read(step('underhand-soft'), input({ tip: -60, power: 0.2 }))).toEqual({ label: 'drop', ok: true });
    expect(cal.read(step('underhand-hard'), input({ tip: -40, power: 0.7 }))).toEqual({ label: 'lift', ok: true });
    expect(cal.read(step('waist'), input({}))).toEqual({ label: '?', ok: false });
  });
  it('reads serves', () => {
    expect(cal.read(step('serve-short'), input({ power: 0.3 }))).toEqual({ label: 'serveShort', ok: true });
    expect(cal.read(step('serve-short'), input({ power: 0.8 }))).toEqual({ label: 'serveLong', ok: false });
    expect(cal.read(step('serve-long'), input({ power: 0.8 }))).toEqual({ label: 'serveLong', ok: true });
  });
  it('records aim steps', () => {
    expect(cal.read(step('aim-left'), input({ aim: -1 }))).toEqual({ label: 'recorded', ok: null });
  });
  it('is on the game', () => {
    expect(badminton.calibration).toBeDefined();
  });
});

describe('calibration backdrop', () => {
  it('a new match waits for the serve, so the frozen court behind the panel has no shuttle in play', () => {
    const s = new MatchSession(badminton, { mode: 'doubles', length: badminton.defaultLength, controllers: {}, difficulty: 'hard', seed: 1 }, {});
    expect(s.view.phase).toBe('serveWait'); // held by the server, not served
  });
});

describe('badminton calibration demos', () => {
  it('labels every step with its demo', () => {
    const fore = (motion: string, pace: string, aim?: string) => ({ motion, side: 'fore', pace, ...(aim ? { aim } : {}) });
    const want: Record<string, object> = {
      'serve-short': fore('underhand', 'soft'),
      'serve-long': fore('underhand', 'hard'),
      'overhead-hard': fore('overhead', 'hard'),
      'overhead-soft': fore('overhead', 'soft'),
      waist: fore('sidearm', 'normal'),
      'underhand-hard': fore('underhand', 'hard'),
      'underhand-soft': fore('underhand', 'soft'),
      'aim-left': fore('sidearm', 'hard', 'left'),
      'aim-middle': fore('sidearm', 'hard', 'middle'),
      'aim-right': fore('sidearm', 'hard', 'right'),
    };
    expect(Object.fromEntries(cal.steps.map((s) => [s.id, s.demo]))).toEqual(want);
  });
  it('does not teach matches to aim by swing direction', () => {
    expect(cal.aims ?? false).toBe(false);
  });
});
