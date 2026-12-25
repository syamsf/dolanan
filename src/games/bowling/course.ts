import type { Throw } from './lane.ts';

/**
 * The lane with obstacles: blocks stand on it, and some slide from side to side. Another arrangement for each frame, the same
 * for everyone who bowls it.
 */
export interface Block {
  /** Its middle, m, and how wide it is. */
  x: number;
  z: number;
  wide: number;
  /** Turned about its middle, rad, + to the left. */
  turn?: number;
  /** It slides this far to both sides, m, there and back in `sec`, and began `from` of the way through that. */
  slide?: { far: number; sec: number; from?: number };
}
/** How high and how thick every block is, m: no ball jumps over it. */
export const BLOCK = { high: 0.3, thick: 0.14 } as const;
/** The ball is out of play when it has gone slower than this towards the pins for so long, m/s and s: it lies before a block. */
export const STOPPED = { speed: 0.8, sec: 0.8 } as const;

/** From easy to hard, with one in between that helps. All before the dry part of the lane, so that a curve still works behind them. */
export const COURSES: readonly (readonly Block[])[] = [
  // a gate
  [{ x: -0.42, z: -9, wide: 0.21 }, { x: 0.42, z: -9, wide: 0.21 }],
  // a post in the middle of the way
  [{ x: 0, z: -9, wide: 0.15 }],
  // a gate in two halves
  [{ x: -0.37, z: -7, wide: 0.3 }, { x: 0.37, z: -12.5, wide: 0.3 }],
  // one that slides
  [{ x: 0, z: -10, wide: 0.24, slide: { far: 0.38, sec: 3.4 } }],
  // a gate that slides
  [{ x: -0.41, z: -10, wide: 0.22, slide: { far: 0.1, sec: 3 } }, { x: 0.41, z: -10, wide: 0.22, slide: { far: 0.1, sec: 3 } }],
  // two that slide against each other
  [{ x: 0, z: -8, wide: 0.18, slide: { far: 0.38, sec: 3.8 } }, { x: 0, z: -12.5, wide: 0.18, slide: { far: 0.38, sec: 3.8, from: 0.5 } }],
  // a funnel: its sides bring the ball back to the middle
  [{ x: -0.42, z: -10, wide: 2.2, turn: 1.46 }, { x: 0.42, z: -10, wide: 2.2, turn: -1.46 }],
  // two posts, and one that slides behind them
  [{ x: -0.36, z: -7.5, wide: 0.14 }, { x: 0.36, z: -7.5, wide: 0.14 }, { x: 0, z: -12.5, wide: 0.2, slide: { far: 0.38, sec: 3.2 } }],
  // a narrow gate
  [{ x: -0.38, z: -10, wide: 0.28 }, { x: 0.38, z: -10, wide: 0.28 }],
  // a door that opens and shuts, and one that slides before it
  [{ x: 0, z: -7, wide: 0.16, slide: { far: 0.36, sec: 4 } }, { x: -0.33, z: -12, wide: 0.2, slide: { far: 0.14, sec: 3 } }, { x: 0.33, z: -12, wide: 0.2, slide: { far: 0.14, sec: 3, from: 0.5 } }],
];

/** Which one is played in `frame`, from 0, of a game of so many: a short game has some of the hard ones too. */
export const courseNo = (frame: number, frameCount: number): number => Math.min(COURSES.length - 1, Math.floor((frame * COURSES.length) / frameCount));

/** Where the middle of a block is, `t` s after the turn began, m from the middle of the lane. */
export const blockX = ({ x, slide }: Block, t: number): number => (slide ? x + slide.far * Math.sin(2 * Math.PI * (t / slide.sec + (slide.from ?? 0))) : x);

/** How far the point (x, z) is from the side of a block at `t`, m; 0 inside. */
export function distanceTo(b: Block, t: number, x: number, z: number): number {
  const [dx, dz] = [x - blockX(b, t), z - b.z];
  const [c, s] = [Math.cos(b.turn ?? 0), Math.sin(b.turn ?? 0)];
  const along = Math.max(0, Math.abs(dx * c - dz * s) - b.wide / 2);
  const across = Math.max(0, Math.abs(dx * s + dz * c) - BLOCK.thick / 2);
  return Math.hypot(along, across);
}

/** How near the middle of a ball thrown at `from`, s, comes to a block, m. It goes straight there: it curls only behind them. */
export function nearest(blocks: readonly Block[], from: number, { x, angle, speed }: Throw): number {
  const STEP = 0.04;
  let least = Infinity;
  for (const b of blocks) {
    const reach = 0.2 + (b.turn ? b.wide / 2 : 0);
    for (let z = b.z + reach; z >= b.z - reach; z -= STEP) {
      least = Math.min(least, distanceTo(b, from - z / (speed * Math.cos(angle)), x - z * Math.tan(angle), z));
    }
  }
  return least;
}
