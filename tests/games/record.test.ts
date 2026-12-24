import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../src/core/game.ts';
import { badmintonRules } from '../../src/games/badminton/index.ts';
import { tennisRules } from '../../src/games/tennis/index.ts';
import { parseSaveMatch } from '../../src/shared/matchData.ts';
import { play } from './play.ts';

const ID = '00000000-0000-4000-8000-000000000001';
type HitEvent = Extract<GameEvent, { type: 'hit' }>;

for (const game of [badmintonRules, tennisRules]) {
  for (const mode of ['singles', 'doubles'] as const) {
    describe(`the record of a ${game.id} match, ${mode}`, () => {
      const { events, records, head, view } = play(game, 5, true, mode);
      const shots = records.flatMap((r) => r.shots);
      const hits = events.filter((e): e is HitEvent => e.type === 'hit');

      it('leaves the match exactly as it would have been', () => {
        const plain = play(game, 5, false, mode);
        expect(plain.records).toEqual([]);
        expect(plain.events).toEqual(events);
        expect(plain.view.resultLabel).toBe(view.resultLabel);
      });

      it('has every point, with its winner, and ends on the final score', () => {
        const points = events.filter((e) => e.type === 'point').map((e) => e.team);
        expect(points.length).toBeGreaterThan(3);
        expect(records.map((r) => r.point.winner_team)).toEqual(points);
        expect(records.map((r) => r.point.no)).toEqual(points.map((_, i) => i + 1));
        expect(records.at(-1)!.point.score_after).toBe(view.resultLabel);
        expect(head).toMatchObject({ ended: 'finished', winner: view.winner, score: view.resultLabel, game: game.id });
      });

      it('has every hit in order, as it was made', () => {
        expect(shots.filter((s) => s.outcome === 'hit').map((s) => [s.slot, s.quality])).toEqual(hits.map((h) => [h.slot, h.quality]));
        expect(shots.filter((s) => s.outcome === 'hit').every((s) => s.shot !== null && s.target_x !== null)).toBe(true);
        for (const s of shots) expect(s.by_ai, JSON.stringify(s)).toBe(s.slot !== 0);
      });

      it('names each of the player\u2019s misses as the game did', () => {
        for (const why of ['late', 'lag'] as const) {
          expect(shots.filter((s) => s.outcome === why).length).toBeGreaterThanOrEqual(events.filter((e) => e.type === 'swingMissed' && e.why === why).length);
        }
        if (mode === 'singles') expect(shots.some((s) => s.outcome === 'none')).toBe(true); // in doubles too few balls come to them
        expect(shots.some((s) => s.outcome === 'stray')).toBe(true);
        for (const s of shots.filter((r) => r.slot === 0 && r.outcome === 'hit' && !r.serve)) {
          expect(s).toMatchObject({ delay_ms: 40, point_deg: 5, tip_deg: 10 });
          expect(Math.abs(s.timing_ms!)).toBeLessThanOrEqual(250);
          expect(s.time_s!).toBeGreaterThan(0);
          expect(s.run_m!).toBeGreaterThanOrEqual(0);
        }
      });

      it('follows each hit to what became of it', () => {
        for (const { point, shots: row } of records) {
          const struck = row.filter((s) => s.outcome === 'hit');
          expect(struck.at(-1)!.slot).toBe(point.last_slot);
          const rally = struck.slice(struck.findLastIndex((s) => s.serve));
          expect(rally.length).toBe(point.hits);
          expect(rally.slice(0, -1).every((s) => s.landed === 'returned')).toBe(true);
          expect(struck.every((s) => s.landed !== null)).toBe(true);
          const last = rally.at(-1)!;
          expect(last.landed === 'in').toBe((last.slot < 2 ? 0 : 1) === point.winner_team);
          expect(['in', 'out', 'net', 'doubleFault', 'dead']).toContain(point.reason);
          expect(row.map((s) => s.at_s)).toEqual([...row.map((s) => s.at_s)].sort((a, b) => a - b));
        }
      });

      it('keeps what the AI drew, and what it faced', () => {
        const ai = shots.filter((s) => s.by_ai && !s.serve);
        expect(ai.length).toBeGreaterThan(5);
        for (const s of ai) {
          expect(s.ai).toMatchObject({ shot: expect.any(String), fooled: expect.any(Boolean) });
          expect(s.faced).not.toBeNull();
          expect(['hit', 'missed']).toContain(s.outcome);
        }
      });

      it('passes the server\u2019s check as it is', () => {
        for (const record of records) expect(parseSaveMatch(JSON.parse(JSON.stringify({ id: ID, age: 9, head, record })))).toEqual({ id: ID, age: 9, head, record });
      });
    });
  }
}

describe('a player who swings at every ball, badly and over slow Wi-Fi', () => {
  it.each([badmintonRules, tennisRules])('is never put down as not swinging ($id)', (game) => {
    const how = new Map<string, number>();
    for (let seed = 1; seed <= 24; seed++) {
      let k = seed;
      const delay = (): number => 0.03 + ((k = (k * 7919) % 101) / 101) * 0.15;
      const { records } = play(game, seed, true, 'singles', 'p', { skips: 0, spread: 0.9, delay });
      for (const s of records.flatMap((r) => r.shots)) if (s.slot === 0 && !s.serve) how.set(s.outcome, (how.get(s.outcome) ?? 0) + 1);
    }
    expect(how.get('none') ?? 0, JSON.stringify([...how])).toBe(0);
    for (const o of ['hit', 'early', 'late', 'lag']) expect(how.get(o) ?? 0, `${o} in ${JSON.stringify([...how])}`).toBeGreaterThan(0);
  }, 20_000);
});
