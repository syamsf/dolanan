import { add, arm, arrow, axes, body, buzz, clamp, cross, during, fist, fromSide, grasp, held, holding, PAINT, Pen, phone, smooth, topEnd, trail, unit, type Clip, type Held, type Move, type Prim, type V } from './pen.ts';

/** The movements of the twelve things of a run in Last Shell, and of the bell. */

const UPRIGHT = { hand: [0.12, 0.7, -0.24], up: [0, 0.85, -0.5], face: [0, 0.5, 0.85] } as const satisfies Held;
const LEVEL = { hand: [0.12, 0.62, -0.26], up: [0, 0, -1], face: [0, 1, 0] } as const satisfies Held;
const FLICKED = { hand: [0.12, 0.7, -0.25], up: [0, 0.85, -0.5], face: [0, 0.5, 0.85] } as const satisfies Held;
const DOWN = { hand: [0.12, 0.495, -0.4], up: [0, 0, -1], face: [0, 1, 0] } as const satisfies Held;
const STANDS = { hand: [0.1, 0.66, -0.26], up: [0, 1, -0.05], face: [0, 0.05, 1] } as const satisfies Held;
const TIPPED = { hand: [0.1, 0.74, -0.24], up: [0, -0.12, -1], face: [0, 1, -0.12] } as const satisfies Held;
const LAID: Move = [[0, UPRIGHT], [0.14, UPRIGHT], [0.42, DOWN], [0.84, DOWN], [1, UPRIGHT]];
const POURED: Move = [[0, STANDS], [0.12, STANDS], [0.36, TIPPED], [0.82, TIPPED], [1, STANDS]];
const PUSHED: Move = [
  [0, { hand: [0.12, 0.68, -0.1], up: [0, 0, -1], face: [0, 1, 0] }], [0.14, { hand: [0.12, 0.68, -0.1], up: [0, 0, -1], face: [0, 1, 0] }], [0.42, { hand: [0.1, 0.7, -0.31], up: [0, 0, -1], face: [0, 1, 0] }],
  [0.72, { hand: [0.1, 0.7, -0.31], up: [0, 0, -1], face: [0, 1, 0] }], [1, { hand: [0.12, 0.68, -0.1], up: [0, 0, -1], face: [0, 1, 0] }],
];
const FLUNG: Move = [[0, LEVEL], [0.34, { ...LEVEL, up: [0, -0.12, -1], face: [0, 1, -0.12] }], [0.44, FLICKED], [0.74, FLICKED], [1, LEVEL]];

const table = (pen: Pen): void => {
  pen.line(PAINT.ink, 4, [[0.12, 0.46, -0.32], [0.12, 0.46, -1.1]], 0.5);
  pen.line(PAINT.ink, 4, [[0.12, 0.46, -1], [0.12, 0, -1]], 0.5);
};
const square = (at: V, r: number, turn = 0): V[] => [0, 1, 2, 3].map((i): V => add(at, [0, r * Math.sin(turn + (i * Math.PI) / 2), r * Math.cos(turn + (i * Math.PI) / 2)]));

/** Laid down flat on the table; a cloth falls over what lies there. */
function lay(t: number): Prim[] {
  const pen = fromSide();
  const h = held(LAID, t);
  const falls = smooth((t - 0.44) / 0.2) * smooth((1 - t) / 0.08);
  const y = 0.92 - 0.38 * falls;
  table(pen);
  holding(pen, h);
  pen.line(PAINT.hit, 5, [-0.3, -0.18, -0.09, 0, 0.09, 0.18, 0.3].map((z): V => [0.12, y - 0.55 * z * z * (0.4 + falls), -0.52 + z * (0.55 + 0.3 * falls)]), during(t, 0.4, 0.97, 0.08));
  arrow(pen, [0.12, 0.98, -0.72], [0.12, 0.72, -0.72], during(t, 0.1, 0.42));
  buzz(pen, h, during(t, 0.68, 0.84), t);
  return pen.prims;
}

