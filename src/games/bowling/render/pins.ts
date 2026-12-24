import {
  BufferAttribute, CatmullRomCurve3, Color, DoubleSide, InstancedMesh, LatheGeometry, Matrix4, MeshStandardMaterial, Quaternion, Vector2, Vector3,
} from 'three';
import { LANE, PIN, SPOTS, type Body } from '../lane.ts';

/** The two red rings around the neck: from and to, m from the floor. */
const RINGS = [[0.243, 0.254], [0.263, 0.274]] as const;
const ONE = new Vector3(1, 1, 1);
const AWAY = new Matrix4().makeScale(0, 0, 0);

function pinGeometry(rows: number, sides: number): LatheGeometry {
  const curve = new CatmullRomCurve3(PIN.map(([y, r]) => new Vector3(r, y, 0)));
  const outline = [new Vector2(0, 0), ...curve.getPoints(rows).map((p) => new Vector2(Math.max(0, p.x), p.y))];
  const geo = new LatheGeometry(outline, sides);
  const at = geo.attributes.position!;
  const colors = new Float32Array(at.count * 3);
  const [white, red] = [new Color('#fdfcf8'), new Color('#e2341d')];
  for (let i = 0; i < at.count; i++) {
    const y = at.getY(i);
    (RINGS.some(([a, b]) => y > a && y < b) ? red : white).toArray(colors, i * 3);
  }
  geo.setAttribute('color', new BufferAttribute(colors, 3));
  return geo;
}

/** Pins standing at `spots`, in one draw call. `far`: simpler ones, for the other lanes. */
export function pinMesh(spots: readonly { x: number; z: number }[], far = false): InstancedMesh {
  const mesh = new InstancedMesh(
    far ? pinGeometry(28, 10) : pinGeometry(48, 24),
    new MeshStandardMaterial({ vertexColors: true, roughness: 0.2, side: DoubleSide, emissive: '#ffffff', emissiveIntensity: 0.1 }),
    spots.length,
  );
  spots.forEach(({ x, z }, i) => mesh.setMatrixAt(i, new Matrix4().makeTranslation(x, 0, z)));
  return mesh;
}

/** The ten pins that are played at, and their reflection. */
export class Pins {
  readonly mesh = pinMesh(SPOTS);
  readonly twin = pinMesh(SPOTS);
  private readonly matrix = new Matrix4();
  private readonly at = new Vector3();
  private readonly turn = new Quaternion();

  constructor() {
    this.mesh.castShadow = true;
    // They fly about, away from where they are when the picture is first worked out.
    this.mesh.frustumCulled = this.twin.frustumCulled = false;
  }

  /** `lift`: how high the machine holds the standing pins, m. `bar`: how far back it has swept the others, z in m, or null. */
  update(pins: readonly (Body | null)[], standing: readonly boolean[], lift: number, bar: number | null): void {
    pins.forEach((pin, i) => {
      if (!pin) {
        this.mesh.setMatrixAt(i, AWAY);
        this.twin.setMatrixAt(i, AWAY);
        return;
      }
      this.at.set(pin.pos.x, pin.pos.y, pin.pos.z);
      if (standing[i]) this.at.y += lift;
      else if (bar !== null && bar < this.at.z) {
        this.at.z = bar;
        if (bar < LANE.end) this.at.y -= (LANE.end - bar) * 1.5; // over the edge
      }
      this.turn.set(...pin.turn);
      this.matrix.compose(this.at, this.turn, ONE);
      this.mesh.setMatrixAt(i, this.matrix);
      this.twin.setMatrixAt(i, this.at.y > -0.03 ? this.matrix : AWAY);
    });
    this.mesh.instanceMatrix.needsUpdate = this.twin.instanceMatrix.needsUpdate = true;
  }
}
