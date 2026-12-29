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
  TorusGeometry,
  Vector3,
} from 'three';
import { outline } from '../../../core/render/kit.ts';
import type { Vec3 } from '../../../core/vec.ts';

/** Drawn about three times life size so it reads from the far camera. */
const CORK_R = 0.052;
const FEATHER_LEN = 0.17;
const FEATHER_TOP_R = 0.1;
const REST_Y = 0.08;
const MOVING = 0.5; // below this speed (m/s) the heading is kept
const RING_LIFE = 0.5;

/** Local -y is the nose (cork); the open end of the feathers is at +y. */
const NOSE = new Vector3(0, -1, 0);

function buildShuttle(): Group {
  const g = new Group();
  const cork = new Mesh(new SphereGeometry(CORK_R, 14, 10), new MeshLambertMaterial({ color: '#ffe9b8' }));
  const band = new Mesh(new TorusGeometry(CORK_R, 0.012, 6, 18), new MeshLambertMaterial({ color: '#e5342e' }));
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.03;
  const feathers = new Mesh(
    new CylinderGeometry(FEATHER_TOP_R, CORK_R * 0.8, FEATHER_LEN, 16, 1, true),
    new MeshLambertMaterial({ color: '#ffffff', emissive: '#b0b0b0', side: DoubleSide }),
  );
  feathers.position.y = 0.02 + FEATHER_LEN / 2;
  cork.castShadow = feathers.castShadow = true;
  const inner = new Group();
  const edge = outline(new CylinderGeometry(FEATHER_TOP_R * 1.2, CORK_R * 1.25, FEATHER_LEN * 1.25 + CORK_R, 16));
  edge.position.y = FEATHER_LEN / 2;
  inner.add(cork, band, feathers, edge);
  inner.position.y = -FEATHER_LEN / 2; // centre the whole shuttle on the group origin
  g.add(inner);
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

  /** `name`: what its body is found by. */
  constructor(name = 'shuttle') {
    this.shadow.rotation.x = -Math.PI / 2;
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.visible = false;
    this.body.name = name;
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
