import type { Rng } from '../../core/rng.ts';
import type { Vec3 } from '../../core/vec.ts';
import { B, BASES, FIELD, KINDS, type Level, type Pitch } from './rules.ts';

const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
const gauss = (rng: Rng): number => (rng() + rng() + rng() - 1.5) * 1.15;
/** One step of a ball, s. */
const H = 1 / 60;
/** Where the bat meets it. */
export const MEET: Vec3 = { x: 0, y: 0.82, z: 0 };

/** How a ball leaves the bat: how fast, how steep and which way, rad (+ = to the right); `q`: how well it was met. */
export interface Launch { v: number; up: number; turn: number; q: number }
/** A swing in vain; a bad pitch that was let go by; a good one that was. */
export type Swung = { is: 'miss' | 'take' | 'look' } | { is: 'ball'; l: Launch };
/** `off`: s from the right moment, or null for no swing; `power`: 0..1; `loft`: -1 down on it, 0 level, 1 up under it. */
export function bat(pitch: Pitch, off: number | null, power: number, loft: number, rng: Rng): Swung {
  const bad = pitch === 'bad';
  if (off === null) return { is: bad ? 'take' : 'look' };
  const a = Math.abs(off);
  if (a > (bad ? B.perfect * 0.6 : B.edge)) return { is: 'miss' };
  const j = (): number => rng() * 2 - 1;
  // Only just touched, or a bad one: anywhere beside the field.
  if (a > B.good || bad) return { is: 'ball', l: { v: 10 + 9 * rng(), up: 0.4 + rng() * 0.7, turn: (Math.sign(off) || 1) * (0.85 + rng() * 0.5), q: 0.2 } };
  const q = a <= B.perfect ? 1 : Math.max(0.25, 1 - (0.62 * (a - B.perfect)) / (B.good - B.perfect));
  const up = (loft > 0 ? 0.56 : loft < 0 ? 0.02 : 0.28) + j() * 0.06 + (1 - q) * j() * 0.55;
  const turn = (off / B.good) * 0.58 + j() * 0.07;
  return { is: 'ball', l: { v: (B.soft + (B.hard - B.soft) * clamp(power)) * (0.55 + 0.45 * q), up: Math.max(-0.12, up), turn, q } };
}

export interface Path {
  /** every 1/60 s */
  at: Vec3[];
  /** when it comes down first, s, and how far it came by then, m */
  down: number;
  far: number;
  /** over the fence; when it came off the fence; beside the lines */
  home: boolean;
  wall: number | null;
  foul: boolean;
}
/** The lines go out at this angle to both sides, rad. */
export const HALF = Math.PI / 4;
const angle = (p: { x: number; z: number }): number => Math.abs(Math.atan2(p.x, -p.z));

