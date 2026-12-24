import { beforeAll, describe, expect, it } from 'vitest';
import type { GameEvent } from '../../../src/core/game.ts';
import { frames } from '../../../src/games/bowling/scoring.ts';
import { loadPhysics } from '../../../src/games/bowling/lane.ts';
import { parseSaveMatch } from '../../../src/shared/matchData.ts';
import { playBowling } from './play.ts';

beforeAll(loadPhysics);
const ID = '00000000-0000-4000-8000-000000000001';

describe('the record of a bowling game', () => {
  it('adds up to the score sheet, for a person and the computer', () => {
    const { throws, head, view } = playBowling({ seed: 5 });
    expect(throws.map((t) => t.no)).toEqual(throws.map((_, i) => i + 1));
    for (const slot of [0, 2]) {
      const mine = throws.filter((t) => t.slot === slot);
      const total = frames(mine.map((t) => t.felled), 3).at(-1)!.total;
      expect(total).toBe(view.totals!.get(slot));
      expect(head.players.find((p) => p.slot === slot)).toMatchObject({ team: slot, total });
      expect(mine.every((t) => t.by_ai === (slot === 2))).toBe(true);
      const balls = frames(mine.map((t) => t.felled), 3).flatMap((f, i) => f.balls.map((_, k) => [i + 1, k + 1]));
      expect(mine.map((t) => [t.frame, t.ball])).toEqual(balls);
    }
    expect(head).toMatchObject({ ended: 'finished', game: 'bowling', mode: 'solo', score: view.resultLabel, winner: view.winners!.length === 1 ? view.winners![0] : null });
    expect(head.seconds).toBeGreaterThan(30);
  }, 20_000);

  it('knows the pins before and after, and which ball was the first at them', () => {
    const { throws } = playBowling({ seed: 6 });
    const count = (pins: string): number => [...pins].filter((c) => c === '1').length;
    for (const t of throws) {
      expect(t.stood).toMatch(/^[01]{10}$/);
      expect(count(t.stood) - count(t.remained)).toBe(t.felled);
      if (t.fresh) expect(t.stood).toBe('1111111111');
      if (t.ball === 1) expect(t.fresh).toBe(true);
      if (t.gutter) expect(t.felled).toBe(0);
    }
    expect(throws.some((t) => !t.fresh)).toBe(true);
  }, 20_000);

  it('keeps what the phone measured and the ball it became; the computer has no measurements', () => {
    const { throws, head } = playBowling({ seed: 5 });
    const mine = throws.filter((t) => t.slot === 0);
    expect(mine[0]).toMatchObject({ dps: 525, twist_deg: 60, heading_deg: 100, delay_ms: 40, aimed_deg: expect.closeTo(0) });
    expect(mine[0]!.speed_kmh).toBeGreaterThan(16);
    expect(mine[0]!.curve).toBeGreaterThan(0.3);
    expect(Math.abs(mine[0]!.angle_deg)).toBeLessThan(1);
    for (const t of throws.filter((x) => x.slot === 2)) expect(t).toMatchObject({ dps: null, twist_deg: null, heading_deg: null, delay_ms: null, aimed_deg: null });
    expect(head.players.map((p) => p.delay_ms_median)).toEqual([40, null]);
  }, 20_000);

  it('leaves the game exactly as it would have been, and is taken by the server', () => {
    const { throws, head, events } = playBowling({ seed: 7 });
    const plain = playBowling({ seed: 7, record: false });
    const same = (e: GameEvent[]): string => JSON.stringify(e);
    expect(same(plain.events)).toBe(same(events));
    const all = throws.map((t) => ({ id: ID, age: 1, head, record: { throw: t } }));
    for (const m of all) expect(parseSaveMatch(JSON.parse(JSON.stringify(m)) as Record<string, unknown>)).toEqual(m);
  }, 20_000);

  it('names a tie a draw, with nobody as the winner, and says so when it was cut short', () => {
    const { head } = playBowling({ seed: 1, slots: [0, 1, 3], gutters: true });
    expect(head).toMatchObject({ ended: 'finished', winner: null, mode: 'friends' });
    expect(head.players.map((p) => [p.team, p.total])).toEqual([[0, 0], [1, 0], [3, 0]]);
    expect(playBowling({ seed: 1, sec: 20 }).head).toMatchObject({ ended: 'cut', winner: null });
  }, 20_000);
});
