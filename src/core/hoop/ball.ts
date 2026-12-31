import type { Vec3 } from '../vec.ts';

/** How high the ring is, its size and a ball's, m; how fast things fall, m/s2; and where the board is, behind the ring's middle, which is x = z = 0. */
export const HOOP = { high: 3.05, rim: 0.29, ball: 0.125, g: 9.8, board: -0.43 } as const;
/** A ball in the air. `rim`: it has touched the ring, the board or another ball; `floor`: it has been on the floor. */
export interface Fly { p: Vec3; v: Vec3; in: boolean; rim: boolean; floor: boolean }
export type Heard = 'board' | 'rim' | 'bounce' | 'in';

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));

/** One small step of a ball, off the board and the ring, through the net, and off the floor. `k`: how hard, 0..1. */
export function fly(b: Fly, dt: number, hear: (what: Heard, k: number) => void = () => {}): void {
  const { p, v } = b;
  const r = HOOP.ball;
  const was = p.y;
  v.y -= HOOP.g * dt;
  p.x += v.x * dt;
  p.y += v.y * dt;
  p.z += v.z * dt;
  if (Math.abs(p.x) < 0.9 + r * 0.6 && p.y > 2.86 && p.y < 3.98 + r && p.z - r < HOOP.board && p.z > HOOP.board - 0.2 && v.z < 0) {
    p.z = HOOP.board + r;
    hear('board', clamp(-v.z / 5, 0, 1));
    v.z *= -0.6;
    v.x *= 0.95;
    b.rim = true;
  }
  const out = Math.hypot(p.x, p.z);
  if (Math.abs(p.y - HOOP.high) < r + 0.03 && out > 1e-4) {
    const [cx, cz] = [(p.x / out) * HOOP.rim, (p.z / out) * HOOP.rim];
    const [dx, dy, dz] = [p.x - cx, p.y - HOOP.high, p.z - cz];
    const l = Math.hypot(dx, dy, dz);
    if (l < r + 0.02 && l > 1e-5) {
      const [nx, ny, nz] = [dx / l, dy / l, dz / l];
      Object.assign(p, { x: cx + nx * (r + 0.02), y: HOOP.high + ny * (r + 0.02), z: cz + nz * (r + 0.02) });
      const c = v.x * nx + v.y * ny + v.z * nz;
      if (c < 0) {
        v.x -= nx * c * 1.52;
        v.y -= ny * c * 1.52;
        v.z -= nz * c * 1.52;
        b.rim = true;
        if (c < -0.6) hear('rim', clamp(-c / 5, 0, 1));
      }
    }
  }
  if (!b.in && was >= HOOP.high && p.y < HOOP.high && Math.hypot(p.x, p.z) < HOOP.rim - 0.04) {
    b.in = true;
    hear('in', clamp(Math.abs(v.y) / 5, 0.6, 1.3));
  }
  if (b.in && p.y > HOOP.high - 0.46 && p.y < HOOP.high) {
    v.x *= Math.exp(-9 * dt);
    v.z *= Math.exp(-9 * dt);
    v.y = Math.max(v.y, -3.2);
  }
  if (p.y < r) {
    p.y = r;
    if (v.y < -0.7) {
      v.y *= -0.7;
      hear('bounce', clamp(v.y / 6, 0.1, 0.5));
    } else v.y = 0;
    v.x *= 0.92;
    v.z *= 0.92;
    b.floor = true;
  }
}

/** The speed that takes a ball from there to there in so many seconds. */
export const lob = (a: Vec3, b: Vec3, sec: number): Vec3 => ({ x: (b.x - a.x) / sec, y: (b.y - a.y + (HOOP.g / 2) * sec * sec) / sec, z: (b.z - a.z) / sec });
