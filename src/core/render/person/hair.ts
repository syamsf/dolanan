import { SKULL, BODY, CROWN } from './bones.ts';
import { carve, egg, melt, mix, rope, smooth, within, type Bead, type Clay } from './clay.ts';
import type { Hair } from './cast.ts';

const DEG = Math.PI / 180;
/** Four numbers for a place on a lock of hair: degrees round from the front to the right, degrees up, how far off the skull and how thick, m. */
type Curl = readonly [round: number, up: number, off: number, thick: number];
/** A place on the skull. */
function on([round, up, off, thick]: Curl): Bead {
  const [a, e] = [round * DEG, up * DEG];
  return [Math.sin(a) * Math.cos(e) * (0.168 + off), SKULL[1] + Math.sin(e) * (0.178 + off), SKULL[2] - Math.cos(a) * Math.cos(e) * (0.178 + off), thick];
}

/** The locks of each style. Under a helmet there are none on top. */
const LOCKS: Record<Hair, (add: (...curls: Curl[]) => void, addClay: (c: Clay) => void, helmet: boolean) => void> = {
  swept(add, _, helmet) {
    if (!helmet) {
      add([-34, 72, 0.012, 0.03], [-4, 58, 0.05, 0.04], [26, 43, 0.052, 0.032], [47, 28, 0.034, 0.018], [58, 18, 0.03, 0.004]);
      add([-40, 66, 0.012, 0.03], [-16, 49, 0.046, 0.036], [8, 35, 0.048, 0.026], [26, 23, 0.034, 0.013], [36, 16, 0.034, 0.003]);
      add([-44, 60, 0.012, 0.026], [-32, 44, 0.036, 0.03], [-15, 30, 0.036, 0.02], [0, 20, 0.03, 0.01], [8, 14, 0.032, 0.003]);
      add([-10, 86, 0.02, 0.04], [30, 74, 0.052, 0.04], [62, 58, 0.056, 0.028], [84, 46, 0.062, 0.005]);
      add([100, 80, 0.02, 0.04], [128, 68, 0.052, 0.036], [150, 54, 0.054, 0.024], [166, 44, 0.064, 0.004]);
      add([-120, 82, 0.02, 0.04], [-105, 66, 0.044, 0.036], [-98, 48, 0.044, 0.024], [-96, 36, 0.052, 0.004]);
    }
    add([-50, 62, 0.01, 0.026], [-62, 40, 0.026, 0.03], [-68, 18, 0.02, 0.02], [-70, 0, 0.014, 0.009], [-71, -8, 0.013, 0.003]);
    add([58, 50, 0.01, 0.026], [70, 30, 0.026, 0.03], [74, 10, 0.018, 0.018], [73, -5, 0.013, 0.008], [72, -12, 0.012, 0.003]);
    for (let a = 92; a < 92 + 7 * 29; a += 29) add([a - 8, 66, 0.012, 0.03], [a, 42, 0.03, 0.04], [a + 6, 12, 0.026, 0.034], [a + 5, -14, 0.016, 0.022], [a + 2, -34, 0.014, 0.005]);
  },
  tail(add, _, helmet) {
    for (let i = 0; i < 11; i++) { // combed back to where it is tied
      const a = -78 + i * 15.6;
      add([a, 34 + 14 * Math.cos(a * DEG), 0.004, 0.018], [a * 1.15, 62, 0.02, 0.026], [180 - (180 - Math.abs(a) * 1.3) * 0.35 * Math.sign(a || 1), 66, 0.024, 0.024], [180, 44, 0.02, 0.02]);
    }
    for (const s of [-1, 1]) {
      add([s * 92, 20, 0.004, 0.024], [s * 125, 34, 0.018, 0.03], [s * 160, 42, 0.02, 0.024]);
      add([s * 118, -14, 0, 0.022], [s * 142, 10, 0.014, 0.03], [s * 168, 34, 0.02, 0.022]);
    }
    if (helmet) return;
    add([-26, 66, 0.012, 0.024], [-44, 46, 0.034, 0.024], [-60, 22, 0.03, 0.017], [-68, 0, 0.024, 0.011], [-69, -18, 0.022, 0.003]);
    add([-20, 66, 0.012, 0.024], [8, 50, 0.04, 0.026], [36, 31, 0.036, 0.019], [55, 12, 0.03, 0.012], [64, -8, 0.026, 0.003]);
  },
  curls(_, addClay, helmet) {
    const N = 92;
    for (let i = 0; i < N; i++) {
      const up = Math.asin(1 - (1.42 * (i + 0.5)) / N) / DEG;
      const round = ((i * 180 * (3 - Math.sqrt(5))) % 360) - 180;
      const line = 38 * Math.cos(round * DEG) + (Math.abs(round) < 95 ? 0 : -30);
      if (up < line || (helmet && up > 35)) continue;
      const [x, y, z, r] = on([round, up, 0.026 + 0.012 * Math.sin(i * 3.1), 0.036 + 0.009 * Math.sin(i * 7.3)]);
      addClay(egg([x, y, z], [r, r, r]));
    }
  },
  bob(add, addClay, helmet) {
    if (!helmet) {
      for (let a = -46; a < 47; a += 11.5) add([a * 0.55, 76, 0.012, 0.026], [a * 0.85, 54, 0.036, 0.028], [a, 34, 0.036, 0.022], [a * 1.03, 19, 0.028, 0.012], [a * 1.04, 15, 0.026, 0.005]);
    }
    for (let i = 0; i < 13; i++) {
      const a = 58 + i * 20.3;
      const [x, y, z] = on([a, -24, 0.03, 0]);
      const end = (out: number, down: number, thick: number): Bead => [x * out, y - down, z * out, thick];
      addClay(rope([on([a, 82, 0.014, 0.034]), on([a, 28, 0.032, 0.036]), on([a, 0, 0.034, 0.036]), end(1.04, 0.03, 0.032), end(0.96, 0.082, 0.02), end(0.9, 0.096, 0.006)]));
    }
  },
};
/** How far below the middle of the skull the hair goes in the neck, m. */
const LOW: Record<Hair, number> = { swept: 0.13, tail: 0.09, curls: 0.12, bob: 0.13 };

