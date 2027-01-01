// Movements written as an animator would: each part of the body has its own keys, and passes through them without stopping.
type Nums = Record<string, number>;
export type Keys = readonly (readonly [number, Nums])[];

/** Curves through keys. A key names only what it sets; between two equal keys a thing does not move at all (a foot that stands, stands). */
export class Track {
  private readonly lines: [string, number[], number[], number[]][] = [];
  constructor(...sets: Keys[]) {
    const by = new Map<string, [number, number][]>();
    for (const [t, p] of sets.flat()) for (const [n, x] of Object.entries(p)) by.set(n, [...(by.get(n) ?? []), [t, x]]);
    for (const [n, all] of by) {
      all.sort((a, b) => a[0] - b[0]);
      const t = all.map((a) => a[0]), x = all.map((a) => a[1]);
      const d = t.slice(1).map((_, i) => (x[i + 1]! - x[i]!) / Math.max(1e-6, t[i + 1]! - t[i]!));
      const m = t.map((_, i) => {
        const [a, b] = [d[i - 1], d[i]]; if (a === undefined || b === undefined || a * b <= 0) return 0;
        const [h, k] = [t[i]! - t[i - 1]!, t[i + 1]! - t[i]!];
        const [w, v] = [2 * k + h, k + 2 * h]; return (w + v) / (w / a + v / b);
      });
      this.lines.push([n, t, x, m]);
    }
  }
  at(u: number): Nums {
    const o: Nums = {};
    for (const [n, t, x, m] of this.lines) {
      const last = t.length - 1;
      if (u <= t[0]!) { o[n] = x[0]!; continue; }
      if (u >= t[last]!) { o[n] = x[last]!; continue; }
      let i = 0;
      while (u > t[i + 1]!) i++;
      const h = t[i + 1]! - t[i]!, q = (u - t[i]!) / h, q2 = q * q, q3 = q2 * q;
      o[n] = (2 * q3 - 3 * q2 + 1) * x[i]! + (q3 - 2 * q2 + q) * h * m[i]! + (-2 * q3 + 3 * q2) * x[i + 1]! + (q3 - q2) * h * m[i + 1]!;
    }
    return o;
  }
}

