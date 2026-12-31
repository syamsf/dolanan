import type { ClipTime } from '../stage/puppet.ts';
import type { Chance } from './ball.ts';
import type { Shot } from './shots.ts';

const STROKE: ClipTime = { from: -0.54, wait: -0.13, to: 0.52 };
/** The movements, by name; what they look like is in render/strokes.ts. */
export const CLIPS: Readonly<Record<string, ClipTime>> = {
  fore: STROKE, back: STROKE, scoop: STROKE, over: STROKE, tray: STROKE, punch: STROKE, punchBack: STROKE, serve: { from: -0.95, wait: -0.95, to: 0.55 },
};
/** Where the ball is from the feet when it is met: to the right, and ahead, m. */
export const STAND: Readonly<Record<string, readonly [right: number, ahead: number]>> = {
  fore: [0.66, 0.52], back: [-0.5, 0.6], scoop: [0.44, 0.68], over: [0.24, 0.34], tray: [0.44, 0.4], punch: [0.5, 0.6], punchBack: [-0.3, 0.66],
};
const SOFT: readonly (Shot | null)[] = ['dink', 'wide', 'drop'];

/** `right`: how far the ball is to the right of the player, m. */
export function clipFor(c: Chance, right: number, shot: Shot | null): string {
  const left = right < -0.05;
  if (c.is === 'over') return shot === 'tray' || shot === 'corner' ? 'tray' : 'over';
  if (c.is === 'air') return c.p.y > 1.55 ? 'over' : left ? 'punchBack' : 'punch';
  if (left) return 'back';
  return c.p.y < 0.62 || SOFT.includes(shot) ? 'scoop' : 'fore';
}
