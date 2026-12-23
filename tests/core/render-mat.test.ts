import { expect, it } from 'vitest';
import { Box3, Vector3, type Material } from 'three';
import { buildMat } from '../../src/core/render/mat.ts';

const mat = buildMat({ halfWidth: 3, halfLength: 7, marginX: 1, marginZ: 2, court: '#3f55c6', edge: '#5b70dd', roughness: 0.5 });
mat.updateMatrixWorld(true);

it('the mat reaches past the lines on every side, lying flat just above the floor', () => {
  const { min, max } = new Box3().setFromObject(mat);
  expect([min.x, max.x, min.z, max.z].map((v) => Math.round(v * 100) / 100)).toEqual([-4, 4, -9, 9]);
  expect(max.y - min.y).toBeCloseTo(0, 6);
  expect(max.y).toBeGreaterThan(0);
  expect(max.y).toBeLessThan(0.012); // under the lines
});

it('its picture covers it once, the far end at the top', () => {
  const { position, uv } = mat.geometry.attributes;
  const v = new Vector3();
  for (let i = 0; i < uv!.count; i++) {
    v.fromBufferAttribute(position!, i).applyMatrix4(mat.matrixWorld);
    expect(uv!.getX(i)).toBeCloseTo((v.x + 4) / 8, 5);
    expect(uv!.getY(i)).toBeCloseTo((9 - v.z) / 18, 5);
  }
});

it('is solid: a see-through mat would be drawn over the landing marker', () => {
  expect((mat.material as Material).transparent).toBe(false);
});
