import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MatchSaver, matchId } from '../../src/host/matchSaver.ts';
import { recordNo, type MatchHead, type PointRecord, type SaveMatch, type ThrowRow } from '../../src/shared/matchData.ts';

const record = (no: number): PointRecord => ({ point: { no } as PointRecord['point'], shots: [] });

describe('MatchSaver', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  function saver() {
    const sent: SaveMatch[] = [];
    let score = 0;
    const s = new MatchSaver('id-1', () => ({ age: 1, head: { score: `${++score}` } as MatchHead }), (m) => sent.push(m));
    const points = (): (number | null)[] => sent.map((m) => recordNo(m.record));
    const answer = (ok: boolean): void => s.reply(ok, recordNo(sent.at(-1)?.record));
    return { s, sent, points, answer };
  }

  it('sends a point at a time, the next once the last is stored', () => {
    const { s, points, answer } = saver();
    s.save(record(1));
    s.save(record(2));
    expect(points()).toEqual([1]);
    answer(true);
    expect(points()).toEqual([1, 2]);
    answer(true);
    expect(points()).toEqual([1, 2]);
    expect(s.failed).toBe(false);
  });

  it('sends throws the same way', () => {
    const { s, points, answer } = saver();
    for (const no of [1, 2]) s.save({ throw: { no } as ThrowRow });
    answer(false);
    s.save();
    answer(true);
    answer(true);
    expect(points()).toEqual([1, 1, 2]);
  });

  it('keeps a point that was not stored and sends it again, first', () => {
    const { s, points, answer } = saver();
    s.save(record(1));
    answer(false);
    expect(s.failed).toBe(true);
    s.save(record(2));
    expect(points()).toEqual([1, 1]);
    answer(true);
    answer(true);
    expect(points()).toEqual([1, 1, 2]);
    expect(s.failed).toBe(false);
  });

  it('counts no answer as not stored, tries again by itself, and stops in the end', () => {
    const { s, sent, answer } = saver();
    s.save(record(1));
    vi.advanceTimersByTime(10_000);
    expect(s.failed).toBe(true);
    vi.advanceTimersByTime(5000);
    expect(sent.length).toBe(2);
    vi.advanceTimersByTime(600_000);
    expect(sent.length).toBe(7);
    expect(s.failed).toBe(true);
    s.save(); // the player answers the question: worth another go, with the point still first
    expect(recordNo(sent.at(-1)!.record)).toBe(1);
  });

  it('sends the match again when it changes while a save is under way', () => {
    const { s, sent, answer } = saver();
    s.save(record(1));
    s.save();
    answer(true);
    expect(sent.map((m) => [recordNo(m.record), m.head.score])).toEqual([[1, '1'], [null, '2']]);
    answer(true);
    expect(sent.length).toBe(2);
  });

  it('does not take a second answer for one point as the answer for the next', () => {
    const { s, points } = saver();
    s.save(record(1));
    s.save(record(2));
    vi.advanceTimersByTime(15_000); // no answer: point 1 goes again
    s.reply(true, 1);
    s.reply(true, 1);
    expect(points()).toEqual([1, 1, 2]);
    vi.advanceTimersByTime(15_000);
    expect(points()).toEqual([1, 1, 2, 2]);
  });

  it('ignores an answer it is not waiting for', () => {
    const { s, sent, answer } = saver();
    answer(false);
    expect(s.failed).toBe(false);
    expect(sent.length).toBe(0);
  });
});

it('makes a different, well-formed match ID each time', () => {
  const ids = new Set(Array.from({ length: 50 }, matchId));
  expect(ids.size).toBe(50);
  for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