/** A cap with a hairline, and locks on it. */
export function hairClay(style: Hair, helmet: boolean): Clay {
  const r = style === 'tail' ? 0.01 : 0;
  const cap = egg(SKULL, [0.19 - r, 0.2 - r, 0.2 - r]);
  const face = egg([0, BODY.skull - 0.05, -0.2], [0.155, 0.158, 0.17]);
  const inside = egg([0, BODY.skull + 0.006, 0.008], [0.196, 0.208, 0.208]);
  const locks: Clay[] = [];
  LOCKS[style]((...curls) => { locks.push(rope(curls.map(on))); }, (c) => { locks.push(c); }, helmet);
  const [, y0, z0] = CROWN;
  const tail = style !== 'tail' ? null : rope([
    [0, y0, z0 - 0.02, 0.03], [0, y0 + 0.012, z0 + 0.045, 0.036], [0, y0 - 0.05, z0 + 0.1, 0.05],
    [0.004, y0 - 0.16, z0 + 0.112, 0.05], [0, y0 - 0.27, z0 + 0.1, 0.034], [-0.004, y0 - 0.35, z0 + 0.085, 0.006],
  ]);
  const soft = style === 'curls' ? 0.012 : 0.011;
  return (x, y, z) => {
    const line = BODY.skull - mix(-0.01, LOW[style], smooth(-0.05, 0.1, z)); // over the ears in front, down to the neck behind
    let d = within(carve(cap(x, y, z), face(x, y, z), 0.035), line - y, 0.03);
    for (const l of locks) d = melt(d, l(x, y, z), soft);
    if (helmet) d = Math.max(d, inside(x, y, z));
    return tail ? Math.min(d, tail(x, y, z)) : d;
  };
}
