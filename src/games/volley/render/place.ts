import { BoxGeometry, CylinderGeometry, DoubleSide, Group, HemisphereLight, MeshStandardMaterial, PlaneGeometry, SphereGeometry } from 'three';
import type { Sky } from '../../../core/game.ts';
import { at, many, mesh, palm, sign, stands } from '../../../core/render/around.ts';
import { SailBoats } from '../../../core/render/boats.ts';
import { addView, COMPLEX_SKY } from '../../../core/render/complex.ts';
import { Grove, type Plant } from '../../../core/render/grove.ts';
import { boxMesh, canvasTexture, floorPlane, instances, matte, repeat, roundedFloor, speckle, surface, type Instance } from '../../../core/render/kit.ts';
import { Sea } from '../../../core/render/sea.ts';
import { sunLight } from '../../../core/render/sun.ts';
import { boards } from '../../../core/render/wood.ts';
import { createRng } from '../../../core/rng.ts';
import type { Place } from '../../../core/stage/scene.ts';

/** A painted court on a deck by the sea. */
export const BEACH_SKY: Sky = { ...COMPLEX_SKY, light: { up: '#5fa8f0', horizon: '#f3f3ea', down: '#d9b885', strong: 0.4, glows: [{ way: [-8, 13, 6], color: '#fff0d2', wide: 0.5, power: 3 }, { way: [0.4, 0.4, -1], color: '#ffe9c8', wide: 0.6, power: 1.2 }] } };
export function beach(half: { x: number; z: number }): Place {
  const group = new Group(), rng = createRng(8), sea = new Sea(null, new PlaneGeometry(240, 60)); sea.mesh.position.set(0, -0.9, -46);
  // A painted court on a deck of wood by the water, with palms and flowers round it.
  const deck = repeat(boards('#d9b083', '#a87a4c', 30, 320), 5, 5), wide = half.x + 1.9, long = half.z + 2.5, paint = canvasTexture(1024, 1536, (g) => { const X = (x: number): number => 512 + (x / wide) * 512, Z = (z: number): number => 768 + (z / long) * 768; g.fillStyle = '#1f9c94'; g.fillRect(0, 0, 1024, 1536); g.fillStyle = '#ff8f63'; g.fillRect(X(-half.x), Z(-half.z), X(half.x) - X(-half.x), Z(half.z) - Z(-half.z)); g.fillStyle = '#ffa67c'; g.fillRect(X(-half.x), Z(-1.7), X(half.x) - X(-half.x), Z(1.7) - Z(-1.7)); speckle(g, 1024, 1536, 9000, 0.05, rng); g.strokeStyle = '#ffffff'; g.lineWidth = 11; g.strokeRect(X(-half.x), Z(-half.z), X(half.x) - X(-half.x), Z(half.z) - Z(-half.z)); for (const z of [-1.7, 0, 1.7]) { g.beginPath(); g.moveTo(X(-half.x), Z(z)); g.lineTo(X(half.x), Z(z)); g.stroke(); } });
  group.add(new HemisphereLight('#f4f9ff', '#d9a878', 0.95), sunLight('#fff2da', 2.8, [-7, 13, 6], { x: 9, z: 11 }), floorPlane(60, 34, surface(deck, '#c99a68', 0.7), -0.02, 0, 2.6), roundedFloor(wide * 2, long * 2, 0.35, surface(paint, '#ff8f63', 0.42), 0), boxMesh(60, 0.5, 0.4, matte('#8a5f3c'), 0, -0.28, -14.4), sea.mesh); addView(group, -44, rng);
  const crowd = stands(group, [{ x: -half.x - 3.1, y: 0, z: -1.4, turn: Math.PI / 2, long: 10.5, rows: 4 }, { x: half.x + 3.1, y: 0, z: -1.4, turn: -Math.PI / 2, long: 10.5, rows: 4 }], { step: '#e9d6b4', bench: '#1f9c94', wall: '#f7efe0' }, 0.86, 0.3);
  const leaf = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: DoubleSide }), spots = [[-8.4, -11.6], [-4.6, -13], [4.7, -12.8], [8.6, -11.4], [-13, -8], [13.4, -8.6]]; group.add(many(palm(), leaf, spots.map(([x, z]) => ({ x: x!, z: z!, turn: rng() * 6, size: 0.86 + rng() * 0.36 }))));
  const plants: Plant[] = [], pots: Instance[] = []; for (let x = -6.6; x <= 6.7; x += 1.1) { plants.push({ x, y: 0.42, z: -9.5, size: 0.62 + rng() * 0.3 }); pots.push({ x, y: 0.22, z: -9.5, scale: [1.12, 0.44, 0.7], color: '#8a5f3c' }); } const grove = new Grove({ trees: [], bushes: plants }, rng), petals: Instance[] = []; for (let i = 0; i < 70; i++) petals.push({ x: -7 + rng() * 14, y: 0.7 + rng() * 0.5, z: -9.15 + rng() * 0.25, scale: [0.07, 0.07, 0.05], color: ['#ff5f8c', '#ffd21f', '#ffffff'][i % 3]! }); group.add(grove.group, instances(new BoxGeometry(1, 1, 1), matte('#ffffff', 0.8), pots), instances(new SphereGeometry(1, 8, 6), matte('#ffffff', 0.7), petals));
  for (const s of [-1, 1]) for (const z of [-9.4, 9.2]) group.add(mesh(new CylinderGeometry(0.06, 0.08, 5.2, 10), matte('#f4f6f8', 0.4), s * (half.x + 2.2), 2.6, z)); const flags: Instance[] = []; for (const s of [-1, 1]) for (let i = 0; i < 42; i++) { const k = i / 41; flags.push({ x: s * (half.x + 2.2), y: 5 - Math.sin(k * Math.PI) * 0.9, z: -9.4 + 18.6 * k, scale: [0.02, 0.3, 0.3], color: ['#ff6a2b', '#ffd21f', '#1f9c94', '#ffffff'][i % 4]! }); } group.add(instances(new BoxGeometry(1, 1, 1), matte('#ffffff'), flags));
  for (const s of [-1, 1]) group.add(at(sign(3.4, 0.6, 'DOLANAN VOLI', '#1d4b6e', '#ffffff'), s * (half.x + 3.05), 0.32, 2.4, (-s * Math.PI) / 2)); const boats = new SailBoats(rng, { y: -0.9, near: -46, far: -62, side: 55 }); group.add(boats.group);
  return { group, crowd, update: (dt) => { sea.update(dt); boats.update(dt); grove.update(1.8, dt); } };
}

