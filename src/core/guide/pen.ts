/** What the moving pictures of the guide are drawn with: a small figure, a phone in its hand, and lines and arrows. See clips.ts. */

export const GUIDE_SIZE = { w: 220, h: 170 } as const;
/** What the colour numbers stand for; whoever draws picks the colours. */
export const PAINT = { ink: 0, shirt: 1, skin: 2, phone: 3, screen: 4, ghost: 5, hit: 6, lens: 7 } as const;
/** What the kinds stand for: a line, a filled shape and a filled circle (x, y, r). */
export const KIND = { line: 0, shape: 1, dot: 2 } as const;
/** kind, colour, opacity, line width, then numbers for the kind. From picture to picture only the values change, never what is there. */
export type Prim = [kind: number, paint: number, alpha: number, width: number, ...at: number[]];
export interface Clip { /** how long it goes round, ms */ ms: number; /** the moment that says most, for a still picture */ best: number; at(t: number): Prim[] }

export type V = readonly [number, number, number];
export type Paint = (typeof PAINT)[keyof typeof PAINT];
export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (a: V): V => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));
export const smooth = (u: number): number => { const c = clamp(u); return c * c * (3 - 2 * c); };
/** Up from 0 at `from` to 1, and down to 0 again at `to`, within `soft` of each. */
export const during = (t: number, from: number, to: number, soft = 0.05): number => smooth((t - from) / soft) * smooth((to - t) / soft);

/** Collects the drawing of one picture, as seen from `turn` degrees around the figure (0: from behind it). */
export class Pen {
  readonly prims: Prim[] = [];
  /** To the right in the picture. */
  readonly right: V;
  private readonly away: V;
  constructor(turn: number, private readonly scale: number, private readonly foot: readonly [number, number]) {
    const r = (turn * Math.PI) / 180;
    this.right = [Math.cos(r), 0, Math.sin(r)];
    this.away = [Math.sin(r), 0, -Math.cos(r)];
  }

  /** How much `n` faces the one who looks, 0 or less when turned away. */
  faces(n: V): number { return -dot(n, this.away); }

  private xy(p: V): [number, number] {
    const lift = p[1] + dot(p, this.away) * 0.18; // seen from a little above
    return [this.foot[0] + dot(p, this.right) * this.scale, this.foot[1] - lift * this.scale];
  }

  private put(kind: number, paint: Paint, alpha: number, width: number, at: number[]): void {
    this.prims.push([kind, paint, Math.round(clamp(alpha) * 100) / 100, width, ...at.map((v) => Math.round(v * 10) / 10)]);
  }
  line(paint: Paint, width: number, points: readonly V[], alpha = 1): void { this.put(KIND.line, paint, alpha, width, points.flatMap((p) => this.xy(p))); }
  shape(paint: Paint, points: readonly V[], alpha = 1, width = 0): void { this.put(KIND.shape, paint, alpha, width, points.flatMap((p) => this.xy(p))); }
  dot(paint: Paint, p: V, r: number, alpha = 1): void { this.put(KIND.dot, paint, alpha, 0, [...this.xy(p), r * this.scale]); }
}

/** A phone held at its lower end: `up` leads to its top edge, `face` is where the screen looks. */
export interface Held { hand: V; up: V; face: V }
export const PHONE = { long: 0.3, wide: 0.15, grip: 0.08 } as const;
/** `up` and `face` made square to each other, and what is to the side. */
export function axes(h: Held): { up: V; face: V; side: V } {
  const up = unit(h.up);
  const face = unit(add(h.face, up, -dot(h.face, up)));
  return { up, face, side: cross(up, face) };
}

export function phone(pen: Pen, h: Held, size = 1): void {
  const { up, face, side } = axes(h);
  const at = (u: number, s: number, f = 0): V => add(add(add(h.hand, up, (u * PHONE.long - PHONE.grip) * size), side, s * PHONE.wide * size), face, f * size);
  const plate = (f: number, by = 0): V[] => [at(by / 2, -0.5 + by, f), at(1 - by / 2, -0.5 + by, f), at(1 - by / 2, 0.5 - by, f), at(by / 2, 0.5 - by, f)];
  const seen = clamp(pen.faces(face) * 5);
  pen.shape(PAINT.phone, plate(-0.012), 1, 4);
  pen.shape(PAINT.phone, plate(0.012), 1, 4);
  pen.shape(PAINT.screen, plate(0.016, 0.1), seen);
  // The camera at the top of the back says which side and which end this is.
  pen.dot(PAINT.lens, at(0.86, -0.22, -0.016), 0.022 * size, clamp(-pen.faces(face) * 5));
  pen.dot(PAINT.lens, at(0.68, -0.22, -0.016), 0.022 * size, clamp(-pen.faces(face) * 5));
}

