import { describe, expect, it } from 'vitest';
import type { GameConfig, GameEvent, GameMatch, GameRules, GameView } from '../../src/core/game.ts';
import { createRng } from '../../src/core/rng.ts';
import { badmintonRules } from '../../src/games/badminton/index.ts';
import { tennisRules } from '../../src/games/tennis/index.ts';

const DT = 1 / 120;
const start = (game: GameRules, over: Partial<GameConfig> = {}): GameMatch =>
  game.createMatch({ mode: 'singles', length: game.lengths.at(-1)!.value, controllers: { 0: 'ai', 2: 'ai' }, difficulty: 'normal', seed: 5, ...over });
const apart = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** A person in slot 0, whose swings are a little off, against the computer; `each` sees every step. */
function againstPerson(game: GameRules, over: Partial<GameConfig>, sec: number, each: (before: GameView, ev: GameEvent[], after: GameView) => void, drop = false): void {
  const m = start(game, { controllers: { 0: 'human', 2: 'ai' }, ...over });
  const rng = createRng(over.seed ?? 1);
  let ball = '';
  let due: number | null = null;
  for (let i = 0; i < 120 * sec && m.view.winner === null; i++) {
    const v = m.view;
    if (v.serveWaitSlot === 0 && rng() < 0.03) m.input(0, game.serve === 'toss' ? { kind: 'serveReady', ageSec: 0 } : { kind: 'swing', ageSec: 0, power: 0.7, side: 'auto' });
    const c = v.contact;
    if (c?.slot === 0 && !c.swung && `${c.pos.x},${c.pos.z}` !== ball) {
      ball = `${c.pos.x},${c.pos.z}`;
      due = i * DT + c.inSec + (rng() - 0.5) * 0.14;
    }
    if (due !== null && i * DT >= due) {
      due = null;
      m.input(0, { kind: 'swing', ageSec: 0, power: 0.6 + rng() * 0.4, side: 'auto', ...(drop && (c?.pos.y ?? 0) > 2 ? { drop: true } : {}) });
    }
    each(v, m.step(DT), m.view);
  }
}

