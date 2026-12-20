import { describe, expect, it } from 'vitest';
import { CalibrationRun, calPhoneState, type Calibration } from '../../src/core/calibration.ts';
import { PROTOCOL_VERSION } from '../../src/shared/protocol.ts';

const cal: Calibration = {
  steps: [
    { id: 'a', text: 'A', count: 2, kind: 'swing' },
    { id: 's', text: 'S', count: 2, kind: 'serve' },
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
    expect(r.summary()).toEqual([{ id: 'a', text: 'A', ok: 1, total: 1, skipped: false }]);
  });

  it('a completed run is finished', () => {
    const r = make();
    for (let i = 0; i < 4; i++) r.swing(sw(i === 1 ? 'back' : 'fore'));
    expect(r.toFile().finished).toBe(true);
    expect(r.summary()).toEqual([
      { id: 'a', text: 'A', ok: 1, total: 2, skipped: false },
      { id: 's', text: 'S', ok: 2, total: 2, skipped: false },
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
