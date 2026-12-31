import { SEA, type HoleDef, type Lie, type Oval } from './rules.ts';

export type Spot = { x: number; z: number };
export interface Tree { x: number; z: number; size: number; palm: boolean }

const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
const smooth = (x: number): number => { const k = clamp(x); return k * k * (3 - 2 * k); };
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
export const far = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.z - b.z);
/** How far outside it a place is, less than 0 inside, m. */
function oval(o: Oval, x: number, z: number): number {
  const [c, s] = [Math.cos(o.turn ?? 0), Math.sin(o.turn ?? 0)];
  const [dx, dz] = [x - o.x, z - o.z];
  return (Math.hypot((dx * c + dz * s) / o.a, (-dx * s + dz * c) / o.b) - 1) * Math.min(o.a, o.b);
}

/** The land of a hole: what grows where, and how high it is. The ball, the picture and the map all go by this. */
export class Course {
  readonly pin: { x: number; z: number; y: number };
  readonly trees: Tree[] = [];
  readonly box: { x0: number; x1: number; z0: number; z1: number };
  private readonly long: number;

  constructor(readonly def: HoleDef) {
    const { way } = def;
    let n = 0;
    for (let i = 1; i < way.length; i++) n += Math.hypot(way[i]![0] - way[i - 1]![0], way[i]![1] - way[i - 1]![1]);
    this.long = n;
    const [xs, zs, m] = [way.map((w) => w[0]), way.map((w) => w[1]), def.land + 10];
    this.box = { x0: Math.min(...xs) - m, x1: Math.max(...xs) + m, z0: Math.min(...zs) - m, z1: 26 };
    this.plant();
    this.pin = { x: def.pin[0], z: def.pin[1], y: 0 };
    this.pin.y = this.high(this.pin.x, this.pin.z);
  }

  private plant(): void {
    const { def, box, trees } = this;
    let s = def.seed * 1000 + 1;
    const rng = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < 900 && trees.length < (def.gap ? 16 : 46); i++) {
      const [x, z] = [mix(box.x0, box.x1, rng()), mix(box.z0, box.z1, rng())];
      const { off, half } = this.along(x, z);
      const edge = this.shore(x, z);
      if (edge > -3.5 || off < half + 5.5 || (Math.abs(x) < 7 && z > -10 && z < 14) || oval(def.green, x, z) < 6) continue;
      if (def.sand.some((o) => oval(o, x, z) < 2) || trees.some((t) => Math.hypot(t.x - x, t.z - z) < 3.4)) continue;
      trees.push({ x, z, size: 0.85 + rng() * 0.6, palm: rng() < 0.4 || edge > -7 });
    }
  }

  /** How far beside the way, how wide it is there, and how far along, 0..1. */
  private along(x: number, z: number): { off: number; half: number; k: number } {
    const w = this.def.way;
    let best = { off: Infinity, half: 0, k: 0 };
    let gone = 0;
    for (let i = 1; i < w.length; i++) {
      const [ax, az, ah] = w[i - 1]!;
      const [bx, bz, bh] = w[i]!;
      const [dx, dz] = [bx - ax, bz - az];
      const l2 = dx * dx + dz * dz;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / l2);
      const off = Math.hypot(x - ax - dx * t, z - az - dz * t);
      const l = Math.sqrt(l2);
      if (off < best.off) best = { off, half: mix(ah, bh, t), k: (gone + l * t) / this.long };
      gone += l;
    }
    return best;
  }

  /** Less than 0 on land, more in the sea, m. */
  private shore(x: number, z: number): number {
    const { def } = this;
    const { off, k } = this.along(x, z);
    const wave = 2.6 * Math.sin(x * 0.13 + def.seed) + 2.2 * Math.sin(z * 0.11 + def.seed * 2) + 1.1 * Math.sin((x + z) * 0.27);
    const d = off - def.land + wave;
    if (!def.gap) return d;
    const [a, b] = def.gap;
    const wet = Math.max(d, Math.min((k - a) * this.long, (b - k) * this.long) + wave * 0.6);
    return Math.min(wet, oval(def.green, x, z) - 5.5);
  }

  lie(x: number, z: number): Lie {
    const { def } = this;
    if (this.shore(x, z) > 0) return 'water';
    if (Math.abs(x) < 3.2 && Math.abs(z) < 2.6) return 'tee';
    const g = oval(def.green, x, z);
    if (g < 0) return 'green';
    if (def.sand.some((o) => oval(o, x, z) < 0)) return 'bunker';
    if (g < 1.6) return 'fringe';
    const { off, half, k } = this.along(x, z);
    return off < half + 1.2 * Math.sin(z * 0.16) && (k > 0.1 || Math.abs(x) < 4) && !(def.gap && k > 0.12) ? 'fairway' : 'rough';
  }

  high(x: number, z: number): number {
    const { def } = this;
    const s = def.seed;
    let y = def.hills * (0.75 * Math.sin(x * 0.075 + s) * Math.cos(z * 0.055 + s * 1.7) + 0.4 * Math.sin((x - z) * 0.1 + s));
    if (y < 0) y = -0.75 * (1 - Math.exp(y / 0.75));
    const plate = 0.9 + (x - def.green.x) * def.tilt[0] + (z - def.green.z) * def.tilt[1] + 0.07 * Math.sin(x * 0.42 + s) * Math.sin(z * 0.36);
    y = mix(y, plate, smooth(1 - oval(def.green, x, z) / 14));
    y = mix(y, 0.35, smooth(1 - (Math.hypot(x, z) - 5) / 12)); // the tee
    for (const o of def.sand) {
      const d = oval(o, x, z);
      if (d < 1.4) y += d < 0 ? mix(0.22, -0.55, smooth(-d / 1.6)) : 0.22 * smooth(1 - d / 1.4);
    }
    const e = this.shore(x, z);
    return e > -5 ? mix(y, SEA - 1.2, smooth((e + 5) / 8)) : y;
  }

  slope(x: number, z: number): Spot {
    const e = 0.12;
    return { x: (this.high(x + e, z) - this.high(x - e, z)) / (2 * e), z: (this.high(x, z + e) - this.high(x, z - e)) / (2 * e) };
  }
}
