import { describe, expect, it } from 'vitest';
import type { TableState } from '../../src/shared/protocol.ts';
import { TableHand } from '../../src/games/shell/hands.ts';
import { TableLog, TablePhones } from '../../src/host/tableLog.ts';
import { messages, sway } from '../games/shell/readings.ts';

const JOBS = (all: { data: object } | null): unknown => all && (all.data as { job: string }).job;

describe('the movements that are kept', () => {
  it('hold the motion, from 0 on, and no name nor phone', () => {
    const log = new TableLog();
    for (const m of messages(0.1, () => ({ push: 1.5, turn: { x: 20 } }))) log.heard('phone-1', m, 'saw');
    log.done('phone-1', 'saw', 'moved');
    const got = log.next(0)!;
    expect(got.phoneId).toBe('phone-1');
    expect(got.data).toMatchObject({ kind: 'table', job: 'saw', how: 'moved', step: 5 });
    const { moves } = got.data as { moves: number[][] };
    expect(moves).toHaveLength(10);
    expect(moves[0]).toEqual([0, 1, 0, 0, 0, 20, 0, 0, 0, 150, 0, 20, 0, 0, 0, 150, 0]);
    expect(moves[1]![0]).toBe(10);
    expect(JSON.stringify(got.data)).not.toContain('phone-1');
    expect(log.next(10_000)).toBeNull();
  });
  it('fit into a save: 10 s with 200 readings a second, and also one that takes minutes', () => {
    const log = new TableLog();
    const all = sway({ hz: 2, metres: 0.3, sec: 10 }).map((m) => ({ ...m, q: [0.5123456, -0.5123456, 0.5123456, 0.5123456] as [number, number, number, number], g: m.g.map((v) => v - 1234) }));
    for (const m of all) log.heard('a', m, 'saw');
    log.done('a', 'saw', 'moved');
    for (let i = 0; i < 12; i++) for (const m of all) log.heard('a', { ...m, t: m.t + i * 10_000 }, 'saw');
    log.done('a', 'saw', 'touch');
    for (const at of [0, 6000]) expect(JSON.stringify(log.next(at)!.data).length).toBeLessThan(256 * 1024);
  });
  it('are sent one at a time, never two within 5.5 s, the newest 20 waiting', () => {
    const log = new TableLog();
    const [m] = messages(0.01, () => ({ push: 1 }));
    for (let i = 0; i < 25; i++) {
      log.heard('a', { ...m!, t: 1000 + i, g: [i, 0, 0, 0, 0, 0] }, 'saw');
      log.done('a', 'saw', 'moved');
    }
    const at: [number, number][] = [];
    for (let now = 0; now < 200_000; now += 100) {
      const got = log.next(now);
      if (got) at.push([now, (got.data as { moves: number[][] }).moves[0]![5]!]);
    }
    expect(at.map(([, i]) => i)).toEqual(Array.from({ length: 20 }, (_, i) => i + 5));
    at.forEach(([t], i) => { if (i > 0) expect(t - at[i - 1]![0]).toBeGreaterThanOrEqual(5500); });
  });
  it('begin anew with each job, and nothing is kept of none', () => {
    const log = new TableLog();
    const all = messages(0.1, () => ({ push: 1 }));
    log.heard('a', all[0]!, null);
    log.done('a', 'saw', 'back');
    expect(log.next(0)).toBeNull();
    log.heard('a', all[1]!, 'saw');
    log.heard('a', all[2]!, 'pump');
    log.done('a', 'pump', 'moved');
    const got = log.next(0)!;
    expect(JOBS(got)).toBe('pump');
    expect((got.data as { moves: unknown[] }).moves).toHaveLength(1);
  });
});

describe('the phones at a table', () => {
  const state = (job: string | null): Pick<TableState, 'move'> => (job ? { move: { job, k: 0, touch: false, back: true } } : {});
  const blades = sway({ hz: 2, metres: 0.2, sec: 2 }).map((m) => ({ type: 'blade' as const, ...m }));
  it('move the hand with the phone, or with a finger', () => {
    const phones = new TablePhones(() => new TableHand());
    expect(phones.heard('a', blades[0]!, state(null))).toBeNull();
    const along = blades.map((m) => phones.heard('a', m, state('saw')));
    expect(Math.max(...(along as number[]))).toBeGreaterThan(0.5);
    expect(phones.heard('a', { type: 'slide', t: 5, x: -0.4 }, state('saw'))).toBe(-0.4);
    expect(phones.heard('a', { type: 'slide', t: 5, x: -0.4 }, state(null))).toBeNull();
    expect(phones.heard('a', { type: 'slide', t: 5, x: -0.4 }, undefined)).toBeNull();
  });
  it('say how each movement ended', () => {
    const how = (end: (p: TablePhones) => void): unknown => {
      const phones = new TablePhones(() => new TableHand());
      phones.heard('a', blades[0]!, state('saw'));
      end(phones);
      return (phones.log.next(0)?.data as { how?: string } | undefined)?.how;
    };
    const fx = (name: string, data: object) => ({ type: 'fx' as const, name, data });
    expect(how((p) => p.happened('a', 0, fx('sawn', { by: 0 })))).toBe('moved');
    expect(how((p) => p.happened('a', 0, fx('back', { by: 0 })))).toBe('back');
    expect(how((p) => { p.heard('a', { type: 'slide', t: 5, x: 1 }, state('saw')); p.happened('a', 0, fx('sawn', { by: 0 })); })).toBe('touch');
    expect(how((p) => p.happened('a', 0, fx('sawn', { by: 2 })))).toBeUndefined();
    const pump = new TablePhones(() => new TableHand());
    pump.heard('a', blades[0]!, state('pump'));
    pump.happened('a', 0, fx('shut', { by: 0, alone: true }));
    expect((pump.log.next(0)!.data as { how: string }).how).toBe('alone');
  });
  it('forget a phone that joins anew', () => {
    const phones = new TablePhones(() => new TableHand());
    for (const m of blades.slice(0, 100)) phones.heard('a', m, state('saw'));
    phones.forget('a');
    expect(phones.heard('a', { ...blades[0]!, t: 3 }, state('saw'))).not.toBeNull(); // its clock began again
  });
});
