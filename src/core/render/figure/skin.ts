import { BufferAttribute, BufferGeometry, Color, Matrix4, Vector3 } from 'three';

export const BONES = [
  'pelvis', 'chest', 'head', 'eyes', 'upperR', 'foreR', 'handR', 'upperL', 'foreL', 'handL', 'thighR', 'shinR', 'footR', 'thighL', 'shinL', 'footL',
] as const;
export type BoneName = (typeof BONES)[number];

/** A ring round a piece: its half width, its height, and its half depth (as the width unless given) and how far back it sits. */
export type Ring = readonly [r: number, y: number, depth?: number, back?: number];
/** Colours from the top down: each holds above its height. */
export type Bands = readonly (readonly [above: number, color: string])[];
/** Which two bones move the skin at a height, and the second one's share. */
export type Grip = (y: number) => [BoneName, BoneName, number];

export const only = (bone: BoneName): Grip => () => [bone, bone, 0];
/** From `upper` to `lower` round a joint at height `y`, over `half` m either way: a soft bend. */
export const joint = (upper: BoneName, lower: BoneName, y: number, half: number): Grip => (at) => {
  const k = Math.min(1, Math.max(0, (y + half - at) / (2 * half)));
  return [upper, lower, k * k * (3 - 2 * k)];
};

type Section = [width: number, y: number, depth: number, back: number];
const spline = (a: number, b: number, c: number, d: number, t: number): number =>
  0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);

/** Models a figure as one skinned mesh with its colours in the skin, so that it is drawn in one go. */
export class SkinBuilder {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly color: number[] = [];
  private readonly skinIndex: number[] = [];
  private readonly skinWeight: number[] = [];
  private readonly index: number[] = [];

  private vertex(at: Vector3, n: Vector3, c: Color, [a, b, share]: [BoneName, BoneName, number]): void {
    this.position.push(at.x, at.y, at.z);
    this.normal.push(n.x, n.y, n.z);
    this.color.push(c.r, c.g, c.b);
    this.skinIndex.push(BONES.indexOf(a), BONES.indexOf(b), 0, 0);
    this.skinWeight.push(1 - share, share, 0, 0);
  }

  /** Joins row `row` of `seg` + 1 points to the next one. The rows run from the top down. */
  private join(base: number, row: number, seg: number): void {
    for (let s = 0; s < seg; s++) {
      const a = base + row * (seg + 1) + s;
      const b = a + seg + 1;
      this.index.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }

  /** A round piece about the upright line through `x`, `z`: smooth through `rings`, listed from the top down, with crisp changes of colour. */
  tube(x: number, z: number, rings: readonly Ring[], bands: Bands, grip: Grip, seg = 20, between = 5): void {
    const full = rings.map(([r, y, depth = r, back = 0]): Section => [r, y, depth, back]);
    const line: Section[] = [];
    for (let i = 0; i < full.length - 1; i++) {
      const near = [full[Math.max(0, i - 1)]!, full[i]!, full[i + 1]!, full[Math.min(full.length - 1, i + 2)]!] as const;
      for (let k = 0; k < between; k++) {
        const at = (n: 0 | 1 | 2 | 3): number => spline(near[0][n], near[1][n], near[2][n], near[3][n], k / between);
        line.push([Math.max(0, at(0)), at(1), Math.max(0, at(2)), at(3)]);
      }
    }
    line.push(full.at(-1)!);

    const colorAt = (y: number): Color => new Color((bands.find(([above]) => y > above) ?? bands.at(-1)!)[1]);
    // Where the colour changes there are two rings in the same place, not joined to each other.
    const rows: { at: Section; c: Color; cut: boolean }[] = [];
    line.forEach((at, i) => {
      const last = line[i - 1];
      for (const [y] of last ? bands : []) {
        if ((last![1] - y) * (at[1] - y) >= 0) continue;
        const k = (last![1] - y) / (last![1] - at[1]);
        const edge = last!.map((v, n) => v + (at[n]! - v) * k) as Section;
        rows.push({ at: edge, c: colorAt(last![1]), cut: false }, { at: edge, c: colorAt(at[1]), cut: true });
      }
      rows.push({ at, c: colorAt(at[1]), cut: false });
    });

    const base = this.position.length / 3;
    const same = (a: Section, b: Section): boolean => a[0] === b[0] && a[1] === b[1];
    rows.forEach(({ at, c }, i) => {
      let a = i;
      let b = i;
      while (a > 0 && same(rows[a]!.at, at)) a--;
      while (b < rows.length - 1 && same(rows[b]!.at, at)) b++;
      const [p, q] = [rows[a]!.at, rows[b]!.at];
      const [dr, dy, dz] = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
      for (let s = 0; s <= seg; s++) {
        const turn = (s / seg) * Math.PI * 2;
        const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
        const n = new Vector3(-dy * cos * Math.max(at[2], 0.01), (dr * (at[2] + 0.01) + dz * (at[0] + 0.01)) / 2, -dy * sin * Math.max(at[0], 0.01));
        if (n.lengthSq() < 1e-14) n.set(0, i < rows.length / 2 ? 1 : -1, 0);
        this.vertex(new Vector3(x + at[0] * cos, at[1], z + at[3] + at[2] * sin), n.normalize(), c, grip(at[1]));
      }
    });
    for (let i = 0; i < rows.length - 1; i++) if (!rows[i + 1]!.cut) this.join(base, i, seg);
  }

  /** An ellipsoid with half sizes `r`; `shape` may move each point of the unit sphere first. */
  ball(at: readonly [number, number, number], r: readonly [number, number, number], color: string, bone: BoneName, o: { turn?: Matrix4; seg?: number; shape?: (v: Vector3) => void } = {}): void {
    const { turn = new Matrix4(), seg = 18, shape } = o;
    const base = this.position.length / 3;
    const c = new Color(color);
    const rows = Math.max(6, Math.round(seg * 0.7));
    const pts: Vector3[] = [];
    for (let i = 0; i <= rows; i++) {
      for (let s = 0; s <= seg; s++) {
        const [down, round] = [(i / rows) * Math.PI, (s / seg) * Math.PI * 2];
        const v = new Vector3(Math.sin(down) * Math.cos(round), Math.cos(down), Math.sin(down) * Math.sin(round));
        shape?.(v);
        pts.push(v.multiply(new Vector3(...r)).applyMatrix4(turn).add(new Vector3(...at)));
      }
    }
    const near = (i: number, s: number): Vector3 => pts[Math.min(rows, Math.max(0, i)) * (seg + 1) + ((s + seg) % seg)]!;
    for (let i = 0; i <= rows; i++) {
      for (let s = 0; s <= seg; s++) {
        const n = near(i - 1, s).clone().sub(near(i + 1, s)).cross(near(i, s + 1).clone().sub(near(i, s - 1)));
        if (n.lengthSq() < 1e-14) n.set(0, i === 0 ? 1 : -1, 0).applyMatrix4(turn);
        this.vertex(pts[i * (seg + 1) + s]!, n.normalize(), c, [bone, bone, 0]);
      }
    }
    for (let i = 0; i < rows; i++) this.join(base, i, seg);
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.position), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.normal), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.color), 3));
    g.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(this.skinIndex), 4));
    g.setAttribute('skinWeight', new BufferAttribute(new Float32Array(this.skinWeight), 4));
    g.setIndex(this.index);
    return g;
  }
}
