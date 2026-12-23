import { CircleGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, RingGeometry, SphereGeometry } from 'three';
import { outline } from '../../../core/render/kit.ts';
import type { Vec3 } from '../../../core/vec.ts';

const RADIUS = 0.1; // about 3x the real radius, for readability
const RING_LIFE = 0.6;
const POWER_LIFE = 0.6;
const TRAIL_LEN = 8;
const SHADOW_HEIGHT = 8; // a lob apexes near 7 m, so the shadow keeps fading up there

export class BallMesh {
  readonly group = new Group();
  private readonly ball = new Mesh(
    new SphereGeometry(RADIUS, 16, 12),
    new MeshLambertMaterial({ color: '#dcff2e', emissive: '#7d9900' }),
  );
  private readonly shadow = new Mesh(
    new CircleGeometry(0.12, 20),
    new MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.6, depthWrite: false }),
  );
  private readonly ring = new Mesh(
    new RingGeometry(0.2, 0.26, 32),
    new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, side: DoubleSide }),
  );
  private ringAge = RING_LIFE;
  private readonly flash = new Mesh(
    new SphereGeometry(RADIUS * 2.2, 16, 12),
    new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }),
  );
  private readonly trail = Array.from({ length: TRAIL_LEN }, () => {
    const m = new Mesh(
      new SphereGeometry(RADIUS, 8, 6),
      new MeshBasicMaterial({ color: '#fff4a0', transparent: true, opacity: 0, depthWrite: false }),
    );
    m.visible = false;
    return m;
  });
  private powerAge = POWER_LIFE;
  private recent: Vec3[] = [];

  constructor() {
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.015;
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.02;
    this.ring.visible = false;
    this.flash.visible = false;
    this.ball.castShadow = true;
    this.ball.add(outline(new SphereGeometry(RADIUS * 1.2, 16, 12)));
    this.group.add(this.ball, this.shadow, this.ring, this.flash, ...this.trail);
  }

  update(pos: Vec3 | null, dt: number): void {
    this.ball.visible = this.shadow.visible = pos !== null;
    if (pos) {
      this.ball.position.set(pos.x, Math.max(pos.y, RADIUS), pos.z);
      const h = Math.min(Math.max(pos.y, 0) / SHADOW_HEIGHT, 1);
      this.shadow.position.set(pos.x, 0.015, pos.z);
      this.shadow.scale.setScalar(1 + h * 1.2);
      (this.shadow.material as MeshBasicMaterial).opacity = 0.6 - 0.45 * h;
    }
    this.updatePower(pos, dt);
    if (this.ringAge < RING_LIFE) {
      this.ringAge += dt;
      const k = Math.min(this.ringAge / RING_LIFE, 1);
      this.ring.visible = k < 1;
      this.ring.scale.setScalar(1 + k * 1.8);
      (this.ring.material as MeshBasicMaterial).opacity = 0.9 * (1 - k);
    }
  }

  showBounce(pos: Vec3): void {
    this.ring.position.set(pos.x, 0.02, pos.z);
    this.ring.scale.setScalar(1);
    (this.ring.material as MeshBasicMaterial).opacity = 0.9;
    this.ringAge = 0;
    this.ring.visible = true;
  }

  /** A short trail and flash on the ball (about 0.6 s) for a power serve. */
  powerServe(): void {
    this.powerAge = 0;
    this.recent = [];
  }

  private updatePower(pos: Vec3 | null, dt: number): void {
    const active = this.powerAge < POWER_LIFE && pos !== null;
    if (this.powerAge < POWER_LIFE) this.powerAge += dt;
    this.flash.visible = active;
    if (!active) {
      for (const m of this.trail) m.visible = false;
      return;
    }
    const k = this.powerAge / POWER_LIFE;
    this.flash.position.set(pos.x, Math.max(pos.y, RADIUS), pos.z);
    this.flash.scale.setScalar(1 + k * 1.5);
    (this.flash.material as MeshBasicMaterial).opacity = 0.8 * (1 - k);
    this.recent.unshift({ ...pos });
    if (this.recent.length > TRAIL_LEN) this.recent.length = TRAIL_LEN;
    this.trail.forEach((m, i) => {
      const p = this.recent[i];
      m.visible = p !== undefined;
      if (!p) return;
      m.position.set(p.x, Math.max(p.y, RADIUS), p.z);
      m.scale.setScalar(1 - i / (TRAIL_LEN + 1));
      (m.material as MeshBasicMaterial).opacity = 0.6 * (1 - k) * (1 - i / TRAIL_LEN);
    });
  }
}
