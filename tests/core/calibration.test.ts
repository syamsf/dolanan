import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CAL_READY_MS, CAL_SAVE_DELAY_MS, CAL_SAVE_TIMEOUT_MS, CalibrationRun, CalibrationSave, NO_REPLY_TEXT, calKeyboardSwing, calPhoneState,
  type Calibration,
} from '../../src/core/calibration.ts';
import { PROTOCOL_VERSION } from '../../src/shared/protocol.ts';

const cal: Calibration = {
  steps: [
    { id: 'a', text: 'A', count: 2, kind: 'swing', demo: { motion: 'sidearm', side: 'fore', pace: 'normal' } },
    { id: 's', text: 'S', count: 2, kind: 'serve', demo: { motion: 'toss-serve', side: 'fore', pace: 'normal' } },
  ],
  thresholds: { x: 1 },
  read: (_step, input) => ({ label: input.side, ok: input.side === 'fore' }),
};

let clock = 0;
const sw = (side: 'fore' | 'back' | 'auto' = 'fore', t = ++clock) => ({ t, atMs: t + 1000, power: 5, side, tip: 12 });
const make = () => new CalibrationRun('tennis', cal, 'phone-1', new Date('2026-12-20T10:00:00Z'));

describe('CalibrationRun', () => {
  it('advances after count swings', () => {
    const r = make();
    expect(r.prompt()).toBeNull();
    r.swing(sw()); r.swing(sw());
    expect(r.stepIndex).toBe(1);
    expect(r.prompt()).toBe('serve');
    expect(r.banner()).toBe('Calibrating: S');
  });

  it('records the read and raw values', () => {
    const r = make();
    const rec = r.swing({ ...sw('fore', 7), power: 9 })!;
    expect(rec).toMatchObject({ read: 'fore', ok: true, power: 9, tip: 12, t: 7, atMs: 1007, toss: false });
    expect(r.last).toBe(rec);
    expect(r.doneInStep).toBe(1);
  });

  describe('learning the aim', () => {
    const aimCal: Calibration = {
      steps: [
        { id: 'f', text: 'F', count: 2, kind: 'swing', demo: { motion: 'sidearm', side: 'fore', pace: 'normal' } },
        { id: 'aim-left', text: 'L', count: 2, kind: 'swing', demo: { motion: 'sidearm', side: 'fore', pace: 'normal', aim: 'left' } },
        { id: 'aim-middle', text: 'M', count: 2, kind: 'swing', demo: { motion: 'sidearm', side: 'fore', pace: 'normal', aim: 'middle' } },
        { id: 'aim-right', text: 'R', count: 2, kind: 'swing', demo: { motion: 'sidearm', side: 'fore', pace: 'normal', aim: 'right' } },
      ],
      thresholds: {},
      read: () => ({ label: 'x', ok: null }),
      aims: true,
    };
    let t = 0;
    const p = (point: number | undefined, side: 'fore' | 'back' = 'fore') => ({ t: (t += 1000), atMs: t, power: 0.8, side, ...(point !== undefined ? { point } : {}) });
    const run = () => new CalibrationRun('tennis', aimCal, 'Ann', new Date('2026-12-20T10:00:00Z'));

    it('records where the racket pointed', () => {
      expect(run().swing(p(-25))).toMatchObject({ point: -25 });
    });

    it('learns from the forehands of the aim steps only', () => {
      const r = run();
      r.swing(p(170)); r.swing(p(170)); // not an aim step
      r.swing(p(-20)); r.swing(p(-30));
      r.swing(p(30)); r.swing(p(40));
      r.swing(p(80)); r.swing(p(-90, 'back')); // a backhand does not count: one right swing is too few
      expect(r.aim()).toBeNull();
      const r2 = run();
      r2.skip();
      r2.swing(p(-20)); r2.swing(p(-30));
      r2.swing(p(30)); r2.swing(p(40));
      r2.swing(p(80)); r2.swing(p(90));
      expect(r2.aim()).toEqual({ profile: { left: -25, middle: 35, right: 85 } });
    });

    it('learns nothing for a game whose matches do not aim by swing direction', () => {
      const r = new CalibrationRun('badminton', { ...aimCal, aims: false }, 'Ann', new Date('2026-12-20T10:00:00Z'));
      r.skip();
      r.swing(p(-20)); r.swing(p(-30)); r.swing(p(30)); r.swing(p(40)); r.swing(p(80)); r.swing(p(90));
      expect(r.aim()).toBeNull();
      expect(r.triedAim).toBe(false);
    });

    it('has no aim when no aim step was swung', () => {
      const r = run();
      r.swing(p(1)); r.swing(p(2));
      expect(r.aim()).toBeNull();
      expect(r.triedAim).toBe(false);
      r.swing(p(undefined));
      expect(r.triedAim).toBe(true);
    });
  });

  describe('the get-ready pause', () => {
    let now = 0;
    const paced = () => new CalibrationRun('tennis', cal, 'phone-1', new Date('2026-12-20T10:00:00Z'), { readyMs: CAL_READY_MS, now: () => now });
    const at = (ms: number, side: 'fore' | 'back' = 'fore', power = 0.9) => ({ t: ms, atMs: ms, power, side });

    it('waits 2 s', () => { expect(CAL_READY_MS).toBe(2000); });

    it('ignores swings until 2 s after the step starts', () => {
      now = 10_000;
      const r = paced();
      expect(r.readyAt).toBe(12_000);
      expect(r.swing(at(11_900))).toBeNull();
      expect(r.doneInStep).toBe(0);
      expect(r.swing(at(12_000))).not.toBeNull();
      expect(r.doneInStep).toBe(1);
    });

    it('waits again after each counted swing: the return to ready is not a swing', () => {
      now = 0;
      const r = paced();
      r.swing(at(3000));
      expect(r.readyAt).toBe(5000);
      expect(r.swing(at(4200, 'back', 0.2))).toBeNull();
      expect(r.doneInStep).toBe(1);
      r.swing(at(5100));
      expect(r.stepIndex).toBe(1);
      expect(r.readyAt).toBe(7100); // the next step waits from the swing that finished this one
    });

    it('keeps the ignored swings in the file', () => {
      now = 0;
      const r = paced();
      r.swing(at(1500, 'back', 0.2));
      expect(r.toFile().steps[0]!.ignored).toEqual([{ t: 1500, atMs: 1500, power: 0.2, side: 'back' }]);
    });

    it('still lets the real swing replace its wind-up inside the pause, and waits from the real swing', () => {
      now = 0;
      const r = paced();
      r.swing(at(3000, 'back', 0.3));
      expect(r.swing(at(3300, 'fore', 0.9))).toMatchObject({ power: 0.9, windUp: { gapMs: 300 } });
      expect(r.doneInStep).toBe(1);
      expect(r.readyAt).toBe(5300);
    });

    it('counts a toss during the pause: the phone sends one toss per serve prompt', () => {
      now = 0;
      const r = paced();
      r.swing(at(3000)); r.swing(at(6000)); // on to the serve step, ready at 8000
      now = 7000;
      r.toss();
      expect(r.prompt()).toBeNull(); // the prompt drops, so the phone rearms its toss detector
      expect(r.swing(at(7500))).toBeNull(); // the serve swing itself still waits for the pause
      expect(r.swing(at(8100))).toMatchObject({ toss: true });
    });

    it('Redo and Skip start a fresh pause', () => {
      now = 0;
      const r = paced();
      now = 2500;
      r.redo();
      expect(r.readyAt).toBe(4500);
      now = 5000;
      r.skip();
      expect(r.readyAt).toBe(7000);
    });

    it('ready() says when to swing', () => {
      now = 0;
      const r = paced();
      expect(r.ready()).toBe(false);
      now = 2000;
      expect(r.ready()).toBe(true);
    });

    it('without a pace the run never waits', () => {
      const r = make();
      expect(r.ready()).toBe(true);
      expect(r.swing(sw())).not.toBeNull();
    });
  });

  describe('a wind-up then the real swing', () => {
    const windUp = (t: number) => ({ t, atMs: t, power: 0.3, side: 'back' as const, tip: 1 });
    const real = (t: number) => ({ t, atMs: t, power: 0.9, side: 'fore' as const, tip: 2 });

    it('records one swing, the stronger one, and counts it once', () => {
      const r = make();
      r.swing(windUp(100));
      const rec = r.swing(real(400))!;
      expect(rec).toMatchObject({ t: 400, power: 0.9, side: 'fore', read: 'fore', ok: true });
      expect(r.toFile().steps[0]!.swings).toEqual([rec]);
      expect(r.doneInStep).toBe(1);
      expect(r.last).toBe(rec);
    });

    it('replaces the wind-up even when it completed the step, without counting again', () => {
      const r = make();
      r.swing({ ...real(0), t: -5000 });
      r.swing(windUp(100)); // second swing of step a: the run moves on to the serve step
      expect(r.stepIndex).toBe(1);
      r.swing(real(400));
      expect(r.toFile().steps[0]!.swings.map((x) => x.power)).toEqual([0.9, 0.9]);
      expect(r.stepIndex).toBe(1);
      expect(r.doneInStep).toBe(0);
    });

    it('keeps the replaced wind-up in the record, with its gap', () => {
      const r = make();
      r.swing(windUp(100));
      expect(r.swing(real(400))!.windUp).toEqual({ gapMs: 300, power: 0.3, side: 'back' });
    });

    it('keeps the toss the wind-up used', () => {
      const r = make();
      r.swing(sw()); r.swing(sw());
      r.toss();
      r.swing(windUp(100));
      expect(r.swing(real(400))).toMatchObject({ toss: true, power: 0.9 });
    });

    it('a weaker or late swing is a new swing', () => {
      const r = make();
      r.swing(real(100));
      r.swing(windUp(400)); // weaker: counted as its own swing
      expect(r.stepIndex).toBe(1);
      const r2 = make();
      r2.swing(windUp(100));
      r2.swing(real(900)); // 800 ms later: too late to be the same swing
      expect(r2.stepIndex).toBe(1);
    });
  });

  it('ends in saving after the last step', () => {
    const r = make();
    for (let i = 0; i < 4; i++) r.swing(sw());
    expect(r.phase).toBe('saving');
    expect(r.step).toBeNull();
    expect(r.banner()).toBe('Calibration done');
    expect(r.swing(sw())).toBeNull();
    r.saved();
    expect(r.phase).toBe('done');
  });

  it('serve step marks toss', () => {
    const r = make();
    r.swing(sw()); r.swing(sw());
    r.toss();
    expect(r.swing(sw())!.toss).toBe(true);
    expect(r.swing(sw())!.toss).toBe(false);
  });

  it('drops the serve prompt while a toss is pending, so the phone toss detector rearms', () => {
    const r = make();
    r.swing(sw()); r.swing(sw());
    expect(r.prompt()).toBe('serve');
    expect(calPhoneState(r, true).prompt).toBe('serve');
    r.toss();
    expect(r.prompt()).toBeNull();
    expect(calPhoneState(r, true).prompt).toBeNull();
    expect(r.swing(sw())!.toss).toBe(true);
    expect(r.prompt()).toBe('serve');
    expect(calPhoneState(r, true).prompt).toBe('serve');
    r.toss();
    expect(r.swing(sw())!.toss).toBe(true);
    expect(r.phase).toBe('saving');
    expect(r.prompt()).toBeNull();
  });

  it('redo brings the serve prompt back after a pending toss', () => {
    const r = make();
    r.swing(sw()); r.swing(sw());
    r.toss();
    r.redo();
    expect(r.prompt()).toBe('serve');
  });

  it('last shows no swing after redo until a new one arrives in the step', () => {
    const r = make();
    r.swing(sw()); r.swing(sw());
    const third = r.swing(sw())!;
    expect(r.last).toBe(third);
    r.redo();
    expect(r.last).toBeNull();
    const fourth = r.swing(sw())!;
    expect(r.last).toBe(fourth);
  });

  it('last after redo of an empty step is null too', () => {
    const r = make();
    r.swing(sw()); r.swing(sw());
    r.redo();
    expect(r.last).toBeNull();
  });

  it('counts recorded swings with a null read as not graded', () => {
    const nullCal: Calibration = { ...cal, read: () => ({ label: 'recorded', ok: null }) };
    const r = new CalibrationRun('tennis', nullCal, 'phone-1', new Date('2026-12-20T10:00:00Z'));
    r.swing(sw()); r.swing(sw());
    expect(r.summary()[0]).toEqual({ id: 'a', text: 'A', ok: 0, total: 2, graded: 0, skipped: false });
  });

  it('redo discards the step swings', () => {
    const r = make();
    r.swing(sw()); r.swing(sw()); r.swing(sw());
    r.redo();
    expect(r.doneInStep).toBe(0);
    expect(r.stepIndex).toBe(1);
    expect(r.toFile().steps[1].swings).toHaveLength(0);
    expect(r.toFile().steps[0].swings).toHaveLength(2);
  });

  it('skip marks skipped and moves on, keeping existing swings', () => {
    const r = make();
    r.swing(sw());
    r.skip();
    expect(r.stepIndex).toBe(1);
    const f = r.toFile();
    expect(f.steps[0]).toMatchObject({ id: 'a', skipped: true });
    expect(f.steps[0].swings).toHaveLength(1);
    r.skip();
    expect(r.phase).toBe('saving');
    expect(r.toFile().finished).toBe(true);
  });

  it('finish early omits unvisited steps and sets finished false', () => {
    const r = make();
    r.swing(sw());
    r.finish();
    expect(r.phase).toBe('saving');
    const f = r.toFile();
    expect(f.finished).toBe(false);
    expect(f.steps.map((s) => s.id)).toEqual(['a']);
    expect(f).toMatchObject({ game: 'tennis', protocol: PROTOCOL_VERSION, phone: 'phone-1', startedAt: '2026-12-20T10:00:00.000Z', thresholds: { x: 1 } });
    expect(r.summary()).toEqual([{ id: 'a', text: 'A', ok: 1, total: 1, graded: 1, skipped: false }]);
  });

  it('a completed run is finished', () => {
    const r = make();
    for (let i = 0; i < 4; i++) r.swing(sw(i === 1 ? 'back' : 'fore'));
    expect(r.toFile().finished).toBe(true);
    expect(r.summary()).toEqual([
      { id: 'a', text: 'A', ok: 1, total: 2, graded: 2, skipped: false },
      { id: 's', text: 'S', ok: 2, total: 2, graded: 2, skipped: false },
    ]);
  });

  it('paused ignores swings', () => {
    const r = make();
    r.setPaused(true);
    expect(r.swing(sw())).toBeNull();
    expect(r.banner()).toBe('Phone disconnected: waiting');
    r.setPaused(false);
    expect(r.swing(sw())).not.toBeNull();
  });

  it('follow attaches by t across steps', () => {
    const r = make();
    const first = r.swing(sw('fore', 100))!;
    r.swing(sw()); r.swing(sw());
    r.follow(100, 3, -4);
    expect(first.follow).toBe(3);
    expect(first.tipEnd).toBe(-4);
  });

  it('follow does not overwrite', () => {
    const r = make();
    const rec = r.swing(sw('fore', 100))!;
    r.follow(100, 3);
    r.follow(100, 9, 9);
    expect(rec.follow).toBe(3);
    expect(rec.tipEnd).toBeUndefined();
  });

  it('follow after redo is ignored', () => {
    const r = make();
    r.swing(sw()); r.swing(sw());
    const rec = r.swing(sw('fore', 100))!;
    r.redo();
    r.follow(100, 3);
    expect(rec.follow).toBeUndefined();
    expect(r.toFile().steps[1].swings).toHaveLength(0);
  });

  it('follow after saved() is ignored', () => {
    const r = make();
    const rec = r.swing(sw('fore', 100))!;
    r.finish();
    r.follow(100, 3);
    expect(rec.follow).toBe(3);
    const r2 = make();
    const rec2 = r2.swing(sw('fore', 100))!;
    r2.finish(); r2.saved();
    r2.follow(100, 3);
    expect(rec2.follow).toBeUndefined();
  });
});

