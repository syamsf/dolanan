import { Color, DoubleSide, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, Quaternion, Vector3 } from 'three';
import { createRng } from '../../../core/rng.ts';
import type { Vec3 } from '../../../core/vec.ts';

const MOST = 260;
const COLORS = ['#ff6a1f', '#ffd21f', '#1c6ad6', '#1fa8a0', '#e8449a', '#ffffff'] as const;
/** Paper: it is thrown up fast, soon slows down, m/s of falling at most, and flutters. */
const PAPER = { drag: 2.6, gravity: 4.2, life: 2.6, turn: 9 } as const;
const AWAY = new Matrix4().makeScale(0, 0, 0);
const ONE = new Vector3(1, 1, 1);

/** Paper in the air, for a strike or a spare. One draw call. */
export class Confetti {
  readonly mesh = new InstancedMesh(new PlaneGeometry(0.035, 0.055), new MeshBasicMaterial({ side: DoubleSide, toneMapped: false }), MOST);
  private readonly rng = createRng(21);
  private readonly bits = Array.from({ length: MOST }, () => ({ at: new Vector3(), v: new Vector3(), axis: new Vector3(1, 0, 0), age: 0, left: 0 }));
  private next = 0;
  private readonly matrix = new Matrix4();
  private readonly turn = new Quaternion();

  constructor() {
    this.mesh.frustumCulled = false; // it flies about
    const paint = new Color();
    for (let i = 0; i < MOST; i++) this.mesh.setColorAt(i, paint.set(COLORS[i % COLORS.length]!));
    this.clear();
  }

  clear(): void {
    this.bits.forEach((b, i) => { b.left = 0; this.mesh.setMatrixAt(i, AWAY); });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = false;
  }

  /** `n` pieces from `at`, `to` the way they are shot, m/s. */
  burst(at: Vec3, to: Vec3, n: number): void {
    for (let i = 0; i < n; i++) {
      const b = this.bits[this.next++ % MOST]!;
      const wide = (): number => (this.rng() - 0.5) * 2.4;
      const fast = 0.5 + this.rng() * 0.8;
      b.at.set(at.x, at.y, at.z);
      b.v.set(to.x * fast + wide(), to.y * fast + wide(), to.z * fast + wide());
      b.axis.set(this.rng() - 0.5, this.rng() - 0.5, this.rng() - 0.5).normalize();
      b.age = this.rng() * 3;
      b.left = PAPER.life * (0.6 + this.rng() * 0.6);
    }
  }

  update(dt: number): void {
    const slower = Math.exp(-PAPER.drag * dt);
    let any = false;
    this.bits.forEach((b, i) => {
      if (b.left <= 0) return;
      b.left -= dt;
      b.age += dt;
      b.v.multiplyScalar(slower);
      b.v.y -= PAPER.gravity * dt;
      b.at.addScaledVector(b.v, dt);
      b.at.x += Math.sin(b.age * 5 + i) * 0.25 * dt;
      if (b.at.y < 0.01) { b.at.y = 0.01; b.v.set(0, 0, 0); }
      any = true;
      this.turn.setFromAxisAngle(b.axis, b.age * PAPER.turn);
      this.mesh.setMatrixAt(i, b.left > 0 ? this.matrix.compose(b.at, this.turn, ONE) : AWAY);
    });
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = any;
  }
}
