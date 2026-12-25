import { AdditiveBlending, BufferAttribute, BufferGeometry, CapsuleGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, Quaternion, Vector3, type MeshBasicMaterialParameters, type Object3D } from 'three';
import { matte } from '../../../core/render/kit.ts';

/** From the hand to the tip, m. */
export const LONG = 0.92;
/** How many places of the sword the trail goes through. */
const TRAIL = 14;

/** A foam sword along +y in the player's colour with a white tip; its grip is at the origin. */
export function foamSword(color: string): Group {
  const g = new Group();
  g.name = 'sword';
  const part = (m: Mesh, y: number): void => { m.position.y = y; m.castShadow = true; g.add(m); };
  part(new Mesh(new CylinderGeometry(0.02, 0.022, 0.3, 12), matte('#2b3350')), -0.05);
  part(new Mesh(new CylinderGeometry(0.075, 0.075, 0.025, 20), matte('#ffd34d', 0.5)), 0.11);
  part(new Mesh(new CapsuleGeometry(0.04, LONG - 0.3, 8, 16, 10), matte(color, 0.45)), 0.12 + (LONG - 0.22) / 2);
  part(new Mesh(new CapsuleGeometry(0.0415, 0.08, 8, 16), matte('#ffffff', 0.5)), LONG - 0.08);
  g.add(shine());
  return g;
}

/** From here up to the tip it is foam, and bends, m along the sword. */
const FOAM = { from: 0.12, most: 0.34 } as const;
/** Foam that swings to and fro: how fast, times 2 pi a second, and how soon it is still; how far the air bends it, m for each m/s of its tip. */
const SWAY = { rate: 46, still: 9, air: 0.016 } as const;

/** Bends the soft part of a sword by a spring: it lags behind a quick swing, and swings after a knock. */
export class Foam {
  private readonly parts: { at: BufferAttribute; still: Float32Array; up: number }[] = [];
  private readonly bend = new Vector3();
  private readonly speed = new Vector3();
  private readonly tip = new Vector3();
  private fresh = true;

  constructor(private readonly sword: Object3D) {
    sword.traverse((o) => {
      if (!(o instanceof Mesh) || !(o.geometry instanceof CapsuleGeometry)) return;
      const at = o.geometry.attributes.position as BufferAttribute;
      let up = 0;
      for (let p: Object3D | null = o; p && p !== sword; p = p.parent) up += p.position.y;
      this.parts.push({ at, still: (at.array as Float32Array).slice(), up });
    });
  }

  reset(): void {
    this.bend.set(0, 0, 0);
    this.speed.set(0, 0, 0);
    this.fresh = true;
  }

  /** `push`: m/s in the world. */
  knock(push: Vector3): void {
    this.speed.add(push);
  }

  /** How far the tip is bent, m. */
  get far(): number { return this.bend.length(); }

  update(dt: number): void {
    const tip = this.sword.localToWorld(new Vector3(0, LONG, 0));
    const air = this.fresh || dt <= 0 ? new Vector3() : tip.clone().sub(this.tip).divideScalar(dt).multiplyScalar(-SWAY.air).clampLength(0, 0.2);
    this.tip.copy(tip);
    this.fresh = false;
    for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 240) {
      const step = Math.min(left, 1 / 240);
      this.speed.addScaledVector(air.clone().sub(this.bend), SWAY.rate ** 2 * step).multiplyScalar(Math.exp(-SWAY.still * 2 * step));
      this.bend.addScaledVector(this.speed, step);
    }
    this.bend.clampLength(0, FOAM.most);
    // Only across the sword; along it foam does not give.
    const over = this.bend.clone().applyQuaternion(this.sword.getWorldQuaternion(new Quaternion()).invert());
    over.y = 0;
    for (const { at, still, up } of this.parts) {
      for (let i = 0; i < at.count; i++) {
        const [x, y, z] = [still[3 * i]!, still[3 * i + 1]!, still[3 * i + 2]!];
        const k = Math.max(0, (y + up - FOAM.from) / (LONG - FOAM.from)) ** 2;
        at.setXYZ(i, x + over.x * k, y - over.lengthSq() * 0.6 * k, z + over.z * k);
      }
      at.needsUpdate = true;
    }
  }
}

/** The light of a charged sword, as two hulls around the blade, one in the other. Nothing until `glow` lights it. */
function shine(): Mesh {
  const hull = (r: number, over: Pick<MeshBasicMaterialParameters, 'blending'> = {}): Mesh => {
    const m = new Mesh(new CapsuleGeometry(r, LONG - 0.24, 8, 16, 10), new MeshBasicMaterial({ color: '#ffc61a', transparent: true, opacity: 0, depthWrite: false, toneMapped: false, ...over }));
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

/** `charge`: how full the sword is, 0..1: gold from the hand upwards. Full, it beats, twice a second. `time`: s. */
export function glow(sword: Object3D, charge: number, time: number): void {
  const g = sword.getObjectByName('shine') as Mesh | undefined;
  if (!g) return;
  g.visible = charge > 0;
  const beat = charge >= 1 ? 0.75 + 0.2 * Math.sin(time * Math.PI * 4) : 0.85;
  const { index } = g.geometry; // its rows go from one end to the other
  g.geometry.setDrawRange(0, Math.round((index!.count * Math.min(1, charge)) / 3) * 3);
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
