import { BoxGeometry, CylinderGeometry, Group, HemisphereLight } from 'three';
import type { Sky } from '../../../core/game.ts';
import { mesh, stands } from '../../../core/render/around.ts';
import { addView, COMPLEX_SKY } from '../../../core/render/complex.ts';
import { Grove, type Plant } from '../../../core/render/grove.ts';
import { boxMesh, canvasTexture, drawIcon, floorPlane, instances, matte, repeat, roundedFloor, speckle, surface, type Instance } from '../../../core/render/kit.ts';
import { TEAM_COLORS } from '../../../core/render/player.ts';
import { sunLight } from '../../../core/render/sun.ts';
import { boards } from '../../../core/render/wood.ts';
import { createRng } from '../../../core/rng.ts';
import type { Place } from '../../../core/stage/scene.ts';

/** A ring on the green, in the sun. */
export const ARENA_SKY: Sky = { ...COMPLEX_SKY, light: { up: '#7fb6f2', horizon: '#f6f3e6', down: '#9aa6b8', strong: 0.46, glows: [{ way: [-6, 11, 7], color: '#fff0d2', wide: 0.5, power: 2.9 }, { way: [0.5, 0.5, -1], color: '#fff3dd', wide: 0.6, power: 1.2 }] } };
/** `clear`: nothing of the ring stands before whoever looks from there. */
export interface Arena extends Place { clear(x: number, z: number): void }
export function arena(size: number): Arena {
  const group = new Group(), rng = createRng(4), h = 0.8, out = size + 0.7; addView(group, -26, rng);
  const lawn = canvasTexture(256, 256, (g) => { g.fillStyle = '#7fc05c'; g.fillRect(0, 0, 256, 256); speckle(g, 256, 256, 3500, 0.1, rng); }), canvas = canvasTexture(1024, 1024, (g) => { g.fillStyle = '#eef2f8'; g.fillRect(0, 0, 1024, 1024); speckle(g, 1024, 1024, 9000, 0.04, rng); g.strokeStyle = '#ff8f63'; g.lineWidth = 34; g.beginPath(); g.arc(512, 512, 330, 0, 7); g.stroke(); g.strokeStyle = '#1f9c94'; g.lineWidth = 10; g.beginPath(); g.arc(512, 512, 290, 0, 7); g.stroke(); drawIcon(g, 422, 422, 180); });
  group.add(new HemisphereLight('#f4f9ff', '#b9b0a0', 0.95), sunLight('#fff2da', 2.7, [-5, 11, 6], { x: 5, z: 5 }), floorPlane(120, 80, surface(repeat(lawn, 30, 20), '#7fc05c', 1), -h, 0, 6), roundedFloor(13, 13, 1, surface(repeat(boards('#d9b083', '#a87a4c', 30, 320), 3, 3), '#c99a68', 0.7), -h + 0.01), boxMesh(out * 2, h, out * 2, matte('#1d4b6e', 0.7), 0, -h / 2 - 0.002, 0), floorPlane(out * 2, out * 2, surface(canvas, '#eef2f8', 0.75), 0.002));
  const crowd = stands(group, [{ x: 0, y: -h, z: -5.6, turn: 0, long: 11, rows: 4 }, { x: -5.9, y: -h, z: 0, turn: Math.PI / 2, long: 9, rows: 3 }, { x: 5.9, y: -h, z: 0, turn: -Math.PI / 2, long: 9, rows: 3 }], { step: '#e9d6b4', bench: '#1f9c94', wall: '#f7efe0' }, 0.86, 0.3);
  [[-size, -size, 0], [size, size, 0], [-size, size, 1], [size, -size, 1]].forEach(([x, z, n]) => group.add(mesh(new CylinderGeometry(0.07, 0.07, 1.45, 14), matte('#cfd6df', 0.4), x, 0.72, z), boxMesh(0.26, 1.02, 0.26, matte(n ? '#fbfaf6' : TEAM_COLORS[x! > 0 ? 0 : 1]!, 0.5), x! * 0.965, 0.86, z! * 0.965, true)));
  /** The ropes of each side: at -x, at +x, at -z and at +z. */
  const sides = [0, 1, 2, 3].map(() => new Group()); group.add(...sides);
  ['#ff6a2b', '#fbfaf6', '#2f86ff'].forEach((c, i) => { const y = 0.48 + i * 0.4, r = matte(c, 0.5); for (const s of [0, 1]) { const at = (s ? 1 : -1) * size; sides[2 + s]!.add(mesh(new CylinderGeometry(0.026, 0.026, size * 2, 8).rotateZ(Math.PI / 2), r, 0, y, at, false)); sides[s]!.add(mesh(new CylinderGeometry(0.026, 0.026, size * 2, 8).rotateX(Math.PI / 2), r, at, y, 0, false)); } });
  const trees: Plant[] = []; for (let x = -24; x <= 24; x += 3.6) trees.push({ x: x + rng(), y: -h, z: -13 - rng() * 4, size: 1.25 + rng() * 0.5 }); for (const s of [-1, 1]) for (let z = -9; z < 8; z += 4) trees.push({ x: s * (13 + rng() * 2), y: -h, z, size: 1.2 + rng() * 0.4 }); const grove = new Grove({ trees, bushes: [] }, rng); group.add(grove.group);
  for (const s of [-1, 1]) { group.add(mesh(new CylinderGeometry(0.06, 0.08, 5, 10), matte('#f4f6f8', 0.4), s * 6.6, 1.7, -5.2)); } const flags: Instance[] = []; for (let i = 0; i < 46; i++) { const k = i / 45; flags.push({ x: -6.6 + 13.2 * k, y: 4.1 - Math.sin(k * Math.PI) * 0.8, z: -5.2, scale: [0.24, 0.28, 0.02], color: ['#ff6a2b', '#ffd21f', '#1f9c94', '#ffffff'][i % 4]! }); } group.add(instances(new BoxGeometry(1, 1, 1), matte('#ffffff'), flags));
  return { group, crowd, update: (dt) => grove.update(1.5, dt), clear: (x, z) => { const near = size - 0.25; [-x, x, -z, z].forEach((out, i) => { sides[i]!.visible = out < near; }); } };
}

