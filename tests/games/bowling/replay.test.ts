import { beforeAll, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { LANE, loadPhysics } from '../../../src/games/bowling/lane.ts';
import { BowlingMatch, type BowlingView } from '../../../src/games/bowling/match.ts';
import { Confetti } from '../../../src/games/bowling/render/confetti.ts';
import { Replay } from '../../../src/games/bowling/render/replay.ts';

beforeAll(loadPhysics);

it.each([60, 20])('shows the hit again from before the ball is there until the pins lie about, as seen at %i fps', (fps) => {
  const m = new BowlingMatch({ mode: 'singles', length: 3, controllers: { 0: 'human', 2: 'human' }, difficulty: 'normal', seed: 1 });
  const replay = new Replay();
  expect(replay.ready).toBe(false);
  m.input(0, { kind: 'throw', power: 0.6, curve: 0 });
  let v = m.view.scene as BowlingView;
  for (let t = 0; t < 30 && v.phase !== 'show'; t += 1 / fps) {
    m.step(1 / fps);
    v = m.view.scene as BowlingView;
    replay.watch(v, 1 / fps);
  }
  expect(replay.ready).toBe(true);
  const start = replay.at(0);
  expect(start.rolling!.pos.z).toBeGreaterThan(-LANE.head + 0.8);
  expect(start.pins.every((p) => p!.pos.y < 0.01 && Math.abs(p!.turn[3]) > 0.999)).toBe(true);
  const end = replay.at(1);
  expect(end.rolling!.pos.z).toBeLessThan(-LANE.head);
  expect(end.pins.filter((p) => Math.abs(p!.turn[3]) < 0.99 || p!.pos.y < -0.05).length).toBeGreaterThan(4);
  let z = Infinity;
  for (let k = 0; k <= 0.5; k += 0.05) {
    const at = replay.at(k).rolling!.pos.z;
    expect(at).toBeLessThanOrEqual(z);
    z = at;
  }
  replay.clear();
  expect(replay.ready).toBe(false);
  m.dispose();
});

it('throws paper into the air that comes down, and is gone after a while', () => {
  const c = new Confetti();
  expect(c.mesh.visible).toBe(false);
  c.burst(new Vector3(0, 0, 0), new Vector3(0, 4, 0), 40);
  c.update(1 / 60);
  expect(c.mesh.visible).toBe(true);
  for (let t = 0; t < 4; t += 1 / 60) c.update(1 / 60);
  expect(c.mesh.visible).toBe(false);
});
