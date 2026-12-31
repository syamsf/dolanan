import { far, type Course, type Spot, type Tree } from './course.ts';
import { BALL, CLUB, CUP, ON, SEA, type Club, type Lie } from './rules.ts';

/** `back`: how much it spins back, and `side`: how much to the right, which bends it. `dry`: where it last was on land; `bumps`: how often it came down. */
export interface Shot { x: number; y: number; z: number; vx: number; vy: number; vz: number; back: number; side: number; flies: boolean; done: 'still' | 'cup' | 'water' | null; t: number; dry: Spot; bumps: number; flag: boolean; tree: boolean; rim: boolean }
export type Heard = 'bounce' | 'sand' | 'splash' | 'cup' | 'flag' | 'leaves' | 'rim';

const G = 9.8;
const DRAG = 0.0052;
const LIFT = 0.0021;
/** So much of the slope pulls a rolling ball, m/s2. */
const PULL = 7;
const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));

type Ground = Pick<Course, 'high' | 'slope' | 'lie' | 'box'> & { trees: readonly Tree[]; pin: Course['pin'] };
const level = (lie: Lie): Ground => ({ high: () => 0, slope: () => ({ x: 0, z: 0 }), lie: () => lie, trees: [], pin: { x: 999, z: 999, y: 0 }, box: { x0: -400, x1: 400, z0: -400, z1: 400 } });
const fresh = (o: Partial<Shot>): Shot => ({ x: 0, y: BALL + 0.01, z: 0, vx: 0, vy: 0, vz: 0, back: 0, side: 0, flies: true, done: null, t: 0, dry: { x: 0, z: 0 }, bumps: 0, flag: false, tree: false, rim: false, ...o });

const tops = new Map<Club, number>();
/** The speed of a full swing, so that each club goes as far as it says, m/s. */
function topOf(club: Club): number {
  const known = tops.get(club);
  if (known) return known;
  const k = CLUB[club];
  const flat = level(club === 'putter' ? 'green' : 'fairway');
  let [lo, hi] = [1, 90];
  for (let i = 0; i < 22; i++) {
    const v = (lo + hi) / 2;
    const s = fresh({ vy: Math.sin(k.up) * v, vz: -Math.cos(k.up) * v, back: k.back, flies: club !== 'putter' });
    for (let n = 0; n < 4000 && !s.done; n++) step(flat, s, 0.01, { x: 0, z: 0 });
    if (-s.z < k.far) lo = v;
    else hi = v;
  }
  tops.set(club, (lo + hi) / 2);
  return (lo + hi) / 2;
}

/** `turn`: 0 is along -z, + to the right; `power`: 0..1.12; `bend`: -1..1; `back`: it is to spin back. */
export function hit(c: Course, at: Spot, club: Club, turn: number, power: number, bend = 0, back = false): Shot {
  const k = CLUB[club];
  const lie = c.lie(at.x, at.z);
  const v = topOf(club) * Math.sqrt(Math.max(0.0004, power * ON[lie].full * (club === 'wedge' && lie === 'bunker' ? 1.5 : 1)));
  const a = turn + bend * 0.07;
  return fresh({
    x: at.x, y: c.high(at.x, at.z) + BALL + 0.01, z: at.z, vx: Math.sin(a) * Math.cos(k.up) * v, vy: Math.sin(k.up) * v, vz: -Math.cos(a) * Math.cos(k.up) * v,
    back: k.back + (back ? 1.7 : 0), side: bend, flies: club !== 'putter', dry: { ...at },
  });
}

/** Into the tree tops, and into the flag. */
function strikes(c: Ground, s: Shot, was: Spot, ground: number, hear?: (h: Heard, k: number) => void): void {
  if (!s.tree) {
    for (const t of c.trees) {
      const r = (t.palm ? 1.1 : 1.75) * t.size;
      if (Math.hypot(s.x - t.x, s.z - t.z) >= r || Math.abs(s.y - (c.high(t.x, t.z) + (t.palm ? 4.6 : 3.4) * t.size)) >= r) continue;
      s.tree = true;
      s.vx *= 0.28;
      s.vz *= 0.28;
      s.vy *= 0.4;
      hear?.('leaves', 1);
      break;
    }
  }
  const { pin } = c;
  if (s.flag || s.y >= pin.y + 2.3 || s.y <= ground) return;
  const [dx, dz] = [s.x - was.x, s.z - was.z];
  const k = clamp(((pin.x - was.x) * dx + (pin.z - was.z) * dz) / (dx * dx + dz * dz || 1));
  if (Math.hypot(was.x + dx * k - pin.x, was.z + dz * k - pin.z) >= 0.11) return;
  s.flag = true;
  Object.assign(s, { x: was.x, z: was.z, vx: s.vx * -0.1, vz: s.vz * -0.1, vy: s.vy * 0.3 });
  hear?.('flag', 1);
}

