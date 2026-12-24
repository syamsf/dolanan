import { describe, expect, it } from 'vitest';
import type { PhoneMsg } from '../../src/shared/protocol.ts';
import { ThrowLog } from '../../src/host/throwLog.ts';

const thrown = (t: number) => ({ type: 'throw', t, dps: 500, twist: 3, dir: 90 }) as const;
const trace = (t: number): Extract<PhoneMsg, { type: 'throwTrace' }> => ({ type: 'throwTrace', t, q: [1, 0, 0, 0], step: 10, g: [1, 2, 3] });

describe('ThrowLog', () => {
  it('keeps each phone\u2019s throws with their traces, and hands them over once', () => {
    const log = new ThrowLog();
    log.thrown('a', thrown(100), { frame: 0, ball: 0 });
    log.thrown('b', thrown(100), { frame: 0, ball: 1 });
    log.trace('a', trace(100));
    log.trace('a', trace(999)); // of no throw it knows
    expect(log.take()).toEqual([
      { phoneId: 'a', data: { kind: 'throws', throws: [{ t: 100, dps: 500, twist: 3, dir: 90, frame: 0, ball: 0, trace: { q: [1, 0, 0, 0], step: 10, g: [1, 2, 3] } }] } },
      { phoneId: 'b', data: { kind: 'throws', throws: [{ t: 100, dps: 500, twist: 3, dir: 90, frame: 0, ball: 1 }] } },
    ]);
    expect(log.take()).toEqual([]);
  });

  it('keeps arrows too, under their own name', () => {
    const log = new ThrowLog('arrows');
    log.add('a', { hold: 'upright' }, { target: 1 });
    expect(log.take()).toEqual([{ phoneId: 'a', data: { kind: 'arrows', arrows: [{ hold: 'upright', target: 1 }] } }]);
  });

  it('does not grow without end', () => {
    const log = new ThrowLog();
    for (let t = 0; t < 100; t++) log.thrown('a', thrown(t), {});
    const { data } = log.take()[0]!;
    expect(data.throws).toHaveLength(60);
    expect((data.throws as unknown[]).at(-1)).toMatchObject({ t: 99 });
  });
});
