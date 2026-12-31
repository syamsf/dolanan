import { mix } from '../../core/online/blend.ts';
import type { GolfView } from './links.ts';

const turn = (a: number, b: number, k: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

/** Whoever aims at this screen sees their club as late as it is known. */
export function blendGolf(a: GolfView, b: GolfView, k: number, newest: GolfView, here?: readonly number[]): GolfView {
  if (a.phase !== b.phase || a.course !== b.course || a.round !== b.round || a.who !== b.who) return a;
  return {
    ...a, since: mix(a.since, b.since, k), left: a.left === null || b.left === null ? a.left : mix(a.left, b.left, k),
    golfers: a.golfers.map((p, i) => {
      const [q, n] = [b.golfers[i]!, newest.golfers[i]];
      const own = p.aims && n?.aims && here?.includes(p.slot) && newest.round === a.round && newest.who === a.who;
      const ball = p.ball && q.ball && !p.ball.done && q.ball.t >= p.ball.t ? { ...p.ball, x: mix(p.ball.x, q.ball.x, k), y: mix(p.ball.y, q.ball.y, k), z: mix(p.ball.z, q.ball.z, k), t: mix(p.ball.t, q.ball.t, k) } : p.ball;
      return { ...p, ball, p: mix(p.p, q.p, k), power: mix(p.power, q.power, k), turn: p.aims && q.aims ? turn(p.turn, q.turn, k) : p.turn, ...(own ? { turn: n.turn, power: n.power, club: n.club, p: n.p, need: n.need, most: n.most } : {}) };
    }),
  };
}