/** The hand and the phone alone: to the right again and again; only that way counts. */
function driver(t: number): Prim[] {
  const pen = new Pen(0, 190, [100, 128]);
  const u = (t * 2) % 1;
  const right = smooth((u - 0.08) / 0.34) * smooth((0.95 - u) / 0.32);
  const r = (-10 + 50 * right) * (Math.PI / 180);
  const up = unit([0.1, 1, 0]);
  const flat = cross(up, [0, 0, 1]);
  const h: Held = { hand: [0, 0, 0], up, face: [flat[0] * Math.sin(r), flat[1] * Math.sin(r), Math.cos(r)] };
  grasp(pen, h, up, flat, 1.35);
  const round = Array.from({ length: 13 }, (_, i): V => {
    const a = (0.85 - 0.7 * (i / 12)) * Math.PI;
    return add(add([0, 0, 0], up, 0.44 + 0.035 * Math.sin(a)), flat, 0.16 * Math.cos(a));
  });
  const [end, on] = [round[12]!, during(u, 0.06, 0.5)];
  pen.line(PAINT.hit, 4, round, on);
  pen.line(PAINT.hit, 4, [add(add(end, flat, -0.055), up, 0.03), end, add(add(end, flat, -0.05), up, -0.035)], on);
  return pen.prims;
}

/** The phone is a closed glass with shells in it: up and down. */
function shaker(t: number): Prim[] {
  const pen = fromSide();
  const going = during(t, 0.02, 0.98, 0.06);
  const beat = Math.sin(t * 5 * 2 * Math.PI);
  const h: Held = { hand: [0.1, 0.7 + 0.085 * going * beat, -0.26], up: [0, 1, -0.12], face: [0, 0.12, 1] };
  const { up, face } = axes(h);
  const at = (u: number, f: number): V => add(add(h.hand, up, u), face, f);
  holding(pen, h);
  pen.line(PAINT.ghost, 3, [at(0.27, -0.105), at(-0.1, -0.09), at(-0.1, 0.09), at(0.27, 0.105), at(0.27, -0.105)], 0.85);
  for (const k of [-1, 0, 1]) pen.line(PAINT.hit, 7, [at(0.03 - 0.07 * going * beat * (1 + 0.3 * k), 0.055 * k), at(0.12 - 0.07 * going * beat * (1 + 0.3 * k), 0.055 * k + 0.012)], 0.9);
  arrow(pen, [0.1, 0.72, -0.56], [0.1, 0.9, -0.56], 0.25 + 0.75 * going);
  arrow(pen, [0.1, 0.68, -0.56], [0.1, 0.5, -0.56], 0.25 + 0.75 * going);
  return pen.prims;
}

/** One push forward, and it is kept there: the shell is in. */
function spare(t: number): Prim[] {
  const pen = fromSide();
  const h = held(PUSHED, t);
  const back = Math.min(-0.42, topEnd(h, 0.02)[2]);
  // The gun, belly up, open to this side.
  pen.line(PAINT.ghost, 14, [[0.1, 0.7, -0.76], [0.1, 0.7, -1.12]], 0.8);
  pen.line(PAINT.ghost, 5, [[0.1, 0.78, -0.76], [0.1, 0.78, -1.12]], 0.8);
  pen.line(PAINT.hit, 9, [[0.1, 0.7, back - 0.02], [0.1, 0.7, back - 0.14]], during(t, 0.04, 0.9));
  holding(pen, h);
  arrow(pen, [0.1, 0.92, -0.42], [0.1, 0.92, -0.72], during(t, 0.12, 0.46));
  buzz(pen, h, during(t, 0.5, 0.68), t);
  return pen.prims;
}

