import type { Rng } from '../../core/rng.ts';
import { T } from './rules.ts';
import { HOLES, roll, strike, type Ball, type Rules } from './sim.ts';

export interface Shot { turn: number; power: number; side: number; top: number }
type Spot = { x: number; z: number };

/** Nothing lies between two places for a ball that goes from one to the other. */
function free(all: readonly Ball[], a: Spot, b: Spot, not: readonly number[]): boolean {
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  const l = Math.hypot(dx, dz);
  return !all.some((o) => {
    if (o.in !== null || not.includes(o.id)) return false;
    const on = ((o.x - a.x) * dx + (o.z - a.z) * dz) / l;
    return on > 0 && on < l && Math.abs((o.x - a.x) * dz - (o.z - a.z) * dx) / l < T.r * 1.96;
  });
}

/** What comes of a shot, tried on balls of its own: how many of `mine` go in, and whether it is a foul. */
export function outcome(all: readonly Ball[], shot: Shot, mine: 0 | 1, rules: Rules): { own: number; foul: boolean; black: boolean } {
  const balls = all.map((b) => ({ ...b }));
  const left = balls.filter((b) => b.team === mine && b.in === null).length;
  let first: Ball | null = null;
  const potted: Ball[] = [];
  strike(balls[0]!, shot.turn, shot.power, shot.side, shot.top);
  for (let i = 0; i < 1600 && roll(balls, 1 / 240, rules, { hit: (a, b) => { if (a.id === 0) first ??= b; }, pot: (b) => potted.push(b) }); i++);
  const f = first as Ball | null;
  const black = potted.some((b) => b.team === 8);
  return { own: potted.filter((b) => b.team === mine).length, black, foul: potted.some((b) => b.team === null) || !f || (f.team !== mine && !(f.team === 8 && left === 0)) };
}

/** The best straight shot of `mine`: which ball, into which pocket. `sure`: 0..1, how steady the hand is; `clever`: how likely they try a few spins and speeds before. */
export function think(all: readonly Ball[], goals: readonly Ball[], mine: 0 | 1, opening: boolean, o: { sure: number; clever: number; rules: Rules }, rng: Rng): Shot {
  const c = all[0]!;
  const shots: { shot: Shot; worth: number }[] = [];
  for (const b of goals) {
    for (const h of HOLES) {
      const l = Math.hypot(h.x - b.x, h.z - b.z);
      const [nx, nz] = [(h.x - b.x) / l, (h.z - b.z) / l];
      const g = { x: b.x - nx * T.r * 2, z: b.z - nz * T.r * 2 };
      const far = Math.hypot(g.x - c.x, g.z - c.z);
      const cut = ((g.x - c.x) * nx + (g.z - c.z) * nz) / far;
      if (cut < 0.3 || Math.abs(g.x) > T.x - T.r || Math.abs(g.z) > T.z - T.r || (h.side && Math.abs(nx) < 0.5)) continue;
      if (!free(all, c, g, [0, b.id]) || !free(all, b, h, [0, b.id])) continue;
      const power = Math.min(0.8, Math.max(0.24, 0.2 + ((far + l * 1.3) * 0.13) / Math.max(0.45, cut)));
      shots.push({ worth: cut * 1.4 - far * 0.2 - l * 0.32, shot: { turn: Math.atan2(g.x - c.x, -(g.z - c.z)), power, side: 0, top: cut > 0.95 ? -0.35 : 0 } });
    }
  }
  shots.sort((a, b) => b.worth - a.worth);
  let best = shots[0]?.shot ?? null;
  if (best && rng() < o.clever) {
    const tries = shots.slice(0, 2).flatMap(({ shot }) => [shot, { ...shot, top: 0.4 }, { ...shot, top: -0.6, power: Math.min(0.8, shot.power * 1.15) }]);
    best = tries.find((s) => { const r = outcome(all, s, mine, o.rules); return r.own > 0 && !r.foul; }) ?? best;
  }
  if (!best) {
    const near = [...goals].sort((p, q) => Math.hypot(p.x - c.x, p.z - c.z) - Math.hypot(q.x - c.x, q.z - c.z));
    // The nearest one that is not hidden.
    const b = near.find((g) => free(all, c, g, [0, g.id])) ?? near[0]!;
    best = { turn: Math.atan2(b.x - c.x, -(b.z - c.z)), power: opening ? 1 : 0.34, side: 0, top: 0 };
  }
  return { ...best, turn: best.turn + (rng() + rng() - 1) * 0.05 * (1 - o.sure) };
}

/**
 * Looks for the nearest shot that puts one of `mine` in, at most `most` rad beside where they aimed: a hand is never quite steady. One try each time it is
 * asked for more, as each takes a ms or so; gives the shot itself when there is none.
 */
export function* helped(all: readonly Ball[], shot: Shot, mine: 0 | 1, rules: Rules, most: number): Generator<undefined, Shot> {
  const step = 0.0035;
  const last = !all.some((b) => b.team === mine && b.in === null);
  for (let i = 0; i * step <= most; i++) {
    for (const way of i ? [1, -1] : [1]) {
      const near = { ...shot, turn: shot.turn + i * step * way };
      const o = outcome(all, near, mine, rules);
      if (!o.foul && (last ? o.black : o.own > 0 && !o.black)) return near;
      yield;
    }
  }
  return shot;
}