/** The racket that the phone is the handle of. */
export function racket(pen: Pen, h: Held, alpha = 0.75): void {
  const { up, side } = axes(h);
  const mid = add(h.hand, up, 0.55);
  const ring: V[] = Array.from({ length: 21 }, (_, i) => add(add(mid, up, 0.17 * Math.cos((i * Math.PI) / 10)), side, 0.13 * Math.sin((i * Math.PI) / 10)));
  pen.line(PAINT.ghost, 3, [add(h.hand, up, PHONE.long - PHONE.grip), add(h.hand, up, 0.38)], alpha);
  pen.line(PAINT.ghost, 3, ring, alpha);
  for (const k of [-0.06, 0, 0.06]) {
    pen.line(PAINT.ghost, 1, [add(add(mid, side, k), up, -0.14), add(add(mid, side, k), up, 0.14)], alpha * 0.7);
    pen.line(PAINT.ghost, 1, [add(add(mid, up, k * 1.3), side, -0.11), add(add(mid, up, k * 1.3), side, 0.11)], alpha * 0.7);
  }
}

export const SHOULDER = { left: [-0.12, 0.8, 0], right: [0.12, 0.8, 0] } as const satisfies Record<string, V>;
export const ARM = { upper: 0.18, fore: 0.17 } as const;
/** `hand` no further from the shoulder than the arm is long. */
export function inReach(side: keyof typeof SHOULDER, hand: V): V {
  const s = SHOULDER[side];
  const to = add(hand, s, -1);
  const d = Math.hypot(...to);
  const most = ARM.upper + ARM.fore - 0.005;
  return d <= most ? hand : add(s, to, most / d);
}
export function arm(pen: Pen, side: keyof typeof SHOULDER, hand: V): void {
  const s = SHOULDER[side];
  const to = add(hand, s, -1);
  const d = clamp(Math.hypot(...to), 0.05, ARM.upper + ARM.fore - 0.004);
  const along = unit(to);
  const a = (ARM.upper ** 2 - ARM.fore ** 2 + d * d) / (2 * d);
  const hint: V = [side === 'right' ? 0.5 : -0.5, -1, 0.3];
  const out = unit(add(hint, along, -dot(hint, along)));
  const elbow = add(add(s, along, a), out, Math.sqrt(Math.max(0, ARM.upper ** 2 - a * a)));
  pen.line(PAINT.shirt, 9, [s, elbow]);
  pen.line(PAINT.skin, 7, [elbow, hand]);
}
export function body(pen: Pen): void {
  pen.line(PAINT.ink, 2, [[-0.3, 0, 0], [0.3, 0, 0]], 0.3);
  for (const x of [-1, 1]) pen.line(PAINT.ink, 8, [[x * 0.05, 0.47, 0], [x * 0.08, 0.25, -0.02], [x * 0.1, 0.01, 0]]);
  pen.shape(PAINT.shirt, [SHOULDER.left, SHOULDER.right, [0.07, 0.48, 0], [-0.07, 0.48, 0]], 1, 9);
  pen.dot(PAINT.skin, [0, 0.94, 0], 0.085);
}
export const fist = (pen: Pen, hand: V, r = 0.035): void => pen.dot(PAINT.skin, hand, r);

/** Two short waves on either side of the phone: it buzzes. */
export function buzz(pen: Pen, h: Held, alpha: number, t: number): void {
  const { up } = axes(h);
  const across = unit(add(pen.right, up, -dot(pen.right, up)));
  const mid = add(h.hand, up, PHONE.long / 2 - PHONE.grip + 0.02 + 0.006 * Math.sin(t * 150));
  for (const s of [-1, 1]) for (const out of [0.13, 0.17]) {
    pen.line(PAINT.hit, 3, [-1, -0.5, 0, 0.5, 1].map((k) => add(add(mid, up, k * 0.06), across, s * (out - 0.03 * k * k))), alpha);
  }
}

