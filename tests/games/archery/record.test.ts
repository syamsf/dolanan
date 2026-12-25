import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../../src/core/game.ts';
import { pointsAt } from '../../../src/games/archery/course.ts';
import { reach } from '../../../src/games/archery/flight.ts';
import { ArcheryMatch, type ArcheryView } from '../../../src/games/archery/match.ts';
import { parseSaveMatch } from '../../../src/shared/matchData.ts';
import { PLAIN, playArchery, seedOf } from './play.ts';

const ID = '00000000-0000-4000-8000-000000000001';
const DEG = 180 / Math.PI;
const spread = (n: number): { yaw: number; pitch: number } => ({ yaw: ((n % 5) - 2) * 0.4, pitch: ((n % 3) - 1) * 0.4 });

describe('the record of an archery game', () => {
  it('has every arrow in order, and adds up to the totals', () => {
    const { arrows, head, view, scene } = playArchery({ seed: 5, off: spread });
    expect(arrows.map((a) => a.no)).toEqual(arrows.map((_, i) => i + 1));
    expect(arrows).toHaveLength(18);
    for (const slot of [0, 2]) {
      const mine = arrows.filter((a) => a.slot === slot);
      expect(mine.map((a) => [a.target, a.arrow])).toEqual([1, 2, 3].flatMap((t) => [1, 2, 3].map((n) => [t, n])));
      expect(mine.map((a) => a.points * (a.golden ? 2 : 1))).toEqual(scene.scores.get(slot)!.flat());
      const total = mine.reduce((sum, a) => sum + a.points * (a.golden ? 2 : 1), 0);
      expect(total).toBe(view.totals!.get(slot));
      expect(head.players.find((p) => p.slot === slot)).toMatchObject({ team: slot, total });
      expect(mine.every((a) => a.by_ai === (slot === 2))).toBe(true);
    }
    expect(head).toMatchObject({ ended: 'finished', game: 'archery', mode: 'solo', score: view.resultLabel });
  });

  it('says where each one crossed the target, also past it', () => {
    const { arrows } = playArchery({ seed: PLAIN, off: (n) => ({ yaw: n % 3 === 0 ? 6 : 0.5, pitch: 0 }) });
    const mine = arrows.filter((a) => a.slot === 0);
    for (const a of mine) expect(a.points).toBe(pointsAt(Math.hypot(a.off_x_m!, a.off_y_m!)));
    expect(mine[0]!.points).toBe(0);
    expect(mine[0]!.off_x_m).toBeGreaterThan(1.2);
    expect(mine[1]!.off_x_m).toBeCloseTo(0.13, 1);
    expect(mine.map((a) => a.dist_m)).toEqual([15, 15, 15, 25, 25, 25, 30, 30, 30]);
    expect(mine.map((a) => a.moving)).toEqual([...Array(6).fill(false), ...Array(3).fill(true)]);
  });

  it('says what stood there, how the wind blew, and which arrow was golden', () => {
    const { arrows } = playArchery({ seed: seedOf(['', 'balloons', 'hedge']), length: 4 });
    const mine = arrows.filter((a) => a.slot === 0);
    expect(mine.map((a) => a.kind)).toEqual(['still', 'balloons', 'hedge', 'still'].flatMap((k) => [k, k, k]));
    expect(mine.map((a) => a.golden)).toEqual([...Array(11).fill(false), true]);
    expect(mine.slice(3, 6).map((a) => a.points)).toEqual([10, 8, 8]);
    for (const a of mine) {
      expect(Math.abs(a.wind_ms)).toBeGreaterThanOrEqual(a.lull_ms! - 0.01);
      expect(Math.abs(a.wind_ms)).toBeLessThanOrEqual(a.gust_ms! + 0.01);
    }
    expect(mine[11]!.gust_ms).toBeGreaterThan(4.5);
  });

  it('keeps what the phone measured; the computer has no measurements', () => {
    const { arrows, head } = playArchery({ seed: 5 });
    expect(arrows.find((a) => a.slot === 0)).toMatchObject({ hold: 'upright', shake_deg: 0.12, jerk_deg: 0.2, aim_s: 4.5, delay_ms: 40, pull: 1, kite: false });
    for (const a of arrows.filter((x) => x.slot === 2)) expect(a).toMatchObject({ hold: null, shake_deg: null, jerk_deg: null, aim_s: null, delay_ms: null });
    expect(head.players.map((p) => p.delay_ms_median)).toEqual([40, null]);
  });

  it('knows a kite from a ten, and an arrow that never got to the target', () => {
    const told = (aim: { yaw: number; pitch: number }): unknown => {
      const m = new ArcheryMatch({ mode: 'singles', length: 3, controllers: { 0: 'human', 2: 'human' }, difficulty: 'normal', seed: 1 });
      m.input(0, { kind: 'loose', pull: 1, ...aim });
      for (let i = 0; i < 240; i++) for (const e of m.step(1 / 60)) if (e.type === 'arrow') return e.arrow;
      return null;
    };
    const { pos } = (new ArcheryMatch({ mode: 'singles', length: 3, controllers: {}, difficulty: 'normal', seed: 1 }).view.scene as ArcheryView).kite!;
    const [yaw, dist] = [Math.atan2(pos.x, -pos.z) * DEG, Math.hypot(pos.x, pos.z)];
    const aim = { yaw, pitch: Math.atan2(pos.y - 1.6, dist) * DEG + 6 };
    for (let i = 0; i < 12; i++) aim.pitch += ((pos.y - reach({ aim, pull: 1, wind: 0 }, yaw, dist)!.pos.y) / dist) * DEG;
    expect(told(aim)).toMatchObject({ kite: true, points: 10, dx: null, dy: null });
    expect(told({ yaw: 0, pitch: -60 })).toMatchObject({ kite: false, points: 0, dx: null, dy: null });
  });

  it('has the arrows of a computer\u2019s turn that was skipped', () => {
    const m = new ArcheryMatch({ mode: 'singles', length: 2, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1 });
    const events: GameEvent[] = [];
    while (m.view.serveWaitSlot !== 2) {
      m.input(0, { kind: 'loose', pull: 1, yaw: 0, pitch: 0 });
      events.push(...m.step(1 / 60));
    }
    m.input(0, { kind: 'skip' });
    events.push(...m.step(1 / 60));
    expect(events.flatMap((e) => (e.type === 'arrow' ? [[e.arrow.slot, e.arrow.arrow]] : []))).toEqual([[0, 1], [0, 2], [0, 3], [2, 1], [2, 2], [2, 3]]);
  });

  it('leaves the game exactly as it would have been, and is taken by the server', () => {
    const { arrows, head, events } = playArchery({ seed: 7, off: spread });
    expect(JSON.stringify(playArchery({ seed: 7, off: spread, record: false }).events)).toBe(JSON.stringify(events));
    for (const arrow of arrows) {
      const m = { id: ID, age: 1, head, record: { arrow } };
      expect(parseSaveMatch(JSON.parse(JSON.stringify(m)) as Record<string, unknown>)).toEqual(m);
    }
  });

  it('names a tie a draw, with nobody as the winner, and says so when it was cut short', () => {
    const { head } = playArchery({ seed: PLAIN, slots: [0, 1, 3] });
    expect(head).toMatchObject({ ended: 'finished', winner: null, mode: 'friends' });
    expect(head.players.map((p) => [p.team, p.total])).toEqual([[0, 100], [1, 100], [3, 100]]);
    expect(playArchery({ seed: 1, sec: 20 }).head).toMatchObject({ ended: 'cut', winner: null });
  });
});
