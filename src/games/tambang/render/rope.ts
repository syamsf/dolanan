import { CatmullRomCurve3, CylinderGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, TubeGeometry, Vector3 } from 'three';
import { cloth, mesh } from '../../../core/render/around.ts';
import { canvasTexture, matte } from '../../../core/render/kit.ts';

/** How high hands hold it, m. */
export const HIGH = 0.98;
/** How far apart the points of the string are, m. */
const DX = 0.1;
const LOW = 0.03;
const RED = '#d8202f';
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));

/** A place where hands hold the rope: how far along it from the flag, and how high, m. */
export interface Pin { s: number; y: number }

/** The rope with its flag. It is a string that is pulled: waves run along it, and it hangs the lower the less it is pulled. */
export class Rope {
  readonly group = new Group();
  private readonly n: number;
  private readonly y: Float64Array;
  private readonly vy: Float64Array;
  private readonly line: Mesh;
  private readonly flag = new Group();
  private swing = 0;
  private swings = 0;

  /** `end`: how far from the flag the last one holds it, m; it goes on from there and lies on the ground. */
  constructor(private readonly end: number, private readonly half = end + 2.1) {
    this.n = Math.round((half * 2) / DX) + 1;
    this.y = new Float64Array(this.n).fill(HIGH);
    this.vy = new Float64Array(this.n);
    const map = canvasTexture(64, 64, (c) => {
      c.fillStyle = '#c99b5a';
      c.fillRect(0, 0, 64, 64);
      c.strokeStyle = 'rgba(95,60,22,.65)';
      c.lineWidth = 7;
      for (let i = -64; i < 128; i += 21) { c.beginPath(); c.moveTo(i, 64); c.lineTo(i + 40, 0); c.stroke(); }
    });
    if (map) { map.wrapS = map.wrapT = RepeatWrapping; map.repeat.set(60, 1); }
    this.line = mesh(new TubeGeometry(this.curve(0), 84, 0.03, 7), new MeshStandardMaterial({ ...(map ? { map } : { color: '#c99b5a' }), roughness: 1 }));
    this.line.frustumCulled = false;
    this.flag.add(mesh(new CylinderGeometry(0.046, 0.046, 0.14, 12).rotateZ(Math.PI / 2), matte(RED)), mesh(new PlaneGeometry(0.2, 0.55, 1, 8).translate(0, -0.27, 0), cloth({ color: RED }, 'y', 0.07), 0, -0.03, 0));
    this.group.add(this.line, this.flag);
  }
  reset(): void { this.y.fill(HIGH); this.vy.fill(0); this.swing = this.swings = 0; }

  /** `x`: where the flag is, and `v`: how fast it goes, m/s; `pull`: 0..1; `shiver`: how much it trembles. */
  update(dt: number, x: number, v: number, pins: readonly Pin[], pull: number, shiver: number): void {
    const held = new Map(pins.map((p) => [clamp(Math.round((p.s + this.half) / DX), 1, this.n - 2), p.y] as const));
    const first = held.size ? Math.min(...held.keys()) : this.n;
    const last = held.size ? Math.max(...held.keys()) : -1;
    const sub = Math.max(1, Math.ceil(dt * 600));
    const h = dt / sub;
    const { y, vy, n } = this;
    for (let q = 0; q < sub; q++) {
      for (let i = 1; i < n - 1; i++) {
        const tight = i > first && i < last;
        const c = tight ? 40 + 260 * pull : 9;
        vy[i]! += ((c * (y[i - 1]! - 2 * y[i]! + y[i + 1]!)) / (DX * DX) - 9.8 - 5 * vy[i]!) * h + (tight && shiver > 0.01 ? (Math.random() - 0.5) * shiver * 0.5 : 0);
      }
      for (let i = 1; i < n - 1; i++) {
        y[i]! += vy[i]! * h;
        if (y[i]! < LOW) { y[i] = LOW; vy[i] = Math.max(0, vy[i]!); }
      }
      y[0] = y[n - 1] = LOW;
      for (const [i, high] of held) { y[i] = high; vy[i] = 0; }
    }
    this.line.geometry.dispose();
    this.line.geometry = new TubeGeometry(this.curve(x), 84, 0.03, 7);
    const t = Math.min(dt, 0.03);
    this.swings += (-this.swing * 40 - this.swings * 3 + v * 26) * t;
    this.swing += this.swings * t;
    this.flag.position.set(x, y[(n - 1) >> 1]!, 0);
    this.flag.rotation.z = clamp(this.swing, -1, 1);
  }
  private curve(x: number): CatmullRomCurve3 {
    const p: Vector3[] = [];
    for (let i = 0; i < this.n; i += 2) {
      const s = i * DX - this.half;
      const o = Math.max(0, Math.abs(s) - this.end - 0.35);
      p.push(new Vector3(x + s, this.y[i]!, 0.16 * Math.sin(o * 2.4) * Math.min(1, o)));
    }
    return new CatmullRomCurve3(p, false, 'catmullrom', 0.4);
  }
}
