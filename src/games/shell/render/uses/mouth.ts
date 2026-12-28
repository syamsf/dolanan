import { clamp } from '../../../../core/render/ease.ts';
import { isFirst, type Player } from '../seats.ts';
import type { Hand, Sitter } from '../sitter.ts';
import { rod, v3 } from './use.ts';

/** How something is held that is drunk from: how thick it is there, how far that is from its rim, and how wide the rim is, m. */
interface Cup { r: number; rim: number; wide: number }
const FINGERS = v3(-0.75, 0, -0.65);

/** Upright on the table, the hand round it. */
export const upright = (w: Player, a: Sitter, at: ReturnType<typeof v3>, r: number): Hand => rod(w, a, 'R', at, v3(0, 1, 0), r, 24, FINGERS);

/** The right hand brings a rim to the mouth, `near` 0..1, and tips it by `tip`, rad. From where: `from`, as seen from the seat. */
export function toMouth(w: Player, a: Sitter, { r, rim, wide }: Cup, near: number, tip: number, from = v3(0.17, 1, -0.45)): Hand {
  const axis = v3(0, Math.cos(tip), Math.sin(tip));
  const mouth = isFirst(w) ? v3(0.02, 1.29, -0.24) : v3(0, 1.15, -0.285);
  const at = mouth.addScaledVector(axis, -rim).sub(v3(0, -Math.sin(tip), Math.cos(tip)).multiplyScalar(wide));
  return rod(w, a, 'R', from.lerp(at, clamp(near, 0, 1)), axis, r, 24, FINGERS);
}
