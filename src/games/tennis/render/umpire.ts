import { CylinderGeometry, Group, Mesh, SphereGeometry, Vector3, type Material } from 'three';
import { Crowd } from '../../../core/render/crowd.ts';
import { boxMesh, matte } from '../../../core/render/kit.ts';
import { createRng } from '../../../core/rng.ts';
import { COURT } from '../court.ts';

/** How high the seat is, m. */
const SEAT = 1.75;

/** The umpire beside the net, in a high chair with steps, arms, a desk and a sunshade. Looks around, and never takes sides. */
export class Umpire {
  readonly group = new Group();
  private readonly person = new Crowd([{ x: 0, y: SEAT + 0.06, z: 0, turn: Math.PI / 2 }], createRng(3), { dull: 0 });

  constructor() {
    this.group.name = 'umpire';
    this.group.position.x = -COURT.doublesHalfWidth - 1.7;
    const [white, navy, wood] = [matte('#f4f6f8', 0.5), matte('#1b4a80', 0.6), matte('#c98f52', 0.6)];
    const bar = (from: [number, number, number], to: [number, number, number], r: number, m: Material): void => {
      const [a, b] = [new Vector3(...from), new Vector3(...to)];
      const o = new Mesh(new CylinderGeometry(r, r, a.distanceTo(b), 8), m);
      o.position.copy(a).lerp(b, 0.5);
      o.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), b.sub(a).normalize());
      o.castShadow = true;
      this.group.add(o);
    };
    // Four legs that stand wider at the ground; the front ones, towards the court, carry the steps.
    for (const z of [-1, 1]) {
      bar([0.62, 0, z * 0.46], [0.24, SEAT, z * 0.32], 0.035, white);
      bar([-0.55, 0, z * 0.46], [-0.26, SEAT + 0.85, z * 0.32], 0.035, white);
      bar([-0.2, SEAT + 0.28, z * 0.36], [0.3, SEAT + 0.28, z * 0.36], 0.03, wood);
      bar([0.27, SEAT, z * 0.36], [0.27, SEAT + 0.28, z * 0.36], 0.025, white);
    }
    for (const y of [0.35, 0.75, 1.15]) {
      const x = 0.62 - (0.38 * y) / SEAT;
      this.group.add(boxMesh(0.16, 0.04, 0.84 - y * 0.1, wood, x, y, 0, true));
    }
    this.group.add(boxMesh(0.66, 0.07, 0.72, wood, 0, SEAT, 0, true), boxMesh(0.06, 0.5, 0.66, navy, -0.27, SEAT + 0.5, 0, true), boxMesh(0.3, 0.03, 0.26, wood, 0.32, SEAT + 0.31, 0.36));
    bar([-0.36, SEAT + 0.3, 0], [-0.36, SEAT + 1.75, 0], 0.022, white);
    const shade = new Mesh(new SphereGeometry(1.15, 20, 6, 0, 2 * Math.PI, 0, Math.PI * 0.27), navy.clone());
    shade.scale.y = 0.75;
    shade.position.set(-0.2, SEAT + 0.95, 0);
    shade.castShadow = true;
    this.group.add(shade, this.person.mesh);
  }

  update(dt: number): void { this.person.update(dt); }
}
