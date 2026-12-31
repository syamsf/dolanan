import { v3, type Vec3 } from '../../core/vec.ts';

/** The table, m: half as long and half as wide, how high; and how far behind it a ball is hit. */
export const TABLE = { half: 1.37, wide: 0.7625, high: 0.76, back: 0.34, ball: 0.038 } as const;
export type Spin = 'top' | 'back' | 'side' | 'flat';

/** A piece of the ball's way, from bounce to bounce: `arc`: how high over the straight line, `curve`: how far beside it, m. */
interface Piece { a: Vec3; b: Vec3; sec: number; arc: number; curve: number }
export interface Path { pieces: Piece[]; sec: number; /** where it is hit */ end: Vec3 }
export interface Sent { spin: Spin; /** where across the table, m, + = right in the world */ x: number; high?: boolean; smash?: boolean; serve?: boolean; wide?: boolean; /** ever quicker in a rally: 1, and less */ pace: number }

const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));

/** `way`: -1 to the far end, 1 to the near one. */
export function pathOf(from: Vec3, way: 1 | -1, o: Sent): Path {
  const { spin, high = false, smash = false, wide = false } = o;
  const on = TABLE.high + TABLE.ball;
  const deep = wide ? 1.55 : smash ? 1.12 : high ? 0.7 : spin === 'back' ? 0.66 : 1.02;
  const side = spin === 'side' ? Math.sign(o.x - from.x || 1) : 0;
  const b = v3(wide ? Math.sign(o.x || 1) * 0.7 : clamp(o.x, -0.66, 0.66), wide ? 0.3 : on, way * deep);
  const end = v3(clamp(b.x + (b.x - from.x) * (smash ? 0.42 : 0.3) + side * 0.26, -1.25, 1.25), high ? 1.42 : spin === 'back' ? 0.92 : smash ? 1.12 : 1.04, way * (TABLE.half + TABLE.back));
  const [t1, t2, h1, h2] = smash ? [0.25, 0.23, 0.01, 0.05] : high ? [0.7, 0.64, 0.66, 0.34] : spin === 'top' ? [0.42, 0.31, 0.25, 0.05] : spin === 'back' ? [0.56, 0.54, 0.15, 0.08] : [0.46, 0.4, 0.2, 0.08];
  const pieces: Piece[] = [];
  let a = { ...from };
  if (o.serve) {
    const own = v3(from.x + (b.x - from.x) * 0.25, on, -way * 0.78);
    pieces.push({ a, b: own, sec: 0.2, arc: 0.02, curve: 0 });
    a = own;
  }
  pieces.push({ a, b, sec: t1 * o.pace, arc: o.serve ? 0.24 : h1, curve: -side * 0.22 }, { a: b, b: end, sec: t2 * o.pace, arc: h2, curve: 0 });
  return { pieces, sec: pieces.reduce((n, p) => n + p.sec, 0), end };
}

/** Where it is after `t` s; the last piece goes on. */
export function along({ pieces }: Path, t: number): Vec3 {
  let i = 0;
  while (i < pieces.length - 1 && t > pieces[i]!.sec) t -= pieces[i++]!.sec;
  const { a, b, sec, arc, curve } = pieces[i]!;
  const k = t / sec;
  const bow = 4 * k * (1 - k);
  return v3(mix(a.x, b.x, k) + curve * bow, mix(a.y, b.y, k) + arc * bow, mix(a.z, b.z, k));
}
/** When it bounces, s. */
export const bounces = ({ pieces }: Path): number[] => pieces.slice(0, -1).map((_, i) => pieces.slice(0, i + 1).reduce((n, p) => n + p.sec, 0));
