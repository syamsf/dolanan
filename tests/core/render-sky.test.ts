import { Mesh, ShaderMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { OwnScene, Sky } from '../../src/core/game.ts';
import { skyScene } from '../../src/core/render/skyLight.ts';
import { badminton } from '../../src/games/badminton/index.ts';
import { ArcheryMatch, type ArcheryView } from '../../src/games/archery/match.ts';
import { createArcheryScene } from '../../src/games/archery/render/scene.ts';
import { createBowlingScene } from '../../src/games/bowling/render/scene.ts';
import { createSwordScene } from '../../src/games/sword/render/scene.ts';
import { tennis } from '../../src/games/tennis/index.ts';

const skiesOf = (s: OwnScene): readonly Sky[] => s.skies ?? [s.sky];

describe('the light from the sky', () => {
  it('is only in the three sports that were made for it', () => {
    for (const g of [tennis, badminton]) expect(g.createScene().sky.light).toBeUndefined();
    for (const s of [createArcheryScene(), createBowlingScene(), createSwordScene()]) for (const sky of skiesOf(s)) expect(sky.light!.strong).toBeGreaterThan(0);
  });

  it('is known for every sky of a match before it begins', () => {
    const scene = createArcheryScene();
    const known = new Set(scene.skies);
    expect(known.size).toBe(4);
    const m = new ArcheryMatch({ mode: 'singles', length: 4, controllers: {}, difficulty: 'normal', seed: 3 });
    const met = new Set<Sky>();
    for (let i = 0; i < 20 * 400 && (m.view.scene as ArcheryView).phase !== 'over'; i++) {
      m.step(1 / 20);
      scene.update(m.view.scene, 1 / 20);
      met.add(scene.sky);
      expect(known.has(scene.sky)).toBe(true);
    }
    expect(met.size).toBe(4);
  });

  it('has room for every bright place, each a direction 1 long', () => {
    for (const s of [createArcheryScene(), createBowlingScene(), createSwordScene()]) {
      for (const { light } of skiesOf(s)) {
        const { way, wide } = ((skyScene(light!).children[0] as Mesh).material as ShaderMaterial).uniforms as { way: { value: Vector3[] }; wide: { value: number[] } };
        expect(light!.glows.length).toBeLessThanOrEqual(way.value.length);
        for (const w of way.value) expect(w.length()).toBeCloseTo(1, 6);
        for (const w of wide.value) expect(w).toBeGreaterThan(0);
      }
    }
  });
});
