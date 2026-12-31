import type { ClipTime } from '../../core/stage/puppet.ts';
import type { Way } from '../../core/stage/hand.ts';
import type { Spin } from './path.ts';

/** The movements, by name; what they look like is in render/strokes.ts. */
export const CLIPS = {
  loop: { from: -0.46, wait: -0.12, to: 0.44 }, flip: { from: -0.46, wait: -0.12, to: 0.42 }, chop: { from: -0.46, wait: -0.12, to: 0.46 }, hook: { from: -0.46, wait: -0.12, to: 0.44 },
  smash: { from: -0.5, wait: -0.12, to: 0.5 }, serve: { from: -0.72, wait: -0.12, to: 0.4 },
} satisfies Record<string, ClipTime>;
export type Stroke = keyof typeof CLIPS;
/** Where the ball is met: to the right of the feet, and ahead, m. */
export const STAND: Readonly<Record<Stroke, readonly [right: number, ahead: number]>> = { loop: [0.52, 0.52], hook: [0.52, 0.52], flip: [-0.08, 0.6], chop: [0.42, 0.62], smash: [0.34, 0.5], serve: [0.3, 0.6] };
export const SPINS: Readonly<Record<Way, Spin>> = { up: 'top', down: 'back', left: 'side', right: 'side' };

/** `right`: how far the ball is to the right of the player, m. */
export const strokeFor = (way: Way, high: boolean, right: number): Stroke => (high ? 'smash' : way === 'down' ? 'chop' : right < 0.12 ? 'flip' : way === 'up' ? 'loop' : 'hook');
