import { BackSide, BoxGeometry, Mesh, MeshBasicMaterial, PlaneGeometry, SphereGeometry, type BufferGeometry, type CanvasTexture, type Group, type InstancedMesh } from 'three';
import type { Rng } from '../rng.ts';
import { canvasTexture, instances, type Instance } from './kit.ts';

const TOWERS = ['#9cc4dc', '#aed0e2', '#8bb6d2', '#c0dce8'] as const;
/** The far haze: things fade into it, and it is behind everything. */
export const COMPLEX_SKY = { background: '#bfe3f0', fogNear: 60, fogFar: 170 } as const;

/** The colours of the sky from straight up (0) past the horizon (0.5) to straight down (1). */
export type SkyColors = readonly (readonly [number, string])[];
export const DAY_SKY: SkyColors = [[0, '#2c86e0'], [0.36, '#7cc3f2'], [0.5, '#d7f0f6'], [1, '#8fc7cf']];

export const skyTexture = (colors: SkyColors): CanvasTexture | null => canvasTexture(4, 256, (g) => {
  const fade = g.createLinearGradient(0, 0, 0, 256);
  for (const [at, color] of colors) fade.addColorStop(at, color);
  g.fillStyle = fade;
  g.fillRect(0, 0, 4, 256);
});

/** What is far away. No light falls on it, so it is painted for another time of day. */
export interface FarView { dome: Mesh<BufferGeometry, MeshBasicMaterial>; towers: InstancedMesh<BufferGeometry, MeshBasicMaterial>; water: Mesh<BufferGeometry, MeshBasicMaterial> }

/** Sky, towers and water beyond the far end. */
export function addView(group: Group, backZ: number, rng: Rng): FarView {
  const map = skyTexture(DAY_SKY);
  const far = { fog: false } as const;
  const dome = new Mesh(new SphereGeometry(95, 24, 16), new MeshBasicMaterial({ ...(map ? { map } : { color: '#7cc3f2' }), ...far, side: BackSide, depthWrite: false }));
  group.add(dome);

  const towers: Instance[] = Array.from({ length: 46 }, (_, i) => {
    const h = 6 + rng() ** 2 * 22;
    const w = 3 + rng() * 4;
    return { x: -80 + i * 3.6 + rng() * 2, y: h / 2 - 1, z: backZ - 40 - rng() * 14, scale: [w, h, w], color: TOWERS[i % TOWERS.length]! };
  });
  const skyline = instances(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ color: '#ffffff', ...far }), towers) as FarView['towers'];
  group.add(skyline);

  const water = new Mesh(new PlaneGeometry(200, 34), new MeshBasicMaterial({ color: '#4fb3cf', ...far }));
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, 0.05, backZ - 24);
  group.add(water);
  return { dome, towers: skyline, water };
}
