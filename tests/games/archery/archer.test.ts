import { Bone, Vector3, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import type { Aim } from '../../../src/games/archery/flight.ts';
import { Archer, type Doing } from '../../../src/games/archery/render/archer.ts';

const still: Doing = { aim: { yaw: 0, pitch: 0 }, pull: null, loosed: null, mood: null, turn: true };
const bone = (a: Archer, name: string): Vector3 => {
  let found: Object3D | null = null;
  a.group.traverse((o) => { if (o.name === name) found = o; });
  return found!.getWorldPosition(new Vector3());
};
/** An archer who has pulled that far at that aim for a second. */
function pulled(aim: Aim, pull: number, fps = 60): Archer {
  const a = new Archer(0);
  a.shoot(aim);
  for (let i = 0; i <= fps; i++) a.update(1 / fps, { ...still, aim, pull: Math.min(pull, i / fps * 2) });
  a.group.updateMatrixWorld(true);
  return a;
}
const AIMS: Aim[] = [-20, 0, 20].flatMap((yaw) => [-20, 0, 20].map((pitch) => ({ yaw, pitch })));

describe('the archer', () => {
  it.each(AIMS)('points the arrow where they aim: %o', (aim) => {
    const a = pulled(aim, 1);
    const way = new Vector3(0, 0, -1).transformDirection(a.bow.matrixWorld);
    const rad = Math.PI / 180;
    const want = new Vector3(Math.sin(aim.yaw * rad) * Math.cos(aim.pitch * rad), Math.sin(aim.pitch * rad), -Math.cos(aim.yaw * rad) * Math.cos(aim.pitch * rad));
    expect((way.angleTo(want) * 180) / Math.PI).toBeLessThan(0.5);
  });

  it.each([0, 0.5, 1])('has one hand on the bow and one on the string, pulled %f', (pull) => {
    for (const aim of AIMS) {
      const a = pulled(aim, pull);
      expect(bone(a, 'left').distanceTo(a.bow.getWorldPosition(new Vector3()))).toBeLessThan(0.03);
      expect(bone(a, 'right').distanceTo(bone(a, 'nock')), JSON.stringify(aim)).toBeLessThan(0.03);
    }
  });

  it.each([30, 144])('keeps every bone sound and off the floor at %i fps', (fps) => {
    for (const aim of AIMS) {
      const a = new Archer(1);
      a.shoot(aim);
      for (let t = 0; t < 4; t += 1 / fps) {
        const pull = t > 0.3 && t < 1.5 ? Math.min(1, t - 0.3) : null;
        a.update(1 / fps, { aim, pull, loosed: t >= 1.5 && t < 3 ? t - 1.5 : null, mood: t > 3.5 ? 'droop' : t > 3 ? 'cheer' : null, turn: true });
        a.group.updateMatrixWorld(true);
        a.group.traverse((o) => {
          if (!(o instanceof Bone)) return;
          const at = o.getWorldPosition(new Vector3());
          expect(Number.isFinite(at.x + at.y + at.z + o.quaternion.length()), `at ${t}`).toBe(true);
          expect(at.y, `at ${t}`).toBeGreaterThan(o.name.startsWith('toe') ? 0.01 : 0.05);
        });
      }
    }
  });

  it.each([30, 60, 144])('has the hand on the string from the start of the second turn too, at %i fps', (fps) => {
    const a = new Archer(0);
    for (const turn of [1, 2]) {
      a.reset();
      a.shoot(still.aim);
      for (let i = 0; i < fps; i++) a.update(1 / fps, still);
      for (let t = 0; t < 1; t += 1 / fps) {
        a.update(1 / fps, { ...still, pull: t });
        a.group.updateMatrixWorld(true);
        expect(bone(a, 'right').distanceTo(bone(a, 'nock')), `turn ${turn}, at ${t}`).toBeLessThan(0.03);
      }
      for (let t = 0; t < 1; t += 1 / fps) a.update(1 / fps, { ...still, loosed: t });
    }
  });
});
