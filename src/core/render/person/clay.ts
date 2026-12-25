/** Soft shapes that melt together, and the surface around them. Only the build uses this: it takes seconds. */

export type V3 = readonly [number, number, number];
/** How far a place is from a surface, m; below 0 inside. */
export type Clay = (x: number, y: number, z: number) => number;

export const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
/** 0 at `a`, 1 at `b`, softly between. */
export const smooth = (a: number, b: number, x: number): number => {
  const k = clamp((x - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};
/** A hump of height 1 around `at`, `wide` m to either side. */
export const hump = (x: number, at: number, wide: number): number => Math.exp(-(((x - at) / wide) ** 2));

/** The nearer of the two, melted together over `k` m. */
export const melt = (a: number, b: number, k: number): number => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
/** `a` without `b`, with an edge `k` m soft. */
export const carve = (a: number, b: number, k: number): number => -melt(-a, b, k);
/** Only what is in both, with an edge `k` m soft. */
export const within = (a: number, b: number, k: number): number => -melt(-a, -b, k);

/** `turn`: about z, rad. */
export function egg([cx, cy, cz]: V3, [rx, ry, rz]: V3, turn = 0): Clay {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return (x, y, z) => {
    const [u, v, w] = [x - cx, y - cy, z - cz];
    const [a, b] = [c * u + s * v, -s * u + c * v];
    const k0 = Math.hypot(a / rx, b / ry, w / rz);
    const k1 = Math.hypot(a / (rx * rx), b / (ry * ry), w / (rz * rz));
    return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
  };
}

/** From a ball at `a` to a ball at `b`. */
export function cone(a: V3, b: V3, ra: number, rb: number): Clay {
  const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const long = dx * dx + dy * dy + dz * dz;
  return (x, y, z) => {
    const [u, v, w] = [x - a[0], y - a[1], z - a[2]];
    const h = clamp((u * dx + v * dy + w * dz) / long, 0, 1);
    return Math.hypot(u - dx * h, v - dy * h, w - dz * h) - (ra + (rb - ra) * h);
  };
}

/** A smooth curve from `b` to `c`, on its way from `a` to `d`. */
const curve = (a: number, b: number, c: number, d: number, t: number): number =>
  0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);

export type Bead = readonly [x: number, y: number, z: number, radius: number];
/** A soft rope through beads. */
export function rope(beads: readonly Bead[], between = 4): Clay {
  const line: Bead[] = [];
  for (let i = 0; i < beads.length - 1; i++) {
    const [p, q, r, s] = [beads[Math.max(0, i - 1)]!, beads[i]!, beads[i + 1]!, beads[Math.min(beads.length - 1, i + 2)]!];
    for (let k = 0; k < between; k++) {
      const at = (n: 0 | 1 | 2 | 3): number => curve(p[n], q[n], r[n], s[n], k / between);
      line.push([at(0), at(1), at(2), Math.max(0.001, at(3))]);
    }
  }
  line.push(beads.at(-1)!);
  const parts = line.slice(1).map((b, i) => {
    const a = line[i]!;
    return cone([a[0], a[1], a[2]], [b[0], b[1], b[2]], a[3], b[3]);
  });
  const mid = [0, 1, 2].map((n) => line.reduce((sum, p) => sum + p[n]!, 0) / line.length);
  const far = Math.max(...line.map((p) => Math.hypot(p[0] - mid[0]!, p[1] - mid[1]!, p[2] - mid[2]!) + p[3]));
  return (x, y, z) => {
    const off = Math.hypot(x - mid[0]!, y - mid[1]!, z - mid[2]!) - far;
    if (off > 0.05) return off; // not worth a closer look
    let d = 1e3;
    for (const p of parts) d = Math.min(d, p(x, y, z));
    return d;
  };
}

export type Hoop = readonly [along: number, wide: number, deep: number, back?: number];
/** Hoops (along, half width, half depth, how far back) round a line from `at` along `down`; `side` and `back` are their axes. `square` 2 is an ellipse, more is boxier. */
export function hoops(at: V3, down: V3, side: V3, back: V3, rings: readonly Hoop[], square = 2): Clay {
  const full = rings.map(([a, w, d, b = 0]) => [a, w, d, b] as const);
  const [first, last] = [full[0]![0], full.at(-1)![0]];
  const N = 64;
  const table = Array.from({ length: N + 1 }, (_, i) => {
    const s = mix(first, last, i / N);
    let j = 0;
    while (j < full.length - 2 && s > full[j + 1]![0]) j++;
    const [p, q, r, u] = [full[Math.max(0, j - 1)]!, full[j]!, full[j + 1]!, full[Math.min(full.length - 1, j + 2)]!];
    const t = (s - q[0]) / (r[0] - q[0]);
    return ([1, 2, 3] as const).map((n) => curve(p[n], q[n], r[n], u[n], t));
  });
  return (x, y, z) => {
    const [u, v, w] = [x - at[0], y - at[1], z - at[2]];
    const s = u * down[0] + v * down[1] + w * down[2];
    const f = clamp((s - first) / (last - first), 0, 1) * N;
    const i = Math.min(N - 1, Math.floor(f));
    const [a, b] = [table[i]!, table[i + 1]!];
    const wide = mix(a[0]!, b[0]!, f - i);
    const deep = mix(a[1]!, b[1]!, f - i);
    const p = Math.abs(u * side[0] + v * side[1] + w * side[2]) / wide;
    const q = Math.abs(u * back[0] + v * back[1] + w * back[2] - mix(a[2]!, b[2]!, f - i)) / deep;
    const r = square === 2 ? Math.hypot(p, q) : (p ** square + q ** square) ** (1 / square);
    const ring = (r - 1) * Math.min(wide, deep);
    const end = Math.max(first - s, s - last);
    return end > 0 && ring > 0 ? Math.hypot(end, ring) : Math.max(end, ring);
  };
}
/** Hoops round an upright line; `along` is how far below y = 0, so mostly less than 0. */
export const upright = (x: number, rings: readonly Hoop[], square = 2): Clay => hoops([x, 0, 0], [0, -1, 0], [1, 0, 0], [0, 0, 1], rings, square);

export interface Skin { at: number[]; normal: number[]; index: number[] }

/** Cells looked at together: far from the surface one look is enough for all of them. */
const BLOCK = 5;
/** For the slope, m. */
const STEP = 0.0012;
/** The surface of `f` within the box, a point in each cell of `cell` m that it goes through. */
export function skinOf(f: Clay, lo: V3, hi: V3, cell: number): Skin {
  const [nx, ny, nz] = [0, 1, 2].map((i) => Math.ceil((hi[i]! - lo[i]!) / cell) + 2) as [number, number, number];
  const id = (i: number, j: number, k: number): number => i + nx * (j + ny * k);
  const X = (i: number): number => lo[0] + (i - 0.5) * cell;
  const Y = (j: number): number => lo[1] + (j - 0.5) * cell;
  const Z = (k: number): number => lo[2] + (k - 0.5) * cell;
  const d = new Float32Array(nx * ny * nz);
  for (let c = 0; c < nz; c += BLOCK) {
    for (let b = 0; b < ny; b += BLOCK) {
      for (let a = 0; a < nx; a += BLOCK) {
        const middle = f(X(a + 2), Y(b + 2), Z(c + 2));
        const near = Math.abs(middle) < cell * 6.5;
        for (let k = c; k < Math.min(nz, c + BLOCK); k++) {
          for (let j = b; j < Math.min(ny, b + BLOCK); j++) {
            for (let i = a; i < Math.min(nx, a + BLOCK); i++) d[id(i, j, k)] = near ? f(X(i), Y(j), Z(k)) : middle;
          }
        }
      }
    }
  }
  const slope = (x: number, y: number, z: number): [number, number, number] => [
    (f(x + STEP, y, z) - f(x - STEP, y, z)) / (2 * STEP),
    (f(x, y + STEP, z) - f(x, y - STEP, z)) / (2 * STEP),
    (f(x, y, z + STEP) - f(x, y, z - STEP)) / (2 * STEP),
  ];

  const out: Skin = { at: [], normal: [], index: [] };
  const point = new Int32Array(d.length).fill(-1);
  const corner = new Float64Array(8);
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        let inside = 0;
        for (let c = 0; c < 8; c++) {
          corner[c] = d[id(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]!;
          if (corner[c]! < 0) inside++;
        }
        if (inside === 0 || inside === 8) continue;
        // The middle of where the surface crosses the cell's edges.
        const sum = [0, 0, 0];
        let n = 0;
        for (let c = 0; c < 8; c++) {
          for (let axis = 0; axis < 3; axis++) {
            const o = c | (1 << axis);
            if (o === c || corner[c]! < 0 === corner[o]! < 0) continue;
            const t = corner[c]! / (corner[c]! - corner[o]!);
            for (let q = 0; q < 3; q++) sum[q]! += q === axis ? t : (c >> q) & 1;
            n++;
          }
        }
        let [x, y, z] = [X(i) + (sum[0]! / n) * cell, Y(j) + (sum[1]! / n) * cell, Z(k) + (sum[2]! / n) * cell];
        let g = slope(x, y, z);
        for (let r = 0; r < 2; r++) { // onto the surface itself
          const by = clamp(f(x, y, z) / Math.max(0.2, g[0] ** 2 + g[1] ** 2 + g[2] ** 2), -cell / 2, cell / 2);
          [x, y, z] = [x - g[0] * by, y - g[1] * by, z - g[2] * by];
          g = slope(x, y, z);
        }
        const l = Math.hypot(...g) || 1;
        point[id(i, j, k)] = out.at.length / 3;
        out.at.push(x, y, z);
        out.normal.push(g[0] / l, g[1] / l, g[2] / l);
      }
    }
  }
  const quad = (a: number, b: number, c: number, e: number, flip: boolean): void => {
    const [p, q, r, s] = [point[a]!, point[b]!, point[c]!, point[e]!];
    if (Math.min(p, q, r, s) < 0) return;
    if (flip) out.index.push(p, r, q, p, s, r);
    else out.index.push(p, q, r, p, r, s);
  };
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const o = d[id(i, j, k)]! < 0;
        if (o !== d[id(i + 1, j, k)]! < 0) quad(id(i, j - 1, k - 1), id(i, j, k - 1), id(i, j, k), id(i, j - 1, k), !o);
        if (o !== d[id(i, j + 1, k)]! < 0) quad(id(i - 1, j, k - 1), id(i - 1, j, k), id(i, j, k), id(i, j, k - 1), !o);
        if (o !== d[id(i, j, k + 1)]! < 0) quad(id(i - 1, j - 1, k), id(i, j - 1, k), id(i, j, k), id(i - 1, j, k), !o);
      }
    }
  }
  return out;
}
