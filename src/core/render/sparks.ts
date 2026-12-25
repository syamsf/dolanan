import { BufferAttribute, BufferGeometry, Color, Points, PointsMaterial, Vector3 } from 'three';
import { createRng } from '../rng.ts';
import type { Vec3 } from '../vec.ts';

const MOST = 200;
const LIFE = 0.8;
const GONE = -99;

/** Bits that fly off a hit, and drops of water. `size`: of each, m. */
export class Sparks {
  readonly points: Points;
  private readonly rng = createRng(77);
  private readonly bits = Array.from({ length: MOST }, () => ({ v: new Vector3(), left: 0 }));
  private next = 0;

  constructor(size = 0.1) {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(MOST * 3).fill(GONE), 3));
    geo.setAttribute('color', new BufferAttribute(new Float32Array(MOST * 3).fill(1), 3));
    this.points = new Points(geo, new PointsMaterial({ size, vertexColors: true, toneMapped: false }));
    this.points.frustumCulled = false;
  }

  /** `n` of them from `at`, at up to about `speed` m/s, and `up` on top of that. */
  burst(at: Vec3, n: number, speed: number, color: string, up = 0): void {
    const { position, color: paint } = this.points.geometry.attributes as { position: BufferAttribute; color: BufferAttribute };
    const c = new Color(color);
    for (let i = 0; i < n; i++) {
      const k = this.next++ % MOST;
      const b = this.bits[k]!;
      position.setXYZ(k, at.x, at.y, at.z);
      paint.setXYZ(k, c.r, c.g, c.b);
      b.v.set(this.rng() - 0.5, this.rng() - 0.3, this.rng() - 0.5).normalize().multiplyScalar(speed * (0.4 + this.rng() * 0.8));
      b.v.y += up * (0.4 + this.rng() * 0.8);
      b.left = LIFE * (0.6 + this.rng() * 0.6);
    }
    paint.needsUpdate = true;
  }

  /** None is left in the air. */
  clear(): void {
    for (const b of this.bits) b.left = 0;
    const p = this.points.geometry.attributes.position as BufferAttribute;
    p.array.fill(GONE);
    p.needsUpdate = true;
  }

  update(dt: number): void {
    const p = this.points.geometry.attributes.position as BufferAttribute;
    this.bits.forEach((b, i) => {
      if (b.left <= 0) return;
      b.left -= dt;
      b.v.y -= 7 * dt;
      if (b.left <= 0) p.setXYZ(i, 0, GONE, 0);
      else p.setXYZ(i, p.getX(i) + b.v.x * dt, p.getY(i) + b.v.y * dt, p.getZ(i) + b.v.z * dt);
    });
    p.needsUpdate = true;
  }
}
