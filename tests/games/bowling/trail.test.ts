import { beforeAll, expect, it } from 'vitest';
import { LANE, loadPhysics } from '../../../src/games/bowling/lane.ts';
import { BowlingMatch, type BowlingView } from '../../../src/games/bowling/match.ts';
import { Trail } from '../../../src/games/bowling/render/trail.ts';

beforeAll(loadPhysics);

it('draws the way a player\u2019s ball went, and again when they aim the next one', () => {
  const m = new BowlingMatch({ mode: 'singles', length: 3, controllers: { 0: 'human', 2: 'human' }, difficulty: 'normal', seed: 1 });
  const trail = new Trail();
  const until = (phase: string): BowlingView => {
    for (let t = 0; t < 60; t += 1 / 60) {
      m.step(1 / 60);
      const v = m.view.scene as BowlingView;
      trail.update(v);
      if (v.phase === phase) return v;
    }
    throw new Error(`no ${phase}`);
  };
  until('aim');
  expect(trail.mesh.visible).toBe(false); // nothing thrown yet
  m.input(0, { kind: 'throw', power: 0.5, curve: 1 });
  until('show');
  const path = trail.path(0);
  expect(path.length).toBeGreaterThan(50);
  expect(path[0]!.z).toBeGreaterThan(-1);
  expect(path.at(-1)!.z).toBeLessThan(-LANE.head + 0.6);
  expect(path.at(-1)!.x).toBeLessThan(path[0]!.x - 0.1); // it curled to the left
  expect(trail.mesh.visible).toBe(true);

  const next = until('aim');
  expect(trail.mesh.visible).toBe(next.slot === 0); // only one's own
  m.input(next.slot, { kind: 'throw', power: 0.5, curve: 0 });
  until('roll');
  until('show');
  expect(trail.path(next.slot)).not.toBe(path);
  trail.clear();
  expect(trail.mesh.visible).toBe(false);
  m.dispose();
});
