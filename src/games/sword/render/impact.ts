import { Group, Mesh, MeshBasicMaterial, PlaneGeometry, type CanvasTexture, type Quaternion } from 'three';
import { canvasTexture } from '../../../core/render/kit.ts';
import type { Vec3 } from '../../../core/vec.ts';

/** How long a flash can be seen, s, and how big it is, m across, for the weakest and the strongest blow. */
const LASTS = 0.2;
const SIZE = { least: 0.45, most: 1.05 } as const;

const painted = (draw: (g: CanvasRenderingContext2D) => void): CanvasTexture | null => canvasTexture(256, 256, (g) => { g.clearRect(0, 0, 256, 256); g.translate(128, 128); draw(g); });
/** A star with points that are not all as long, longest to the left and right. */
const star = (): CanvasTexture | null => painted((g) => {
  const points = 14;
  for (const [size, color] of [[1, '#ffffff'], [0.72, '#ffe27a']] as const) {
    g.fillStyle = color;
    g.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const a = (i / (points * 2)) * 2 * Math.PI;
      const long = i % 2 ? 46 : 76 + 48 * Math.abs(Math.cos(a)) ** 3 - (i % 4 ? 14 : 0);
      g.lineTo(Math.cos(a) * long * size, Math.sin(a) * long * size);
    }
    g.fill();
  }
});
const ring = (): CanvasTexture | null => painted((g) => {
  g.strokeStyle = '#ffffff';
  g.lineWidth = 12;
  g.beginPath();
  g.arc(0, 0, 112, 0, 2 * Math.PI);
  g.stroke();
});

/** The flash where a sword lands: a star along the cut for a hit, a ring for a block. */
export class Impact {
  readonly group = new Group();
  private readonly star = this.plate(star());
  private readonly ring = this.plate(ring());
  private age = Infinity;
  private size = 0;
  private line = 0;
  private hit = false;

  private plate(map: CanvasTexture | null): Mesh<PlaneGeometry, MeshBasicMaterial> {
    const m = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map, transparent: true, depthWrite: false, depthTest: false, toneMapped: false, fog: false }));
    m.renderOrder = 4;
    m.visible = false;
    this.group.add(m);
    return m;
  }

  /** `line`: the slope of the cut as side 0 sees it, degrees. `k`: how strong, 0..1. */
  at(pos: Vec3, k: number, line: number, hit: boolean, color: string): void {
    this.group.position.set(pos.x, pos.y, pos.z);
    this.age = 0;
    this.size = SIZE.least + (SIZE.most - SIZE.least) * k;
    this.line = (line * Math.PI) / 180;
    this.hit = hit;
    this.ring.material.color.set(color);
  }

  clear(): void {
    this.age = Infinity;
    this.star.visible = this.ring.visible = false;
  }

  update(dt: number): void {
    this.age += dt;
    const k = this.age / LASTS;
    this.star.visible = this.hit && k < 1;
    this.ring.visible = k < 1;
    if (k >= 1) return;
    const out = 1 - (1 - k) ** 3;
    this.star.scale.set(this.size * (0.7 + 0.5 * out) * 1.35, this.size * (0.7 + 0.5 * out) * (1 - 0.5 * k), 1);
    this.star.material.opacity = 0.9 * (1 - k);
    this.ring.scale.setScalar(this.size * (0.4 + 1.1 * out));
    this.ring.material.opacity = 0.85 * (1 - k);
  }

  /** Turned to whoever looks, just before their picture is drawn. `mirrored`: from the other side. */
  face(camera: Quaternion, mirrored: boolean): void {
    if (this.age >= LASTS) return;
    for (const m of [this.star, this.ring]) {
      m.quaternion.copy(camera);
      m.rotateZ(mirrored ? Math.PI - this.line : this.line);
    }
  }
}
