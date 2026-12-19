import {
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Quaternion,
  RingGeometry,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Vec3 } from '../../../core/vec.ts';

const CORK_R = 0.025;
const FEATHER_LEN = 0.07;
const FEATHER_TOP_R = 0.033;
/** Drawn larger than life so it reads from the far camera. */
const DRAW_SCALE = 1.8;
const REST_Y = 0.03;
const MOVING = 0.5; // below this speed (m/s) the heading is kept
const RING_LIFE = 0.5;

/** Local -y is the nose (cork); the open end of the feathers is at +y. */
const NOSE = new Vector3(0, -1, 0);

function buildShuttle(): Group {
  const g = new Group();
  const cork = new Mesh(
    new SphereGeometry(CORK_R, 12, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), // lower hemisphere
    new MeshLambertMaterial({ color: '#f3efe2', emissive: '#4a4638' }),
  );
  const feathers = new Mesh(
    new CylinderGeometry(FEATHER_TOP_R, CORK_R * 0.6, FEATHER_LEN, 14, 1, true),
    new MeshLambertMaterial({ color: '#ffffff', emissive: '#555555', side: DoubleSide }),
  );
  feathers.position.y = FEATHER_LEN / 2;
  cork.castShadow = feathers.castShadow = true;
  const inner = new Group();
  inner.add(cork, feathers);
  inner.position.y = -FEATHER_LEN / 2; // centre the whole shuttle on the group origin
  g.add(inner);
  g.scale.setScalar(DRAW_SCALE);
  return g;
}

export class ShuttleMesh {
  readonly group = new Group();
  private readonly body = buildShuttle();
  private readonly shadow = new Mesh(
    new CircleGeometry(0.1, 16),
    new MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.5, depthWrite: false }),
  );
  private readonly ring = new Mesh(
    new RingGeometry(0.15, 0.2, 28),
    new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, side: DoubleSide }),
  );
  private ringAge = RING_LIFE;
  private readonly dir = new Vector3(0, 0, -1);
  private landed = false;

  constructor() {
    this.shadow.rotation.x = -Math.PI / 2;
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.visible = false;
    this.body.visible = this.shadow.visible = false;
    this.group.add(this.body, this.shadow, this.ring);
  }

  /**
   * `pos`/`vel` null hides it. In flight it points nose first along `vel`; once landed
   * it lies flat where it fell until the next serve moves it.
   */
  update(s: { pos: Vec3; vel: Vec3 } | null, resting: boolean, dt: number): void {
    this.body.visible = this.shadow.visible = s !== null;
    if (s) {
      const { pos, vel } = s;
      const lying = resting || pos.y <= REST_Y;
      if (lying && !this.landed) {
        this.dir.y = 0; // flatten, keeping the last heading
        if (this.dir.lengthSq() < 1e-6) this.dir.set(0, 0, -1);
        this.dir.normalize();
      } else if (!lying && Math.hypot(vel.x, vel.y, vel.z) > MOVING) {
        this.dir.set(vel.x, vel.y, vel.z).normalize();
      }
      this.landed = lying;
      this.body.quaternion.copy(new Quaternion().setFromUnitVectors(NOSE, this.dir));
      this.body.position.set(pos.x, Math.max(pos.y, REST_Y), pos.z);
      const h = Math.min(Math.max(pos.y, 0) / 8, 1);
      this.shadow.position.set(pos.x, 0.012, pos.z);
      this.shadow.scale.setScalar(1 + h);
      (this.shadow.material as MeshBasicMaterial).opacity = 0.5 - 0.35 * h;
    }
    if (this.ringAge < RING_LIFE) {
      this.ringAge += dt;
      const k = Math.min(this.ringAge / RING_LIFE, 1);
      this.ring.visible = k < 1;
      this.ring.scale.setScalar(1 + k * 1.6);
      (this.ring.material as MeshBasicMaterial).opacity = 0.9 * (1 - k);
    }
  }

  showFloorMark(pos: Vec3): void {
    this.ring.position.set(pos.x, 0.02, pos.z);
    this.ring.scale.setScalar(1);
    (this.ring.material as MeshBasicMaterial).opacity = 0.9;
    this.ringAge = 0;
    this.ring.visible = true;
  }
}
