import { describe, expect, it } from 'vitest';
import { Box3, PerspectiveCamera, Vector3, type Mesh, type MeshBasicMaterial, type Object3D } from 'three';
import type { Aids } from '../../src/core/aids.ts';
import type { CorePlayerView } from '../../src/core/game.ts';
import { AidsMesh } from '../../src/core/render/aids.ts';
import { v3 } from '../../src/core/vec.ts';

const players: CorePlayerView[] = [
  { slot: 0, team: 0, pos: v3(1, 0, 5), swinging: 0, owner: true },
  { slot: 2, team: 1, pos: v3(-2, 0, -4), swinging: 0, owner: false },
];
const camera = new PerspectiveCamera(50, 16 / 9, 0.1, 200);
camera.position.set(0, 4, 12);
camera.lookAt(0, 0, 0);
camera.updateMatrixWorld();

const none: Aids = { ring: null, landing: null, warn: null };
const part = (m: AidsMesh, name: string): Object3D => m.group.getObjectByName(name)!;
const shown = (o: Object3D): boolean => o.visible && (o.parent === null || shown(o.parent));
const draw = (over: Partial<Aids>): AidsMesh => {
  const m = new AidsMesh();
  m.update({ ...none, ...over }, players, camera, 1 / 60);
  m.group.updateMatrixWorld(true);
  return m;
};
/** World-space radius of a ring's outer edge. */
const radius = (o: Object3D): number => {
  const g = (o as Mesh).geometry;
  g.computeBoundingSphere();
  return g.boundingSphere!.radius * o.getWorldScale(new Vector3()).x;
};

describe('AidsMesh', () => {
  it('shows nothing without aids, also after having shown them all', () => {
    const m = draw({ ring: { pos: v3(0, 2, 5), scale: 2, tone: 'far' }, landing: v3(1, 0, 4), warn: 2 });
    const parts = ['ring', 'landing', 'warn'].map((n) => part(m, n));
    expect(parts.map(shown)).toEqual([true, true, true]);
    m.update(null, players, camera, 1 / 60);
    expect(parts.map(shown)).toEqual([false, false, false]);
    m.update(none, players, camera, 1 / 60);
    expect(parts.map(shown)).toEqual([false, false, false]);
  });

  it('the closing ring meets the inner one at scale 1, and is that much bigger before', () => {
    const at = (scale: number) => {
      const m = draw({ ring: { pos: v3(0.5, 2, 5), scale, tone: 'now' } });
      return radius(part(m, 'ring-outer')) / radius(part(m, 'ring-inner'));
    };
    expect(at(1)).toBeCloseTo(1);
    expect(at(3)).toBeCloseTo(3);
  });

  it('the ring sits at the contact, faces the camera and is drawn over everything', () => {
    const m = draw({ ring: { pos: v3(0.5, 2, 5), scale: 2, tone: 'far' } });
    const outer = part(m, 'ring-outer') as Mesh;
    expect(outer.getWorldPosition(new Vector3()).toArray()).toEqual([0.5, 2, 5]);
    const facing = new Vector3(0, 0, 1).transformDirection(outer.matrixWorld);
    const toCamera = camera.getWorldDirection(new Vector3()).negate();
    expect(facing.dot(toCamera)).toBeCloseTo(1);
    expect((outer.material as MeshBasicMaterial).depthTest).toBe(false);
  });

  it('each tone has its own colour, and the perfect moment also fills the ring', () => {
    const looks = (['far', 'near', 'now'] as const).map((tone) => {
      const m = draw({ ring: { pos: v3(0, 2, 5), scale: 1.5, tone } });
      return { color: ((part(m, 'ring-outer') as Mesh).material as MeshBasicMaterial).color.getHexString(), filled: shown(part(m, 'ring-fill')) };
    });
    expect(new Set(looks.map((l) => l.color)).size).toBe(3);
    expect(looks.map((l) => l.filled)).toEqual([false, false, true]);
  });

  it('marks the landing on the floor', () => {
    const p = part(draw({ landing: v3(1.5, 0, 4) }), 'landing').getWorldPosition(new Vector3());
    expect([p.x, p.z]).toEqual([1.5, 4]);
    expect(p.y).toBeGreaterThan(0);
    expect(p.y).toBeLessThan(0.05);
  });

  it('warns above the head of the player about to smash', () => {
    const m = draw({ warn: 2 });
    const box = new Box3().setFromObject(part(m, 'warn'));
    const c = box.getCenter(new Vector3());
    expect(c.x).toBeCloseTo(-2, 1);
    expect(c.z).toBeCloseTo(-4, 0);
    expect(box.min.y).toBeGreaterThan(2);
    m.update({ ...none, warn: 3 }, players, camera, 1 / 60); // not on court
    expect(shown(part(m, 'warn'))).toBe(false);
  });
});
