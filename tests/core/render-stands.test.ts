import { describe, expect, it } from 'vitest';
import { InstancedMesh, Matrix4, Mesh, type BufferGeometry, type Material, type Object3D } from 'three';
import { disposeTree } from '../../src/core/render/dispose.ts';
import { Stands } from '../../src/core/render/stands.ts';
import { GAMES } from '../../src/games/index.ts';

const make = () => new Stands({ boardZ: 10, boardX: 7, rows: 4, stand: '#eee', seat: '#abc', board: '#c84', words: 'HELLO  ' });
/** The most any spectator rises above their seat over `sec`. */
function bounce(s: Stands, sec: number): number {
  const crowd = s.group.getObjectByName('crowd') as InstancedMesh;
  const m = new Matrix4();
  const ys: number[][] = [];
  for (let f = 0; f < sec * 60; f++) {
    s.update(1 / 60);
    ys.push(Array.from({ length: crowd.count }, (_, i) => { crowd.getMatrixAt(i, m); return m.elements[13]!; }));
  }
  return Math.max(...ys[0]!.map((_, i) => Math.max(...ys.map((y) => y[i]!)) - Math.min(...ys.map((y) => y[i]!))));
}

describe('Stands', () => {
  it('the crowd sways when idle, jumps at a point and settles again', () => {
    const s = make();
    const idle = bounce(s, 1.5);
    expect(idle).toBeGreaterThan(0.005);
    expect(idle).toBeLessThan(0.08);
    s.onEvent({ type: 'point', team: 0 });
    expect(bounce(s, 0.8)).toBeGreaterThan(0.2);
    for (let i = 0; i < 180; i++) s.update(1 / 60);
    expect(bounce(s, 1.5)).toBeLessThan(0.08);
  });

  it('gets livelier as a rally grows', () => {
    const s = make();
    const idle = bounce(s, 1);
    for (let i = 0; i < 10; i++) s.onEvent({ type: 'hit', slot: 0, quality: 'good', label: '', hard: false, pos: { x: 0, y: 1, z: 0 } });
    expect(bounce(s, 1)).toBeGreaterThan(idle * 2);
  });
});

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
