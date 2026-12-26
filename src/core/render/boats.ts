import { Color, Euler, ExtrudeGeometry, Group, InstancedMesh, Matrix4, Quaternion, Shape, Vector3 } from 'three';
import { reducedMotion } from '../motion.ts';
import type { Rng } from '../rng.ts';
import { matte } from './kit.ts';

/** Water with boats on it: between which z they sail, how far to both sides before they come back from the other one, and how high it is, m. */
export interface Water { near: number; far: number; side: number; y: number }

const BOATS = 6;
const SAILS = ['#fffdf5', '#ff8a5c', '#ffd34d', '#fffdf5', '#7fc4ff', '#ff8fb4'] as const;

/** Little sailing boats, all alike but for the colour of their sails: hulls in one draw call, sails in another. */
export class SailBoats {
  readonly group = new Group();
  private readonly hulls: InstancedMesh;
  private readonly sails: InstancedMesh;
  private readonly all: { x: number; z: number; speed: number; phase: number; size: number }[];
  private time = 0;

  constructor(rng: Rng, private readonly on: Water) {
    const { near, far, side: wide } = on;
    const side = new Shape().moveTo(-1.5, 0.55).quadraticCurveTo(0, 0.38, 1.75, 0.68).quadraticCurveTo(1.2, -0.25, 0.7, -0.3).lineTo(-1.2, -0.3).quadraticCurveTo(-1.45, -0.1, -1.5, 0.55);
    const hull = new ExtrudeGeometry(side, { depth: 0.55, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.22, bevelSegments: 3, curveSegments: 6 }).translate(0, 0, -0.28);
    const big = new Shape().moveTo(0.02, 0.85).lineTo(0.02, 4.2).quadraticCurveTo(-0.75, 2.4, -1.45, 0.95).lineTo(0.02, 0.85);
    big.moveTo(0.16, 0.95).lineTo(0.16, 3.5).quadraticCurveTo(0.8, 2.1, 1.45, 0.95).lineTo(0.16, 0.95);
    this.hulls = new InstancedMesh(hull, matte('#ffffff', 0.5), BOATS);
    this.sails = new InstancedMesh(new ExtrudeGeometry(big, { depth: 0.03, bevelEnabled: false, curveSegments: 6 }), matte('#ffffff', 0.8), BOATS);
    const color = new Color();
    this.all = Array.from({ length: BOATS }, (_, i) => {
      this.hulls.setColorAt(i, color.set(i % 2 ? '#fbf6ea' : '#c8694a'));
      this.sails.setColorAt(i, color.set(SAILS[i % SAILS.length]!));
      return { x: (i / BOATS) * 2 * wide - wide + rng() * 8, z: near + (far - near) * ((i * 0.618) % 1), speed: (i % 2 ? 1 : -1) * (0.5 + rng() * 0.5), phase: rng() * 6.28, size: 0.95 + rng() * 0.4 };
    });
    this.group.add(this.hulls, this.sails);
    this.group.name = 'boats';
    this.hulls.frustumCulled = this.sails.frustumCulled = false;
    this.update(0);
  }

  update(dt: number): void {
    if (reducedMotion()) dt = 0;
    this.time += dt;
    const [at, turn, e, size, pos] = [new Matrix4(), new Quaternion(), new Euler(), new Vector3(), new Vector3()];
    this.all.forEach((b, i) => {
      b.x += b.speed * dt;
      if (Math.abs(b.x) > this.on.side) b.x -= Math.sign(b.x) * 2 * this.on.side;
      const t = this.time * 0.9 + b.phase;
      const small = Math.min(1, (this.on.side - Math.abs(b.x)) / 6); // it comes and goes softly
      at.compose(pos.set(b.x, this.on.y + 0.1 + 0.05 * Math.sin(t), b.z), turn.setFromEuler(e.set(0.05 * Math.sin(t * 0.8), b.speed > 0 ? 0.12 : Math.PI - 0.12, 0.03 * Math.sin(t * 1.3))), size.setScalar(b.size * small));
      this.hulls.setMatrixAt(i, at);
      this.sails.setMatrixAt(i, at);
    });
    this.hulls.instanceMatrix.needsUpdate = this.sails.instanceMatrix.needsUpdate = true;
  }
}
