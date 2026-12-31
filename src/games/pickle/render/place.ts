import { BoxGeometry, ConeGeometry, CylinderGeometry, DoubleSide, Group, HemisphereLight, MeshStandardMaterial, PlaneGeometry, SphereGeometry } from 'three';
import type { Sky } from '../../../core/game.ts';
import { painted } from '../../../core/rally/render/floor.ts';
import { at, many, mesh, palm, sign, stands } from '../../../core/render/around.ts';
import { SailBoats } from '../../../core/render/boats.ts';
import { addView, COMPLEX_SKY } from '../../../core/render/complex.ts';
import { Grove, type Plant } from '../../../core/render/grove.ts';
import { boxMesh, canvasTexture, floorPlane, instances, matte, repeat, roundedFloor, speckle, surface, type Instance } from '../../../core/render/kit.ts';
import { buildNet } from '../../../core/render/net.ts';
import { Sea } from '../../../core/render/sea.ts';
import { sunLight } from '../../../core/render/sun.ts';
import { createRng } from '../../../core/rng.ts';
import type { Place } from '../../../core/stage/scene.ts';
import { COURT } from '../court.ts';

export const PICKLE_SKY: Sky = { ...COMPLEX_SKY, light: { up: '#6fb4f4', horizon: '#fff6e4', down: '#cfa878', strong: 0.44, glows: [{ way: [-7, 12, 7], color: '#fff0d2', wide: 0.5, power: 3 }, { way: [0.4, 0.4, -1], color: '#ffeccc', wide: 0.6, power: 1.2 }] } };
export function terrace(): Place {
  const { x, z, kitchen: k } = COURT, group = new Group(), rng = createRng(21), sea = new Sea(null, new PlaneGeometry(240, 60)); sea.mesh.position.set(0, -1.4, -47); addView(group, -44, rng);
  const wide = x * 2 + 3.4, long = z * 2 + 4.4, floor = painted(wide, long, '#2d7fc4', (g, X, Z) => { g.fillStyle = '#7a4fc0'; g.fillRect(X(-x), Z(-z), X(x) - X(-x), Z(z) - Z(-z)); g.fillStyle = '#ffb547'; g.fillRect(X(-x), Z(-k), X(x) - X(-x), Z(k) - Z(-k)); }, [[-x, -z, x, -z], [-x, z, x, z], [-x, -z, -x, z], [x, -z, x, z], [-x, -k, x, -k], [-x, k, x, k], [0, -z, 0, -k], [0, k, 0, z]], 0.06);
  const stone = canvasTexture(512, 512, (g) => { g.fillStyle = '#f0e2ca'; g.fillRect(0, 0, 512, 512); speckle(g, 512, 512, 5000, 0.06, rng); g.strokeStyle = 'rgba(150,118,84,.35)'; g.lineWidth = 4; for (let i = 0; i <= 512; i += 128) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.moveTo(0, i); g.lineTo(512, i); g.stroke(); } });
  group.add(new HemisphereLight('#f7fbff', '#d9b088', 0.95), sunLight('#fff2da', 2.8, [-7, 13, 7], { x: 9, z: 11 }), floorPlane(70, 38, surface(repeat(stone, 24, 13), '#f0e2ca', 0.85), -0.02, 0, 3.6), roundedFloor(wide, long, 0.4, floor, 0), boxMesh(70, 0.9, 0.5, matte('#e2cfae'), 0, -0.1, -15.3, true), boxMesh(70, 1.8, 0.4, matte('#cdb48c'), 0, -1, -15.6), sea.mesh);
  const crowd = stands(group, [{ x: -x - 2.7, y: 0, z: -1, turn: Math.PI / 2, long: 9.5, rows: 3 }, { x: x + 2.7, y: 0, z: -1, turn: -Math.PI / 2, long: 9.5, rows: 3 }], { step: '#f4ead6', bench: '#ff8f63', wall: '#7a4fc0' }, 0.86, 0.28);
  const leaf = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: DoubleSide }); group.add(many(palm(), leaf, [[-9.6, -12.6], [-5.6, -13.6], [5.8, -13.4], [9.4, -12.4], [-14, -9], [14.2, -9.4]].map(([a, b]) => ({ x: a!, z: b!, turn: rng() * 6, size: 0.9 + rng() * 0.36 }))));
  // Umbrellas with tables, and flowers along the wall.
  for (const [a, b, c] of [[-3.4, -11.4, '#ff6a2b'], [0, -12, '#ffd21f'], [3.4, -11.4, '#12a594']] as const) { const stripes = canvasTexture(512, 8, (g) => { for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#ffffff' : c; g.fillRect(i * 32, 0, 32, 8); } }); group.add(mesh(new CylinderGeometry(0.035, 0.035, 2.5, 10), matte('#f4f6f8', 0.4), a, 1.25, b), mesh(new ConeGeometry(1.35, 0.6, 32, 1, true), Object.assign(surface(stripes, c, 0.8), { side: DoubleSide }), a, 2.55, b), mesh(new CylinderGeometry(0.5, 0.5, 0.05, 28), matte('#ffffff', 0.4), a, 0.74, b), mesh(new CylinderGeometry(0.05, 0.2, 0.72, 12), matte('#ffffff', 0.4), a, 0.36, b)); }
  const bushes: Plant[] = [], pots: Instance[] = [], petals: Instance[] = []; for (let a = -8; a <= 8; a += 1.6) { if (Math.abs(a) < 0.6 || Math.abs(Math.abs(a) - 3.2) < 0.7) continue; bushes.push({ x: a, y: 0.42, z: -14.5, size: 0.7 + rng() * 0.3 }); pots.push({ x: a, y: 0.22, z: -14.5, scale: [1.2, 0.44, 0.7], color: '#c86a3c' }); } for (let i = 0; i < 60; i++) petals.push({ x: -8 + rng() * 16, y: 0.75 + rng() * 0.5, z: -14.1 + rng() * 0.2, scale: [0.08, 0.08, 0.06], color: ['#ff5f8c', '#ffffff', '#ffd21f'][i % 3]! }); const grove = new Grove({ trees: [], bushes }, rng); group.add(grove.group, instances(new BoxGeometry(1, 1, 1), matte('#ffffff', 0.8), pots), instances(new SphereGeometry(1, 8, 6), matte('#ffffff', 0.7), petals));
  for (const s of [-1, 1]) group.add(at(sign(3.2, 0.6, 'PICKLEBALL', '#1d2b45', '#ffd21f'), s * (x + 2.65), 0.32, 2.5, (-s * Math.PI) / 2)); const net = buildNet({ width: x * 2 + 0.5, top: COURT.net, depth: 0.76, tape: 0.05, postHeight: COURT.net + 0.06 }), boats = new SailBoats(rng, { y: -1.4, near: -46, far: -62, side: 55 }); group.add(net, boats.group);
  return { group, crowd, update: (dt) => { sea.update(dt); boats.update(dt); grove.update(1.6, dt); } };
}
