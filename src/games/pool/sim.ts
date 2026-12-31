import { T } from './rules.ts';

/** What the cloth and the cushions do: how a ball that slides and one that rolls lose speed, m/s2, and a spin sideways, rad/s2; what a cushion and another ball give back; and how balls rub. */
const F = { slide: 2.3, roll: 0.3, side: 9, wall: 0.78, ball: 0.955, grip: 0.055 } as const;
const JAW = 0.02;

/** `side`: one of the two in the middle of the long sides. */
export const HOLES = [[-1, -1], [1, -1], [-1, 1], [1, 1], [-1, 0], [1, 0]].map(([x, z]) => ({ x: x! * (T.x + (z ? 0.012 : 0.042)), z: z! * (T.z + 0.012), side: !z }));
/** The ends of the cushions, round: a ball may rattle between two of them. */
const JAWS = [-1, 1].flatMap((sx) => [-1, 1].flatMap((sz) => [
  { x: sx * (T.x + 0.02), z: sz * (T.z - 0.118) }, { x: sx * (T.x - 0.118), z: sz * (T.z + 0.02) }, { x: sx * (T.x + 0.02), z: sz * 0.108 },
]));

/** `team`: 8 is the black one, null the white. `wx`, `wy`, `wz`: how it turns, rad/s. `in`: s since it fell into a pocket; `walls`: how many cushions it met in this shot, and `by`: the last ball that hit it. */
export interface Ball { id: number; team: 0 | 1 | 8 | null; x: number; z: number; vx: number; vz: number; wx: number; wy: number; wz: number; in: number | null; hole: number; walls: number; by: number | null }
/** What a charm changes. `ghost`: whose balls the white one goes through. */
export interface Rules { big?: boolean; magnet?: boolean; ghost?: 0 | 1 | null; heavy?: boolean }
export interface Hear { hit?: (a: Ball, b: Ball, speed: number) => void; wall?: (b: Ball, speed: number) => void; pot?: (b: Ball) => void }

export const makeBall = (id: number, team: Ball['team'], x: number, z: number): Ball => ({ id, team, x, z, vx: 0, vz: 0, wx: 0, wy: 0, wz: 0, in: null, hole: 0, walls: 0, by: null });
export const stop = (b: Ball): void => { b.vx = b.vz = b.wx = b.wy = b.wz = 0; };
/** The way a cue goes that is turned so far: 0 is along -z, + is to the right. */
export const wayOf = (turn: number): { x: number; z: number } => ({ x: Math.sin(turn), z: -Math.cos(turn) });

/** The white ball is struck. `side`, `top`: where the cue meets it, -1..1, to the right and up. */
export function strike(c: Ball, turn: number, power: number, side: number, top: number): void {
  const d = wayOf(turn);
  const v = 0.3 + (T.most - 0.3) * power ** 1.35;
  const w = (v / T.r) * (top * 1.15 + 0.12);
  Object.assign(c, { vx: d.x * v, vz: d.z * v, wx: d.z * w, wz: -d.x * w, wy: -side * 0.86 * (v / T.r) });
}

/** One ball on the cloth: it slides until it turns as fast as it goes, and then rolls. Whether it moves. */
function alone(b: Ball, dt: number, r: Rules, hear: Hear): boolean {
  const R = T.r;
  const s = Math.hypot(b.vx, b.vz);
  const [ux, uz] = [b.vx + R * b.wz, b.vz - R * b.wx];
  const u = Math.hypot(ux, uz);
  if (s < 0.004 && u < 0.02 && Math.abs(b.wy) < 0.5) {
    if (s || u || b.wy) stop(b);
    return false;
  }
  if (u > 0.03) {
    const [ax, az] = [(-ux / u) * F.slide, (-uz / u) * F.slide];
    b.vx += ax * dt;
    b.vz += az * dt;
    b.wx -= (2.5 / R) * az * dt;
    b.wz += (2.5 / R) * ax * dt;
  } else {
    const k = Math.max(0, s - F.roll * dt * (s < 0.18 ? 1.5 : 1)) / (s || 1);
    b.vx *= k;
    b.vz *= k;
    b.wx = b.vz / R;
    b.wz = -b.vx / R;
  }
  b.wy -= Math.sign(b.wy) * Math.min(Math.abs(b.wy), F.side * dt);
  if (r.magnet && b.id) {
    for (const h of HOLES) {
      const [dx, dz] = [h.x - b.x, h.z - b.z];
      const d = Math.hypot(dx, dz);
      if (d < 0.24 && s > 0.05) { b.vx += (dx / d) * 1.7 * dt; b.vz += (dz / d) * 1.7 * dt; }
    }
  }
  b.x += b.vx * dt;
  b.z += b.vz * dt;

  const pot = T.pot * (r.big && b.id ? 1.42 : 1);
  const hole = HOLES.findIndex((h) => Math.hypot(h.x - b.x, h.z - b.z) < pot);
  if (hole >= 0) {
    b.in = 0;
    b.hole = hole;
    stop(b);
    hear.pot?.(b);
    return true;
  }
  for (const j of JAWS) {
    const [dx, dz] = [b.x - j.x, b.z - j.z];
    const d = Math.hypot(dx, dz);
    if (d >= R + JAW || d < 1e-6) continue;
    const [nx, nz] = [dx / d, dz / d];
    const c = b.vx * nx + b.vz * nz;
    b.x = j.x + nx * (R + JAW);
    b.z = j.z + nz * (R + JAW);
    if (c < 0) {
      b.vx -= nx * c * 1.6;
      b.vz -= nz * c * 1.6;
      hear.wall?.(b, -c * 0.6);
    }
  }
  if (HOLES.some((h) => Math.hypot(h.x - b.x, h.z - b.z) < T.mouth)) return true;
  if (Math.abs(b.x) > T.x - R) {
    const n = Math.sign(b.x);
    b.x = n * (T.x - R);
    if (b.vx * n > 0) {
      hear.wall?.(b, Math.abs(b.vx));
      b.walls++;
      b.vx *= -F.wall;
      b.vz -= b.vz * 0.12 + n * R * b.wy * 0.42;
      b.wy *= 0.6;
      b.wx *= 0.7;
      b.wz *= -0.2;
    }
  }
  if (Math.abs(b.z) > T.z - R) {
    const n = Math.sign(b.z);
    b.z = n * (T.z - R);
    if (b.vz * n > 0) {
      hear.wall?.(b, Math.abs(b.vz));
      b.walls++;
      b.vz *= -F.wall;
      b.vx -= b.vx * 0.12 - n * R * b.wy * 0.42;
      b.wy *= 0.6;
      b.wz *= 0.7;
      b.wx *= -0.2;
    }
  }
  return true;
}

