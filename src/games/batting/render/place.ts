import { CircleGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, RingGeometry, SphereGeometry, type Material } from 'three';
import { mesh, stands } from '../../../core/render/around.ts';
import { boxMesh, canvasTexture, FONT, matte } from '../../../core/render/kit.ts';
import { ground, lawn, trees } from '../../../core/render/sportsGround.ts';
import { createRng } from '../../../core/rng.ts';
import type { Place } from '../../../core/stage/scene.ts';
import { HALF } from '../ball.ts';
import { B, BASES } from '../rules.ts';

/** Of a ring round home plate, as far as the lines: from `a` to `b` m. */
function fan(a: number, b: number, m: Material, y: number): Mesh {
  const o = new Mesh(new RingGeometry(a, b, 64, 1, Math.PI / 2 - HALF, HALF * 2).rotateX(-Math.PI / 2), m);
  o.position.y = y;
  o.receiveShadow = true;
  return o;
}
const disc = (r: number, m: Material, x: number, y: number, z: number): Mesh => { const o = new Mesh(new CircleGeometry(r, 36).rotateX(-Math.PI / 2), m); o.position.set(x, y, z); o.receiveShadow = true; return o; };

/** A ballpark with its bases, and the rings that count in the contest: one of the two is to be seen. */
export function ballpark(): { place: Place; bases: Group; rings: Group } {
  const rng = createRng(23);
  const group = ground(lawn('#5fae49', '#68b951', 16, 7), [220, 200], -40, { x: 14, z: 16 });
  const dirt = matte('#c99560', 1);
  const white = matte('#ffffff', 1);
  const wood = matte('#fbfaf6', 0.6);
  group.add(fan(0, B.mound + 6, dirt, 0.002), fan(0, B.mound + 0.6, lawn('#63b04c', '#6cbb54', 2, 9), 0.004), ...BASES.slice(1, 4).map((b) => disc(2.1, dirt, b.x, 0.005, b.z)), disc(2.6, dirt, 0, 0.006, 0), disc(1.7, dirt, 0, 0.006, -B.mound));
  for (const s of [-1, 1]) {
    const l = boxMesh(0.14, 0.012, B.fence, white, (s * Math.sin(HALF) * B.fence) / 2, 0.01, (-Math.cos(HALF) * B.fence) / 2);
    l.rotation.y = -s * HALF;
    group.add(l);
  }
  const round = (high: number, y: number, color: string): Mesh => { const o = new Mesh(new CylinderGeometry(B.fence, B.fence, high, 48, 1, true, Math.PI - HALF - 0.12, HALF * 2 + 0.24), new MeshStandardMaterial({ color, roughness: 0.75, side: DoubleSide })); o.position.y = y; return o; };
  group.add(round(2.6, 1.3, '#1d4b6e'), round(0.16, 2.68, '#ffd21f'));
  const plate = mesh(new CylinderGeometry(0.3, 0.3, 0.02, 5), wood, 0, 0.012, 0, false);
  plate.rotation.y = Math.PI;
  group.add(plate, boxMesh(0.6, 0.03, 0.15, wood, 0, 0.02, -B.mound));
  const crowd = stands(group, [
    { x: -9, y: 0, z: 5.5, turn: Math.PI * 0.8, long: 12, rows: 4 }, { x: 9, y: 0, z: 5.5, turn: -Math.PI * 0.8, long: 12, rows: 4 }, { x: -24, y: 0, z: -B.fence * 0.72 - 6, turn: 0.5, long: 18, rows: 5 },
    { x: 24, y: 0, z: -B.fence * 0.72 - 6, turn: -0.5, long: 18, rows: 5 }, { x: 0, y: 0, z: -B.fence - 5, turn: 0, long: 24, rows: 5 },
  ], { step: '#e6e0d2', bench: '#2a5fc0', wall: '#f7efe0' }, 0.85, 0.3);
  const grove = trees(-B.fence - 16, 60, rng);
  group.add(grove.group);

  const bases = new Group().add(...BASES.slice(1, 4).map((b) => { const o = boxMesh(0.5, 0.08, 0.5, wood, b.x, 0.04, b.z, true); o.rotation.y = HALF; return o; }));
  const rings = new Group();
  B.rings.forEach((r, i) => {
    const color = ['#ffffff', '#ffd21f', '#ff8a2b'][i]!;
    rings.add(fan(r - 0.18, r + 0.18, new MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false }), 0.012));
    const map = canvasTexture(128, 128, (g) => {
      g.fillStyle = color;
      g.beginPath();
      g.arc(64, 64, 60, 0, 7);
      g.fill();
      g.fillStyle = '#1d2b45';
      g.font = `900 86px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(i + 1), 64, 70);
    });
    const far = (r + (B.rings[i + 1] ?? B.fence)) / 2;
    for (const a of [-0.45, 0, 0.45]) rings.add(disc(1.5, new MeshBasicMaterial({ ...(map ? { map } : { color }), transparent: true, depthWrite: false }), Math.sin(a) * far, 0.02, -Math.cos(a) * far));
  });
  group.add(bases, rings);
  return { place: { group, crowd, update(dt) { grove.update(1.4, dt); } }, bases, rings };
}

/** How long a bat is, and from the lower hand to where it meets the ball best, m. */
export const SWEET = 0.68;
const LONG = 0.84;
/** A bat: its origin is the lower hand, and it goes up from there. */
export function stick(): Group {
  const wood = matte('#d9a35c', 0.5);
  const part = (a: number, b: number, r0: number, r1: number): Mesh => mesh(new CylinderGeometry(r1, r0, b - a, 12).translate(0, (a + b) / 2, 0), wood);
  return new Group().add(part(-0.065, -0.035, 0.032, 0.03), part(-0.035, 0.26, 0.018, 0.02), part(0.26, 0.5, 0.02, 0.045), part(0.5, LONG - 0.03, 0.045, 0.047), mesh(new SphereGeometry(0.047, 12, 8).scale(1, 0.6, 1), wood, 0, LONG - 0.03, 0),
    mesh(new CylinderGeometry(0.0215, 0.0205, 0.24, 12).translate(0, 0.09, 0), matte('#1d2b45', 0.8)), mesh(new CylinderGeometry(0.0462, 0.0458, 0.05, 12).translate(0, 0.56, 0), matte('#c8420e', 0.5)));
}
/** A glove on the left hand: a deep leather pocket, four fingers and a thumb. Its origin is the palm; the fingers go to -y, and it opens towards +x. */
export function glove(): Group {
  const leather = matte('#a8622d', 0.65);
  const dark = matte('#7c431b', 0.75);
  const pad = ([x, y, z]: readonly number[], [a, b, c]: readonly number[], m = leather): Mesh => mesh(new SphereGeometry(1, 14, 10).scale(a!, b!, c!), m, x, y, z);
  return new Group().add(
    pad([-0.018, -0.02, 0], [0.05, 0.105, 0.1]), pad([0.012, -0.035, -0.005], [0.04, 0.07, 0.066], dark), pad([-0.01, 0.075, 0], [0.05, 0.045, 0.07]),
    ...[-0.06, -0.02, 0.02, 0.06].map((z, i) => pad([-0.004, -0.135 + Math.abs(i - 1.3) * 0.012, z], [0.032, 0.07, 0.027])), pad([0.01, -0.05, -0.115], [0.034, 0.075, 0.032]),
  );
}
