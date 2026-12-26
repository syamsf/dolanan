import { DoubleSide, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Shape, ShapeGeometry, Vector3 } from 'three';
import { createRng } from '../../../core/rng.ts';
import type { Vec3 } from '../../../core/vec.ts';

/** How many a smash knocks off, how fast they go at first and how fast they sink, m/s, how far they swing to and fro, m/s, and how long they lie there, s. */
const LOOSE = { n: 3, away: 2.2, sink: 0.75, sway: 0.7, lie: 0.7 } as const;
/** Two smashes one after the other. */
const POOL = LOOSE.n * 2;
const FLOOR = 0.02;

function feather(): ShapeGeometry {
  const s = new Shape();
  s.moveTo(0, -0.055);
  s.quadraticCurveTo(0.03, -0.01, 0.017, 0.045);
  s.quadraticCurveTo(0, 0.062, -0.014, 0.045);
  s.quadraticCurveTo(-0.026, -0.01, 0, -0.055);
  return new ShapeGeometry(s, 6);
}

interface Bit { at: Vector3; vel: Vector3; turn: Vector3; spin: number; age: number; /** since it came down, s; null while it falls */ down: number | null; there: boolean }

/** Feathers that a smash knocks off the shuttle. They float down and are gone a moment later. */
export class Feathers {
  readonly mesh = new InstancedMesh(feather(), new MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, side: DoubleSide }), POOL);
  private readonly bits: Bit[] = Array.from({ length: POOL }, () => ({ at: new Vector3(), vel: new Vector3(), turn: new Vector3(1, 0, 0), spin: 0, age: 0, down: null, there: false }));
  private readonly rng = createRng(31);
  private next = 0;
  private readonly matrix = new Matrix4();
  private readonly q = new Quaternion();
  private readonly size = new Vector3();

  constructor() {
    this.mesh.name = 'feathers';
    this.mesh.frustumCulled = false; // they are somewhere else each time
    this.mesh.visible = false;
  }

  clear(): void {
    for (const b of this.bits) b.there = false;
    this.mesh.visible = false;
  }

  /** A smash at `pos`. */
  at(pos: Vec3): void {
    for (let i = 0; i < LOOSE.n; i++) {
      const b = this.bits[this.next++ % POOL]!;
      b.at.set(pos.x, pos.y, pos.z);
      b.vel.set(this.rng() - 0.5, 0.35 + this.rng() * 0.4, this.rng() - 0.5).normalize().multiplyScalar(LOOSE.away * (0.7 + this.rng() * 0.5));
      b.turn.set(this.rng() - 0.5, this.rng() - 0.5, this.rng() - 0.5).normalize();
      b.spin = 3 + this.rng() * 4;
      b.age = this.rng() * 2;
      b.down = null;
      b.there = true;
    }
  }

  update(dt: number): void {
    this.mesh.visible = this.bits.some((b) => b.there);
    if (!this.mesh.visible) return;
    const slow = 1 - Math.exp(-3.2 * dt);
    this.bits.forEach((b, i) => {
      if (b.there && b.down === null) {
        b.age += dt;
        const sway = LOOSE.sway * Math.sin(b.age * 4.2);
        b.vel.x += (sway * b.turn.z - b.vel.x) * slow;
        b.vel.y += (-LOOSE.sink - b.vel.y) * slow;
        b.vel.z += (sway * b.turn.x - b.vel.z) * slow;
        b.at.addScaledVector(b.vel, dt);
        if (b.at.y <= FLOOR) {
          b.at.y = FLOOR;
          b.down = 0;
        }
      } else if (b.there) {
        b.down! += dt;
        b.there = b.down! < LOOSE.lie;
      }
      const left = !b.there ? 0 : b.down === null ? 1 : Math.min(1, (LOOSE.lie - b.down) / 0.25);
      this.mesh.setMatrixAt(i, this.matrix.compose(b.at, this.q.setFromAxisAngle(b.turn, b.age * b.spin), this.size.setScalar(left)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
