import { BoxGeometry, BufferGeometry, DoubleSide, Group, InstancedMesh, MeshStandardMaterial, PlaneGeometry } from 'three';
import { instances, matte } from '../../../core/render/kit.ts';

/** Beside the range, further out than any target as the archer sees it, m. */
export const POLES = { side: 9.4, z: [-7, -16, -25, -34, -43], high: 3.4 } as const;
const COLORS = ['#f2542d', '#ffd21f'] as const;
export const CLOTH = { long: 1.25, high: 0.75, parts: 9 } as const;
/** In calm air it still hangs this far to one side, as a part of its length, so that it is seen. */
const LIMP = 0.34;

/** Flags that hang down in calm air and stand out in the wind. All of one colour move alike. */
export class Flags {
  readonly group = new Group();
  private readonly cloths: InstancedMesh<BufferGeometry>[];
  private time = 0;

  constructor() {
    const places = POLES.z.flatMap((z) => [-1, 1].map((s) => ({ x: s * POLES.side, y: 0, z })));
    this.cloths = COLORS.map((color, i) => {
      const m = new MeshStandardMaterial({ color, roughness: 0.8, side: DoubleSide });
      const cloth = instances(new PlaneGeometry(1, 1, CLOTH.parts, 1), m, places.filter((_, k) => (Math.floor(k / 2) + k) % 2 === i).map((p) => ({ ...p, y: POLES.high - 0.08 })));
      cloth.frustumCulled = false; // it moves
      cloth.name = 'flag';
      return cloth;
    });
    this.group.add(...this.cloths, instances(new BoxGeometry(0.06, POLES.high, 0.06), matte('#f4f6f8', 0.5), places.map((p) => ({ ...p, y: POLES.high / 2 }))));
    this.update(0, 0);
  }

  /** `wind`: m/s, + = to the right. */
  update(wind: number, dt: number): void {
    this.time += dt;
    const side = wind / (Math.abs(wind) + 0.25);
    const out = 1 - Math.exp(-Math.abs(wind) / 1.8);
    this.cloths.forEach(({ geometry }, k) => {
      const p = geometry.attributes.position!;
      const n = CLOTH.parts + 1;
      for (let i = 0; i < n; i++) {
        const s = i / CLOTH.parts;
        const wave = Math.sin(s * 5.5 - this.time * (3 + 5 * out) + k * 2.1) * s * (0.05 + 0.13 * out);
        const x = s * CLOTH.long * (side * out + (wind < 0 ? -LIMP : LIMP) * (1 - out));
        const drop = s * CLOTH.long * (1 - out) * 0.85 + wave * 0.25;
        // The upper edge, and the lower one, which falls in towards the pole when it hangs.
        p.setXYZ(i, x, -drop, wave);
        p.setXYZ(i + n, x * (0.7 + 0.3 * out), -drop - CLOTH.high * (1 - 0.25 * s * (1 - out)), wave * 0.8 + 0.05 * s);
      }
      p.needsUpdate = true;
      geometry.computeVertexNormals();
    });
  }
}
