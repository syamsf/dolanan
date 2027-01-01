import { Color, CylinderGeometry, DynamicDrawUsage, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';

/** Something that leans on the ropes: about round, `r` m wide from its middle. */
export interface Ball { x: number; y: number; z: number; r: number }

/** From the bottom up, m above the canvas. */
export const ROPES = [0.46, 0.86, 1.26] as const;
const COLORS = ['#e5392b', '#f7f3ea', '#2f78e8'] as const;
const THICK = 0.027;
/** So many straight pieces to a rope. */
const PIECES = 26;
/** What pulls on each point of a rope: the points beside it, the posts, and the air, per s2 and per s. */
const PULL = { beside: 5200, home: 60, drag: 5 } as const;
/** A body is no ball: a rope this far above or below its middle still meets it where it is widest, m. */
const TALL = 0.14;
/** So many steps a second, or the ropes would fly apart. */
const RATE = 300;
const UP = new Vector3(0, 1, 0);

/** How far each point of a rope is pushed out of its line, m, and how fast, m/s. */
interface Rope { side: number; y: number; out: Float32Array; fast: Float32Array; push: Float32Array }

/** Twelve ropes that give way to whoever is driven into them, and swing back. The sides are those at -x, +x, -z and +z. */
export class Ropes {
  readonly group = new Group();
  readonly sides: readonly InstancedMesh[];
  private readonly ropes: Rope[] = [];
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly from = new Vector3();
  private readonly to = new Vector3();
  private readonly size = new Vector3();

  /** `half`: from the middle of the ring to the ropes, m. */
  constructor(private readonly half: number) {
    const geo = new CylinderGeometry(THICK, THICK, 1, 8, 1), cloth = new MeshStandardMaterial({ roughness: 0.45 }), c = new Color();
    this.sides = [0, 1, 2, 3].map((side) => {
      const mesh = new InstancedMesh(geo, cloth, ROPES.length * PIECES);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      ROPES.forEach((y, n) => {
        this.ropes.push({ side, y, out: new Float32Array(PIECES + 1), fast: new Float32Array(PIECES + 1), push: new Float32Array(PIECES + 1) });
        for (let i = 0; i < PIECES; i++) mesh.setColorAt(n * PIECES + i, c.set(COLORS[n]!));
      });
      return mesh;
    });
    this.group.add(...this.sides);
    this.update(0, []);
  }

  /** How far the ropes of a side are pushed out now, m. */
  out(side: number): number { return Math.max(...this.ropes.filter((r) => r.side === side).flatMap((r) => [...r.out])); }

  /** All of them shake, as something heavy comes down on the canvas. */
  jolt(k: number): void {
    this.ropes.forEach((r, n) => { for (let i = 1; i < PIECES; i++) r.fast[i]! += k * (n % 2 ? 1 : -1) * Math.sin((i / PIECES) * Math.PI * (1 + (n % 3))); });
  }

  /** At once as they hang by themselves. */
  reset(): void {
    for (const r of this.ropes) { r.out.fill(0); r.fast.fill(0); }
    this.update(0, []);
  }

  update(dt: number, balls: readonly Ball[]): void {
    const steps = dt > 0 ? Math.ceil(Math.min(dt, 0.1) * RATE) : 0, h = steps ? Math.min(dt, 0.1) / steps : 0;
    this.ropes.forEach((r, n) => {
      this.meets(r, balls);
      for (let q = 0; q < steps; q++) this.swing(r, h);
      this.place(r, n % ROPES.length);
    });
    for (const s of this.sides) s.instanceMatrix.needsUpdate = true;
  }

  /** How far each point has to be out for whoever is there. */
  private meets(r: Rope, balls: readonly Ball[]): void {
    r.push.fill(-9);
    for (const b of balls) {
      const off = Math.max(0, Math.abs(r.y - b.y) - TALL);
      if (off >= b.r) continue;
      const wide = Math.sqrt(b.r * b.r - off * off), along = r.side < 2 ? b.z : b.x, out = [-b.x, b.x, -b.z, b.z][r.side]!;
      for (let i = 1; i < PIECES; i++) {
        const d = Math.abs(((i / PIECES) * 2 - 1) * this.half - along);
        if (d < wide) r.push[i] = Math.max(r.push[i]!, out - this.half + Math.sqrt(wide * wide - d * d));
      }
    }
  }

  private swing({ out, fast, push }: Rope, h: number): void {
    for (let i = 1; i < PIECES; i++) fast[i]! += (PULL.beside * (out[i - 1]! + out[i + 1]! - 2 * out[i]!) - PULL.home * out[i]! - PULL.drag * fast[i]!) * h;
    for (let i = 1; i < PIECES; i++) {
      out[i]! += fast[i]! * h;
      if (out[i]! >= push[i]!) continue;
      out[i] = push[i]!;
      fast[i] = Math.max(0, fast[i]!);
    }
  }

  /** Where point `i` of a rope is: it hangs a little, and comes down as it is pushed out. */
  private point(r: Rope, i: number, v: Vector3): Vector3 {
    const k = (i / PIECES) * 2 - 1, along = k * this.half, o = this.half + r.out[i]!, y = r.y - 0.012 * (1 - k * k) - Math.abs(r.out[i]!) * 0.12;
    return r.side < 2 ? v.set(r.side ? o : -o, y, along) : v.set(along, y, r.side === 3 ? o : -o);
  }
  private place(r: Rope, n: number): void {
    const { from, to, size, m, q } = this, mesh = this.sides[r.side]!;
    this.point(r, 0, from);
    for (let i = 0; i < PIECES; i++) {
      this.point(r, i + 1, to);
      size.copy(to).sub(from);
      const long = size.length();
      q.setFromUnitVectors(UP, size.divideScalar(long));
      mesh.setMatrixAt(n * PIECES + i, m.compose(from.add(to).multiplyScalar(0.5), q, size.set(1, long * 1.04, 1))); // a little longer, so that no gap shows at a bend
      from.copy(to);
    }
  }
}
