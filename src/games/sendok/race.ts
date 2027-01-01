import type { Rng } from '../../core/rng.ts';
import { S, SPOONS, type Ease, type Skill, type Way } from './rules.ts';

const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
const ease = (x: number): number => { const k = clamp(x); return k * k * (3 - 2 * k); };

/** `wait`: for the marble, in the relay; `go`: carries it; `pass`: hands it over; `lost`: it has fallen; `home`: back to the start with it; `put`: lays it on the spoon again. */
export type Does = 'wait' | 'turn' | 'go' | 'pass' | 'lost' | 'home' | 'put' | 'done';
export interface Racer {
  does: Does;
  /** s in it */
  t: number;
  /** m from the start of their part, and m/s */
  z: number;
  v: number;
  /** the marble: to the right and ahead, and how fast; how high it is off the spoon, and how fast it goes up */
  mx: number;
  my: number;
  ux: number;
  uy: number;
  h: number;
  uh: number;
  /** how the spoon is tilted now */
  tx: number;
  ty: number;
  drops: number;
  /** when they were over the line, s of the heat */
  done: number | null;
  /** it was at the rim, and has not come back yet; and where it left the spoon */
  rim: boolean;
  /** how long it has hung at the rim, s; and for how long it can */
  hung: number;
  ease: Ease;
  /** where they go back to with it */
  from: number;
  out: { x: number; y: number };
  /** where in a step; and how this one's head sways */
  step: number;
  a: number;
  b: number;
  /** of a computer: where it has seen the marble, and how its head shakes */
  sees: { x: number; y: number };
  shakes: { x: number; y: number };
}
export interface Input { walk: boolean; run: boolean; tx: number; ty: number; /** as a part of the usual speed */ pace?: number }
export type RaceEvent = 'step' | 'plank' | 'hop' | 'drop' | 'edge' | 'close' | 'home' | 'again' | 'done' | 'pass' | 'over';

export const racer = (rng: Rng, does: Does, ease: Ease = SPOONS.normal): Racer => ({
  hung: 0, ease, from: 0,
  does, t: 0, z: 0, v: 0, mx: 0, my: 0, ux: 0, uy: 0, h: 0, uh: 0, tx: 0, ty: 0, drops: 0, done: null, rim: false, out: { x: 0, y: 0 }, step: 0, a: rng() * 6, b: rng() * 6, sees: { x: 0, y: 0 }, shakes: { x: 0, y: 0 },
});

// ---- the way

/** How far to the right of the lane one is there, m: it begins and ends straight. */
export const aside = (way: Way, z: number, long: number): number => (way === 'cones' ? S.wide * Math.sin((Math.PI * 2 * z) / S.wave) * ease(z / 1.2) * ease((long - 0.4 - z) / 1.2) : 0);
/** How sharply it turns there, 1/m. */
export const bendAt = (way: Way, z: number, long: number): number => { const e = 0.05; return way === 'cones' ? (aside(way, z + e, long) - 2 * aside(way, z, long) + aside(way, z - e, long)) / (e * e) : 0; };
export const onPlank = (way: Way, z: number): boolean => way === 'wild' && z >= S.plank[0] && z <= S.plank[1];
/** How hard it blows there, from the left, 0..1. */
export const gustAt = (way: Way, z: number): number => (way === 'wild' && z > S.gust[0] && z < S.gust[1] ? Math.sin((Math.PI * (z - S.gust[0])) / (S.gust[1] - S.gust[0])) ** 0.6 : 0);

// ---- carrying it

