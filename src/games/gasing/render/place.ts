import { CylinderGeometry, DoubleSide, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SphereGeometry } from 'three';
import type { Sky } from '../../../core/game.ts';
import { at, cloth, dome, mesh, sign, stands, wind } from '../../../core/render/around.ts';
import { canvasTexture, floorPlane, instances, matte, repeat, speckle, surface, type Instance } from '../../../core/render/kit.ts';
import { sunLight } from '../../../core/render/sun.ts';
import { flagMap, house } from '../../../core/render/village.ts';
import { createRng } from '../../../core/rng.ts';
import type { Place } from '../../../core/stage/scene.ts';

/** A night fair: tents, houses, strings of light bulbs, and benches round the bowl. */
export const FAIR_SKY: Sky = { background: '#2a2350', fogNear: 14, fogFar: 60, light: { up: '#5a5fae', horizon: '#ffb27a', down: '#8a5a38', strong: 0.55, glows: [{ way: [0, 1, 0.3], color: '#ffe0a8', wide: 0.6, power: 2.4 }, { way: [-0.8, 0.4, -0.7], color: '#ffb070', wide: 0.6, power: 1.6 }] } };
export function fair(): Place {
  const group = new Group(), rng = createRng(9); group.add(dome([[0, '#151b4a'], [0.3, '#33327a'], [0.45, '#8a5a96'], [0.5, '#e59a7a'], [1, '#6a4a4a']]));
  const earth = canvasTexture(512, 512, (g) => { g.fillStyle = '#8f6440'; g.fillRect(0, 0, 512, 512); speckle(g, 512, 512, 9000, 0.16, rng); }); group.add(new HemisphereLight('#ffe9cc', '#7a5a4a', 0.95), sunLight('#ffdfae', 2.5, [-3, 9, 4], { x: 5, z: 5 }), floorPlane(90, 70, surface(repeat(earth, 12, 10), '#8f6440', 1), 0, 0, -12));
  const crowd = stands(group, [{ x: -4.9, y: 0, z: -4.4, turn: 0.55, long: 5.6, rows: 3 }, { x: 0, y: 0, z: -5.4, turn: 0, long: 6, rows: 3 }, { x: 4.9, y: 0, z: -4.4, turn: -0.55, long: 5.6, rows: 3 }], { step: '#a8764a', bench: '#d8202f', wall: '#7a4f30' }, 0.88, 0.25);
  const cone = canvasTexture(512, 8, (g) => { for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#fff4e0' : '#d8202f'; g.fillRect(i * 32, 0, 32, 8); } });
  [[-9.5, -11, 1.1], [9.5, -11, 1.1], [0, -13.5, 1.4]].forEach(([x, z, s]) => { const g = new Group(); g.add(mesh(new CylinderGeometry(0.1, 2.7, 1.5, 32, 1, true), new MeshStandardMaterial({ ...(cone ? { map: cone } : { color: '#d8202f' }), side: DoubleSide }), 0, 3.1, 0, false)); for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.28; g.add(mesh(new CylinderGeometry(0.05, 0.05, 2.4, 8), matte('#fff4e0'), Math.cos(a) * 2.5, 1.2, Math.sin(a) * 2.5)); } g.position.set(x!, 0, z!); g.scale.setScalar(s!); group.add(g); });
  const h1 = house('#f4c98f', '#7a3f22'); h1.position.set(-17, 0, -17); group.add(h1); const h2 = house('#9fd0c4', '#2f6b5c'); h2.position.set(17, 0, -18); group.add(h2);
  const bulbs: Instance[] = []; for (const [a, b] of [[[-7.5, -7.4], [0, -8.6]], [[0, -8.6], [7.5, -7.4]], [[-7.5, -7.4], [-6.2, 1.5]], [[7.5, -7.4], [6.2, 1.5]]] as const) for (let i = 0; i <= 14; i++) { const k = i / 14; bulbs.push({ x: a[0] + (b[0] - a[0]) * k, y: 4.3 - Math.sin(k * Math.PI) * 0.8, z: a[1] + (b[1] - a[1]) * k, scale: [0.085, 0.1, 0.085], color: ['#ffe08a', '#ff9a6a', '#8fe0c0'][i % 3]! }); } group.add(instances(new SphereGeometry(1, 10, 8), new MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), bulbs)); for (const [x, z] of [[-7.5, -7.4], [7.5, -7.4], [-6.2, 1.5], [6.2, 1.5]]) group.add(mesh(new CylinderGeometry(0.05, 0.07, 4.4, 10), matte('#cfa95a'), x, 2.2, z));
  group.add(at(sign(3.8, 0.72, 'ADU GASING', '#d8202f', '#fff4e0'), 0, 0.36, -5.1)); const flags = flagMap(); if (flags) for (const x of [-3.2, 3.2]) { const f = new Mesh(new PlaneGeometry(1.1, 0.7, 10, 4).translate(0.55, 0, 0), cloth({ map: flags }, 'x')); f.position.set(x, 4.1, -8.6); group.add(f, mesh(new CylinderGeometry(0.03, 0.03, 4.6, 8), matte('#e8e8e8'), x, 2.3, -8.6)); }
  return { group, crowd, update: (dt) => { wind.value += dt * 0.7; } };
}
