import { Group, HemisphereLight } from 'three';
import type { Sky } from '../game.ts';
import { at, dome, DUSK, sign, stands } from '../render/around.ts';
import { addView } from '../render/complex.ts';
import { Grove, type Plant } from '../render/grove.ts';
import { canvasTexture, floorPlane, matte, roundedFloor, speckle, surface } from '../render/kit.ts';
import { sunLight } from '../render/sun.ts';
import { createRng } from '../rng.ts';
import type { Place } from '../stage/scene.ts';

export const PARK_SKY: Sky = { background: '#ffe2c0', fogNear: 40, fogFar: 150, light: { up: '#7aa8ea', horizon: '#ffe0b8', down: '#8a6a7a', strong: 0.42, glows: [{ way: [-8, 7, 5], color: '#ffd29a', wide: 0.5, power: 3.2 }, { way: [0.5, 0.35, -1], color: '#ffc9a0', wide: 0.7, power: 1.4 }] } };
/** A painted court in the park in the evening, with the line of three points `arc` m from the ring. */
export function park(arc: number): Place {
  const group = new Group(), rng = createRng(6); addView(group, -20, rng); group.add(dome(DUSK));
  const paint = canvasTexture(1024, 1024, (g) => { const c = 512, m = 1024 / 18; g.fillStyle = '#2b8f86'; g.fillRect(0, 0, 1024, 1024); g.fillStyle = '#ef7f4d'; g.beginPath(); g.arc(c, c, (arc + 0.55) * m, 0, 7); g.fill(); g.strokeStyle = '#fff6e6'; g.lineWidth = 6; g.stroke(); g.fillStyle = '#ffd05c'; g.fillRect(c - 1.8 * m, c - 1.2 * m, 3.6 * m, 4.8 * m); g.strokeRect(c - 1.8 * m, c - 1.2 * m, 3.6 * m, 4.8 * m); g.beginPath(); g.arc(c, c + 3.6 * m, 1.35 * m, 0, 7); g.stroke(); speckle(g, 1024, 1024, 9000, 0.07, rng); });
  group.add(new HemisphereLight('#fff0e2', '#a8806a', 0.9), sunLight('#ffe0b4', 2.9, [-8, 9, 6], { x: 9, z: 9 }), floorPlane(150, 90, matte('#86bd5e', 1), -0.02, 0, 10), roundedFloor(18, 18, 1.2, surface(paint, '#2b8f86', 0.85), 0));
  const crowd = stands(group, [{ x: 0, y: 0, z: -4.6, turn: 0, long: 11, rows: 4 }, { x: -9.8, y: 0, z: 0.5, turn: Math.PI / 2, long: 10, rows: 3 }, { x: 9.8, y: 0, z: 0.5, turn: -Math.PI / 2, long: 10, rows: 3 }], { step: '#e2b48a', bench: '#3c62c4', wall: '#c98f6a' }, 0.85, 0.3);
  const trees: Plant[] = [], bushes: Plant[] = []; for (let x = -26; x <= 26; x += 3.4) trees.push({ x: x + rng(), y: 0, z: -13 - rng() * 4, size: 1.2 + rng() * 0.5 }); for (const s of [-1, 1]) for (let z = -9; z < 9; z += 3.6) trees.push({ x: s * (16 + rng() * 2), y: 0, z, size: 1.1 + rng() * 0.4 }); for (let x = -8; x <= 8; x += 1.8) bushes.push({ x, y: 0, z: -9.6, size: 0.9 + rng() * 0.4 }); const grove = new Grove({ trees, bushes }, rng); group.add(grove.group);
  for (const x of [-2.9, 2.9]) group.add(at(sign(3.6, 0.7, 'BASKET', '#1d2b45', '#ffd21f'), x, 0.45, -4.35)); return { group, crowd, update: (dt) => grove.update(1.6, dt) };
}