/** The whole way of a ball that nobody stops. The same launch is always the same way: another screen works it out anew. */
export function pathFrom(from: Vec3, l: Launch): Path {
  const p = { ...from };
  const c = Math.cos(l.up) * l.v;
  const v = { x: Math.sin(l.turn) * c, y: Math.sin(l.up) * l.v, z: -Math.cos(l.turn) * c };
  const at: Vec3[] = [{ ...p }];
  let [down, far, home, wall]: [number, number, boolean, number | null] = [-1, 0, false, null];
  for (let i = 1; i < 60 * 9; i++) {
    const a = B.air * Math.hypot(v.x, v.y, v.z);
    v.x -= a * v.x * H; v.y -= (B.g + a * v.y) * H; v.z -= a * v.z * H;
    p.x += v.x * H; p.y += v.y * H; p.z += v.z * H;
    if (p.y < 0.05) {
      p.y = 0.05;
      if (down < 0) { down = i * H; far = Math.hypot(p.x, p.z); }
      if (v.y < -1) { v.y *= -B.bounce; v.x *= B.grip; v.z *= B.grip; } else { // it rolls
        v.y = 0;
        const r = Math.hypot(v.x, v.z);
        const k = Math.max(0, r - B.roll * H) / (r || 1);
        v.x *= k; v.z *= k;
      }
    }
    const R = Math.hypot(p.x, p.z);
    if (!home && R > B.fence && p.z < 0 && angle(p) < HALF) {
      if (p.y > B.wall) home = true;
      else {
        const [nx, nz] = [p.x / R, p.z / R];
        const out = v.x * nx + v.z * nz;
        if (out > 0) {
          v.x -= 1.4 * out * nx; v.z -= 1.4 * out * nz;
          p.x = nx * (B.fence - 0.05); p.z = nz * (B.fence - 0.05);
          wall ??= i * H;
          if (down < 0) far = B.fence;
        }
      }
    }
    at.push({ ...p });
    if (down >= 0 && (home || Math.hypot(v.x, v.y, v.z) < 0.05)) break;
  }
  if (down < 0) { down = at.length * H; far = Math.hypot(p.x, p.z); }
  const first = at[Math.min(at.length - 1, Math.round(down * 60))]!;
  return { at, down, far, home, wall, foul: !home && wall === null && angle(first) > HALF + 0.01 };
}
export function on(p: Path, t: number): Vec3 {
  const i = clamp(t * 60, 0, p.at.length - 1);
  const [a, b] = [p.at[Math.floor(i)]!, p.at[Math.min(p.at.length - 1, Math.floor(i) + 1)]!];
  const k = i - Math.floor(i);
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k };
}

/** When a runner is so many bases on, s. */
export const baseAt = (n: number): number => B.off + (n * B.base) / B.run;
export type Bases = readonly [boolean, boolean, boolean];
export interface Play {
  path: Path;
  /** who gets to it, where and when; null: nobody has to */
  by: number | null;
  spot: Vec3;
  t: number;
  /** caught before it came down */
  caught: boolean;
  /** how many bases the batter gets; 0: out */
  bases: number;
  /** where they throw it, when it is there, when the batter is there, and how close that was, s */
  to: number;
  there: number;
  runner: number;
  close: number;
  runs: number;
  outs: number;
  /** who stands on first, second and third after it, and how far everybody went who was on a base */
  on: Bases;
  move: number;
  /** until all of it is over, s */
  seconds: number;
}
/** Everything that comes of a ball in play. `was`: who is on first, second, third. */
export function playOut(path: Path, was: Bases, outs: number): Play {
  const base = { path, by: null, caught: false, to: 0, there: 0, runner: 0, close: 9, runs: 0, outs: 0, bases: 0, on: was, move: 0 };
  if (path.foul) return { ...base, spot: on(path, path.down), t: path.down, seconds: path.down + 0.5 };
  if (path.home) return { ...base, spot: on(path, 9), t: path.down, bases: 4, runs: was.filter(Boolean).length + 1, on: [false, false, false], move: 4, seconds: Math.max(path.down + 1, 5.2) };
  const { by, t, spot } = fielded(path);
  if (t < path.down) return { ...base, by, spot, t, caught: true, outs: 1, seconds: t + 1.3 };
  const ball = (n: number): number => t + B.turn + (by > 2 ? 0.35 : 0) + Math.hypot(spot.x - BASES[n]!.x, spot.z - BASES[n]!.z) / B.throws;
  // Nobody runs for second when it would be close.
  const room = [0, 0, 0.5, 0.1];
  let bases = 0;
  while (bases < 3 && baseAt(bases + 1) < ball(bases + 1) + room[bases + 1]!) bases++;
  const out = bases === 0;
  const move = out ? 1 : bases;
  const [there, runner] = [ball(move), baseAt(move)];
  const next: [boolean, boolean, boolean] = [false, false, false];
  let runs = 0;
  if (!out || outs + 1 < B.outs) was.forEach((w, i) => { if (!w) return; if (i + 1 + move >= 4) runs++; else next[i + move] = true; });
  if (!out) next[bases - 1] = true;
  return { path, by, spot, t, caught: false, bases, to: move, there, runner, close: Math.abs(there - runner), runs, outs: out ? 1 : 0, on: next, move, seconds: Math.max(there, runner) + 1.1 };
}
/** Who of the six gets to it first. */
function fielded(path: Path): { by: number; t: number; spot: Vec3 } {
  for (let i = 6; i < path.at.length + 600; i++) {
    const s = i * H;
    const p = on(path, s);
    if (p.y > B.high) continue;
    const by = FIELD.findIndex((f, k) => Math.hypot(p.x - f.x, p.z - f.z) <= (s < 0.9 ? B.reach * 0.7 : B.reach) + Math.max(0, s - B.sees - (k ? 0 : 0.12)) * B.field * (k > 2 ? 1.18 : 1));
    if (by >= 0) return { by, t: s, spot: p };
  }
  return { by: 4, t: path.at.length * H + 9, spot: path.at.at(-1)! };
}
/** Three bad ones: to first base, and only those go on who have to. */
export const walk = ([a, b, c]: Bases): { on: Bases; runs: number } => ({ on: [true, a || b, (a && b) || c], runs: a && b && c ? 1 : 0 });
/** In the contest. */
export const pointsFor = (p: Path): number => (p.foul ? 0 : p.home ? 5 : p.far >= B.rings[2] ? 3 : p.far >= B.rings[1] ? 2 : p.far >= B.rings[0] ? 1 : 0);