/** `clock`: s of the heat; `long`: how far they carry it; `hands`: at the end it goes to another spoon. */
export function stepRacer(r: Racer, dt: number, i: Input, clock: number, rng: Rng, way: Way, long: number, hands = false): RaceEvent[] {
  const told: RaceEvent[] = [];
  const to = (d: Does): void => { r.does = d; r.t = 0; };
  r.t += dt;
  switch (r.does) {
    case 'wait': return told;
    case 'done': r.v = Math.max(0, r.v - S.brake * dt); r.z += r.v * dt; return told;
    case 'lost': r.v = Math.max(0, r.v - 6 * dt); if (r.t >= S.lost) { r.from = Math.max(0, r.z - r.ease.back); to('home'); told.push('home'); } return told;
    case 'home':
      r.v = Math.min(S.home, r.v + 9 * dt);
      r.z = Math.max(r.from, r.z - r.v * dt);
      if (r.z <= r.from) { r.v = 0; to('put'); }
      return told;
    case 'put':
      if (r.t < S.put) return told;
      Object.assign(r, { mx: 0, my: 0, ux: 0, uy: 0, h: 0, uh: 0, rim: false, hung: 0 });
      to('go');
      return ['again'];
    case 'turn': if (r.t >= S.turn) to('go'); break;
    default:
  }
  const passing = r.does === 'pass';
  const turning = r.does === 'turn';
  const want = passing || turning || !i.walk ? 0 : (i.run ? S.run : S.walk) * (i.pace ?? 1);
  const was = r.v;
  r.v = r.v < want ? Math.min(want, r.v + S.gain * dt) : Math.max(want, r.v - (passing ? 4 : S.brake) * dt);
  if (hands && !passing && long - r.z < 0.35) { to('pass'); told.push('pass'); }
  r.z = Math.min(hands ? long : Infinity, r.z + r.v * dt);
  r.tx = i.tx;
  r.ty = i.ty;
  rolls(r, dt, (r.v - was) / dt, clock, way, long, turning);
  if (r.v > 0.1 && (r.step += dt * (1.5 + r.v)) >= 1) told.push(...steps(r, rng, way));
  r.mx += r.ux * dt;
  r.my += r.uy * dt;
  const far = Math.hypot(r.mx, r.my);
  if (far < 0.93) r.hung = Math.max(0, r.hung - dt * 0.8);
  if (far > 0.86) r.rim = true;
  else if (r.rim && far < 0.55) { r.rim = false; told.push('close'); }
  if (far > 1 && r.h < 0.5) {
    if (passing && r.my > 0 && Math.abs(Math.atan2(r.mx, r.my)) < S.over && Math.hypot(r.ux, r.uy) < S.soft) { to('done'); told.push('over'); return told; }
    const [nx, ny] = [r.mx / far, r.my / far];
    const out = r.ux * nx + r.uy * ny;
    if (out < S.flies && r.hung < r.ease.hangs) { // it hangs there
      if (r.hung === 0) told.push('edge');
      r.hung += dt;
      Object.assign(r, { mx: nx, my: ny, ux: r.ux - nx * Math.max(0, out), uy: r.uy - ny * Math.max(0, out) });
    } else {
      r.out = { x: r.mx, y: r.my };
      r.drops++;
      to('lost');
      told.push('drop');
    }
  } else if (!hands && r.z >= long) { r.done = clock; to('done'); told.push('done'); }
  return told;
}
/** What the marble feels: the tilt, the bowl, the walk, the curve, and the wind. */
function rolls(r: Racer, dt: number, faster: number, clock: number, way: Way, long: number, turning: boolean): void {
  if (r.h > 0 || r.uh > 0) { // it is in the air
    r.uh -= S.fall * dt;
    r.h += r.uh * dt;
    if (r.h <= 0) { r.h = 0; r.uh = r.uh < -1.4 ? r.uh * -0.3 : 0; }
    return;
  }
  const sway = S.sway * (r.v / S.run) ** 2;
  const sx = sway * (0.6 * Math.sin(clock * 2.1 + r.a) + 0.4 * Math.sin(clock * 3.7 + r.b));
  const sy = sway * (0.6 * Math.sin(clock * 1.7 + r.b) + 0.4 * Math.sin(clock * 4.3 + r.a));
  const far = Math.hypot(r.mx, r.my);
  const back = far < 1e-6 ? 0 : (S.bowl * (far < S.flat ? far : S.flat * (1 - (0.72 * (far - S.flat)) / (1 - S.flat)))) / far;
  r.ux += (S.push * (r.tx + sx) - back * r.mx - S.drag * r.ux + S.blow * gustAt(way, r.z) - S.side * bendAt(way, r.z, long) * r.v * r.v + (turning ? 2.4 * Math.sin((Math.PI * r.t) / S.turn) : 0)) * dt;
  r.uy += (S.push * (r.ty + sy) - back * r.my - S.drag * r.uy - S.shove * faster) * dt;
}
/** A foot comes down. */
function steps(r: Racer, rng: Rng, way: Way): RaceEvent[] {
  r.step -= 1;
  const plank = onPlank(way, r.z);
  const hard = plank && r.v > S.safe;
  const jolt = S.jolt * (r.v / S.run) ** 2.2 * (hard ? 1.7 : 1);
  const a = rng() * Math.PI * 2;
  r.ux += Math.cos(a) * jolt;
  r.uy += Math.sin(a) * jolt;
  if (!hard) return [plank ? 'plank' : 'step'];
  r.uh = S.hop * (0.5 + (0.5 * r.v) / S.run);
  r.h = 0.001;
  return ['plank', 'hop'];
}

/** How somebody carries it who is a computer, or only pretends to be a person. */
export function pilot(r: Racer, k: Skill, dt: number, clock: number, rng: Rng, way: Way, long: number): Input {
  const [q, w] = [Math.min(1, dt / 0.2), Math.min(1, dt / 0.45)];
  const noise = k.shake * 2.2 * Math.sqrt(1 / 60 / Math.max(1e-4, dt)); // as much at any speed of the picture
  for (const [c, m] of [['x', r.mx], ['y', r.my]] as const) {
    r.sees[c] += (m - r.sees[c]) * q;
    r.shakes[c] += ((rng() * 2 - 1) * noise - r.shakes[c]) * w;
  }
  const { sees, shakes } = r;
  if (r.does === 'pass') return { walk: false, run: false, tx: -0.5 * sees.x - 0.08 * r.ux + shakes.x * 0.5, ty: r.t > 0.35 ? 0.22 + shakes.y * 0.4 : -0.4 * sees.y };
  const gust = gustAt(way, r.z);
  if (r.v > 0.2 && rng() < k.slip * (r.v > S.walk + 0.1 ? 1 : 0.35) * (gust > 0.3 ? 2 : 1) * dt) { // it stumbles
    const a = rng() * Math.PI * 2;
    r.ux += Math.cos(a) * 6.2;
    r.uy += Math.sin(a) * 6.2;
  }
  const far = Math.hypot(r.mx, r.my);
  const near = way === 'wild' && r.z > S.plank[0] - 0.9 && r.z < S.plank[1];
  const careful = near && Math.sin(r.a * 7.3 + r.drops) * 0.5 + 0.5 < k.care;
  const dares = Math.sin(clock * 0.9 + r.b * 3) * 0.5 + 0.5 < k.dare;
  const bend = bendAt(way, r.z, long);
  return {
    walk: far < 0.84 && (!careful || r.v < S.safe - 0.05), run: dares && far < 0.55 && !near && Math.abs(bendAt(way, r.z + 0.25, long)) < 0.6,
    tx: -0.36 * sees.x - 0.06 * r.ux - (S.blow / S.push) * gust * 0.8 + (S.side / S.push) * bend * r.v * r.v * k.care + shakes.x, ty: -0.36 * sees.y - 0.06 * r.uy + shakes.y,
  };
}