function meet(a: Ball, b: Ball, r: Rules, hear: Hear): void {
  const R = T.r;
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  const d = Math.hypot(dx, dz);
  if (d > R * 2 || d < 1e-6) return;
  const [nx, nz] = [dx / d, dz / d];
  const lap = (R * 2 - d) / 2;
  a.x -= nx * lap;
  a.z -= nz * lap;
  b.x += nx * lap;
  b.z += nz * lap;
  const c = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
  if (c <= 0) return;
  const mass = a.id === 0 && r.heavy ? 3 : 1;
  const p = ((1 + F.ball) * c) / (1 / mass + 1);
  a.vx -= (p / mass) * nx;
  a.vz -= (p / mass) * nz;
  b.vx += p * nx;
  b.vz += p * nz;
  // They rub: a spin sideways throws the other one a little.
  const [tx, tz] = [-nz, nx];
  const t = (a.vx - b.vx) * tx + (a.vz - b.vz) * tz - R * (a.wy + b.wy);
  const q = Math.max(-F.grip * p, Math.min(F.grip * p, t * 0.5));
  a.vx -= q * tx;
  a.vz -= q * tz;
  b.vx += q * tx;
  b.vz += q * tz;
  if (b.id) b.by = a.id;
  else a.by = b.id;
  hear.hit?.(a, b, c);
}

/** One small step of all the balls. True while one moves. */
export function roll(all: readonly Ball[], dt: number, r: Rules, hear: Hear = {}): boolean {
  let moves = false;
  for (const b of all) if (b.in === null && alone(b, dt, r, hear)) moves = true;
  for (let i = 0; i < all.length; i++) {
    const a = all[i]!;
    for (let j = i + 1; j < all.length && a.in === null; j++) {
      const b = all[j]!;
      if (b.in !== null || (a.id === 0 && r.ghost != null && b.team === r.ghost)) continue;
      meet(a, b, r, hear);
    }
  }
  return moves;
}

type Spot = { x: number; z: number };
/** What a ball at `from` would meet on its way: another ball, and the way that one goes then; or a cushion. `not`: the balls it takes no notice of. */
export function meets(all: readonly Ball[], turn: number, from: Spot, not: (b: Ball) => boolean): { x: number; z: number; ball: Ball | null; out: Spot | null } {
  const d = wayOf(turn);
  let best = Infinity;
  let ball: Ball | null = null;
  for (const b of all) {
    if (b.in !== null || not(b)) continue;
    const [x, z] = [b.x - from.x, b.z - from.z];
    const [on, off] = [x * d.x + z * d.z, Math.abs(x * d.z - z * d.x)];
    if (on <= 0 || off >= T.r * 2) continue;
    const at = on - Math.sqrt(4 * T.r * T.r - off * off);
    if (at < best) [best, ball] = [at, b];
  }
  const to = (way: number, half: number, at: number): number => (way ? (Math.sign(way) * (half - T.r) - at) / way : Infinity);
  const wall = Math.min(to(d.x, T.x, from.x), to(d.z, T.z, from.z));
  if (!ball || wall < best) return { x: from.x + d.x * wall, z: from.z + d.z * wall, ball: null, out: null };
  const [x, z] = [from.x + d.x * best, from.z + d.z * best];
  const l = Math.hypot(ball.x - x, ball.z - z);
  return { x, z, ball, out: { x: (ball.x - x) / l, z: (ball.z - z) / l } };
}

/** Where the white ball goes after it met one at `m` that goes off by `out`, with the spin it has: a short look ahead, x and z by turns. */
export function after(c: Spot, m: Spot, out: Spot, shot: { turn: number; power: number; side: number; top: number }): number[] {
  const w = makeBall(0, null, 0, 0);
  strike(w, shot.turn, Math.max(0.35, shot.power || 0.4), shot.side, shot.top);
  const sec = Math.min(0.2, Math.hypot(m.x - c.x, m.z - c.z) / Math.hypot(w.vx, w.vz));
  for (let i = 0; i < 40; i++) { roll([w], sec / 40, {}); w.x = w.z = 0; }
  Object.assign(w, m);
  const n = w.vx * out.x + w.vz * out.z;
  w.vx -= n * out.x * 0.98;
  w.vz -= n * out.z * 0.98;
  const points = [m.x, m.z];
  for (let i = 0; i < 13; i++) {
    for (let j = 0; j < 6; j++) if (w.in === null) roll([w], 0.0062, {});
    points.push(w.x, w.z);
  }
  return points;
}
