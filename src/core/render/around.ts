import { BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, DoubleSide, Euler, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, SphereGeometry, TubeGeometry, Vector3, type Group, type Material, type Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRng } from '../rng.ts';
import { skyTexture, type SkyColors } from './complex.ts';
import { Crowd, type Seat } from './crowd.ts';
import { canvasTexture, drawIcon, FONT } from './kit.ts';
import { tribune, type Place as Spot } from './tribune.ts';

/** What stands around the places of the newer games: people on benches, signs, palms, a sky of its own colours, cloth in the wind. */

/** People on benches: `full`: how many of the seats are taken, 0..1. */
export const stands = (group: Group, at: readonly (Spot & { long: number; rows: number })[], colors: { step: string; bench: string; wall: string }, full: number, dull: number): Crowd => {
  const rng = createRng(11), all = at.map((s) => tribune(s, s.long, s.rows, colors)), seats: Seat[] = all.flatMap((t) => t.seats).filter(() => rng() < full), crowd = new Crowd(seats, rng, { dull }); group.add(...all.map((t) => t.group), crowd.mesh); return crowd;
};
export const dome = (colors: SkyColors): Mesh => { const map = skyTexture(colors); return new Mesh(new SphereGeometry(95, 24, 16), new MeshBasicMaterial({ ...(map ? { map } : { color: '#7cc3f2' }), fog: false, side: 1, depthWrite: false })); };
/** The sky in the evening. */
export const DUSK: SkyColors = [[0, '#3f7fd6'], [0.3, '#8fc0ea'], [0.44, '#ffd9b0'], [0.5, '#ffb98a'], [1, '#c98f7a']];
/** A sign with the logo and words on it. */
export const sign = (w: number, h: number, text: string, back: string, ink: string): Mesh => { const map = canvasTexture(1024, Math.round((1024 * h) / w), (g) => { const H = Math.round((1024 * h) / w); g.fillStyle = back; g.fillRect(0, 0, 1024, H); const s = H * 0.56; g.font = `900 ${s}px ${FONT}`; const long = g.measureText(text).width + s * 1.35, k = Math.min(1, 960 / long); g.translate(512 - (long * k) / 2, H / 2); g.scale(k, k); drawIcon(g, 0, -s / 2, s); g.fillStyle = ink; g.textBaseline = 'middle'; g.fillText(text, s * 1.35, s * 0.04); }); return new Mesh(new PlaneGeometry(w, h), new MeshStandardMaterial({ ...(map ? { map } : { color: back }), roughness: 0.6 })); };
export const at = <T extends Object3D>(o: T, x: number, y: number, z: number, turn = 0): T => { o.position.set(x, y, z); o.rotation.y = turn; return o; };
const merged = (parts: { g: BufferGeometry; c: string }[]): BufferGeometry => mergeGeometries(parts.map(({ g, c }) => { const n = g.index ? g.toNonIndexed() : g, k = new Color(c), count = n.getAttribute('position').count, a = new Float32Array(count * 3); for (let i = 0; i < count; i++) k.toArray(a, i * 3); n.setAttribute('color', new BufferAttribute(a, 3)); return n; }))!;
export const many = (g: BufferGeometry, m: Material, at: { x: number; y?: number; z: number; turn?: number; size?: number; lean?: number }[]): InstancedMesh => { const o = new InstancedMesh(g, m, at.length), M = new Matrix4(); at.forEach((p, i) => o.setMatrixAt(i, M.compose(new Vector3(p.x, p.y ?? 0, p.z), new Quaternion().setFromEuler(new Euler(0, p.turn ?? 0, p.lean ?? 0)), new Vector3(p.size ?? 1, p.size ?? 1, p.size ?? 1)))); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; return o; };
export function palm(): BufferGeometry {
  const line = new CatmullRomCurve3([[0, 0, 0], [0.25, 2, 0], [0.75, 4.4, 0.1], [1.55, 6.6, 0.1]].map(([x, y, z]) => new Vector3(x, y, z))), top = line.getPoint(1), parts = [{ g: new TubeGeometry(line, 14, 0.14, 8) as BufferGeometry, c: '#a98d6b' }];
  for (let i = 0; i < 11; i++) {
    const leaf = new PlaneGeometry(2.9, 0.78, 12, 2), p = leaf.getAttribute('position');
    for (let j = 0; j < p.count; j++) { const x = p.getX(j) + 1.45, k = x / 2.9, y = p.getY(j) * Math.sin(Math.PI * Math.min(1, 0.12 + k * 0.9)) ** 0.7; p.setXYZ(j, x * (1 - 0.18 * k), 0.75 * k - 1.95 * k * k - Math.abs(y) * 0.55, y); }
    leaf.computeVertexNormals(); leaf.rotateZ(i % 2 ? 0.28 : -0.12).rotateY((i / 11) * Math.PI * 2).translate(top.x, top.y, top.z); parts.push({ g: leaf, c: i % 2 ? '#4f9e3d' : '#65b34a' });
  }
  for (let i = 0; i < 4; i++) parts.push({ g: new SphereGeometry(0.15, 8, 6).translate(top.x + Math.cos(i * 1.6) * 0.2, top.y - 0.2, top.z + Math.sin(i * 1.6) * 0.2), c: '#9cae4a' });
  return merged(parts);
}
/** Cloth that the wind moves, the further from its fixed edge the more. `along`: which way it hangs or flies. */
export const wind = { value: 0 };
export function cloth(o: { color?: string; map?: CanvasTexture | null; vertexColors?: boolean }, along: 'x' | 'y', much = 0.12): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 0.85, side: DoubleSide, ...(o.map ? { map: o.map, emissive: '#ffffff', emissiveMap: o.map, emissiveIntensity: 0.2 } : { color: o.color ?? '#ffffff' }), vertexColors: !!o.vertexColors });
  m.onBeforeCompile = (s) => { s.uniforms.wind = wind; s.vertexShader = `uniform float wind;\n${s.vertexShader}`.replace('#include <begin_vertex>', `vec3 transformed = position; { float far = ${along === 'x' ? 'uv.x' : '(1.0 - uv.y)'}; vec4 at = vec4(position, 1.0);
    #ifdef USE_INSTANCING
    at = instanceMatrix * at;
    #endif
    transformed.z += far * ${much.toFixed(3)} * sin(far * 6.0 - wind * 3.4 + at.x * 1.7 + at.z); ${along === 'y' ? `transformed.x += far * far * ${(much * 1.3).toFixed(3)} * (0.6 + sin(wind * 1.3 + at.x));` : ''} }`); };
  m.customProgramCacheKey = () => `cloth ${along} ${much}`; return m;
}
export const mesh = (g: BufferGeometry, m: Material, x = 0, y = 0, z = 0, shadow = true): Mesh => { const o = new Mesh(g, m); o.position.set(x, y, z); o.castShadow = shadow; o.receiveShadow = true; return o; };
