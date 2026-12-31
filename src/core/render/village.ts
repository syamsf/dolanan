import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry, type CanvasTexture } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mesh } from './around.ts';
import { boxMesh, canvasTexture, matte, repeat } from './kit.ts';

/** Red over white. */
export const flagMap = (): CanvasTexture | null => canvasTexture(8, 8, (g) => { g.fillStyle = '#d8202f'; g.fillRect(0, 0, 8, 4); g.fillStyle = '#ffffff'; g.fillRect(0, 4, 8, 4); });
const merged = (parts: { g: BufferGeometry; c: string }[]): BufferGeometry => mergeGeometries(parts.map(({ g, c }) => { const n = g.index ? g.toNonIndexed() : g, k = new Color(c), count = n.getAttribute('position').count, a = new Float32Array(count * 3); for (let i = 0; i < count; i++) k.toArray(a, i * 3); n.setAttribute('color', new BufferAttribute(a, 3)); return n; }))!;
/** A banana plant. */
export function banana(): BufferGeometry {
  const parts = [{ g: new CylinderGeometry(0.1, 0.16, 1.7, 8).translate(0, 0.85, 0) as BufferGeometry, c: '#a3b667' }];
  for (let i = 0; i < 7; i++) { const leaf = new PlaneGeometry(1.8, 0.56, 8, 2), p = leaf.getAttribute('position'); for (let j = 0; j < p.count; j++) { const x = p.getX(j) + 0.9, k = x / 1.8, y = p.getY(j) * Math.sin(Math.PI * Math.min(1, 0.1 + k * 0.88)) ** 0.5; p.setXYZ(j, x * (1 - 0.3 * k), 1.35 * k - 1.35 * k * k + Math.abs(y) * 0.25, y); } leaf.computeVertexNormals(); leaf.rotateY((i / 7) * Math.PI * 2 + 0.3).translate(0, 1.6, 0); parts.push({ g: leaf, c: i % 2 ? '#6fbf4b' : '#85cc58' }); }
  return merged(parts);
}
/** A house with a hipped roof of red tiles and a porch. It looks to +z. */
export function house(wall: string, door: string): Group {
  const g = new Group(), [w, d, h] = [6, 4.6, 2.5];
  const tiles = repeat(canvasTexture(128, 128, (c) => { c.fillStyle = '#c4613a'; c.fillRect(0, 0, 128, 128); for (let y = 0; y < 128; y += 16) for (let x = 0; x < 128; x += 16) { c.fillStyle = `hsl(${14 + ((x * 7 + y * 3) % 9)} 54% ${40 + ((x * 5 + y * 11) % 13)}%)`; c.beginPath(); c.arc(x + ((y / 16) % 2) * 8 + 8, y, 8.4, 0, Math.PI); c.fill(); } }), 1, 1);
  const roof = (a: number, b: number, up: number, base: number, ridge: number): Mesh => { const [x, z] = [a / 2, b / 2], r = ridge / 2, q = [[-x, 0, z], [x, 0, z], [r, up, 0], [-r, up, 0], [x, 0, -z], [-x, 0, -z]] as const, at: number[] = [], uv: number[] = []; const face = (...n: number[]): void => { for (let i = 1; i < n.length - 1; i++) for (const k of [n[0]!, n[i]!, n[i + 1]!]) { const p = q[k]!; at.push(p[0], p[1] + base, p[2]); uv.push((n.length === 3 ? p[2] : p[0]) * 0.8, p[1] * 1.1); } }; face(0, 1, 2, 3); face(4, 5, 3, 2); face(1, 4, 2); face(5, 0, 3); const geo = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(at), 3)).setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); geo.computeVertexNormals(); return mesh(geo, new MeshStandardMaterial({ ...(tiles ? { map: tiles } : { color: '#b8573a' }), roughness: 0.95, side: DoubleSide })); };
  const wood = matte(door, 0.7), white = matte('#f7f3e8'), glass = matte('#7fb4c4', 0.3);
  g.add(boxMesh(w, h, d, matte(wall), 0, h / 2 + 0.25, 0, true), boxMesh(w + 1.2, 0.25, d + 3, matte('#c8bda6'), 0, 0.125, 1), roof(w + 1.4, d + 1.2, 1.9, h + 0.2, 2.6), roof(w + 1, 2.8, 0.62, h - 0.12, w - 0.6));
  g.children.at(-1)!.position.set(0, 0, d / 2 + 0.75);
  for (const x of [-2.9, -1, 1, 2.9]) g.add(boxMesh(0.13, h - 0.2, 0.13, white, x, h / 2 + 0.1, d / 2 + 1.75, true));
  g.add(boxMesh(1, 1.95, 0.08, wood, 0, 1.22, d / 2 + 0.02)); for (const x of [-1.95, 1.95]) g.add(boxMesh(1.25, 1.1, 0.08, white, x, 1.6, d / 2 + 0.02), boxMesh(0.48, 0.9, 0.1, glass, x - 0.28, 1.6, d / 2 + 0.03), boxMesh(0.48, 0.9, 0.1, glass, x + 0.28, 1.6, d / 2 + 0.03));
  return g;
}
