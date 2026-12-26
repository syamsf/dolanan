import { Box3, Mesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { badminton } from '../../src/games/badminton/index.ts';
import type { CourtScene } from '../../src/core/game.ts';
import { BadmintonMatch } from '../../src/games/badminton/match.ts';
import { buildRacket as badmintonRacket } from '../../src/games/badminton/render/racket.ts';
import { buildRacket as tennisRacket } from '../../src/games/tennis/render/racket.ts';

describe.each([['tennis', tennisRacket, 0.6076], ['badminton', badmintonRacket, 0.686]] as const)('a racket of %s', (_, build, middle) => {
  it('goes up from the hand, says where the middle of its strings is, and is cheap to draw', () => {
    const racket = build();
    expect(racket.userData.middle).toBeCloseTo(middle, 3);
    const meshes: Mesh[] = [];
    racket.traverse((o) => { if (o instanceof Mesh) meshes.push(o); });
    expect(meshes.length).toBeLessThanOrEqual(3);
    const box = new Box3().setFromObject(racket);

    expect(box.max.y).toBeGreaterThan(middle + 0.09);
    expect(box.max.y).toBeLessThan(middle + 0.3);
    expect(box.min.y).toBeGreaterThan(-0.15);
    const size = box.getSize(new Vector3());
    expect(size.z).toBeGreaterThan(size.x * 3); // flat, with the strings facing x
  });
});

describe('the shuttle before a serve', () => {
  const scene = badminton.createScene() as CourtScene;
  const shuttle = scene.root.getObjectByName('shuttle')!;
  const match = new BadmintonMatch({ mode: 'singles', length: 5, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1 });

  it('is not to be seen until the hand is there, and then it is in the hand', () => {
    const { scene: view } = match.view;
    scene.update(view, 1 / 60, false);
    expect(shuttle.visible).toBe(false);
    scene.update(view, 1 / 60, true);
    expect(shuttle.visible).toBe(true);
    expect(shuttle.position).toMatchObject(scene.held(view)!);
  });

  it('is somewhere on every picture of the serve, and never jumps', () => {
    let was = shuttle.position.clone();
    for (let i = 0; i < 60; i++) match.step(1 / 60);
    match.input(0, { kind: 'swing', ageSec: 0, power: 0.6, side: 'fore' } as never);
    let far = 0;
    for (let i = 0; i < 60; i++) {
      match.step(1 / 60);
      const { scene: view } = match.view;
      scene.update(view, 1 / 60, true);
      const now = shuttle.position.clone();
      if (scene.ball) expect(now.distanceTo(scene.ball as Vector3)).toBeLessThan(1e-6);
      far = Math.max(far, now.distanceTo(was));
      was = now;
    }
    expect(match.view.phase).not.toBe('serveWait');
    expect(far).toBeLessThan(0.45);
  });

  it('is where the match has it when another match comes on screen', () => {
    const other = new BadmintonMatch({ mode: 'singles', length: 5, controllers: { 0: 'ai', 2: 'ai' }, difficulty: 'normal', seed: 1 });
    scene.update(other.view.scene, 1 / 60, true); // waits to serve
    while (other.view.phase !== 'rally') other.step(1 / 60);
    for (let i = 0; i < 30; i++) other.step(1 / 60);
    scene.cut();
    scene.update(other.view.scene, 1 / 60);
    expect(shuttle.position.distanceTo(other.view.ball as Vector3)).toBeLessThan(1e-6);
  });
});
