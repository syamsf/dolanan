import { BufferAttribute, BufferGeometry, CanvasTexture, Color, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Points, PointsMaterial, Vector3 } from 'three';
import { canvasTexture } from '../../../core/render/kit.ts';
import { createRng } from '../../../core/rng.ts';
import type { Vec3 } from '../../../core/vec.ts';

const PUFF = { n: 14, life: 0.7, size: 0.55, color: '#dff0d2', alpha: 0.55 } as const;
/** The mark a ball leaves: how long and wide, m, and how long it stays and fades, s. */
const MARK = { long: 0.5, wide: 0.2, stays: 4, fades: 1.5, alpha: 0.6 } as const;

const soft = (): CanvasTexture | null => canvasTexture(64, 64, (g) => {
  const light = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  light.addColorStop(0, 'rgba(255,255,255,1)');
  light.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = light;
  g.fillRect(0, 0, 64, 64);
});

/** Where a hard hit comes down: a puff of dust that goes on the way the ball does, and a mark that stays a while. */
export class Dust {
  readonly group = new Group();
  private readonly puff: Points<BufferGeometry, PointsMaterial>;
  private readonly mark: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly bits = Array.from({ length: PUFF.n }, () => ({ at: new Vector3(), vel: new Vector3() }));
  private readonly rng = createRng(23);
  private age = Infinity;

  constructor() {
    const map = soft();
    this.puff = new Points(
      new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(PUFF.n * 3), 3)),
      new PointsMaterial({ color: PUFF.color, map, size: PUFF.size, transparent: true, depthWrite: false }),
    );
    this.puff.name = 'dust';
    this.puff.frustumCulled = false; // it is somewhere else each time
    this.mark = new Mesh(new PlaneGeometry(MARK.wide, MARK.long), new MeshBasicMaterial({ color: new Color('#f3f7e4'), map, transparent: true, depthWrite: false }));
    this.mark.name = 'mark';
    this.mark.rotation.set(-Math.PI / 2, 0, 0, 'YXZ');
    this.group.add(this.mark, this.puff);
    this.clear();
  }

  clear(): void {
    this.age = Infinity;
    this.puff.visible = this.mark.visible = false;
  }

  /** The ball came down at `pos`, flying like `vel`. */
  at(pos: Vec3, vel: Vec3): void {
    this.age = 0;
    this.mark.position.set(pos.x, 0.014, pos.z);
    this.mark.rotation.y = Math.atan2(vel.x, vel.z);
    const flat = Math.hypot(vel.x, vel.z) || 1;
    for (const b of this.bits) {
      b.at.set(pos.x, 0.05, pos.z);
      const [ahead, aside] = [0.4 + this.rng() * 1.8, (this.rng() - 0.5) * 2.4];
      b.vel.set((vel.x * ahead + vel.z * aside) / flat, 0.4 + this.rng() * 1.3, (vel.z * ahead - vel.x * aside) / flat);
    }
  }

  update(dt: number): void {
    this.puff.visible = this.age < PUFF.life;
    this.mark.visible = this.age < MARK.stays + MARK.fades;
    if (!this.mark.visible) return;
    this.mark.material.opacity = MARK.alpha * Math.min(1, (MARK.stays + MARK.fades - this.age) / MARK.fades);
    if (this.puff.visible) {
      const k = this.age / PUFF.life;
      const slow = Math.exp(-4 * dt);
      const at = this.puff.geometry.attributes.position as BufferAttribute;
      this.bits.forEach((b, i) => {
        at.setXYZ(i, b.at.x, b.at.y, b.at.z);
        b.at.addScaledVector(b.vel, dt);
        b.vel.multiplyScalar(slow);
      });
      at.needsUpdate = true;
      this.puff.material.opacity = PUFF.alpha * (1 - k) ** 1.3;
      this.puff.material.size = PUFF.size * (0.5 + 0.8 * k);
    }
    this.age += dt;
  }
}
