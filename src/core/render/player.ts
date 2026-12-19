import {
  CapsuleGeometry,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshLambertMaterial,
  RingGeometry,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import type { MatchView } from '../../games/tennis/match.ts';

export const TEAM_COLORS = ['#ff7a3d', '#3d8bff'] as const;

const REST_ANGLE = 0.25;
const BACK_ANGLE = -1.4;
const FOLLOW_ANGLE = 2.0;

type PlayerView = MatchView['players'][number];

export class PlayerMesh {
  readonly group = new Group();
  private readonly body = new Group();
  private readonly arm = new Group();
  private readonly ring: Mesh;
  private lastX = 0;
  private lastZ = 0;
  private placed = false;
  private bobT = 0;

  constructor(team: 0 | 1) {
    const color = TEAM_COLORS[team];
    const mat = new MeshLambertMaterial({ color });
    const skin = new MeshLambertMaterial({ color: '#f1c9a5' });
    const grip = new MeshLambertMaterial({ color: '#6b7078' });

    const torso = new Mesh(new CapsuleGeometry(0.28, 0.7, 6, 14), mat);
    torso.position.y = 0.95;
    const head = new Mesh(new SphereGeometry(0.2, 18, 14), skin);
    head.position.y = 1.78;
    for (const m of [torso, head]) m.castShadow = true;
    this.body.add(torso, head);

    // arm pivots at the shoulder; the racket is held out along the arm's end
    this.arm.position.set(0.36, 1.35, 0);
    const arm = new Mesh(new CylinderGeometry(0.06, 0.06, 0.55, 8), mat);
    arm.position.y = -0.27;
    const racket = new Group();
    racket.position.y = -0.55;
    racket.rotation.x = -Math.PI / 2; // racket's +y points forward (-z)
    const handle = new Mesh(new CylinderGeometry(0.035, 0.035, 0.4, 8), grip);
    handle.position.y = 0.2;
    // a big, light frame with a faint string face so the racket reads from the far camera
    const frameMat = new MeshLambertMaterial({ color: '#f4f1e8', emissive: '#555248' });
    const frame = new Mesh(new TorusGeometry(0.24, 0.03, 8, 28), frameMat);
    frame.rotation.y = Math.PI / 2; // vertical face
    frame.scale.y = 1.25;
    frame.position.y = 0.66;
    const strings = new Mesh(
      new CircleGeometry(0.24, 24),
      new MeshLambertMaterial({ color: '#ffffff', emissive: '#777777', transparent: true, opacity: 0.35, side: DoubleSide }),
    );
    strings.rotation.y = Math.PI / 2;
    strings.scale.y = 1.25;
    strings.position.y = 0.66;
    racket.add(handle, frame, strings);
    for (const m of [arm, handle, frame]) m.castShadow = true;
    this.arm.add(arm, racket);
    this.body.add(this.arm);
    this.group.add(this.body);

    // owner ring
    this.ring = new Mesh(
      new RingGeometry(0.55, 0.7, 32),
      new MeshLambertMaterial({ color: '#ffffff', emissive: '#ffffff', transparent: true, opacity: 0.9 }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.02;
    this.ring.visible = false;
    this.group.add(this.ring);

    // team 0 plays from +z facing -z (the mesh's forward); team 1 faces +z
    this.body.rotation.y = team === 0 ? 0 : Math.PI;
  }

  /** Forget motion state (called while the slot is hidden) so a reshown player starts neutral. */
  reset(): void {
    this.placed = false;
    this.bobT = 0;
    this.body.position.y = 0;
    this.arm.rotation.x = REST_ANGLE;
  }

  update(p: PlayerView, dt: number): void {
    this.group.position.set(p.pos.x, 0, p.pos.z);
    const speed = this.placed && dt > 0 ? Math.hypot(p.pos.x - this.lastX, p.pos.z - this.lastZ) / dt : 0;
    this.lastX = p.pos.x;
    this.lastZ = p.pos.z;
    this.placed = true;
    this.bobT += dt * 14;
    this.body.position.y = speed > 0.5 ? Math.abs(Math.sin(this.bobT)) * 0.06 : 0;
    this.ring.visible = p.owner;

    if (p.swinging > 0) {
      const k = p.swinging;
      this.arm.rotation.x = BACK_ANGLE + (FOLLOW_ANGLE - BACK_ANGLE) * (k * k * (3 - 2 * k));
    } else {
      this.arm.rotation.x = REST_ANGLE;
    }
  }
}