describe.each([['badminton', badmintonRules], ['tennis', tennisRules]] as const)('what a %s match says is coming', (_name, game) => {
  it.each(['singles', 'doubles'] as const)('when and where the computer will really hit the ball (%s)', (mode) => {
    const m = start(game, { mode, ...(mode === 'doubles' ? { controllers: { 0: 'ai', 1: 'ai', 2: 'ai', 3: 'ai' } } : {}) });
    let before: GameView = m.view;
    let checked = 0;
    let hits = 0;
    for (let i = 0; i < 120 * 90 && m.view.winner === null; i++) {
      const ev = m.step(DT);
      for (const e of ev) {
        if (e.type !== 'hit' || e.label === 'SERVE') continue;
        hits++;
        const plan = before.contact?.slot === e.slot ? before.contact.planned : null;
        if (!plan) continue; // put off until the ball is playable
        checked++;
        expect(Math.abs(plan.inSec)).toBeLessThan(2 * DT);
        expect(apart(plan.pos, e.pos)).toBeLessThan(game.id === 'tennis' ? 0.4 : 0.3); // a step of flight
      }
      before = m.view;
    }
    expect(hits).toBeGreaterThan(15);
    expect(checked / hits).toBeGreaterThan(0.85);
  });

  it('keeps to the plan from the opponent\'s hit on', () => {
    const m = start(game);
    let first: { at: number; pos: { x: number; y: number; z: number } } | null = null;
    let compared = 0;
    for (let i = 0; i < 120 * 40; i++) {
      const c = m.view.contact;
      if (c?.planned && m.view.phase === 'rally' && c.planned.inSec > 0) {
        first ??= { at: i * DT + c.planned.inSec, pos: c.planned.pos };
        expect(i * DT + c.planned.inSec).toBeCloseTo(first.at, 6);
        expect(c.planned.pos).toEqual(first.pos);
        compared++;
      } else first = null;
      if (m.step(DT).some((e) => e.type === 'hit' || e.type === 'point' || (e.type === 'fx' && e.name === 'netCord'))) first = null;
    }
    expect(compared).toBeGreaterThan(500);
  });

  it('of a person only a swing already made is known: it meets the ball at the contact', () => {
    const m = start(game, { controllers: { 0: 'ai', 2: 'human' } });
    let seen = 0;
    let early = 0;
    for (let i = 0; i < 120 * 60 && early < 3; i++) {
      const v = m.view;
      if (v.serveWaitSlot === 2) m.input(2, game.serve === 'toss' ? { kind: 'serveReady', ageSec: 0 } : { kind: 'swing', ageSec: 0, power: 0.7, side: 'auto' });
      const c = v.contact;
      if (c?.slot === 2 && !c.swung) {
        expect(c.planned).toBeNull();
        seen++;
        if (v.phase === 'rally' && c.inSec > 0.05 && c.inSec < 0.1) {
          m.input(2, { kind: 'swing', ageSec: 0, power: 0.9, side: 'fore' });
          m.step(DT);
          i++;
          const p = m.view.contact!.planned!;
          expect(p.pos).toEqual(c.pos);
          expect(p.inSec).toBeCloseTo(c.inSec - DT, 6);
          early++;
        }
      }
      m.step(DT);
    }
    expect(seen).toBeGreaterThan(50);
    expect(early).toBe(3);
  });

  it.each(['easy', 'normal', 'hard'] as const)('whether the computer will miss (%s)', (difficulty) => {
    let hit = 0;
    let missed = 0;
    let surprises = 0;
    for (const seed of [1, 2, 3, 4]) {
      againstPerson(game, { difficulty, seed }, 100, (before, ev, after) => {
        const plan = before.contact?.slot === 2 ? before.contact.planned : null;
        if (before.phase !== 'rally' || !plan || plan.inSec > 2 * DT || (after.contact?.slot === 2 && after.contact.planned)) return;
        const did = ev.some((e) => e.type === 'hit' && e.slot === 2);
        if (plan.miss) {
          missed++;
          expect(did).toBe(false);
        } else if (did) hit++;
        else surprises++;
      });
    }
    expect(hit).toBeGreaterThan(5);
    expect(missed).toBeGreaterThan(difficulty === 'hard' ? 0 : 8);
    expect(surprises).toBe(0);
  });

  it('forgets the plan when a person takes the player over', () => {
    const m = start(game);
    for (let i = 0; i < 120 * 30 && !(m.view.phase === 'rally' && m.view.contact?.planned); i++) m.step(DT);
    const { slot } = m.view.contact!;
    m.setController(slot, 'human');
    expect(m.view.contact!.planned).toBeNull();
    m.setController(slot, 'ai');
    expect(m.view.contact!.planned).not.toBeNull();
  });

  it('where each player is running to', () => {
    const m = start(game);
    let moved = 0;
    for (let i = 0; i < 120 * 20; i++) {
      const before = m.view.players.map((p) => ({ pos: p.pos, goal: p.goal! }));
      m.step(DT);
      if (m.view.phase !== 'rally') continue;
      m.view.players.forEach((p, k) => {
        const { pos, goal } = before[k]!;
        if (apart(goal, p.goal!) > 1e-9 || apart(pos, p.pos) < 1e-9) return;
        moved++;
        expect(Math.hypot(goal.x - p.pos.x, goal.z - p.pos.z)).toBeLessThan(Math.hypot(goal.x - pos.x, goal.z - pos.z));
      });
    }
    expect(moved).toBeGreaterThan(100);
  });
});

it('a badminton match says when the computer stands there fooled by a drop', () => {
  let fooled = 0;
  let still = 0;
  againstPerson(badmintonRules, { seed: 3 }, 100, (before, ev, after) => {
    if (ev.some((e) => e.type === 'fx' && e.name === 'fooled')) {
      fooled++;
      expect(after.contact?.fooled ?? after.contact === null).toBe(true);
    }
    if (!before.contact?.fooled || !after.contact?.fooled) return;
    still++;
    expect(after.players[1]!.pos).toEqual(before.players[1]!.pos);
  }, true);
  expect(fooled).toBeGreaterThan(5);
  expect(still / fooled).toBeGreaterThan(30); // over a quarter of a second
  expect(still / fooled).toBeLessThan(120);
});
