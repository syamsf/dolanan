/** Small sums for things that move. */
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
export const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
/** 0 at 0, 1 at 1, softly between. */
export const smooth = (x: number): number => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k); };
/** The part of a gap closed in `dt` at `rate` per second. */
export const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
