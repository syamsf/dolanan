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
    log.done('phone-1', 'moved');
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
    log.done('a', 'moved');
    for (let i = 0; i < 12; i++) for (const m of all) log.heard('a', { ...m, t: m.t + i * 10_000 }, 'saw');
    log.done('a', 'touch');
    for (const at of [0, 6000]) expect(JSON.stringify(log.next(at)!.data).length).toBeLessThan(256 * 1024);
  });
  it('are sent one at a time, never two within 5.5 s, the newest 20 waiting', () => {
    const log = new TableLog();
    const [m] = messages(0.01, () => ({ push: 1 }));
    for (let i = 0; i < 25; i++) {
      log.heard('a', { ...m!, t: 1000 + i, g: [i, 0, 0, 0, 0, 0] }, 'saw');
      log.done('a', 'moved');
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
    log.done('a', 'back');
    expect(log.next(0)).toBeNull();
    log.heard('a', all[1]!, 'saw');
    log.heard('a', all[2]!, 'pump');
    log.done('a', 'moved');
    const got = log.next(0)!;
    expect(JOBS(got)).toBe('pump');
    expect((got.data as { moves: unknown[] }).moves).toHaveLength(1);
  });
});

describe('the phones at a table', () => {
  const state = (job: string | null, touch = false): Pick<TableState, 'move'> => (job ? { move: { job, k: 0, touch, back: true } } : {});
  const blades = sway({ hz: 2, metres: 0.2, sec: 2 }).map((m) => ({ type: 'blade' as const, ...m }));
  it('move the hand with the phone, or with a finger', () => {
    const phones = new TablePhones(() => new TableHand());
    expect(phones.heard('a', blades[0]!, state(null))).toBeNull();
    const along = blades.map((m) => phones.heard('a', m, state('saw')));
    expect(Math.max(...(along as number[]))).toBeGreaterThan(0.5);
    expect(phones.heard('a', { type: 'slide', t: 5, x: -0.4 }, state('saw', true))).toBe(-0.4);
    expect(phones.heard('a', { type: 'slide', t: 5, x: -0.4 }, state(null))).toBeNull();
    expect(phones.heard('a', { type: 'slide', t: 5, x: -0.4 }, undefined)).toBeNull();
  });
  it('a finger still on its way from the movement before says nothing about this one, and does not take it from the phone', () => {
    const phones = new TablePhones(() => new TableHand());
    phones.heard('a', { type: 'slide', t: 5, x: -1 }, state('glove', true));
    phones.happened('a', 0, { type: 'fx', name: 'take', data: { by: 0 } });
    expect(phones.heard('a', { type: 'slide', t: 25, x: -1 }, state('saw'))).toBeNull();
    expect(phones.heard('a', blades[0]!, state('saw'))).not.toBeNull();
  });
  it('say how each movement ended', () => {
    const how = (end: (p: TablePhones) => void): unknown => {
      const phones = new TablePhones(() => new TableHand());
      phones.heard('a', blades[0]!, state('saw'));
      end(phones);
      return (phones.log.next(0)?.data as { how?: string } | undefined)?.how;
    };
    const fx = (name: string, data: object) => ({ type: 'fx' as const, name, data });
    expect(how((p) => p.happened('a', 0, fx('use', { by: 0, kind: 'saw' })))).toBe('moved');
    expect(how((p) => p.happened('a', 0, fx('back', { by: 0, kind: 'saw' })))).toBe('back');
    expect(how((p) => { p.heard('a', { type: 'slide', t: 5, x: 1 }, state('saw', true)); p.happened('a', 0, fx('use', { by: 0, kind: 'saw' })); })).toBe('touch');
    expect(how((p) => p.happened('a', 0, fx('use', { by: 0, kind: 'saw', alone: true })))).toBe('alone');
    expect(how((p) => p.happened('a', 0, fx('use', { by: 2, kind: 'saw' })))).toBeUndefined();
    const pump = new TablePhones(() => new TableHand());
    pump.heard('a', blades[0]!, state('pump'));
    pump.happened('a', 0, fx('shut', { by: 0, alone: true }));
    expect((pump.log.next(0)!.data as { how: string }).how).toBe('alone');
  });
  it('keep each part of a movement by itself, whatever is used', () => {
    const phones = new TablePhones(() => new TableHand());
    const kept = (part: string, name: string, data: object): unknown => {
      phones.heard('a', blades[0]!, state(part));
      phones.happened('a', 0, { type: 'fx', name, data: { by: 0, ...data } });
      const { job, how } = phones.log.next((now += 6000))!.data as { job: string; how: string };
      return [job, how];
    };
    let now = 0;
    expect(kept('matches', 'light', { job: 'matches' })).toEqual(['matches', 'moved']);
    expect(kept('flame', 'use', { kind: 'matches' })).toEqual(['flame', 'moved']);
    expect(kept('flame', 'blown', { job: 'matches' })).toEqual(['flame', 'back']);
    expect(kept('glove', 'take', { kind: 'glove' })).toEqual(['glove', 'moved']);
    for (const kind of ['magnifier', 'tea', 'saw', 'cuffs', 'coin', 'card', 'remedy']) expect(kept(kind, 'use', { kind })).toEqual([kind, 'moved']);
    phones.heard('a', blades[0]!, state('tea'));
    phones.happened('a', 0, { type: 'fx', name: 'stroke', data: { by: 0, job: 'tea' } });
    expect(phones.log.next((now += 6000)), 'a sip is not the end of it').toBeNull();
  });
  it('forget a phone that joins anew', () => {
    const phones = new TablePhones(() => new TableHand());
    for (const m of blades.slice(0, 100)) phones.heard('a', m, state('saw'));
    phones.forget('a');
    expect(phones.heard('a', { ...blades[0]!, t: 3 }, state('saw'))).not.toBeNull(); // its clock began again
  });
});
