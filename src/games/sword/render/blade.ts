import { AdditiveBlending, BufferAttribute, BufferGeometry, CapsuleGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, Vector3, type MeshBasicMaterialParameters, type Object3D } from 'three';
import { matte } from '../../../core/render/kit.ts';

/** From the hand to the tip, m. */
export const LONG = 0.92;
/** How many places of the sword the trail goes through. */
const TRAIL = 14;

/** A foam sword along +y in the player's colour with a white tip; its grip is at the origin. */
export function foamSword(color: string): Group {
  const g = new Group();
  const part = (m: Mesh, y: number): void => { m.position.y = y; m.castShadow = true; g.add(m); };
  part(new Mesh(new CylinderGeometry(0.02, 0.022, 0.3, 12), matte('#2b3350')), -0.05);
  part(new Mesh(new CylinderGeometry(0.075, 0.075, 0.025, 20), matte('#ffd34d', 0.5)), 0.11);
  part(new Mesh(new CapsuleGeometry(0.04, LONG - 0.3, 8, 16), matte(color, 0.45)), 0.12 + (LONG - 0.22) / 2);
  part(new Mesh(new CapsuleGeometry(0.0415, 0.08, 8, 16), matte('#ffffff', 0.5)), LONG - 0.08);
  g.add(shine());
  return g;
}

/** The light of a charged sword, as two hulls around the blade, one in the other. Nothing until `glow` lights it. */
function shine(): Mesh {
  const hull = (r: number, over: Pick<MeshBasicMaterialParameters, 'blending'> = {}): Mesh => {
    const m = new Mesh(new CapsuleGeometry(r, LONG - 0.24, 8, 16), new MeshBasicMaterial({ color: '#ffc61a', transparent: true, opacity: 0, depthWrite: false, toneMapped: false, ...over }));
    m.name = 'hull';
    return m;
  };
  const g = hull(0.052);
  g.name = 'shine';
  g.position.y = 0.12 + (LONG - 0.22) / 2;
  g.add(hull(0.085, { blending: AdditiveBlending }));
  g.visible = false;
  return g;
}

/** `charge`: how full the sword is, 0..1. Half full it shimmers; full it beats, twice a second. `time`: s. */
export function glow(sword: Object3D, charge: number, time: number): void {
  const g = sword.getObjectByName('shine') as Mesh | undefined;
  if (!g) return;
  g.visible = charge > 0;
  const beat = charge >= 1 ? 0.75 + 0.2 * Math.sin(time * Math.PI * 4) : 0.7 * charge;
  (g.material as MeshBasicMaterial).opacity = beat;
  const out = g.children[0] as Mesh;
  out.visible = charge >= 1;
  (out.material as MeshBasicMaterial).opacity = 0.5 * beat;
}

/** The white streak behind a fast sword. It is in the world, not in the figure. */
export class Trail {
  readonly mesh: Mesh;
  private readonly paint = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, side: DoubleSide, depthWrite: false });
  private marks: [Vector3, Vector3][] = [];

  constructor() {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(TRAIL * 6), 3));
    geo.setIndex(Array.from({ length: TRAIL - 1 }, (_, i) => [2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2]).flat());
    this.mesh = new Mesh(geo, this.paint);
    this.mesh.name = 'trail';
    this.mesh.frustumCulled = false;
  }

  reset(): void {
    this.marks = [];
    this.paint.opacity = 0;
  }

  /** `fast`: 0..1. */
  update(sword: Group, fast: number, dt: number): void {
    this.marks.unshift([sword.localToWorld(new Vector3(0, 0.4, 0)), sword.localToWorld(new Vector3(0, LONG, 0))]);
    this.marks.length = Math.min(this.marks.length, TRAIL);
    const at = this.mesh.geometry.attributes.position as BufferAttribute;
    for (let i = 0; i < TRAIL; i++) {
      const [a, b] = this.marks[Math.min(i, this.marks.length - 1)]!;
      const low = a.clone().lerp(b, i / (TRAIL - 1)); // narrower towards its end
      at.setXYZ(2 * i, low.x, low.y, low.z);
      at.setXYZ(2 * i + 1, b.x, b.y, b.z);
    }
    at.needsUpdate = true;
    this.paint.opacity += (0.55 * fast - this.paint.opacity) * (1 - Math.exp(-26 * dt));
    this.mesh.visible = this.paint.opacity > 0.01;
  }
}
