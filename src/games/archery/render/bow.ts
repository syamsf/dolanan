import {
  BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, CylinderGeometry, Group, Line, LineBasicMaterial, Mesh, Object3D, SphereGeometry, TubeGeometry, Vector3,
  type MeshStandardMaterial,
} from 'three';
import { matte } from '../../../core/render/kit.ts';

/** From the point to the notch, m. */
const LONG = 0.78;
/** The string at rest is this far behind the hand on the bow, and goes that much further back in a full pull, m. */
export const STRING = { rest: 0.2, pull: 0.47 } as const;
/** From the hand to either end of the bow, m. */
const LIMB = 0.62;
/** The arrow lies against the left side of the grip, m. */
const BESIDE = -0.03;

/** Three feathers around the shaft, as one shape. Turned so that none is seen edge-on, from the bow or in front of the target. */
function feathers(): BufferGeometry {
  const at: number[] = [];
  for (let i = 0; i < 3; i++) {
    const a = (i * 2 * Math.PI) / 3;
    const out = (r: number, z: number): [number, number, number] => [Math.cos(a) * r, Math.sin(a) * r, z];
    const [p, q, r, s] = [out(0.006, LONG - 0.2), out(0.055, LONG - 0.13), out(0.055, LONG - 0.03), out(0.006, LONG - 0.03)];
    at.push(...p, ...q, ...r, ...p, ...r, ...s, ...r, ...q, ...p, ...s, ...r, ...p); // both sides
  }
  const g = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  g.computeVertexNormals();
  return g;
}

/** An arrow with its point at the origin, on its way to -z. */
export class ArrowMesh {
  readonly group = new Group();
  private readonly paint: MeshStandardMaterial = matte('#ffffff', 0.7);

  constructor() {
    const shaft = new Mesh(new CylinderGeometry(0.0085, 0.0085, LONG, 8).rotateX(Math.PI / 2).translate(0, 0, LONG / 2), matte('#3a2a20', 0.6));
    this.group.add(shaft, new Mesh(feathers(), this.paint));
  }

  show(color: string): void {
    this.group.visible = true;
    this.paint.color.set(color);
  }

  /** Its point at `at`, on its way along `way`. */
  fly(at: { x: number; y: number; z: number }, way: { x: number; y: number; z: number }): void {
    this.group.position.set(at.x, at.y, at.z);
    this.group.quaternion.setFromUnitVectors(AHEAD, new Vector3(way.x, way.y, way.z).normalize());
  }
}
const AHEAD = new Vector3(0, 0, -1);

/** A bow with the hand on it at the origin, shooting to -z. */
export class Bow {
  readonly group = new Group();
  /** Where the string is held. */
  readonly nock = new Object3D();
  private readonly string: Line;
  private readonly arrow = new ArrowMesh();

  constructor(private readonly color: string) {
    const wood = new CatmullRomCurve3(([[LIMB, STRING.rest], [0.42, 0.04], [0.14, -0.015], [0, 0.01], [-0.14, -0.015], [-0.42, 0.04], [-LIMB, STRING.rest]] as const).map(([y, z]) => new Vector3(0, y, z)));
    const frame = new Mesh(new TubeGeometry(wood, 44, 0.015, 8), matte(color, 0.45));
    const grip = new Mesh(new BoxGeometry(0.036, 0.15, 0.045), matte('#2b2f3a', 0.7));
    frame.castShadow = true;
    this.string = new Line(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(9), 3)), new LineBasicMaterial({ color: '#ffffff' }));
    this.string.frustumCulled = false; // it moves
    this.nock.name = 'nock';
    for (const s of [-1, 1]) {
      const tip = new Mesh(new SphereGeometry(0.02, 12, 9), grip.material);
      tip.position.set(0, s * LIMB, STRING.rest);
      this.group.add(tip);
    }
    this.group.add(frame, grip, this.string, this.nock, this.arrow.group);
    this.draw(null);
  }

  /** Null: no arrow on the string. */
  draw(pull: number | null): void {
    const back = STRING.rest + (pull ?? 0) * STRING.pull;
    const at = this.string.geometry.attributes.position!;
    at.setXYZ(0, 0, LIMB, STRING.rest);
    at.setXYZ(1, 0, 0, back);
    at.setXYZ(2, 0, -LIMB, STRING.rest);
    at.needsUpdate = true;
    this.nock.position.z = back;
    this.arrow.show(this.color);
    this.arrow.group.visible = pull !== null;
    // From the middle of the string past the side of the grip.
    this.arrow.fly({ x: (BESIDE * LONG) / back, y: 0, z: back - LONG }, { x: BESIDE, y: 0, z: -back });
  }
}
