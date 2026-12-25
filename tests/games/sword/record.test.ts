import { describe, expect, it } from 'vitest';
import { swordRules } from '../../../src/games/sword/index.ts';
import { SWORD_HAND } from '../../../src/core/swordHand.ts';
import { SWORD_AI } from '../../../src/games/sword/ai.ts';
import { CHARGE, PUSH, TIMELY, TIRED } from '../../../src/games/sword/rules.ts';
import type { StrikeFacts } from '../../../src/core/game.ts';
import { StrikeRecorder } from '../../../src/core/strikeRecorder.ts';
import { LIMITS, parseSaveMatch } from '../../../src/shared/matchData.ts';
import { playSword } from './play.ts';

const ID = '00000000-0000-4000-8000-000000000001';

describe('a match', () => {
  it.each([{ seed: 1 }, { seed: 2 }, { seed: 3, phones: ['a', 'b'] }, { seed: 4, phones: ['a', 'b'] }, { seed: 5, aiFrom: 6 }])('is kept a round at a time, in a form the server takes: %o', (o) => {
    const { rounds, strikes, head, age, view } = playSword(o);
    expect(rounds).toHaveLength(Number(view.hudScore.points[0]) + Number(view.hudScore.points[1]));
    expect(strikes.map((s) => s.no)).toEqual(strikes.map((_, i) => i + 1));
    rounds.forEach((r, i) => { for (const s of r) expect(s.round).toBe(i + 1); });
    for (const r of rounds) {
      const sent = JSON.parse(JSON.stringify({ id: ID, age, head, record: { strikes: r } })) as Record<string, unknown>;
      expect(parseSaveMatch(sent), JSON.stringify(sent)).toMatchObject({ head: { game: 'sword', mode: 'singles', ended: 'finished', winner: view.winner, score: view.resultLabel }, record: { strikes: r } });
    }
    for (const s of strikes) {
      expect(s.push_m > 0).toBe(['hit', 'counter', 'glance'].includes(s.came));
      expect(s.edge_m).toBeGreaterThan(-0.01);
      expect(s.edge_m).toBeLessThan(6);
      expect(s.across_deg === null).toBe(s.kind === 'stab' || s.guard_deg === null);
      if (s.came === 'blocked' && s.kind === 'cut') expect(s.across_deg).toBeGreaterThanOrEqual(44);
    }
    if (o.phones) expect(new Set(strikes.map((s) => s.slot))).toEqual(new Set([0, 2]));
    if (o.aiFrom) expect(strikes.some((s) => s.slot === 0 && s.by_ai)).toBe(true);
  });
});

it('a round with very many swings goes out in pieces, each once', () => {
  const rec = new StrikeRecorder({ game: 'sword', mode: 'singles', length: 2, difficulty: 'normal', seed: 1, rules: {}, screenDelayMs: 0, players: [{ slot: 0, kind: 'phone', phoneId: 'a', name: 'A', aim: null }] });
  const facts: StrikeFacts = { slot: 0, ai: false, round: 1, clock: 1, stab: false, line: 170, strength: 0.5, guard: 10, came: 'hit', push: 0.4, edge: 2, wild: true, full: true, timely: false, ageSec: 0.05 };
  for (let i = 0; i < LIMITS.strikes + 5; i++) rec.struck(facts);
  const out = rec.take();
  expect(out.map((r) => r.strikes.length)).toEqual([LIMITS.strikes, 5]);
  expect(out[1]!.strikes[4]).toMatchObject({ no: LIMITS.strikes + 5, across_deg: 20, delay_ms: 50, wild: true, full_sword: true, timely: false });
  expect(rec.take()).toEqual([]);
  expect(rec.head().players[0]).toMatchObject({ delay_ms_median: 50 });
});

it('the settings of a match say how hard the computer is and what full strength takes', () => {
  expect(swordRules.tuning!('hard')).toEqual({ ai: SWORD_AI.hard, full: SWORD_HAND.strong, fight: { push: PUSH, charge: CHARGE, timely: TIMELY, tired: TIRED } });
});
