import { BoxGeometry, CylinderGeometry, DoubleSide, Group, HemisphereLight, Mesh, MeshBasicMaterial, PlaneGeometry, SphereGeometry } from 'three';
import type { Sky } from '../../../core/game.ts';
import { at, mesh, sign, stands } from '../../../core/render/around.ts';
import { Grove } from '../../../core/render/grove.ts';
import { boxMesh, canvasTexture, floorPlane, instances, matte, repeat, roundedFloor, surface } from '../../../core/render/kit.ts';
import { sunLight } from '../../../core/render/sun.ts';
import { boards } from '../../../core/render/wood.ts';
import { createRng } from '../../../core/rng.ts';
import type { Place } from '../../../core/stage/scene.ts';

/** A warm room with a table, and the town in the evening behind its windows. */
export const ROOM_SKY: Sky = { background: '#2b2019', fogNear: 9, fogFar: 26, light: { up: '#ffe2b4', horizon: '#c9a27a', down: '#5a3a26', strong: 0.6, glows: [{ way: [0, 1, 0], color: '#fff0cc', wide: 0.5, power: 3 }, { way: [-1, 0.4, -0.5], color: '#9fc8ff', wide: 0.35, power: 1.6 }] } };
export function room(): Place {
  const group = new Group(), rng = createRng(12); const wood = surface(repeat(boards('#8a5a34', '#4f2f18', 26, 300), 3, 3), '#7a4f30', 0.5); group.add(new HemisphereLight('#ffeccb', '#6a4630', 0.85), sunLight('#ffeac4', 2.5, [1, 7, 2], { x: 5, z: 5 }), floorPlane(24, 24, wood, 0));
  const paper = canvasTexture(512, 512, (g) => { g.fillStyle = '#1f5a52'; g.fillRect(0, 0, 512, 512); g.fillStyle = 'rgba(255,226,170,.10)'; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.beginPath(); g.ellipse(x * 64 + (y % 2) * 32, y * 64, 12, 22, 0.6, 0, 7); g.fill(); } }); const wall = surface(repeat(paper, 5, 2), '#1f5a52', 0.9);
  group.add(at(new Mesh(new PlaneGeometry(18, 5), wall), 0, 2.5, -5.4), at(new Mesh(new PlaneGeometry(18, 5), wall), 0, 2.5, 7.2, Math.PI), boxMesh(18, 1.05, 0.08, matte('#5e3a20', 0.5), 0, 0.52, 7.16), at(new Mesh(new PlaneGeometry(18, 5), wall), -6.4, 2.5, 0, Math.PI / 2), at(new Mesh(new PlaneGeometry(18, 5), wall), 6.4, 2.5, 0, -Math.PI / 2), boxMesh(18, 1.05, 0.08, matte('#5e3a20', 0.5), 0, 0.52, -5.34), boxMesh(0.08, 1.05, 18, matte('#5e3a20', 0.5), -6.34, 0.52, 0), boxMesh(0.08, 1.05, 18, matte('#5e3a20', 0.5), 6.34, 0.52, 0));
  // A window on the town, a rack of cues, shelves with cups, plants, a lamp over the table.
  const view = canvasTexture(256, 160, (g) => { const f = g.createLinearGradient(0, 0, 0, 160); f.addColorStop(0, '#23306e'); f.addColorStop(1, '#e58a6a'); g.fillStyle = f; g.fillRect(0, 0, 256, 160); for (let i = 0; i < 22; i++) { const h = 24 + rng() * 60, x = i * 12; g.fillStyle = '#1d2450'; g.fillRect(x, 160 - h, 11, h); g.fillStyle = '#ffd98a'; for (let y = 160 - h + 5; y < 156; y += 8) if (rng() > 0.45) g.fillRect(x + 3, y, 4, 4); } });
  for (const x of [-3.5, 3.5]) { group.add(at(new Mesh(new PlaneGeometry(2.3, 1.45), new MeshBasicMaterial(view ? { map: view } : { color: '#23306e' })), x, 2.45, -5.3), boxMesh(2.5, 0.1, 0.12, matte('#d9b98a'), x, 3.2, -5.28), boxMesh(2.5, 0.1, 0.12, matte('#d9b98a'), x, 1.7, -5.28), boxMesh(0.08, 1.5, 0.12, matte('#d9b98a'), x, 2.45, -5.27)); for (const s of [-1, 1]) group.add(boxMesh(0.1, 1.6, 0.12, matte('#d9b98a'), x + s * 1.2, 2.45, -5.28)); }
  group.add(at(sign(2.7, 0.62, 'BILIAR', '#ffd21f', '#1d2b45'), 0, 3.1, -5.28)); for (let i = 0; i < 6; i++) group.add(mesh(new CylinderGeometry(0.012, 0.02, 1.5, 8), matte(i % 2 ? '#d9a35c' : '#a8602a', 0.4), -0.6 + i * 0.24, 1.75, -5.24, false)); group.add(boxMesh(1.7, 0.08, 0.14, matte('#5e3a20'), 0, 1.05, -5.25), boxMesh(1.7, 0.08, 0.14, matte('#5e3a20'), 0, 2.2, -5.25));
  const pots = [[-5.5, -4.5], [5.5, -4.5]]; const grove = new Grove({ trees: [], bushes: pots.map(([x, z]) => ({ x: x!, y: 0.5, z: z!, size: 0.95 })) }, rng); group.add(grove.group, instances(new CylinderGeometry(0.34, 0.26, 0.55, 20), matte('#e8743a', 0.6), pots.map(([x, z]) => ({ x: x!, y: 0.28, z: z! }))));
  for (const x of [-0.95, 0.95]) group.add(mesh(new CylinderGeometry(0.06, 0.34, 0.26, 28, 1, true), Object.assign(matte('#1f7a5a', 0.4), { side: DoubleSide }), x, 3.35, 0, false), mesh(new SphereGeometry(0.1, 14, 10), new MeshBasicMaterial({ color: '#fff3cf', toneMapped: false }), x, 3.26, 0, false), mesh(new CylinderGeometry(0.01, 0.01, 2, 6), matte('#2b2019'), x, 4.4, 0, false));
  const crowd = stands(group, [{ x: -4.3, y: 0, z: -2, turn: Math.PI / 2, long: 4.4, rows: 1 }, { x: 4.3, y: 0, z: -2, turn: -Math.PI / 2, long: 4.4, rows: 1 }], { step: '#5e3a20', bench: '#c8553a', wall: '#4a2c18' }, 0.95, 0.12); const rug = canvasTexture(256, 256, (g) => { g.fillStyle = '#a8433a'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#f2c98a'; g.lineWidth = 7; g.strokeRect(16, 16, 224, 224); g.lineWidth = 2; g.strokeRect(28, 28, 200, 200); }); group.add(roundedFloor(6.2, 5, 0.2, surface(rug, '#a8433a', 1), 0.008));
  return { group, crowd, update: (dt) => grove.update(0.3, dt) };
}