function flies(c: Ground, s: Shot, dt: number, wind: Spot, hear?: (h: Heard, k: number) => void): void {
  // Near the ground, just after the hit, there is little wind.
  const blow = 2.1 * Math.min(1, s.t * 2);
  const [rx, rz] = [s.vx - wind.x * blow, s.vz - wind.z * blow];
  const sp = Math.hypot(rx, s.vy, rz);
  const flat = Math.hypot(s.vx, s.vz) || 1;
  const bend = s.side * 3.4 * Math.min(1, s.t) * Math.min(1, flat / 14);
  const lift = LIFT * Math.min(1.5, s.back) * flat * flat * 0.9 * Math.exp(-s.t * 0.12);
  const [ax, az] = [-DRAG * sp * rx - (s.vz / flat) * bend, -DRAG * sp * rz + (s.vx / flat) * bend];
  s.vx += ax * dt;
  s.vz += az * dt;
  s.vy += (-G - DRAG * sp * s.vy + lift) * dt;
  const was = { x: s.x, z: s.z };
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  s.z += s.vz * dt;
  const h = c.high(s.x, s.z);
  strikes(c, s, was, h, hear);
  const lie = c.lie(s.x, s.z);
  if (s.y <= h + BALL) {
    if (lie === 'water' || h < SEA) {
      s.y = Math.max(s.y, SEA);
      s.done = 'water';
      hear?.('splash', 1);
      return;
    }
    lands(c, s, lie, h, hear);
  }
  if (h > SEA && lie !== 'water') s.dry = { x: s.x, z: s.z };
  else if (s.y < SEA) {
    s.done = 'water';
    hear?.('splash', 1);
  }
}
function lands(c: Ground, s: Shot, lie: Lie, h: number, hear?: (h: Heard, k: number) => void): void {
  const o = ON[lie];
  const g = c.slope(s.x, s.z);
  const n = Math.hypot(g.x, 1, g.z);
  const [nx, ny, nz] = [-g.x / n, 1 / n, -g.z / n];
  const into = s.vx * nx + s.vy * ny + s.vz * nz;
  s.y = h + BALL;
  if (into >= 0) return;
  const up = -o.up * (s.bumps ? 0.9 : 1) * into;
  const soft = lie === 'green' || lie === 'fringe' ? 1 : 0.45;
  const keep = s.bumps === 0 ? Math.max(s.back > 2 ? -0.24 : 0.12, o.go - s.back * 0.24 * soft) : o.go;
  s.vx = (s.vx - nx * into) * keep + nx * up;
  s.vy = (s.vy - ny * into) * keep + ny * up;
  s.vz = (s.vz - nz * into) * keep + nz * up;
  s.bumps++;
  s.side *= 0.2;
  hear?.(lie === 'bunker' ? 'sand' : 'bounce', clamp(-into / 9));
  if (up < 0.75) { s.flies = false; s.vy = 0; }
}