/** What a computer does with a pitch. `was`: the one before: a change is harder to time, the same one again easier. `well`: how well it was thrown, 0..1. */
export function theirSwing(pitch: Pitch, was: Pitch | null, lv: Level, rng: Rng, well = 0.5): { off: number | null; power: number; loft: number } {
  const power = 0.3 + 0.62 * rng();
  const r = rng();
  const loft = r < 0.4 ? 1 : r < 0.82 ? 0 : -1;
  if (pitch === 'bad') return { off: rng() < lv.chase * (0.7 + 0.6 * well) ? gauss(rng) * 0.09 : null, power, loft };
  if (rng() < 0.08) return { off: null, power, loft };
  return { off: gauss(rng) * lv.off * (pitch === 'slow' ? 1.2 : pitch === 'curve' ? 1.15 : 1) * (was === null ? 1 : was !== pitch ? 1.3 : 0.75) * (0.68 + 0.64 * well), power, loft };
}
/** `careful`: another bad one would be a walk. */
export function theirPitch(lv: Level, careful: boolean, rng: Rng): Pitch {
  const w = lv.mix.map((x, i) => (i === 3 && careful ? x * 0.35 : x));
  let r = rng() * w.reduce((a, b) => a + b);
  return KINDS.find((_, i) => (r -= w[i]!) <= 0) ?? 'fast';
}
/** How long a pitch takes that was thrown so well, s. */
export const flightOf = (pitch: Pitch, well: number): number => B.fly[pitch] * (1 + (0.45 - well) * B.quicker);
/**
 * Where the ball is, `s` of the time from the hand to the plate (past 1: on, to the catcher). It comes quickly and is slower at the plate, so that a swing a little early or late still
 * meets it near there.
 */
export function pathOf(pitch: Pitch, from: Vec3, s: number): Vec3 {
  const to = pitch === 'bad' ? { x: 0.85, y: 0.45, z: 0 } : MEET;
  const T = B.fly[pitch];
  const arc = 4.9 * T * T * (pitch === 'slow' ? 0.9 : 0.55);
  const k = s < 1 ? 1 - (1 - Math.max(0, s)) ** 1.5 : Math.min(1.3, 1 + (s - 1) * 0.7);
  const bend = pitch === 'curve' ? 1.25 * Math.sin(Math.PI * Math.min(1, k)) * (1 - 0.35 * k) : pitch === 'bad' ? 0.25 * Math.sin(Math.PI * k) : 0;
  return { x: from.x + (to.x - from.x) * k + bend, y: from.y + (to.y - from.y) * k + arc * k * (1 - k), z: from.z + (to.z - from.z) * k };
}
