import { turn, type Side } from '../follow.ts';
import type { CameraPose } from '../game.ts';
import type { ReplayView } from '../replay.ts';
import { v3, type Vec3 } from '../vec.ts';
import { clamp, mix, smooth } from './ease.ts';

/** How high it stands, m; half of what it shows around whoever hits and around the landing, m; and its widest and narrowest picture, degrees. */
const LOW = { y: 1.05, hitter: 2.0, landing: 1.5, fov: { least: 11, most: 52 } } as const;
/** It looks a little below the racket at the hit, and a little above the floor at the landing: at so much of the height of the ball, and at least so high, m. */
const LOOK = { hitter: 0.6, least: 0.5 } as const;
/** The part of the flight in which it goes from whoever hit to the ball. */
const LEAVES = 0.45;
/** Standing still it has the hit and the landing in it, with so much to spare. */
const STILL = { spare: 1.25, least: 20, most: 80 } as const;
/** Half as wide as a player with their racket, and as what has to be seen, m. */
const HALF = { player: 0.6, shown: 0.6 } as const;
const DEG = 180 / Math.PI;

export interface Low {
  /** Behind this side the ball lands, and there the camera stands: it looks up the court, to whoever hit it. */
  side: Side;
  /** Which way from the middle, as that side sees it. */
  aside: 1 | -1;
}

/** Where to stand for `r`: beside the court, on the side where fewer are in the way. `atHit`: where all but the one who hit it are then; `atDown`: where those are who might have got it. */
export function lowAt(r: ReplayView, { x, back }: { x: number; back: number }, atHit: readonly Vec3[], atDown: readonly Vec3[]): Low {
  const side: Side = r.down.pos.z >= 0 ? 0 : 1;
  const [hit, down] = [turn(r.hit.pos, side), turn(r.down.pos, side)];
  const inTheWay = (aside: number): number => {
    const from = v3(aside * x, 0, down.z + back);
    const sum = (to: Vec3, all: readonly Vec3[]): number => all.reduce((n, p) => n + hides(from, to, turn(p, side)), 0);
    return sum(hit, atHit) + sum(down, atDown);
  };
  const more = inTheWay(1) - inTheWay(-1);
  return { side, aside: (Math.abs(more) > 0.05 ? -more : -hit.x) >= 0 ? 1 : -1 };
}

/** How much someone at `p` hides of `to`, seen from `from`: 1 right in front of it, 0 beside or behind it. */
function hides(from: Vec3, to: Vec3, p: Vec3): number {
  const [dx, dz] = [to.x - from.x, to.z - from.z];
  const far = Math.hypot(dx, dz);
  const along = ((p.x - from.x) * dx + (p.z - from.z) * dz) / far;
  if (along <= 0 || along >= far) return 0;
  const off = Math.abs((p.x - from.x) * dz - (p.z - from.z) * dx) / far;
  return Math.max(0, 1 - off / (HALF.player + (HALF.shown * along) / far));
}

/** The picture of a moment of the replay, on the court turned to have the landing in front. `ball`: where it is then. `still`: the camera may not move. */
export function lowPose(r: ReplayView, { side, aside }: Low, ball: Vec3, { x, back }: { x: number; back: number }, still: boolean): CameraPose {
  const [hit, down] = [turn(r.hit.pos, side), turn(r.down.pos, side)];
  const pos = v3(aside * x, LOW.y, down.z + back);
  const from = v3(hit.x, Math.max(LOOK.least, hit.y * LOOK.hitter), hit.z);
  const to = v3(down.x, LOOK.least, down.z);
  if (still) return both(pos, hit, from, to);
  const k = smooth(clamp((r.clock - r.hit.clock) / ((r.down.clock - r.hit.clock) * LEAVES), 0, 1));
  const at = turn(ball, side);
  const look = v3(mix(from.x, at.x, k), Math.max(LOOK.least, mix(from.y, at.y, k)), mix(from.z, at.z, k));
  const near = smooth(clamp((r.clock - r.hit.clock) / (r.down.clock - r.hit.clock), 0, 1));
  const far = Math.hypot(look.x - pos.x, look.y - pos.y, look.z - pos.z);
  return { pos, look, fov: clamp(2 * Math.atan(mix(LOW.hitter, LOW.landing, near) / far) * DEG, LOW.fov.least, LOW.fov.most) };
}

function both(pos: Vec3, hit: Vec3, from: Vec3, to: Vec3): CameraPose {
  const way = (p: Vec3): Vec3 => {
    const [a, b, c] = [p.x - pos.x, p.y - pos.y, p.z - pos.z];
    const far = Math.hypot(a, b, c);
    return v3(a / far, b / far, c / far);
  };
  const [a, b] = [way(from), way(to)];
  const mid = way(v3(pos.x + a.x + b.x, pos.y + a.y + b.y, pos.z + a.z + b.z));
  const off = (p: Vec3): number => Math.acos(clamp(p.x * mid.x + p.y * mid.y + p.z * mid.z, -1, 1));
  const most = Math.max(off(b), off(a), off(way(hit)), off(way(v3(hit.x, 0, hit.z))));
  return { pos, look: v3(pos.x + mid.x, pos.y + mid.y, pos.z + mid.z), fov: clamp(2 * most * STILL.spare * DEG, STILL.least, STILL.most) };
}
