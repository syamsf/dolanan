import type { Flick } from '../../core/stage/hand.ts';

/** The speed of the strongest push there is, m/s. At the sword's 1.6 more than half of the pushes in the matches of 2027-01-01 were the strongest. */
export const PUSH_MOST = 3;
/** The softest punch there is. */
export const SOFT = 0.25;
/**
 * `lo`: the weakest move that counts as one. `top`: the strongest of someone we know nothing of yet, and `least`: nobody's is below that. Of swings: people's were 0.1 to 0.85 (2027-01-01).
 * `top` of a push is a guess, as none above 1.6 m/s had been measured.
 */
const FELT = { swing: { lo: 0.1, top: 0.72, least: 0.45 }, push: { lo: 0.15, top: 0.55, least: 0.34 } } as const;
/** How soon a stronger one counts as their strongest, and how slowly that is forgotten. */
const LEARNS = { up: 0.5, down: 0.05 } as const;
const clamp = (x: number): number => Math.min(1, Math.max(0, x));

/** How hard each punch of one person is, 0.25..1, against the strongest of their own: a child's hardest is hard, and a strong arm has soft ones too. */
export class Strength {
  private readonly top = { swing: FELT.swing.top as number, push: FELT.push.top as number };

  of(f: Flick): number {
    if (f.keyed) return SOFT + (1 - SOFT) * clamp(f.power);
    const kind = f.push ? 'push' : 'swing', { lo, least } = FELT[kind], was = this.top[kind], x = f.power;
    this.top[kind] = Math.max(least, was + (x - was) * (x > was ? LEARNS.up : LEARNS.down));
    return SOFT + (1 - SOFT) * clamp((x - lo) / (this.top[kind] - lo));
  }
}
