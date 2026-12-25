import { CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, RingGeometry, type BufferAttribute } from 'three';
import { Sparks } from '../../../core/render/sparks.ts';
import { v3, type Vec3 } from '../../../core/vec.ts';
import { WATER } from '../rules.ts';

/** The wall of water that jumps up round whoever falls in: how long, s, how high and how wide at its top, m. */
const CROWN = { sec: 0.7, high: 1.05, wide: 0.95, tips: 9 } as const;
/** ... and the water that shoots up in its middle a little later, s and m/s. */
const JET = { late: 0.13, drops: 70, up: 8.5 } as const;
/** Rings that run out over the water: so many, so far apart, s, so long, s, so far, m. */
const RINGS = { n: 3, apart: 0.28, sec: 1.7, far: 3.4 } as const;
const BLUE = '#c9f1ff';

const foam = (opacity: number): MeshBasicMaterial => new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity, side: DoubleSide, depthWrite: false });
/** Up and down again, 0..1..0, over 0..1. */
const jump = (k: number): number => 4 * k * (1 - k);

/** Whoever falls into the water makes a crown, drops, and rings that run out. */
export class Splash {
  readonly group = new Group();
  private readonly drops = new Sparks(0.16);
  private readonly crown: Mesh<CylinderGeometry, MeshBasicMaterial>;
  private readonly rings: Mesh<RingGeometry, MeshBasicMaterial>[];
  private age = Infinity;
  private size = 1;

  constructor() {
    const wall = new CylinderGeometry(CROWN.wide, 0.55, 1, CROWN.tips * 8, 1, true).translate(0, 0.5, 0);
    const at = wall.attributes.position as BufferAttribute;
    // Points along its upper edge.
    for (let i = 0; i < at.count; i++) if (at.getY(i) > 0.5) at.setY(i, 0.8 + 0.2 * Math.cos(Math.atan2(at.getZ(i), at.getX(i)) * CROWN.tips));
    this.crown = new Mesh(wall, foam(0.6));
    this.crown.material.color.set(BLUE);
    this.rings = Array.from({ length: RINGS.n }, () => new Mesh(new RingGeometry(0.88, 1, 44).rotateX(-Math.PI / 2), foam(0)));
    this.group.add(this.crown, ...this.rings);
    this.group.position.y = WATER + 0.02;
    this.clear();
  }

  /** The drops are in the world, not in the group that is moved. */
  get points() { return this.drops.points; }

  clear(): void {
    this.age = Infinity;
    this.drops.clear();
    this.update(0);
  }

  /** `size`: 1 for any, more for a mighty hit. */
  at(pos: Vec3, size: number): void {
    this.age = 0;
    this.size = size;
    this.group.position.set(pos.x, WATER + 0.02, pos.z);
    this.drops.burst(v3(pos.x, WATER + 0.1, pos.z), 70, 2.6 * size, '#ffffff', 5 * size);
    this.drops.burst(v3(pos.x, WATER + 0.1, pos.z), 55, 3.8 * size, BLUE, 3.4 * size);
  }

  update(dt: number): void {
    const was = this.age;
    this.age += dt;
    const { age, size } = this;
    if (was < JET.late && age >= JET.late) this.drops.burst(this.group.position, JET.drops, 0.9 * size, '#ffffff', JET.up * size);
    const c = age / CROWN.sec;
    this.crown.visible = c < 1;
    if (c < 1) {
      const wide = size * (0.55 + 0.75 * Math.sqrt(c));
      this.crown.scale.set(wide, Math.max(0.01, size * CROWN.high * jump(0.08 + 0.92 * c)), wide);
      this.crown.material.opacity = 0.6 * (1 - c);
    }
    this.rings.forEach((r, i) => {
      const k = (age - i * RINGS.apart) / RINGS.sec;
      r.visible = k > 0 && k < 1;
      if (!r.visible) return;
      r.scale.setScalar(0.5 + RINGS.far * size * (1 - (1 - k) ** 2));
      r.material.opacity = 0.75 * (1 - k);
    });
    this.drops.update(dt);
  }
}
