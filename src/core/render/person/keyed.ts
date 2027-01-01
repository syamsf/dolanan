import type { Part } from './channels.ts';

export type Nums = Record<string, number>;
export type Keys = readonly (readonly [at: number, Nums])[];

/**
 * A movement written as an animator would: each part of the body has keys of its own, and passes through them without stopping. A key names only what it sets; between two
 * equal keys a thing does not move at all, so a foot that stands, stands. The names may also be others than those of a pose.
 */
export class Keyed {
  private readonly lines: { name: string; t: number[]; x: number[]; slope: number[] }[] = [];

  constructor(...sets: Keys[]) {
    const by = new Map<string, [number, number][]>();
    for (const [t, p] of sets.flat()) for (const [n, x] of Object.entries(p)) by.set(n, [...(by.get(n) ?? []), [t, x]]);
    for (const [name, all] of by) {
      all.sort((a, b) => a[0] - b[0]);
      const [t, x] = [all.map((a) => a[0]), all.map((a) => a[1])];
      const d = t.slice(1).map((_, i) => (x[i + 1]! - x[i]!) / Math.max(1e-6, t[i + 1]! - t[i]!));
      const slope = t.map((_, i) => {
        const [a, b] = [d[i - 1], d[i]];
        if (a === undefined || b === undefined || a * b <= 0) return 0;
        const [h, k] = [t[i]! - t[i - 1]!, t[i + 1]! - t[i]!];
        const [w, v] = [2 * k + h, k + 2 * h];
        return (w + v) / (w / a + v / b);
      });
      this.lines.push({ name, t, x, slope });
    }
  }
  at(u: number): Nums {
    const out: Nums = {};
    for (const { name, t, x, slope } of this.lines) {
      const last = t.length - 1;
      if (u <= t[0]!) { out[name] = x[0]!; continue; }
      if (u >= t[last]!) { out[name] = x[last]!; continue; }
      let i = 0;
      while (u > t[i + 1]!) i++;
      const h = t[i + 1]! - t[i]!;
      const q = (u - t[i]!) / h;
      const [q2, q3] = [q * q, q * q * q];
      out[name] = (2 * q3 - 3 * q2 + 1) * x[i]! + (q3 - 2 * q2 + q) * h * slope[i]! + (3 * q2 - 2 * q3) * x[i + 1]! + (q3 - q2) * h * slope[i + 1]!;
    }
    return out;
  }
  part(u: number): Part { return this.at(u) as Part; }
}

/** A foot on the ground from `down` to `up` s, there, turned so. */
export interface Fall { down: number; up: number; x: number; z: number; w: number }
/** The keys of a foot that goes from fall to fall: heel first, off from the toes, the heel high behind in a run. */
export function footfalls(S: 'R' | 'L', falls: readonly Fall[], lift = 0.16, kick = 0.95): Keys {
  const keys: [number, Nums][] = [];
  const key = (at: number, o: { x?: number; z?: number; y?: number; w?: number; h?: number }): void => { keys.push([at, Object.fromEntries(Object.entries(o).map(([n, v]) => [S + n, v]))]); };
  falls.forEach((f, i) => {
    const next = falls[i + 1];
    const long = f.up - f.down;
    key(f.down, { x: f.x, z: f.z, y: 0, w: f.w, h: i ? -0.22 : 0 });
    if (i) key(f.down + Math.min(0.06, long * 0.3), { h: 0 });
    if (!next && f.up >= 9) return;
    key(f.up - Math.min(0.1, long * 0.45), { h: 0 });
    key(f.up, { x: f.x, z: f.z, y: 0, w: f.w, h: 0.75 });
    if (!next) return;
    const gap = next.down - f.up;
    key(f.up + gap * 0.35, { y: lift, h: kick });
    key(f.up + gap * 0.75, { y: lift * 0.55, h: 0 });
  });
  return keys;
}