/** The phone is the bottle: tipped forward, and it runs out at the top end. */
function oil(t: number): Prim[] {
  const pen = fromSide();
  const h = held(POURED, t);
  const { up, face } = axes(h);
  const at = (u: number, f: number): V => add(add(h.hand, up, u), face, f);
  const [tip, runs] = [at(0.38, 0), during(t, 0.36, 0.84, 0.05)];
  table(pen);
  pen.line(PAINT.ghost, 9, [[0.12, 0.52, -0.46], [0.12, 0.52, -1.04]], 0.8);
  pen.line(PAINT.hit, 5, [tip, [tip[0], tip[1] - (tip[1] - 0.54) * smooth((t - 0.34) / 0.1), tip[2]]], runs);
  holding(pen, h);
  pen.line(PAINT.ghost, 3, [at(0.38, -0.012), at(0.24, -0.03), at(0.18, -0.085), at(-0.1, -0.085), at(-0.1, 0.085), at(0.18, 0.085), at(0.24, 0.03), at(0.38, 0.012)], 0.85);
  arrow(pen, [0.12, 1, -0.5], [0.12, 0.92, -0.78], during(t, 0.1, 0.44));
  return pen.prims;
}

/** Shaken a little, and thrown with a flick: it rolls over the table. */
function dice(t: number): Prim[] {
  const pen = fromSide();
  const at = held(FLUNG, t);
  const shakes = 0.02 * during(t, 0.03, 0.33, 0.05) * Math.sin(t * 90);
  const h: Held = { ...at, hand: add(at.hand, [0, shakes, 0]) };
  const u = clamp((t - 0.4) / 0.34);
  const start = topEnd(held(FLUNG, 0.4), 0.05);
  const die: V = u === 0 ? topEnd(h, 0.05) : [0.12, u < 0.4 ? start[1] + (0.51 - start[1]) * (u / 0.4) ** 2 : 0.51 + 0.12 * Math.abs(Math.sin(((u - 0.4) / 0.6) * 2 * Math.PI)) * (1 - u), start[2] - 0.5 * (1 - (1 - u) ** 2)];
  const seen = during(t, 0.03, 0.92, 0.06);
  table(pen);
  holding(pen, h);
  trail(pen, FLUNG, t, 0.35, 0.46);
  pen.shape(PAINT.hit, square(die, 0.055, Math.PI / 4 + (1 - (1 - u) ** 2) * 2 * Math.PI), seen, 3);
  pen.dot(PAINT.lens, die, 0.014, seen);
  arrow(pen, [0.12, 0.26, -0.56], [0.12, 0.42, -0.56], during(t, 0.3, 0.56));
  return pen.prims;
}

/** Seen from the front: the phone goes away from the other hand, and the bag between them comes open. */
function bag(t: number): Prim[] {
  const pen = new Pen(-166, 122, [112, 156]);
  const wide = smooth((t - 0.16) / 0.42) * smooth((1 - t) / 0.16);
  const h: Held = { hand: [0.06 + 0.24 * wide, 0.66, -0.26], up: [0.1, 0.9, -0.4], face: [0, 0.4, 0.9] };
  const left: V = [-0.1 - 0.06 * wide, 0.68, -0.26];
  body(pen);
  arm(pen, 'left', left);
  const [from, to] = [add(left, [0, 0, -0.03]), add(h.hand, [0, 0.02, -0.03])];
  const sag = 0.26 - 0.06 * wide;
  pen.shape(PAINT.ghost, [from, add(from, [-0.02, -sag * 0.6, 0]), add(from, [0.05, -sag, 0]), add(to, [-0.05, -sag, 0]), add(to, [0.02, -sag * 0.6, 0]), to], 0.85, 4);
  fist(pen, left);
  arm(pen, 'right', h.hand);
  phone(pen, h);
  fist(pen, h.hand);
  arrow(pen, [0, 0.32, -0.4], [0.32, 0.32, -0.4], during(t, 0.1, 0.6));
  return pen.prims;
}

