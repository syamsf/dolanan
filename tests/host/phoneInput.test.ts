import { describe, expect, it } from 'vitest';
import { phoneInput } from '../../src/host/phoneInput.ts';

describe('phoneInput', () => {
  const swing = { type: 'swing', t: 100, power: 0.8, side: 'fore', shot: 'flat' } as const;

  it('carries tip and aim from a swing', () => {
    expect(phoneInput({ ...swing, aim: 12, tip: 41 }, 0.05, 900)).toEqual({
      kind: 'swing', ageSec: 0.05, arrivedMs: 900, power: 0.8, side: 'fore', shot: 'flat', aim: 12, tip: 41,
    });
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

  it('ignores other messages', () => {
    expect(phoneInput({ type: 'ready' }, 0, 0)).toBeNull();
  });
});
