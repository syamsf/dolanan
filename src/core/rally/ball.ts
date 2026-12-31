import { v3, type Vec3 } from '../vec.ts';

/** A court for two against two with paddles, m: half as wide and half as long, how high the net is, and how much of its speed a ball keeps in a bounce. */
export interface Court { x: number; z: number; net: number; bounce: number; /** this near to the net the ball has to bounce first; 0: nowhere */ kitchen: number; /** glass at the ends and a fence along the sides */ walls: boolean }
export type Spin = 'top' | 'slice' | 'flat';
/** What the ball meets, `t` s after it was hit. `over`: it leaves over the fence. */
export interface Met { t: number; is: 'floor' | 'glass' | 'fence' | 'net' | 'over'; p: Vec3 }
/** The whole way of a ball until it lies still, a place every TICK s. */
export interface Flight { pts: Vec3[]; met: Met[] }

/** Lighter than on earth, so that there is time to see it come. */
const G = 8.6;
export const TICK = 1 / 120;
export const BALL = 0.055;
/** The glass is this high, and the ends with the fence on top of it; the first bit of the sides, seen from the ends, is glass too. */
export const WALL = { glass: 2.6, high: 3.4, short: 2.6 } as const;
const LONGEST = 760;

const pull = (spin: Spin): number => G * (spin === 'top' ? 1.22 : spin === 'slice' ? 0.94 : 1);
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;

/** Worked out when it is hit: from then on everybody knows where it will be. */
export function fly(from: Vec3, speed: Vec3, c: Court, spin: Spin = 'flat'): Flight {
  const [p, v] = [{ ...from }, { ...speed }];
  const pts = [{ ...p }];
  const met: Met[] = [];
  let [g, floors, out, dead] = [pull(spin), 0, false, 0];
  const note = (is: Met['is'], t: number): void => { met.push({ t, is, p: { ...p } }); };
  for (let n = 1; n < LONGEST && floors < 4; n++) {
    const t = n * TICK;
    const [z0, y0] = [p.z, p.y];
    v.y -= g * TICK;
    p.x += v.x * TICK;
    p.y += v.y * TICK;
    p.z += v.z * TICK;
    if (z0 * p.z < 0 && !dead && Math.abs(p.x) < c.x + 0.4 && mix(y0, p.y, z0 / (z0 - p.z)) < c.net + BALL / 2) {
      p.z = z0 * 0.4 + Math.sign(z0) * 0.02;
      note('net', t);
      Object.assign(v, { x: v.x * 0.25, y: v.y * 0.3, z: -v.z * 0.09 });
      dead = t;
    }
    if (p.y < BALL && v.y < 0) {
      p.y = BALL;
      const first = ++floors === 1;
      note('floor', t);
      const keep = first && spin === 'top' ? 0.9 : first && spin === 'slice' ? 0.7 : 0.8;
      v.y *= -c.bounce * (first && spin === 'slice' ? 0.78 : 1);
      v.x *= keep;
      v.z *= keep;
      g = G;
    }
    if (c.walls && !out) {
      for (const [a, b, most] of [['x', 'z', c.x], ['z', 'x', c.z]] as const) {
        if (Math.abs(p[a]) <= most - BALL || p[a] * v[a] <= 0) continue;
        const solid = a === 'z' || Math.abs(p.z) > c.z - WALL.short;
        if (p.y > (solid ? WALL.high : WALL.glass)) {
          out = true;
          note('over', t);
          continue;
        }
        const fence = !solid || p.y > WALL.glass;
        p[a] = Math.sign(p[a]) * (most - BALL);
        note(fence ? 'fence' : 'glass', t);
        v[a] *= fence ? -0.45 : -0.74;
        v[b] *= 0.94;
      }
    }
    pts.push({ ...p });
    if (dead && t - dead > 1.1) break;
  }
  return { pts, met };
}

/** Where it is after `t` s. */
export function placeAt({ pts }: Flight, t: number): Vec3 {
  const n = Math.min(pts.length - 1, Math.max(0, t / TICK));
  const i = Math.min(Math.max(0, pts.length - 2), Math.floor(n));
  const [a, b, k] = [pts[i]!, pts[i + 1] ?? pts[i]!, n - i];
  return v3(mix(a.x, b.x, k), mix(a.y, b.y, k), mix(a.z, b.z, k));
}

