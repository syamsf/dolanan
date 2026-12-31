import { BoxGeometry, CylinderGeometry, DoubleSide, Group, HemisphereLight, MeshStandardMaterial, PlaneGeometry } from 'three';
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

/** An open hall of wood (pendopo) by the water. */
export const HALL_SKY: Sky = { ...COMPLEX_SKY, light: { up: '#8fc4f4', horizon: '#fff2dc', down: '#c08a5a', strong: 0.5, glows: [{ way: [-6, 11, 7], color: '#fff0d2', wide: 0.5, power: 2.8 }, { way: [0.3, 0.45, -1], color: '#eaf6ff', wide: 0.7, power: 1.4 }] } };
export function hall(): Place {
  const group = new Group(), rng = createRng(3), sea = new Sea(null, new PlaneGeometry(240, 60)); sea.mesh.position.set(0, -1, -44); addView(group, -44, rng);
  const mat = canvasTexture(512, 512, (g) => { g.fillStyle = '#17807c'; g.fillRect(0, 0, 512, 512); speckle(g, 512, 512, 6000, 0.06, rng); g.strokeStyle = '#ffffff'; g.lineWidth = 7; g.strokeRect(26, 26, 460, 460); }), wood = surface(repeat(boards('#dba873', '#a06c3c', 30, 320), 4, 4), '#cf9a62', 0.42);
  group.add(new HemisphereLight('#f7fbff', '#d9a878', 1), sunLight('#fff1da', 2.5, [-5, 11, 6], { x: 6.5, z: 7 }), floorPlane(17, 19, wood, -0.004), roundedFloor(7, 8.6, 0.3, surface(mat, '#17807c', 0.7), 0.002), floorPlane(80, 40, matte('#7cc062', 1), -0.12, 0, 8), sea.mesh, boxMesh(80, 0.8, 0.5, matte('#e9ddc8'), 0, -0.5, -12));
  const post = matte('#a5642f', 0.5), foot = matte('#efe4d0', 0.8), beam = matte('#8a4f24', 0.55); for (const [x, z] of [[-5.6, -7], [5.6, -7], [-2, -7.6], [2, -7.6], [-6.4, -2], [6.4, -2], [-6.4, 3], [6.4, 3]]) group.add(mesh(new CylinderGeometry(0.13, 0.15, 4.4, 16), post, x, 2.2, z), boxMesh(0.5, 0.36, 0.5, foot, x!, 0.18, z!, true)); group.add(boxMesh(12.4, 0.28, 0.26, beam, 0, 4.4, -7.3), boxMesh(0.26, 0.28, 11, beam, -6.4, 4.4, -1.6), boxMesh(0.26, 0.28, 11, beam, 6.4, 4.4, -1.6));
  const lace: Instance[] = []; for (let i = 0; i < 40; i++) lace.push({ x: -6 + i * 0.308, y: 4.12, z: -7.3, scale: [0.2, 0.3, 0.05], color: i % 2 ? '#d99a4e' : '#c98238' }); group.add(instances(new BoxGeometry(1, 1, 1), matte('#ffffff', 0.7), lace));
  const crowd = stands(group, [{ x: -4.7, y: 0, z: -1.4, turn: Math.PI / 2, long: 8, rows: 2 }, { x: 4.7, y: 0, z: -1.4, turn: -Math.PI / 2, long: 8, rows: 2 }], { step: '#c98f56', bench: '#ff8a5c', wall: '#17606a' }, 0.88, 0.25);
  const plants: Plant[] = [], pots: Instance[] = []; for (const x of [-4, -2.9, 2.9, 4]) { plants.push({ x, y: 0.5, z: -6.6, size: 0.8 }); pots.push({ x, y: 0.26, z: -6.6, scale: [0.36, 0.52, 0.36] }); } const trees: Plant[] = [-13, -9.5, 9.6, 13.2].map((x) => ({ x, y: -0.1, z: -9 - rng() * 2, size: 1 + rng() * 0.3 })), grove = new Grove({ trees, bushes: plants }, rng); group.add(grove.group, instances(new CylinderGeometry(1, 0.8, 1, 20), matte('#e8743a', 0.6), pots));
  const leaf = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: DoubleSide }); group.add(many(palm(), leaf, [[-7.6, -10.6], [7.4, -10.9], [0.6, -11.4]].map(([x, z]) => ({ x: x!, z: z!, turn: rng() * 6, size: 0.75 + rng() * 0.2 })))); for (const s of [-1, 1]) group.add(at(sign(2.6, 0.5, 'TENIS MEJA', '#17606a', '#ffffff'), s * 4.66, 0.32, 0.6, (-s * Math.PI) / 2)); const boats = new SailBoats(rng, { y: -1, near: -46, far: -62, side: 55 }); group.add(boats.group);
  return { group, crowd, update: (dt) => { sea.update(dt); boats.update(dt); grove.update(1.4, dt); } };
}

