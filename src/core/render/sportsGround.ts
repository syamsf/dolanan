import { BoxGeometry, Group, HemisphereLight, type Mesh, type MeshStandardMaterial } from 'three';
import type { Sky } from '../game.ts';
import { createRng, type Rng } from '../rng.ts';
import { dome } from './around.ts';
import { COMPLEX_SKY, DAY_SKY } from './complex.ts';
import { Grove, type Plant } from './grove.ts';
import { canvasTexture, floorPlane, instances, matte, repeat, speckle, surface } from './kit.ts';
import { sunLight } from './sun.ts';

/** What the open fields by day have in common: the goal, and the ballpark. One's own side is +z, ahead is -z. */

export const FIELD_SKY: Sky = {
  ...COMPLEX_SKY,
  light: { up: '#6fb0f2', horizon: '#f4f3e6', down: '#86a86a', strong: 0.44, glows: [{ way: [-6, 12, 7], color: '#fff0d2', wide: 0.5, power: 2.9 }, { way: [0.4, 0.45, -1], color: '#eef6ff', wide: 0.6, power: 1.2 }] },
};
/** Mown in two greens, so many stripes. */
export function lawn(a: string, b: string, stripes: number, seed: number): MeshStandardMaterial {
  const rng = createRng(seed);
  const map = canvasTexture(256, 256, (g) => {
    g.fillStyle = a;
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = b;
    g.fillRect(0, 0, 256, 128);
    speckle(g, 256, 256, 3000, 0.06, rng);
  });
  return surface(repeat(map, 1, stripes), a, 1);
}
/** White lines: x, z, wide, deep. */
export const lines = (all: readonly (readonly [number, number, number, number])[], y = 0.006): Mesh =>
  instances(new BoxGeometry(1, 1, 1), matte('#ffffff', 1), all.map(([x, z, w, d]) => ({ x, y, z, scale: [w, 0.01, d] as [number, number, number] })));
/** A row of trees about there, so far to both sides. */
export function trees(z: number, wide: number, rng: Rng): Grove {
  const all: Plant[] = [];
  for (let x = -wide; x <= wide; x += 4.2) all.push({ x: x + rng() * 2, y: 0, z: z - rng() * 5, size: 1.5 + rng() * 0.8 });
  return new Grove({ trees: all, bushes: [] }, rng);
}
/** The sky, the light and the grass. `shade`: how far round the middle there are shadows, m. */
export function ground(grass: MeshStandardMaterial, size: readonly [wide: number, deep: number], middle: number, shade: { x: number; z: number }): Group {
  return new Group().add(dome(DAY_SKY), new HemisphereLight('#f4f9ff', '#9ab882', 0.95), sunLight('#fff2da', 2.8, [-6, 12, 7], shade), floorPlane(size[0], size[1], grass, -0.012, 0, middle));
}
