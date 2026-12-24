import {
  BackSide, BoxGeometry, CanvasTexture, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, RepeatWrapping, SRGBColorSpace, Shape, ShapeGeometry, Vector3, Color,
  type BufferGeometry, type Material,
} from 'three';
import type { Rng } from '../rng.ts';
import { BLADE, BLADES, FOLD, PIN, TILE, TILE_PIN, TILE_ROUND, TILE_SIZE } from '../../shared/logo.ts';

/** The game's font (style.css), for words drawn in a scene. */
export const FONT = '"Figtree", system-ui, sans-serif';

/** Shared building blocks for the scenes. Everything here also works in Node, where there is no canvas. */

export const matte = (color: string, roughness = 0.9): MeshStandardMaterial => new MeshStandardMaterial({ color, roughness });

/** For glowing marks that must show their exact colour, whatever the scene's light and haze. */
export const EXACT = { toneMapped: false, fog: false } as const;

/** A texture drawn on a canvas; null without a DOM, where the caller falls back to a plain colour. */
export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) return null;
  draw(g);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** The logo's tile, `size` px wide with its top left corner at (x, y). */
export function drawIcon(g: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  g.save();
  g.translate(x + size / 2, y + size / 2);
  g.scale(size / TILE_SIZE, size / TILE_SIZE);
  g.fillStyle = TILE;
  g.beginPath();
  g.roundRect(-TILE_SIZE / 2, -TILE_SIZE / 2, TILE_SIZE, TILE_SIZE, TILE_ROUND);
  g.fill();
  const [blade, fold] = [new Path2D(BLADE), new Path2D(FOLD)];
  for (const b of BLADES) {
    g.save();
    g.rotate((b.turn * Math.PI) / 180);
    g.fillStyle = b.color;
    g.fill(blade);
    g.fillStyle = b.fold;
    g.fill(fold);
    g.restore();
  }
  g.fillStyle = TILE_PIN;
  g.beginPath();
  g.arc(0, 0, PIN, 0, 2 * Math.PI);
  g.fill();
  g.restore();
}

export function repeat(t: CanvasTexture | null, x: number, y: number): CanvasTexture | null {
  if (t) {
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(x, y);
  }
  return t;
}

/** The texture if there is one, else the plain colour it stands for. */
export function surface(map: CanvasTexture | null, plain: string, roughness: number): MeshStandardMaterial {
  return new MeshStandardMaterial(map ? { map, roughness } : { color: plain, roughness });
}

/** `n` faint light and dark specks, so a big flat colour does not look like plastic. */
export function speckle(g: CanvasRenderingContext2D, w: number, h: number, n: number, strength: number, rng: Rng): void {
  for (let i = 0; i < n; i++) {
    g.fillStyle = `rgba(${rng() > 0.5 ? '255,255,255' : '0,0,0'},${strength * rng()})`;
    const s = 1 + rng() * 3;
    g.fillRect(rng() * w, rng() * h, s, s);
  }
}

/** A horizontal rectangle at height `y` that takes shadows. */
export function floorPlane(w: number, d: number, m: Material, y: number, x = 0, z = 0): Mesh {
  const o = new Mesh(new PlaneGeometry(w, d), m);
  o.rotation.x = -Math.PI / 2;
  o.position.set(x, y, z);
  o.receiveShadow = true;
  return o;
}

/** As floorPlane, with corners of radius `r`. A picture on it covers the whole rectangle. */
export function roundedFloor(w: number, d: number, r: number, m: Material, y: number): Mesh {
  const [x, z] = [w / 2, d / 2];
  const s = new Shape();
  s.moveTo(-x + r, -z);
  s.absarc(x - r, -z + r, r, -Math.PI / 2, 0, false);
  s.absarc(x - r, z - r, r, 0, Math.PI / 2, false);
  s.absarc(-x + r, z - r, r, Math.PI / 2, Math.PI, false);
  s.absarc(-x + r, -z + r, r, Math.PI, Math.PI * 1.5, false);
  const geo = new ShapeGeometry(s, 10);
  const uv = geo.attributes.uv!; // starts as the plain x and y
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / w + 0.5, uv.getY(i) / d + 0.5);
  const o = new Mesh(geo, m);
  o.rotation.x = -Math.PI / 2;
  o.position.y = y;
  o.receiveShadow = true;
  return o;
}

/** `m`: one material, or six for the sides +x, -x, +y, -y, +z, -z. */
export function boxMesh(w: number, h: number, d: number, m: Material | Material[], x: number, y: number, z: number, castShadow = false): Mesh {
  const o = new Mesh(new BoxGeometry(w, h, d), m);
  o.position.set(x, y, z);
  o.receiveShadow = true;
  o.castShadow = castShadow;
  return o;
}

/** A dark edge around a small bright thing, to set it off from whatever is behind it: `hull` is a slightly bigger copy of its shape. */
export function outline(hull: BufferGeometry): Mesh {
  return new Mesh(hull, new MeshBasicMaterial({ color: '#16213a', side: BackSide }));
}

export interface Instance { x: number; y: number; z: number; scale?: [number, number, number]; color?: string }

/** Many copies of one shape in a single draw call. Colours multiply the material's own. */
export function instances(geo: BufferGeometry, m: Material, items: Instance[]): InstancedMesh {
  const mesh = new InstancedMesh(geo, m, items.length);
  const at = new Matrix4();
  const color = new Color();
  const upright = new Quaternion();
  items.forEach((it, i) => {
    mesh.setMatrixAt(i, at.compose(new Vector3(it.x, it.y, it.z), upright, new Vector3(...(it.scale ?? [1, 1, 1]))));
    if (it.color) mesh.setColorAt(i, color.set(it.color));
  });
  return mesh;
}