/** Swung from side to side like a bell, which it rings: seen from the front. */
function bell(t: number): Prim[] {
  const pen = new Pen(-166, 122, [112, 156]);
  const swing = Math.sin(t * 3 * 2 * Math.PI) * smooth(t / 0.06) * smooth((1 - t) / 0.12);
  const h: Held = { hand: [0.12 + 0.1 * swing, 0.8, -0.3], up: [0.55 * swing, 0.85, -0.2], face: [0, 0.2, 0.95] };
  body(pen);
  arm(pen, 'left', [-0.2, 0.6, -0.18]);
  const at = (down: number, out: number): V => add(h.hand, [-0.55 * swing * down + out, -down, -0.03]);
  pen.shape(PAINT.ghost, [at(0.09, -0.025), at(0.17, -0.05), at(0.235, -0.085), at(0.235, 0.085), at(0.17, 0.05), at(0.09, 0.025)], 0.9, 4);
  pen.dot(PAINT.hit, at(0.255, -0.06 * swing), 0.017, 1);
  arm(pen, 'right', h.hand);
  phone(pen, h);
  fist(pen, h.hand);
  arrow(pen, [0.02, 0.36, -0.4], [0.32, 0.36, -0.4], during(t, 0.04, 0.8));
  arrow(pen, [0.24, 0.3, -0.4], [-0.06, 0.3, -0.4], during(t, 0.04, 0.8));
  return pen.prims;
}

/** Seen from the front: `up`: how high over the table, and what comes under it. */
function sideways(t: number, flat: boolean, lines: (pen: Pen, done: number, x: number) => void): Prim[] {
  const pen = new Pen(-166, 122, [112, 156]);
  const done = smooth((t - 0.04) / 0.8) * smooth((1 - t) / 0.08);
  const x = 0.08 + 0.13 * Math.sin(t * 4 * 2 * Math.PI);
  const h: Held = flat ? { hand: [x, 0.53, -0.26], up: [0, 0.15, -1], face: [0, 1, 0.15] } : { hand: [x, 0.62 + 0.03 * Math.sin(t * 8 * 2 * Math.PI), -0.26], up: [-0.2, 0.5, -0.8], face: [0, 0.85, 0.5] };
  body(pen);
  arm(pen, 'left', [-0.2, 0.56, -0.2]);
  lines(pen, done, x);
  arm(pen, 'right', h.hand);
  phone(pen, h);
  fist(pen, h.hand);
  arrow(pen, [0.12, 0.24, -0.4], [0.34, 0.24, -0.4], 0.8);
  arrow(pen, [0.04, 0.24, -0.4], [-0.18, 0.24, -0.4], 0.8);
  return pen.prims;
}
/** Flat on the paper from side to side, and a picture comes. */
const carbon = (t: number): Prim[] => sideways(t, true, (pen, done) => {
  pen.shape(PAINT.ghost, [[-0.2, 0.42, -0.5], [0.34, 0.42, -0.5], [0.34, 0.5, -0.24], [-0.2, 0.5, -0.24]], 0.6, 3);
  for (const k of [0, 1, 2, 3, 4]) pen.line(PAINT.shirt, 3, [[-0.15 + 0.1 * k, 0.43, -0.48], [-0.12 + 0.1 * k, 0.49, -0.26]], clamp(done * 5 - k));
});
/** Like a pen, and a line comes behind it. */
const chalk = (t: number): Prim[] => sideways(t, false, (pen, done) => {
  pen.line(PAINT.ghost, 22, [[-0.24, 0.46, -0.5], [0.4, 0.46, -0.5]], 0.85);
  const at = Array.from({ length: 22 }, (_, i): V => { const k = Math.min(i / 21, done); return [-0.17 + 0.5 * k, 0.455 + 0.05 * Math.sin(k * 26), -0.52]; });
  pen.line(PAINT.hit, 5, at);
});

