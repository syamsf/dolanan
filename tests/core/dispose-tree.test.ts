import { describe, expect, it } from 'vitest';
import { InstancedMesh, Mesh, type BufferGeometry, type Material, type Object3D } from 'three';
import { disposeTree } from '../../src/core/render/dispose.ts';
import { GAMES } from '../../src/games/index.ts';

for (const g of GAMES) await g.code?.();

describe('disposeTree', () => {
  for (const game of GAMES) {
    it(`frees everything in the ${game.name} scene, instances included`, () => {
      const root = game.createScene().root;
      const waiting = new Set<object>();
      const watch = (x: { addEventListener(t: 'dispose', f: () => void): void }) => { waiting.add(x); x.addEventListener('dispose', () => waiting.delete(x)); };
      let instanced = 0;
      root.traverse((o: Object3D) => {
        const m = o as Mesh;
        if (m.geometry) watch(m.geometry as BufferGeometry);
        for (const mat of m.material ? [m.material].flat() : []) watch(mat as Material);
        if (o instanceof InstancedMesh) { instanced++; watch(o); }
      });
      expect(instanced).toBeGreaterThan(0);
      expect(waiting.size).toBeGreaterThan(20);
      disposeTree(root);
      expect(waiting.size).toBe(0);
    });
  }
});
