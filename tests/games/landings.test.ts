import { Matrix4, Vector3, type InstancedMesh, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import type { CourtScene, GameEvent } from '../../src/core/game.ts';
import { v3 } from '../../src/core/vec.ts';
import { badminton } from '../../src/games/badminton/index.ts';
import { tennis } from '../../src/games/tennis/index.ts';

const STEP = 1 / 60;
const cfg = { mode: 'singles', length: 2, controllers: {}, difficulty: 'normal', seed: 1 } as const;
const hit = (hard: boolean): GameEvent => ({ type: 'hit', slot: 0, quality: 'good', label: '', hard, pos: v3(0, 2.5, 8) });
const bounce = (z: number): GameEvent => ({ type: 'fx', name: 'bounce', pos: v3(1, 0, z), data: { inside: true } });

describe('dust on the tennis court', () => {
  const { scene: view } = tennis.createMatch(cfg).view;
  const made = (): { s: CourtScene; seen: () => boolean[]; mark: Object3D; go: (sec: number) => void } => {
    const s = tennis.createScene() as CourtScene;
    const [dust, mark] = ['dust', 'mark'].map((n) => s.root.getObjectByName(n)!) as [Object3D, Object3D];
    const go = (sec: number): void => { for (let t = 0; t < sec; t += STEP) s.update(view, STEP); };
    return { s, mark, go, seen: () => [dust.visible, mark.visible] };
  };

  it('flies up where a hard hit first comes down, and leaves a mark for a while', () => {
    const { s, mark, go, seen } = made();
    s.onEvent(hit(true));
    s.onEvent(bounce(-9));
    go(0.1);
    expect(seen()).toEqual([true, true]);
    expect(mark.position.z).toBe(-9);
    s.onEvent(bounce(-14)); // the second time it is only a bounce
    go(0.9);
    expect(seen()).toEqual([false, true]);
    expect(mark.position.z).toBe(-9);
    go(6);
    expect(seen()).toEqual([false, false]);
  });

  it('is not there for an ordinary hit, nor after a cut', () => {
    const { s, go, seen } = made();
    s.onEvent(hit(false));
    s.onEvent(bounce(-9));
    go(0.1);
    expect(seen()).toEqual([false, false]);
    s.onEvent(hit(true));
    s.onEvent(bounce(-9));
    go(0.1);
    s.cut();
    go(0.1);
    expect(seen()).toEqual([false, false]);
  });
});

describe('feathers from a shuttle', () => {
  const { scene: view } = badminton.createMatch({ ...cfg, length: 5 }).view;
  it('three float to the floor after a smash, and are gone a moment later', () => {
    const s = badminton.createScene() as CourtScene;
    const all = s.root.getObjectByName('feathers') as InstancedMesh;
    const there = (): Vector3[] => {
      const m = new Matrix4();
      return !all.visible ? [] : Array.from({ length: all.count }, (_, i) => { all.getMatrixAt(i, m); return m.clone(); }).filter((x) => x.getMaxScaleOnAxis() > 0.01).map((x) => new Vector3().setFromMatrixPosition(x));
    };
    s.onEvent(hit(false));
    s.update(view, STEP);
    expect(there()).toHaveLength(0);
    s.onEvent(hit(true));
    s.update(view, STEP);
    expect(there()).toHaveLength(3);
    let [t, high] = [0, 0];
    for (; there().length > 0; t += STEP) {
      s.update(view, STEP);
      for (const p of there()) {
        high = Math.max(high, p.y);
        expect(p.y).toBeGreaterThan(0);
        expect(Math.hypot(p.x, p.z - 8)).toBeLessThan(2);
      }
      expect(t).toBeLessThan(8);
    }
    expect(high).toBeLessThan(3.5);
    expect(t).toBeGreaterThan(2);
  });
});
