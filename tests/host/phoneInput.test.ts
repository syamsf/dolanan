import { describe, expect, it } from 'vitest';
import { SwingSense } from '../../src/core/steer.ts';
import { calSwing, phoneInput } from '../../src/host/phoneInput.ts';

describe('phoneInput', () => {
  const swing = { type: 'swing', t: 100, power: 0.8, side: 'fore', shot: 'flat' } as const;

  it('carries tip and aim from a swing', () => {
    expect(phoneInput({ ...swing, aim: 12, tip: 41 }, 0.05, 900)).toEqual({
      kind: 'swing', ageSec: 0.05, arrivedMs: 900, power: 0.8, side: 'fore', shot: 'flat', aim: 12, tip: 41,
    });
  });

  it('passes on where the racket pointed, for the record', () => {
    expect(phoneInput({ ...swing, point: -12.5 }, 0, 1)).toMatchObject({ point: -12.5 });
    expect(phoneInput(swing, 0, 1)).not.toHaveProperty('point');
  });

  it('turns a forehand\u2019s racket direction into the player\u2019s lane', () => {
    const profile = { left: -25, middle: 35, right: 83 };
    expect(phoneInput({ ...swing, point: 80 }, 0, 1, profile)).toMatchObject({ lane: 'right' });
    expect(phoneInput({ ...swing, point: 80, side: 'back' }, 0, 1, profile)).not.toHaveProperty('lane');
    expect(phoneInput({ ...swing, point: 80 }, 0, 1, null)).not.toHaveProperty('lane');
    expect(phoneInput(swing, 0, 1, profile)).not.toHaveProperty('lane');
  });

  it('tip is absent when the message has none', () => {
    const i = phoneInput(swing, 0, 1);
    expect(i).not.toBeNull();
    expect(i && 'tip' in i && i.tip).toBeUndefined();
    expect(i).toMatchObject({ kind: 'swing', power: 0.8 });
  });

  it('turns serveReady into a serveReady input', () => {
    expect(phoneInput({ type: 'serveReady', t: 5 }, 0.1, 7)).toEqual({ kind: 'serveReady', ageSec: 0.1, arrivedMs: 7 });
  });

  it('passes on aiming, the arm, a throw and a skip', () => {
    expect(phoneInput({ type: 'aim', move: -1, turn: 0 }, 0.02, 1)).toEqual({ kind: 'aim', move: -1, turn: 0, ageSec: 0.02 });
    expect(phoneInput({ type: 'arm', swing: 0.4 }, 0, 1)).toEqual({ kind: 'arm', swing: 0.4 });
    expect(phoneInput({ type: 'arm' }, 0, 1)).toEqual({ kind: 'arm', swing: null });
    expect(phoneInput({ type: 'throw', t: 5, dps: 500, twist: -40, dir: 12 }, 0, 1)).toEqual({ kind: 'release', dps: 500, twist: -40, dir: 12, ageSec: 0 });
    expect(phoneInput({ type: 'throw', t: 5, dps: 500, twist: 0 }, 0, 1)).toEqual({ kind: 'release', dps: 500, twist: 0, ageSec: 0 });
    expect(phoneInput({ type: 'skip' }, 0, 1)).toEqual({ kind: 'skip' });
    expect(phoneInput({ type: 'throwTrace', t: 5, q: [1, 0, 0, 0], step: 10, g: [] }, 0, 1)).toBeNull();
  });

  it('carries the drop button', () => {
    expect(phoneInput({ ...swing, drop: true }, 0, 1)).toMatchObject({ drop: true });
    expect(phoneInput(swing, 0, 1)).not.toHaveProperty('drop');
  });

  it('sets the side right and says where it goes, from the phone\u2019s headings', () => {
    const sense = new SwingSense();
    const turned = { ...swing, side: 'back', tip: 0 } as const; // the phone held the other way round
    for (let i = 0; i < 3; i++) phoneInput({ ...turned, head: 20, way: -70 }, 0, 1, null, sense);
    expect(phoneInput({ ...turned, head: 65, way: -25 }, 0, 1, null, sense)).toMatchObject({ side: 'fore', steer: 1, head: 65, way: -25 });
    expect(phoneInput(turned, 0, 1, null, sense)).not.toHaveProperty('steer');
  });

  it('ignores other messages', () => {
    expect(phoneInput({ type: 'ready' }, 0, 0)).toBeNull();
  });
});

describe('calSwing', () => {
  it('keeps the phone time, the host arrival time, the shot and dbg', () => {
    expect(calSwing({ type: 'swing', t: 100, power: 0.8, side: 'back', shot: 'lob', aim: -5, tip: 30, dbg: { peak: 900, anchored: true } }, 1234))
      .toEqual({ t: 100, atMs: 1234, power: 0.8, side: 'back', shot: 'lob', aim: -5, tip: 30, dbg: { peak: 900, anchored: true } });
  });

  it('leaves out what the phone did not send', () => {
    const s = calSwing({ type: 'swing', t: 1, power: 0.5, side: 'fore', shot: 'flat' }, 2);
    expect(s).toEqual({ t: 1, atMs: 2, power: 0.5, side: 'fore', shot: 'flat' });
    expect(Object.keys(s)).not.toContain('tip');
  });
});