/** The speed that brings it there in `sec`, or as much later as it takes to clear the net by `over`. */
export function throwTo(from: Vec3, to: Vec3, sec: number, spin: Spin, net: number, over = 0.12): Vec3 {
  const g = pull(spin);
  for (let t = sec; ; t += 0.02) {
    const v = v3((to.x - from.x) / t, (to.y - from.y) / t + (g * t) / 2, (to.z - from.z) / t);
    const at = -from.z / v.z;
    if (at <= 0 || t > 2.4 || from.y + v.y * at - (g * at * at) / 2 > net + over) return v;
  }
}

/** One flight after another, from where the first is at `t`. */
export function join(a: Flight, t: number, b: Flight): Flight {
  const n = Math.round(t / TICK);
  return { pts: [...a.pts.slice(0, n), ...b.pts], met: [...a.met.filter((m) => m.t <= t), ...b.met.map((m) => ({ ...m, t: m.t + n * TICK }))] };
}

/** A moment at which a player can hit it: over the head, in the air, off the floor, or off the glass. */
export interface Chance { t: number; p: Vec3; is: 'over' | 'air' | 'ground' | 'glass' }
/** How high over the head a ball is hit, m. */
const HIGH = 1.96;

/** `side`: 1 for the near half, -1 for the far one. `volley`: how far from the net somebody waits to hit it in the air, or null when it has to bounce, or nobody is there. */
export function chances(f: Flight, c: Court, side: 1 | -1, volley: number | null, mustBounce: boolean): Chance[] {
  const all: Chance[] = [];
  const [one, two] = f.met.filter((m) => m.is === 'floor');
  if (!one) return all;
  const wall = f.met.find((m) => (m.is === 'glass' || m.is === 'fence') && m.t > one.t);
  const end = Math.min(two?.t ?? 9, f.met.find((m) => m.is === 'over')?.t ?? 9);
  /** Nobody goes further back than this for one. */
  const deep = c.walls ? c.z : c.z + 1.1;
  const line = Math.max(c.kitchen + 0.12, 0.7);
  const at = (t: number): number => Math.round(t / TICK);
  if (!mustBounce) {
    for (let i = 1; i < at(one.t); i++) {
      const [q, p] = [f.pts[i - 1]!, f.pts[i]!];
      if (p.y < HIGH && q.y >= HIGH && p.z * side >= line && Math.abs(p.z) <= c.z - (c.walls ? 2 : 0.2)) {
        all.push({ t: i * TICK, p, is: 'over' });
        break;
      }
    }
    if (all.length === 0 && volley !== null) {
      const i = f.pts.findIndex((p, n) => n > 0 && n < at(one.t) && p.z * side >= Math.max(line, volley - 0.5));
      const p = f.pts[i];
      if (p && p.y > 0.42 && p.y < 1.9) all.push({ t: i * TICK, p, is: 'air' });
    }
  }
  /** Between these two, once it has come down to `want`, or two thirds of the way if it never does. */
  const pick = (from: number, to: number, want: number, is: Chance['is'], least: number): void => {
    if (to - from < least) return;
    let i = -1;
    for (let n = at(from + least); n < at(to - 0.05) && f.pts[n]; n++) {
      if (Math.abs(f.pts[n]!.z) > deep) { i = Math.max(at(from + 0.05), n - 1); break; }
      if (f.pts[n]!.y <= want && (f.pts[n + 1]?.y ?? -1) < f.pts[n]!.y) { i = n; break; }
    }
    if (i < 0) i = at(from + (to - from) * 0.62);
    const p = f.pts[i];
    if (p && p.y > 0.16) all.push({ t: i * TICK, p, is });
  };
  if (wall && wall.t < end) {
    if (Math.abs(placeAt(f, wall.t - 0.09).z) < c.z - 0.35) pick(one.t, wall.t - 0.05, 0.95, 'ground', 0.16);
    pick(wall.t, end, 0.85, 'glass', 0.12);
  } else pick(one.t, end, 0.82, 'ground', 0.12);
  return all.sort((a, b) => a.t - b.t);
}