/** A flick, and a cloud flies forward. */
function chili(t: number): Prim[] {
  const pen = fromSide();
  const h = held(FLUNG, t);
  const u = clamp((t - 0.41) / 0.36);
  const from = topEnd(held(FLUNG, 0.42), 0.03);
  holding(pen, h);
  trail(pen, FLUNG, t, 0.35, 0.46);
  for (let k = 0; k < 9; k++) {
    const [far, high] = [0.32 + 0.045 * ((k * 5) % 9), 0.1 * Math.sin(k * 2.4)];
    pen.dot(PAINT.hit, add(from, [0, high * u + 0.08 * u, -far * u]), 0.018 + 0.03 * u * (0.6 + 0.4 * Math.sin(k)), during(t, 0.41, 0.8, 0.06) * (1 - 0.6 * u));
  }
  arrow(pen, [0.12, 0.3, -0.5], [0.12, 0.44, -0.72], during(t, 0.28, 0.56));
  return pen.prims;
}

/** No phone can feel a squeeze: the thumb presses the screen, and stays. */
function doll(t: number): Prim[] {
  const pen = new Pen(0, 190, [84, 128]);
  const up = unit([0.1, 1, 0]);
  const flat = cross(up, [0, 0, 1]);
  const pressed = smooth((t - 0.14) / 0.12) * smooth((0.9 - t) / 0.12);
  const q = pressed * (0.6 + 0.4 * Math.sin((t - 0.2) * 6 * Math.PI));
  grasp(pen, { hand: [0, 0, 0], up, face: [0, 0, 1] }, up, flat, 1.35);
  const spot = add(add([0, 0, 0.1], up, 0.16), flat, 0.005);
  pen.dot(PAINT.hit, spot, 0.05 + 0.035 * pressed, 0.3 * pressed);
  pen.line(PAINT.skin, 15, [[0.13, -0.02, 0.1], add([0.1, 0.09, 0.1], add(spot, [0.1, 0.09, 0.1], -1), 0.35 * (1 - pressed)), add(spot, [0.05 * (1 - pressed), 0.02 * (1 - pressed), 0])]);
  // The doll beside it, squeezed.
  const [w, y]: [number, number] = [1 - 0.35 * q, 1 + 0.2 * q];
  const at = (x: number, h: number): V => [0.42 + x * w, 0.06 + h * y, 0];
  for (const s of [-1, 1]) {
    pen.line(PAINT.skin, 6, [at(s * 0.045, 0.14), at(s * 0.11, 0.07 + 0.05 * q)]);
    pen.line(PAINT.skin, 6, [at(s * 0.03, 0.02), at(s * 0.045, -0.07)]);
  }
  pen.shape(PAINT.shirt, [at(-0.035, 0.17), at(0.035, 0.17), at(0.065, 0.01), at(-0.065, 0.01)], 1, 5);
  pen.dot(PAINT.skin, at(0, 0.24), 0.062);
  pen.dot(PAINT.hit, at(-0.055, 0.29), 0.022);
  pen.dot(PAINT.hit, at(0.055, 0.29), 0.022);
  return pen.prims;
}

export const TWELVE_CLIPS = {
  bell: { ms: 3000, best: 0.42, at: bell },
  mirror: { ms: 3400, best: 0.5, at: lay },
  cracker: { ms: 3400, best: 0.5, at: lay },
  driver: { ms: 2800, best: 0.18, at: driver },
  shaker: { ms: 3000, best: 0.05, at: shaker },
  spare: { ms: 3000, best: 0.4, at: spare },
  oil: { ms: 3400, best: 0.55, at: oil },
  dice: { ms: 3200, best: 0.5, at: dice },
  bag: { ms: 3000, best: 0.45, at: bag },
  carbon: { ms: 3200, best: 0.55, at: carbon },
  chili: { ms: 2800, best: 0.55, at: chili },
  doll: { ms: 3000, best: 0.5, at: doll },
  chalk: { ms: 3200, best: 0.6, at: chalk },
} as const satisfies Record<string, Clip>;
