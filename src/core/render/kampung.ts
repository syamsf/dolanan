import { BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SphereGeometry, TubeGeometry, Vector3, type CanvasTexture } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Sky } from '../game.ts';
import { createRng, type Rng } from '../rng.ts';
import type { Place } from '../stage/scene.ts';
import { cloth, many, mesh, palm, wind } from './around.ts';
import { skyTexture, type SkyColors } from './complex.ts';
import { Crowd, type Seat } from './crowd.ts';
import { Grove, type Plant } from './grove.ts';
import { boxMesh, canvasTexture, floorPlane, FONT, instances, matte, repeat, speckle, surface, type Instance } from './kit.ts';
import { Pinwheel } from './pinwheel.ts';
import { sunLight } from './sun.ts';
import { banana, flagMap, house } from './village.ts';

/** The field in the kampung, dressed up for the 17th of August. North, behind everything, is -z. */

const [RED, WHITE] = ['#d8202f', '#fbfaf6'];

const words = (w: number, h: number, back: string, ink: string, text: string, size: number, more?: (g: CanvasRenderingContext2D) => void): CanvasTexture | null => canvasTexture(w, h, (g) => { g.fillStyle = back; g.fillRect(0, 0, w, h); more?.(g); g.fillStyle = ink; g.font = `900 ${size}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + size * 0.04, w * 0.94); });
const DOME: SkyColors = [[0, '#3f97e4'], [0.34, '#93cdf0'], [0.47, '#fdeccb'], [0.5, '#fff3dc'], [1, '#b9cf9c']];
export const KAMPUNG_SKY: Sky = { background: '#e2ecdf', fogNear: 45, fogFar: 170, light: { up: '#6db0ee', horizon: '#ffedd2', down: '#8a7a4c', strong: 0.38, glows: [{ way: [8, 13, 9], color: '#ffdca6', wide: 0.5, power: 3 }, { way: [-0.4, 0.4, -1], color: '#eaf5ff', wide: 0.6, power: 1.2 }] } };

/** Strings of small red and white flags: from, to, and how far they hang, m. */
function bunting(lines: readonly (readonly [Vector3, Vector3, number])[]): Group {
  const at: number[] = [], color: number[] = [], uv: number[] = [], cords: BufferGeometry[] = [], paint = [new Color(RED), new Color(WHITE)];
  for (const [a, b, low] of lines) {
    const p = (k: number): Vector3 => a.clone().lerp(b, k).setY(a.y + (b.y - a.y) * k - low * 4 * k * (1 - k)), n = Math.round(a.distanceTo(b) / 0.36); cords.push(new TubeGeometry(new CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => p(i / 8))), 24, 0.012, 4));
    for (let i = 0; i < n; i++) { const [l, r] = [p((i + 0.08) / n), p((i + 0.92) / n)], tip = l.clone().lerp(r, 0.5); tip.y -= 0.36; for (const [v, y] of [[l, 1], [tip, 0], [r, 1]] as const) { at.push(v.x, v.y, v.z); uv.push(0, y); paint[i % 2]!.toArray(color, color.length); } }
  }
  const g = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(at), 3)).setAttribute('color', new BufferAttribute(new Float32Array(color), 3)).setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.computeVertexNormals();
  const o = mesh(g, cloth({ vertexColors: true }, 'y', 0.05)); o.frustumCulled = false; return new Group().add(o, mesh(mergeGeometries(cords)!, matte('#f4efe4'), 0, 0, 0, false));
}
/** Tall banners on bent bamboo, along the edge of the field. */
function banners(at: { x: number; z: number; turn?: number }[]): Group {
  const line = new CatmullRomCurve3([[0, 0, 0], [0, 2.4, 0], [0.12, 4, 0], [0.62, 4.95, 0], [1.05, 4.9, 0]].map(([x, y, z]) => new Vector3(x, y, z))), g = new Group(); g.add(many(new TubeGeometry(line, 20, 0.035, 6), matte('#d3b25a', 0.7), at));
  [[RED, WHITE], ['#f7b32b', RED], ['#2f86ff', WHITE], ['#12a594', '#f7b32b']].forEach(([a, b], n, all) => { const map = canvasTexture(32, 256, (c) => { c.fillStyle = a!; c.fillRect(0, 0, 32, 256); c.fillStyle = b!; for (let y = 20; y < 256; y += 48) { c.beginPath(); c.moveTo(0, y); c.lineTo(16, y + 16); c.lineTo(32, y); c.lineTo(32, y + 18); c.lineTo(16, y + 34); c.lineTo(0, y + 18); c.fill(); } }); const mine = at.filter((_, i) => i % all.length === n); if (mine.length) g.add(many(new PlaneGeometry(0.46, 3.3, 2, 14).translate(0.27, 2.85, 0), cloth({ map }, 'y', 0.09), mine)); });
  return g;
}
function gate(z: number, wide: number): Group {
  const g = new Group(), brick = matte('#b9502f'), cap = matte('#f3e2c0'); for (const s of [-1, 1]) { [[1.25, 0.5, 0.25], [1, 2.6, 1.8], [1.2, 0.18, 3.2], [0.8, 0.5, 3.5], [0.95, 0.12, 3.82], [0.5, 0.42, 4.1]].forEach(([w, h, y], i) => g.add(boxMesh(w!, h!, w! * 0.8, i % 2 && i > 1 ? cap : i === 2 || i === 4 ? cap : brick, s * wide, y!, 0, true))); }
  const map = words(2048, 256, RED, '#ffffff', 'DIRGAHAYU REPUBLIK INDONESIA', 128, (c) => { c.fillStyle = WHITE; c.fillRect(0, 214, 2048, 42); }), face = surface(map, RED, 0.8), side = matte('#a81724'); const sign = new Mesh(new BoxGeometry(wide * 2 + 0.7, 1.05, 0.14), [side, side, side, side, face, side]); sign.position.set(0, 3.75, 0.62); sign.castShadow = true;
  const day = words(512, 128, '#f7b32b', '#1d2b45', '17 AGUSTUS', 78), small = new Mesh(new BoxGeometry(2.6, 0.6, 0.12), surface(day, '#f7b32b', 0.8)); small.position.set(0, 4.6, 0.62); g.add(sign, small); g.position.z = z; return g;
}
export interface Bench { x: number; z: number; turn: number; long: number; rows: number }
/** Rows of bamboo benches; `turn` 0 looks to +z. */
function benches(at: readonly Bench[], rng: Rng, full = 0.82): { group: Group; crowd: Crowd } {
  const seats: Seat[] = [], wood: { x: number; y: number; z: number; turn: number; w: number }[] = [];
  for (const b of at) for (let r = 0; r < b.rows; r++) { const [c, s] = [Math.cos(b.turn), Math.sin(b.turn)], back = -r * 0.95, y = 0.4 + r * 0.24; wood.push({ x: b.x + back * s, y, z: b.z + back * c, turn: b.turn, w: b.long }); for (let i = 0; i < Math.floor(b.long / 0.66); i++) { const k = (i - (Math.floor(b.long / 0.66) - 1) / 2) * 0.66; if (rng() < full) seats.push({ x: b.x + k * c + back * s, y: y + 0.03, z: b.z - k * s + back * c, turn: b.turn }); } }
  const group = new Group(), bamboo = matte('#cfa95a', 0.7); for (const b of wood) { const o = new Group(); o.position.set(b.x, 0, b.z); o.rotation.y = b.turn; o.add(boxMesh(b.w, 0.06, 0.4, bamboo, 0, b.y, 0, true)); for (let x = -b.w / 2 + 0.2; x <= b.w / 2; x += 1.6) o.add(boxMesh(0.07, b.y, 0.34, bamboo, x, b.y / 2, 0)); group.add(o); }
  const crowd = new Crowd(seats, rng, { dull: 0.1 }); group.add(crowd.mesh); return { group, crowd };
}
/** White lines of chalk on the ground: x, z, wide, deep. */
export const chalk = (lines: readonly (readonly [number, number, number, number])[]): Mesh => instances(new BoxGeometry(1, 1, 1), matte('#ffffff', 1), lines.map(([x, z, w, d]) => ({ x, y: 0.006, z, scale: [w, 0.012, d] as [number, number, number] })));
/** `seats`: benches for those who watch: where, how long, and how many rows. */
export function kampung(seats: readonly Bench[]): Place {
  const wheels: Pinwheel[] = [];
  const rng = createRng(17);
  const g = new Group();
  const sun = sunLight('#ffe9c4', 2.9, [8, 13, 9], { x: 11, z: 11 });
  g.add(new HemisphereLight('#f4f6f2', '#c7b98a', 0.85), sun, sun.target);
  const map = skyTexture(DOME), dome = new Mesh(new SphereGeometry(150, 24, 16), new MeshBasicMaterial({ ...(map ? { map } : { color: '#93cdf0' }), fog: false, side: 1, depthWrite: false })); g.add(dome);
  // Two mountains, far off.
  for (const [x, z, r, h, c] of [[-44, -112, 48, 34, '#8fb3cb'], [30, -122, 60, 44, '#9dbfd4']] as const) { const cone = new ConeGeometry(r, h, 40, 8, true), p = cone.getAttribute('position'); for (let i = 0; i < p.count; i++) { const k = 0.5 - p.getY(i) / h, a = Math.atan2(p.getZ(i), p.getX(i)), f = (0.55 + 0.45 * k) * (1 + 0.05 * Math.sin(a * 9 + k * 4) * k); p.setX(i, p.getX(i) * f); p.setZ(i, p.getZ(i) * f); } const m = new Mesh(cone, new MeshBasicMaterial({ color: c, fog: false })); m.position.set(x, h / 2 - 3, z); g.add(m); }
  // Clouds.
  const puff: Instance[] = []; for (let i = 0; i < 9; i++) { const [x, y, z] = [-80 + i * 20 + rng() * 8, 34 + rng() * 14, -105 + rng() * 10]; for (let k = 0; k < 5; k++) puff.push({ x: x + (k - 2) * 3.4, y: y + rng() * 1.6, z, scale: [3.8 - Math.abs(k - 2) * 0.8, 1.9 - Math.abs(k - 2) * 0.45, 2] }); } g.add(instances(new SphereGeometry(1, 14, 10), new MeshBasicMaterial({ color: '#ffffff', fog: false }), puff));
  const lawn = canvasTexture(512, 512, (c) => { c.fillStyle = '#86bf57'; c.fillRect(0, 0, 512, 512); for (let i = 0; i < 26; i++) { const [x, y, r] = [rng() * 512, rng() * 512, 26 + rng() * 60]; for (const [a, b] of [[0, 0], [512, 0], [0, 512], [-512, 0], [0, -512]] as const) { const f = c.createRadialGradient(x + a, y + b, 0, x + a, y + b, r); f.addColorStop(0, i % 2 ? 'rgba(110,170,70,.55)' : 'rgba(160,205,100,.45)'); f.addColorStop(1, 'rgba(120,180,80,0)'); c.fillStyle = f; c.fillRect(0, 0, 512, 512); } } speckle(c, 512, 512, 5000, 0.07, rng); });
  g.add(floorPlane(220, 200, surface(repeat(lawn, 26, 24), '#86bf57', 1), -0.02, 0, -40));
  // Trodden earth in the middle.
  const earth = canvasTexture(1024, 1024, (c) => { const f = c.createRadialGradient(512, 512, 250, 512, 512, 510); f.addColorStop(0, 'rgba(214,176,118,1)'); f.addColorStop(0.72, 'rgba(208,170,112,1)'); f.addColorStop(1, 'rgba(190,175,105,0)'); c.fillStyle = f; c.fillRect(0, 0, 1024, 1024); c.globalCompositeOperation = 'source-atop'; speckle(c, 1024, 1024, 9000, 0.1, rng); for (let i = 0; i < 60; i++) { c.fillStyle = `rgba(150,112,62,${0.05 + rng() * 0.07})`; c.beginPath(); c.ellipse(rng() * 1024, rng() * 1024, 20 + rng() * 70, 8 + rng() * 26, rng() * 3, 0, 7); c.fill(); } });
  const ground = floorPlane(34, 34, new MeshStandardMaterial({ ...(earth ? { map: earth, transparent: true } : { color: '#d6b076' }), roughness: 1 }), 0, 0, -1); g.add(ground);
  [[-15, -21, 0.25, '#f4d9a0', '#7a3f22'], [-5.2, -24, 0.05, '#bfe0d2', '#2f6b5c'], [5.6, -24.5, -0.05, '#f7c7a8', '#8a3a2a'], [15.5, -21, -0.28, '#cfe0ee', '#2f4f7d']].forEach(([x, z, t, a, b]) => { const h = house(a as string, b as string); h.position.set(x as number, 0, z as number); h.rotation.y = t as number; g.add(h); });
  const leaf = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: DoubleSide });
  g.add(many(palm(), leaf, [[-21, -17, 0.3], [-10.4, -27, 2.2], [0.4, -29, 4.4], [10.6, -28, 1], [21, -18, 3.4], [-24, -6, 5], [24, -5, 2.6], [-17, -31, 1.4], [18, -31, 5.6], [27, -24, 0.4], [-28, -25, 2.8]].map(([x, z, turn]) => ({ x: x!, z: z!, turn: turn!, size: 0.95 + rng() * 0.4 }))));
  g.add(many(banana(), leaf, [[-10.2, -20], [-9.4, -21.4], [10.4, -20.5], [11.3, -21.6], [-20, -13], [19.7, -13.5], [0.2, -22], [21, -11.6]].map(([x, z]) => ({ x: x!, z: z!, turn: rng() * 6, size: 1 + rng() * 0.4 }))));
  const trees: Plant[] = [], bushes: Plant[] = []; for (let x = -46; x <= 46; x += 5) trees.push({ x: x + rng() * 2, y: 0, z: -38 - rng() * 6, size: 1.1 + rng() * 0.6 }); for (const s of [-1, 1]) for (let z = 10; z > -30; z -= 7) trees.push({ x: s * (28 + rng() * 5), y: 0, z, size: 1 + rng() * 0.4 }); for (let x = -26; x <= 26; x += 3.4) if (Math.abs(x) > 1) bushes.push({ x: x + rng(), y: 0, z: -18.6 - rng(), size: 0.7 + rng() * 0.4 });
  const grove = new Grove({ trees, bushes }, rng); g.add(grove.group);
  // The fence of split bamboo, and what hangs over the field.
  const slats: Instance[] = []; for (let x = -26; x <= 26; x += 0.34) if (Math.abs(x) > 3) slats.push({ x, y: 0.5, z: -16.6, scale: [0.13, 1 + rng() * 0.12, 0.05], color: rng() > 0.5 ? '#d9bb6c' : '#c9a650' }); g.add(instances(new BoxGeometry(1, 1, 1), matte('#ffffff', 0.8), slats));
  for (const y of [0.35, 0.8]) for (const s of [-1, 1]) g.add(boxMesh(23, 0.06, 0.05, matte('#b48f3f'), s * 14.6, y, -16.55));
  g.add(gate(-15.6, 2.9));
  const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z), poles = [[-12.5, -13], [12.5, -13], [-13.5, -1], [13.5, -1]] as const; for (const [x, z] of poles) g.add(mesh(new CylinderGeometry(0.05, 0.08, 6.4, 8), matte('#cfa95a'), x, 3.2, z));
  g.add(bunting([[V(-12.5, 6.2, -13), V(12.5, 6.2, -13), 1.1], [V(-13.5, 6.2, -1), V(-2.9, 4.4, -15.5), 0.9], [V(13.5, 6.2, -1), V(2.9, 4.4, -15.5), 0.9], [V(-12.5, 6.2, -13), V(-13.5, 6.2, -1), 0.8], [V(12.5, 6.2, -13), V(13.5, 6.2, -1), 0.8]]));
  g.add(banners([-11, -8.4, -5.8, 5.2, 7.8, 10.4].map((x) => ({ x, z: -14.6 })).concat([-16, 15].flatMap((x) => [-10, -6, -2, 2].map((z) => ({ x, z }))))));
  const big = mesh(new PlaneGeometry(2.1, 1.4, 20, 8).translate(1.05, 0, 0), cloth({ map: flagMap() }, 'x', 0.2), -13.2, 7.6, -14); g.add(mesh(new CylinderGeometry(0.05, 0.07, 8.6, 10), matte('#f4f6f8', 0.4), -13.25, 4.3, -14), big);
  for (const [x, z] of [[-3.9, -14.7], [3.9, -14.7]] as const) { const w = new Pinwheel(); w.stiff = true; w.group.position.set(x, 0, z); wheels.push(w); g.add(w.group); }
  // A loudspeaker on a pole.
  const horn = mesh(new CylinderGeometry(0.34, 0.07, 0.5, 20, 1, true).rotateX(Math.PI / 2), Object.assign(matte('#dfe5ea', 0.4), { side: DoubleSide }), 12.5, 5.6, -12.7); g.add(horn);
  const stand = benches(seats, createRng(23));
  g.add(stand.group);
  return { group: g, crowd: stand.crowd, update(dt) { wind.value += dt; grove.update(1.6, dt); for (const w of wheels) w.update(1.2 + Math.sin(wind.value * 0.7) * 0.5, dt); } };
}
