import { v3, type Vec3 } from '../vec.ts';
import { BALL, fly, join, throwTo, type Court, type Flight, type Spin } from './ball.ts';

/**
 * What a ball is hit for. `dink` and `wide` only just over the net, `drop` the same from the back; `deep`, `drive` and `speed` ever harder; `corner`: off the glass;
 * `tray`: cut from over the head, low off the glass (bandeja); `feet`: at the feet of those at the net; `three`: a smash that leaves over the fence; `pop`: a mistake, high and easy.
 */
export type Shot = 'serve' | 'deep' | 'dink' | 'wide' | 'drop' | 'drive' | 'speed' | 'lob' | 'smash' | 'three' | 'corner' | 'tray' | 'feet' | 'pop';

/** How long it takes, s, how hard it is to get back, 0..1, and how far behind the net it comes down, m, with the kitchen and with walls. */
export const SHOTS: Readonly<Record<Shot, { sec: number; hard: number; spin: Spin; far: readonly [open: number, walls: number] }>> = {
  serve: { sec: 1, hard: 0.01, spin: 'flat', far: [4.4, 2.9] }, deep: { sec: 0.98, hard: 0.02, spin: 'top', far: [4.7, 4.6] },
  dink: { sec: 0.74, hard: 0.05, spin: 'slice', far: [1.05, 1.6] }, wide: { sec: 0.74, hard: 0.17, spin: 'slice', far: [1, 1.6] }, drop: { sec: 1.02, hard: 0.07, spin: 'slice', far: [1.05, 1.8] },
  drive: { sec: 0.66, hard: 0.12, spin: 'top', far: [4.5, 4.6] }, speed: { sec: 0.42, hard: 0.36, spin: 'top', far: [3.6, 3.6] },
  lob: { sec: 1.62, hard: 0.09, spin: 'flat', far: [4.95, 5.7] }, smash: { sec: 0.4, hard: 0.72, spin: 'flat', far: [3.7, 4.2] }, three: { sec: 0.36, hard: 1, spin: 'flat', far: [3.7, 3.2] },
  corner: { sec: 0.86, hard: 0.17, spin: 'slice', far: [4.6, 4.9] }, tray: { sec: 0.74, hard: 0.26, spin: 'slice', far: [4.4, 5] }, feet: { sec: 0.86, hard: 0.13, spin: 'top', far: [3, 2.9] },
  pop: { sec: 1.42, hard: -0.3, spin: 'flat', far: [3.95, 3.6] },
};
export const isHard = (s: Shot): boolean => s === 'smash' || s === 'three' || s === 'speed';

/** `way`: -1 to the far half, 1 to the near one. `x`: from -1 to 1 across the court, + = right in the world. `rough`: goes a little too far. `off`: -0.5..0.5, how deep. */
export function shoot(c: Court, from: Vec3, shot: Shot, way: 1 | -1, x: number, rough: boolean, off: number): Flight {
  const { sec, spin, far } = SHOTS[shot];
  const wide = shot === 'pop' || shot === 'lob' ? 0.6 : shot === 'wide' ? 0.88 : shot === 'three' ? 0.62 : 0.82;
  const to = v3(Math.min(1, Math.max(-1, x)) * c.x * wide, BALL, way * (far[c.walls ? 1 : 0] + off * 0.3));
  if (rough && (shot === 'wide' || shot === 'corner' || shot === 'tray')) to.x = Math.sign(x || 1) * (c.x + 0.35);
  if (shot === 'three') to.x = Math.sign(x || 1) * c.x * 0.62;
  const over = shot === 'lob' || shot === 'pop' ? 0.9 : rough && shot === 'speed' ? -0.5 : isHard(shot) ? 0.05 : 0.14;
  const f = fly(from, throwTo(from, to, sec, spin, c.net, over), c, spin);
  const down = f.met.find((m) => m.is === 'floor');
  if (shot !== 'three' || !down || !c.walls) return f;
  // Up off the floor and out over the side.
  return join(f, down.t, fly({ ...down.p, y: BALL + 0.01 }, v3(Math.sign(x || 1) * 3.6, 7.2, way * 1.2), c));
}