describe('calKeyboardSwing', () => {
  it('counts a keyboard swing in a serve step as toss then swing', () => {
    const r = make();
    expect(calKeyboardSwing(r, sw())!.toss).toBe(false);
    calKeyboardSwing(r, sw());
    expect(calKeyboardSwing(r, sw())!.toss).toBe(true);
    expect(calKeyboardSwing(r, sw())!.toss).toBe(true);
    expect(r.phase).toBe('saving');
  });

  it('keeps a toss the phone already sent', () => {
    const r = make();
    r.swing(sw()); r.swing(sw());
    r.toss();
    expect(calKeyboardSwing(r, sw())!.toss).toBe(true);
  });
});

describe('CalibrationSave', () => {
  afterEach(() => { vi.useRealTimers(); });

  function saving() {
    vi.useFakeTimers();
    const r = make();
    const sends: number[] = [];
    let settled = 0;
    const save = new CalibrationSave(r, () => sends.push(1), () => settled++);
    r.finish();
    save.update();
    save.update(); // a second change schedules nothing more
    return { r, save, sends, settled: () => settled };
  }

  it('sends once, CAL_SAVE_DELAY_MS after the run starts saving', () => {
    const { save, sends } = saving();
    vi.advanceTimersByTime(CAL_SAVE_DELAY_MS - 1);
    expect(sends).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(sends).toHaveLength(1);
    save.update();
    vi.advanceTimersByTime(CAL_SAVE_DELAY_MS);
    expect(sends).toHaveLength(1);
  });

  it('does nothing while the run is still running', () => {
    vi.useFakeTimers();
    const r = make();
    const sends: number[] = [];
    const save = new CalibrationSave(r, () => sends.push(1), () => {});
    save.update();
    vi.advanceTimersByTime(CAL_SAVE_TIMEOUT_MS * 2);
    expect(sends).toHaveLength(0);
    expect(r.phase).toBe('running');
  });

  it('settles on the reply after the file was sent', () => {
    const { r, save, settled } = saving();
    vi.advanceTimersByTime(CAL_SAVE_DELAY_MS);
    expect(save.reply('Saved to calibration/x.json')).toBe(true);
    expect(r.phase).toBe('done');
    expect(save.text).toBe('Saved to calibration/x.json');
    expect(settled()).toBe(1);
    vi.advanceTimersByTime(CAL_SAVE_TIMEOUT_MS);
    expect(save.text).toBe('Saved to calibration/x.json');
    expect(settled()).toBe(1);
  });

  it('ignores a reply that arrives before this run sent its file (a stale reply)', () => {
    const { r, save, settled } = saving();
    expect(save.reply('Saved to calibration/old.json')).toBe(false);
    expect(r.phase).toBe('saving');
    expect(settled()).toBe(0);
  });

  it('gives up after CAL_SAVE_TIMEOUT_MS with no reply, and ignores a late one', () => {
    const { r, save, settled } = saving();
    vi.advanceTimersByTime(CAL_SAVE_DELAY_MS + CAL_SAVE_TIMEOUT_MS - 1);
    expect(r.phase).toBe('saving');
    vi.advanceTimersByTime(1);
    expect(r.phase).toBe('done');
    expect(save.text).toBe(NO_REPLY_TEXT);
    expect(NO_REPLY_TEXT).toBe('Not saved: no reply from the server');
    expect(settled()).toBe(1);
    expect(save.reply('Saved to calibration/x.json')).toBe(false);
    expect(save.text).toBe(NO_REPLY_TEXT);
  });

  it('cancel stops the send and the timeout', () => {
    const { r, save, sends, settled } = saving();
    save.cancel();
    vi.advanceTimersByTime(CAL_SAVE_DELAY_MS + CAL_SAVE_TIMEOUT_MS);
    expect(sends).toHaveLength(0);
    expect(settled()).toBe(0);
    expect(r.phase).toBe('saving');
  });
});

describe('calPhoneState', () => {
  it('gives debug true only to the calibrating phone', () => {
    const r = make();
    expect(calPhoneState(r, true)).toEqual({
      type: 'state', screen: 'match', slot: 0, team: 0, score: '', prompt: null, banner: 'Calibrating: A', debug: true,
    });
    expect(calPhoneState(r, false)).toEqual({
      type: 'state', screen: 'match', slot: null, team: null, score: '', prompt: null, banner: 'Calibration in progress', debug: false,
    });
  });
});
