import { CircleGeometry, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial } from 'three';
import { many } from '../../../core/render/around.ts';
import { chalk, kampung } from '../../../core/render/kampung.ts';
import { createRng } from '../../../core/rng.ts';
import type { Place } from '../../../core/stage/scene.ts';
import { K, TAIL } from '../rules.ts';

/** The field of the kampung: trodden earth, the line one throws from, the stroke the row lies on, and what lies about in a yard. */
export function yard(): { place: Place; row: Group } {
  const p = kampung([{ x: 0, z: -6.4, turn: 0, long: 11, rows: 2 }]);
  const rng = createRng(20261231);
  const mid = (K.head + TAIL) / 2;
  /** What belongs to the row, and turns with it: its head is the origin. */
  const row = new Group();
  const flat = (to: Group, wide: number, deep: number, color: string, y: number, z: number, opacity: number): void => {
    const o = new Mesh(new CircleGeometry(1, 56).scale(wide, deep, 1).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color, roughness: 1, transparent: true, opacity, depthWrite: false }));
    o.position.set(0, y, z);
    o.receiveShadow = true;
    to.add(o);
  };
  flat(p.group, 3.1, 5.2, '#c79a62', 0.003, mid + 1.6, 0.5);
  flat(row, 0.62, 2.1, '#b98650', 0.005, mid - K.head, 0.8);
  p.group.add(chalk([[0, K.line, 4.2, 0.05]]), row);
  row.add(chalk([[0, mid - K.head, 0.022, K.head - TAIL + 0.3], [-0.14, 0.16, 0.022, 0.2], [0.14, 0.16, 0.022, 0.2], [0, 0.26, 0.3, 0.022]]));
  const about = (n: number, size: number): { x: number; y: number; z: number; turn: number; size: number }[] => Array.from({ length: n }, () => ({
    x: (rng() < 0.5 ? -1 : 1) * (0.7 + rng() * 3.4), y: 0.008, z: -4.5 + rng() * 9.5, turn: rng() * 6, size: size * (0.6 + rng() * 0.8),
  }));
  p.group.add(
    many(new IcosahedronGeometry(1, 0).scale(1, 0.55, 0.8), new MeshStandardMaterial({ color: '#a98a68', roughness: 1, flatShading: true }), about(40, 0.028)),
    many(new CircleGeometry(1, 7).scale(0.45, 1, 1).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: '#8c9a3c', roughness: 1 }), about(26, 0.04)),
  );
  return { place: p, row };
}
/** A stone that lies in the way: a marble comes off it. */
export function stone(i: number): Mesh {
  const g = new IcosahedronGeometry(1, 1);
  const at = g.getAttribute('position');
  for (let k = 0; k < at.count; k++) { // the same point gets the same dent, wherever it comes up
    const [x, y, z] = [at.getX(k), at.getY(k), at.getZ(k)];
    const d = 1 + 0.1 * Math.sin(x * 5.1 + i * 2.3) + 0.08 * Math.cos(z * 4.3 + y * 3.1 + i);
    at.setXYZ(k, x * d, y * d * 0.8, z * d);
  }
  g.computeVertexNormals();
  const o = new Mesh(g, new MeshStandardMaterial({ color: ['#8f8a82', '#a39a8c', '#7d7a75', '#96908a'][i % 4]!, roughness: 0.95, flatShading: true }));
  o.castShadow = o.receiveShadow = true;
  return o;
}
