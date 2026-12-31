import { Vector3, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import type { OwnScene } from '../../../src/core/game.ts';
import { RallyMatch } from '../../../src/core/rally/match.ts';
import { CLIPS } from '../../../src/core/rally/moves.ts';
import type { RallyScene } from '../../../src/core/rally/render/scene.ts';
import { STROKES } from '../../../src/core/rally/render/strokes.ts';
import { blendRally } from '../../../src/core/rally/blend.ts';
import { timeOf } from '../../../src/core/render/person/athlete.ts';
import { padel, pickle } from '../../../src/games/index.ts';
import { PADEL, PICKLE, see, setup } from './play.ts';

for (const g of [padel, pickle]) await g.code!();

const FPS = 60;
it('has a movement for each name the match knows, that takes as long as the match thinks', () => {
  expect(Object.keys(STROKES).sort()).toEqual(Object.keys(CLIPS).sort());
  for (const [name, c] of Object.entries(STROKES)) expect({ from: timeOf(c).from, to: timeOf(c).to }, name).toEqual({ from: CLIPS[name]!.from, to: CLIPS[name]!.to });
});

describe.each([['pickleball', pickle, PICKLE], ['padel', padel, PADEL]] as const)('%s', (_name, game, court) => {
  const at = (o: Object3D): Vector3 => o.getWorldPosition(new Vector3());

  it('has the paddle on the ball when it is hit, and every body on the floor where the match has it', () => {
    const m = new RallyMatch(setup({ controllers: {}, seed: 3 }), court);
    const scene = game.createScene() as RallyScene;
    let [checked, was] = [0, 0];
    for (let i = 0; i < 40 * FPS; i++) {
      m.step(1 / FPS);
      const v = see(m);
      scene.update(v, 1 / FPS);
      scene.root.updateMatrixWorld(true);
      if (v.phase === 'rally' && v.hit !== was && v.hit > 1) {
        const a = scene.athletes[v.by]!;
        const face = a.tool.localToWorld(new Vector3(0, 0.29, 0));
        expect(face.distanceTo(new Vector3(v.ball.x, v.ball.y, v.ball.z)), `hit ${v.hit} ${v.shot} ${v.bodies[v.by]!.clip}`).toBeLessThan(0.3);
        checked++;
      }
      was = v.hit;
      v.bodies.forEach((b, k) => expect(Math.hypot(scene.athletes[k]!.x - b.x, scene.athletes[k]!.z - b.z), `body ${k}`).toBeLessThan(0.5));
    }
    expect(checked).toBeGreaterThan(10);
  });

  it('is seen from behind each side, the own players near and the net ahead', () => {
    const m = new RallyMatch(setup({ seed: 1 }), court);
    for (const side of [0, 1] as const) {
      const scene = game.createScene() as OwnScene;
      scene.update(m.view.scene, 1 / FPS);
      const c = scene.camera(m.view.scene, 1 / FPS, { side, camera: 'solo' });
      expect(Math.sign(c.pos.z)).toBe(side ? -1 : 1);
      expect(Math.abs(c.pos.z)).toBeGreaterThan(court.z);
      expect(Math.abs(c.look.z)).toBeLessThan(3);
    }
  });

  it('is blended between two moments of one flight, and not across a hit', () => {
    const m = new RallyMatch(setup({ controllers: {}, seed: 3 }), court);
    while (see(m).phase !== 'rally') m.step(1 / FPS);
    const a = structuredClone(see(m));
    m.step(0.1);
    const b = structuredClone(see(m));
    const mid = blendRally(a, b, 0.5);
    expect(mid.ball.z).toBeCloseTo((a.ball.z + b.ball.z) / 2, 6);
    expect(blendRally(a, { ...b, hit: b.hit + 1 }, 0.5).ball).toEqual(a.ball);
  });
});
