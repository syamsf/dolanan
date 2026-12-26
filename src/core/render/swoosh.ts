import { BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { EXACT } from './kit.ts';

/** How long a place of the racket stays in it, s, and how much of it is seen. */
const LOOKS = {
  hard: { life: 0.16, alpha: 0.85, tip: new Color('#fff7d6'), old: new Color('#ff9a2e') },
  perfect: { life: 0.1, alpha: 0.5, tip: new Color('#ffffff'), old: new Color('#fff0a8') },
} as const;
/** Places nearer to each other in time than this are one, s, and each step from one to the next is drawn in so many parts, so that it is round. */
const APART = 1 / 130;
const PARTS = 5;
const MOST = 24;
const ROWS = (MOST - 1) * PARTS + 1;
/** The side of the ribbon towards the handle is so much fainter. */
const INNER = 0.12;

/** The two ends of a racket's head, towards the handle and the tip, in the court. */
export type Edge = readonly [low: Vector3, tip: Vector3];
interface Place { low: Vector3; tip: Vector3; age: number }

/** Between `b` and `c`, on a round path from `a` to `d`. */
function round(out: Vector3, a: Vector3, b: Vector3, c: Vector3, d: Vector3, k: number): Vector3 {
  const [k2, k3] = [k * k, k * k * k];
  return out.set(0, 0, 0)
    .addScaledVector(a, -0.5 * k3 + k2 - 0.5 * k).addScaledVector(b, 1.5 * k3 - 2.5 * k2 + 1)
    .addScaledVector(c, -1.5 * k3 + 2 * k2 + 0.5 * k).addScaledVector(d, 0.5 * k3 - 0.5 * k2);
}

/** The air a racket leaves behind it: a ribbon through where its head has just been. It is only seen after a hit that is worth it. */
export class Swoosh {
  readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly position = new BufferAttribute(new Float32Array(ROWS * 6), 3).setUsage(DynamicDrawUsage);
  private readonly color = new BufferAttribute(new Float32Array(ROWS * 8), 4).setUsage(DynamicDrawUsage);
  /** Oldest first. */
  private places: Place[] = [];
  private look: (typeof LOOKS)[keyof typeof LOOKS] | null = null;
  private readonly at = new Vector3();
  private readonly dye = new Color();

  constructor() {
    const g = new BufferGeometry();
    const index: number[] = [];
    for (let i = 0; i < ROWS - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setIndex(index).setAttribute('position', this.position).setAttribute('color', this.color);
    this.mesh = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide, ...EXACT }));
    this.mesh.name = 'swoosh';
    this.mesh.frustumCulled = false; // its shape changes every frame
    this.clear();
  }

  clear(): void {
    this.places = [];
    this.look = null;
    this.mesh.visible = false;
  }

  /** The racket has just hit the ball like this; any other hit shows nothing. */
  hit(how: keyof typeof LOOKS | null): void {
    this.look = how && LOOKS[how];
  }

  /** `edge`: where the racket is now, null while it is not swung. */
  update(edge: Edge | null, dt: number): void {
    const life = this.look?.life ?? LOOKS.hard.life;
    for (const p of this.places) p.age += dt;
    this.places = this.places.filter((p) => p.age < life);
    if (edge) {
      const before = this.places.at(-2);
      if (before && before.age < APART) this.places.pop(); // the last one was only on the way
      this.places.push({ low: edge[0].clone(), tip: edge[1].clone(), age: 0 });
      if (this.places.length > MOST) this.places.shift();
    } else if (this.places.length === 0) this.look = null;
    this.mesh.visible = this.look !== null && this.places.length > 1;
    if (this.mesh.visible) this.draw(this.look!);
  }

  private draw({ life, alpha, tip, old }: (typeof LOOKS)[keyof typeof LOOKS]): void {
    const { places } = this;
    const last = places.length - 1;
    let row = 0;
    for (let i = 0; i <= last; i++) {
      const [a, b, c, d] = [places[Math.max(0, i - 1)]!, places[i]!, places[Math.min(last, i + 1)]!, places[Math.min(last, i + 2)]!];
      for (let j = 0; j < (i === last ? 1 : PARTS); j++, row++) {
        const f = j / PARTS;
        const k = Math.max(0, 1 - (b.age + (c.age - b.age) * f) / life);
        const { r, g, b: blue } = this.dye.lerpColors(old, tip, k);
        const seen = alpha * k ** 1.4;
        const low = round(this.at, a.low, b.low, c.low, d.low, f);
        this.position.setXYZ(row * 2, low.x, low.y, low.z);
        this.color.setXYZW(row * 2, r, g, blue, seen * INNER);
        const far = round(this.at, a.tip, b.tip, c.tip, d.tip, f);
        this.position.setXYZ(row * 2 + 1, far.x, far.y, far.z);
        this.color.setXYZW(row * 2 + 1, r, g, blue, seen);
      }
    }
    this.position.needsUpdate = this.color.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, (row - 1) * 6);
  }
}
