import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { clamp, ease } from '../../../core/render/figure/pose.ts';
import { EXACT } from '../../../core/render/kit.ts';
import type { Vec3 } from '../../../core/vec.ts';

const MOST = 256;
/** From one point to the next, m. */
const APART = 0.25;
/** Half of how wide it is, m, and of the least, as a part of half the picture's height. */
const HALF = { wide: 0.005, least: 0.0024 } as const;
/** It begins to be seen so far from the archer, and is all there from here, m. */
const SEEN = { from: 2, all: 7 } as const;

/** The way an arrow went, as a ribbon turned to the camera. */
export class ArrowTrail {
  readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly points: Vector3[] = [];
  private readonly color = new Color();
  private seen = 0;

  constructor() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(MOST * 6), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(MOST * 8), 4));
    g.setIndex(Array.from({ length: MOST - 1 }, (_, i) => [2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2]).flat());
    this.mesh = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide, ...EXACT }));
    this.mesh.frustumCulled = false;
    this.mesh.name = 'trail';
    this.mesh.visible = false;
  }

  /** How well it is seen, 0..1. */
  get strength(): number { return this.seen; }
  /** Where it ends. */
  get tip(): Vec3 | null { return this.points.at(-1) ?? null; }

  start(color: string): void {
    this.clear();
    this.color.set(color).lerp(new Color('#ffffff'), 0.5);
  }

  clear(): void {
    this.points.length = 0;
    this.seen = 0;
    this.mesh.visible = false;
  }

  /** The arrow's point is here now. */
  add(at: Vec3): void {
    const { points } = this;
    const before = points.at(-2);
    // The last one goes with the arrow until it is far enough from the one before.
    if (points.length >= MOST || (before && before.distanceTo(points.at(-1)!) < APART)) points.at(-1)!.set(at.x, at.y, at.z);
    else points.push(new Vector3(at.x, at.y, at.z));
  }

  /** `want`: how well it should be seen, 0..1. */
  update(want: number, dt: number): void {
    this.seen += (want - this.seen) * ease(want > this.seen ? 30 : 7, dt);
    if (want === 0 && this.seen < 0.01) this.seen = 0;
    this.mesh.visible = this.seen > 0 && this.points.length > 1;
  }

  /** For a picture from `eye`; `close`: the tangent of half its angle. */
  face(eye: Vec3, close: number): void {
    if (!this.mesh.visible) return;
    const { points, color } = this;
    const { position, color: paint } = this.mesh.geometry.attributes as { position: BufferAttribute; color: BufferAttribute };
    const [from, way, side, next] = [new Vector3(eye.x, eye.y, eye.z), new Vector3(), new Vector3(), new Vector3()];
    points.forEach((p, i) => {
      way.copy(points[Math.min(i + 1, points.length - 1)]!).sub(points[Math.max(i - 1, 0)]!);
      const far = p.distanceTo(from);
      next.copy(p).sub(from).cross(way);
      if (next.lengthSq() > 1e-10) side.copy(next.normalize());
      const half = Math.max(HALF.wide, HALF.least * far * close);
      position.setXYZ(2 * i, p.x + side.x * half, p.y + side.y * half, p.z + side.z * half);
      position.setXYZ(2 * i + 1, p.x - side.x * half, p.y - side.y * half, p.z - side.z * half);
      const a = this.seen * clamp((Math.hypot(p.x, p.z) - SEEN.from) / (SEEN.all - SEEN.from), 0, 1);
      paint.setXYZW(2 * i, color.r, color.g, color.b, a);
      paint.setXYZW(2 * i + 1, color.r, color.g, color.b, a);
    });
    position.needsUpdate = paint.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, (points.length - 1) * 6);
  }
}
