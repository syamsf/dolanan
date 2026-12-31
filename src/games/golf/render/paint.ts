import type { CanvasTexture } from 'three';
import { canvasTexture } from '../../../core/render/kit.ts';
import type { Course } from '../course.ts';
import { SEA, TARGET, type Lie } from '../rules.ts';

type Rgb = readonly [number, number, number];
const COLORS: Readonly<Record<Lie, Rgb>> = { rough: [92, 168, 74], fairway: [132, 203, 92], fringe: [118, 194, 86], green: [160, 222, 116], tee: [150, 214, 108], bunker: [246, 228, 182], water: [236, 214, 160] };
const DEEP: Rgb = [74, 178, 208];
const RINGS: readonly Rgb[] = [[255, 255, 255], [255, 210, 31], [255, 106, 43]];
const WIDE = 768;
/** At first in squares of so many pixels: that is there at once. */
const ROUGH = 8;

/** The grass of a course, painted by the same rules the ball follows. It takes most of a second in all, so it is done bit by bit. `target`: rings round the pin, of that size, m. */
export class Paint {
  readonly map: CanvasTexture | null;
  private g: CanvasRenderingContext2D | null = null;
  private row = 0;
  private readonly high: number;

  constructor(private readonly c: Course, private readonly target: number) {
    const { x0, x1, z0, z1 } = c.box;
    this.high = Math.min(2048, Math.round((WIDE * (z1 - z0)) / (x1 - x0)));
    this.map = canvasTexture(WIDE, this.high, (g) => {
      this.g = g;
      for (let j = 0; j < this.high; j += ROUGH) {
        for (let i = 0; i < WIDE; i += ROUGH) {
          const [r, b, l] = this.at(i + ROUGH / 2, j + ROUGH / 2);
          g.fillStyle = `rgb(${r},${b},${l})`;
          g.fillRect(i, j, ROUGH, ROUGH);
        }
      }
    });
    if (this.map) this.map.anisotropy = 8;
  }
  get done(): boolean { return this.g === null || this.row >= this.high; }

  /** A little more of it, for so many ms. */
  more(ms: number): void {
    const { g } = this;
    if (!g || this.done) return;
    const until = performance.now() + ms;
    while (this.row < this.high && performance.now() < until) {
      const line = g.createImageData(WIDE, 4);
      for (let j = 0, n = 0; j < 4; j++) for (let i = 0; i < WIDE; i++, n += 4) { [line.data[n], line.data[n + 1], line.data[n + 2]] = this.at(i, this.row + j); line.data[n + 3] = 255; }
      g.putImageData(line, 0, this.row);
      this.row += 4;
    }
    if (this.done) this.map!.needsUpdate = true;
  }

  private at(i: number, j: number): [number, number, number] {
    const { c, target } = this;
    const { x0, x1, z0, z1 } = c.box;
    const [x, z] = [x0 + ((i + 0.5) / WIDE) * (x1 - x0), z0 + ((j + 0.5) / this.high) * (z1 - z0)];
    const lie = c.lie(x, z);
    let color = COLORS[lie];
    let k = 1;
    if (lie === 'fairway') k = Math.floor((x + z * 0.35) / 4.2) & 1 ? 1.05 : 0.965; // mown to and fro
    else if (lie === 'green') k = (Math.floor(x / 1.5) + Math.floor(z / 1.5)) & 1 ? 1.025 : 0.985;
    else if (lie === 'rough') { const h = c.high(x, z); if (h < SEA + 1.15 && h < 0.1) color = COLORS.water; } else if (lie === 'water' && c.high(x, z) < SEA - 0.7) color = DEEP;
    const s = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453;
    const e = (s - Math.floor(s) - 0.5) * (lie === 'rough' ? 20 : 8);
    const out: [number, number, number] = [color[0] * k + e, color[1] * k + e, color[2] * k + e * 0.7];
    if (target) {
      const d = Math.hypot(x - c.pin.x, z - c.pin.z) / target;
      const ring = TARGET.rings.findIndex(([r]) => d < r);
      if (ring >= 0) for (let q = 0; q < 3; q++) out[q] = out[q]! * 0.18 + RINGS[ring]![q]! * 0.82;
    }
    return out;
  }
}