function rolls(c: Ground, s: Shot, dt: number, hear?: (h: Heard, k: number) => void): void {
  const lie = c.lie(s.x, s.z);
  if (lie === 'water') {
    s.done = 'water';
    hear?.('splash', 1);
    return;
  }
  const g = c.slope(s.x, s.z);
  const sp = Math.hypot(s.vx, s.vz);
  const slows = ON[lie].roll;
  s.dry = { x: s.x, z: s.z };
  s.vx -= g.x * PULL * dt;
  s.vz -= g.z * PULL * dt;
  const n = Math.hypot(s.vx, s.vz);
  const k = Math.max(0, n - slows * dt) / (n || 1);
  s.vx *= k;
  s.vz *= k;
  s.x += s.vx * dt;
  s.z += s.vz * dt;
  s.y = c.high(s.x, s.z) + BALL;
  const { pin } = c;
  const d = Math.hypot(s.x - pin.x, s.z - pin.z);
  if (d < CUP) {
    if (sp < 2.7 * (1 - 0.45 * (d / CUP))) {
      Object.assign(s, { done: 'cup', x: pin.x, z: pin.z });
      hear?.('cup', 1);
      return;
    }
    if (!s.rim) { // too fast: round the rim, and on
      s.rim = true;
      const a = 0.5 * Math.sign(s.vx * (pin.z - s.z) - s.vz * (pin.x - s.x) || 1);
      const [ca, sa] = [Math.cos(a), Math.sin(a)];
      [s.vx, s.vz] = [(s.vx * ca - s.vz * sa) * 0.6, (s.vx * sa + s.vz * ca) * 0.6];
      hear?.('rim', 1);
    }
  }
  if ((sp < 0.09 && Math.hypot(g.x, g.z) * PULL < slows * 0.98) || s.t > 30) s.done = 'still';
}

export function step(c: Ground, s: Shot, dt: number, wind: Spot, hear?: (h: Heard, k: number) => void): void {
  if (s.done) return;
  s.t += dt;
  if (s.flies) flies(c, s, dt, wind, hear);
  else rolls(c, s, dt, hear);
  const b = c.box;
  if (!s.done && (s.x < b.x0 || s.x > b.x1 || s.z < b.z0 || s.z > b.z1)) s.done = 'water';
}
/** To the end. */
export function run(c: Course, s: Shot, wind: Spot, dt = 0.02): Shot {
  for (let i = 0; i < 1700 && !s.done; i++) step(c, s, dt, wind);
  return s;
}

export interface Way { turn: number; power: number; left: number }
/** The way and the power that end nearest to a place, by trying: one try each time it is asked, as each takes a while. `left`: how far from it the best one ends, m. */
export function* solving(c: Course, at: Spot, club: Club, to: Spot, wind: Spot, tries: number): Generator<Way, Way> {
  const want = far(at, to);
  const goal = Math.atan2(to.x - at.x, -(to.z - at.z));
  let turn = goal;
  let power = clamp(want / (CLUB[club].far * ON[c.lie(at.x, at.z)].full), 0.02, 1.08);
  let best: Way = { turn, power, left: Infinity };
  for (let i = 0; i < tries; i++) {
    const s = run(c, hit(c, at, club, turn, power), wind);
    const e = s.done === 'cup' ? to : s;
    const left = far(e, to) + (s.done === 'water' ? 30 : 0);
    if (left < best.left) best = { turn, power, left };
    if (left < 0.12) break;
    yield best;
    const went = Math.atan2(e.x - at.x, -(e.z - at.z));
    turn += clamp(Math.atan2(Math.sin(goal - went), Math.cos(goal - went)), -0.3, 0.3) * 0.9;
    power = clamp(power * clamp(want / Math.max(0.3, far(at, e)), 0.6, 1.6) ** 0.9, 0.012, 1.1);
  }
  return best;
}
export function solve(c: Course, at: Spot, club: Club, to: Spot, wind: Spot, tries = 9): Way {
  const all = solving(c, at, club, to, wind, tries);
  for (;;) { const r = all.next(); if (r.done) return r.value; }
}

/** The shortest club that gets there. */
export function advise(c: Course, at: Spot, to: Spot): Club {
  const lie = c.lie(at.x, at.z);
  const d = far(at, to);
  if (lie === 'green' || (lie === 'fringe' && d < 12)) return 'putter';
  if (lie === 'bunker') return d < 40 ? 'wedge' : 'iron';
  const f = ON[lie].full * 0.98;
  return d < CLUB.wedge.far * f ? 'wedge' : d < CLUB.iron.far * f ? 'iron' : 'wood';
}
/** Where to aim from there: the pin, or the bend of the fairway on the way to it. */
export function goalOf(c: Course, at: Spot): Spot {
  const d = far(at, c.pin);
  const most = CLUB.wood.far * ON[c.lie(at.x, at.z)].full;
  if (d < most * 0.93 && (c.def.par < 4 || d < 88)) return c.pin;
  let to: Spot = c.pin;
  for (const [x, z] of c.def.way) {
    const l = far(at, { x, z });
    if (l > 40 && l < most * 0.95 && far({ x, z }, c.pin) < d - 20) to = { x, z };
  }
  return to;
}