/** A curve through the keys, each a time and what is there then. */
export function through<K extends string>(keys: readonly (readonly [number, Record<K, V>])[], t: number): Record<K, V> {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1]![0]) i++;
  const [t0, a] = keys[i]!;
  const [t1, b] = keys[i + 1]!;
  const before = keys[Math.max(0, i - 1)]!;
  const after = keys[Math.min(keys.length - 1, i + 2)]!;
  const u = clamp((t - t0) / (t1 - t0));
  const span = t1 - t0;
  const out = {} as Record<K, V>;
  for (const k of Object.keys(a) as K[]) {
    out[k] = [0, 1, 2].map((c) => {
      const p = a[k][c]!;
      const q = b[k][c]!;
      // Flat where it rests, else the slope of the neighbours.
      const m0 = i === 0 || p === before[1][k][c] ? 0 : ((q - before[1][k][c]!) / (t1 - before[0])) * span;
      const m1 = i === keys.length - 2 || q === after[1][k][c] ? 0 : ((after[1][k][c]! - p) / (after[0] - t0)) * span;
      return (2 * u ** 3 - 3 * u * u + 1) * p + (u ** 3 - 2 * u * u + u) * m0 + (-2 * u ** 3 + 3 * u * u) * q + (u ** 3 - u * u) * m1;
    }) as unknown as V;
  }
  return out;
}

export type Move = readonly (readonly [number, { hand: V; up: V; face: V }])[];
export function heldIn(move: Move, t: number): Held {
  const k = through(move, t);
  return { ...k, hand: inReach('right', k.hand) };
}

/** A hand around the lower end of the phone, seen from near, and the phone. */
export function grasp(pen: Pen, h: Held, up: V, flat: V, size = 1): void {
  pen.line(PAINT.shirt, 26, [[-0.32, -0.26, 0], [-0.2, -0.17, 0]]);
  pen.line(PAINT.skin, 20, [[-0.18, -0.15, 0], [-0.02, -0.03, 0]]);
  phone(pen, h, size);
  for (const k of [-0.05, -0.015, 0.02, 0.055]) pen.line(PAINT.skin, 7.5, [add(add([0, 0, 0.05], up, k), flat, -0.085 * size), add(add([0, 0, 0.05], up, k + 0.004), flat, 0.075 * size)]);
}

/** The figure from its right side, facing right in the picture. */
export const fromSide = (): Pen => new Pen(-72, 118, [66, 150]);
/** `h` in the right hand of a figure, and what the other hand does; whatever lies behind it is drawn before. */
export function holding(pen: Pen, h: Held, other: V = [-0.2, 0.6, -0.18]): void {
  arm(pen, 'left', other);
  body(pen);
  arm(pen, 'right', h.hand);
  phone(pen, h);
  fist(pen, h.hand);
}
export const held = (move: Move, t: number): Held => heldIn(move, clamp(t));
export const topEnd = (h: Held, more = 0): V => add(h.hand, axes(h).up, PHONE.long - PHONE.grip + more);
/** An arrow from `a` to `b`. */
export function arrow(pen: Pen, a: V, b: V, alpha: number): void {
  const to = unit(add(b, a, -1));
  const wide = unit([-to[1] * pen.right[0], Math.hypot(to[0], to[2]) || 1, -to[1] * pen.right[2]]);
  pen.line(PAINT.hit, 4, [a, b], alpha);
  pen.line(PAINT.hit, 4, [add(add(b, to, -0.055), wide, 0.045), b, add(add(b, to, -0.055), wide, -0.045)], alpha);
}
/** A flame that stands on `p`. */
export function flame(pen: Pen, p: V, t: number, alpha: number, size = 1): void {
  const lean = 0.012 * Math.sin(t * 50);
  const at = (x: number, y: number): V => add(add(p, pen.right, x * size), [0, y * size, 0]);
  pen.shape(PAINT.hit, [at(0, 0), at(0.028, 0.03), at(0.024, 0.06), at(lean, 0.13), at(-0.024, 0.06), at(-0.028, 0.03)], alpha, 2);
}
/** Where the tip of a phone has just been. */
export function trail(pen: Pen, move: Move, t: number, from: number, to: number): void {
  const at = Array.from({ length: 9 }, (_, i) => topEnd(held(move, clamp(t - i * 0.01, from, to)), 0.05));
  at.slice(1).forEach((p, i) => pen.line(PAINT.hit, 4, [at[i]!, p], during(t, from, to + 0.06, 0.03) * 0.7 * (1 - i / 8)));
}
