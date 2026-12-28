import type { Blade } from '../../../src/games/shell/hands.ts';

export const SEC = 1000;
export const DEG = 180 / Math.PI;
type Axis = 'x' | 'y' | 'z';
type Quat = readonly [number, number, number, number];
/** What a phone feels at a moment: pushed along its long side, m/s2, + = its top end forward; turning, deg/s; how it is turned. */
interface Felt { push: number; side?: number; turn?: Partial<Record<Axis, number>>; q?: Quat }

export const turned = (deg: number, axis: Axis): Quat => {
  const h = deg / DEG / 2;
  return [Math.cos(h), ...(['x', 'y', 'z'] as const).map((a) => (a === axis ? Math.sin(h) : 0))] as unknown as Quat;
};

/** What a phone would send for `sec` s, from 1000 ms on: two readings 5 ms apart in each message, gravity taken out. */
export function messages(sec: number, felt: (t: number) => Felt): Blade[] {
  const out: Blade[] = [];
  for (let ms = 10; ms <= sec * SEC; ms += 10) {
    const g: number[] = [];
    let q: Quat = [1, 0, 0, 0];
    for (const at of [ms - 5, ms]) {
      const f = felt(at / SEC);
      q = f.q ?? q;
      g.push(f.turn?.x ?? 0, f.turn?.y ?? 0, f.turn?.z ?? 0, Math.round((f.side ?? 0) * 100), Math.round(f.push * 100), 0);
    }
    out.push({ t: SEC + ms, q: [...q], step: 5, g });
  }
  return out;
}

/** To and fro from rest, forward first, `metres` from end to end, `off` degrees away from the phone's long side. */
export function sway(o: { hz: number; metres: number; sec: number; q?: Quat; off?: number }): Blade[] {
  const w = 2 * Math.PI * o.hz;
  const off = (o.off ?? 0) / DEG;
  return messages(o.sec, (t) => {
    const a = (o.metres / 2) * w * w * Math.cos(w * t);
    return { push: a * Math.cos(off), side: a * Math.sin(off), ...(o.q ? { q: o.q } : {}) };
  });
}

const times = ([a, b, c, d]: Quat, [e, f, g, h]: Quat): Quat => [a * e - b * f - c * g - d * h, a * f + b * e + c * h - d * g, a * g - b * h + c * e + d * f, a * h + b * g - c * f + d * e];
/** A phone that is turned: how far its top end points `up`, and how far it is rolled about its long side, deg, at `t` s; `heading`: which way the player faces. Its readings tremble and drift as real ones do. */
export function tilting(o: { sec: number; up?: (t: number) => number; roll?: (t: number) => number; heading?: number; push?: (t: number) => number }): Blade[] {
  const [up, roll] = [o.up ?? (() => 0), o.roll ?? (() => 0)];
  return messages(o.sec, (t) => {
    const shiver = 0.6 * Math.sin(t * 41) + 0.4 * Math.sin(t * 67 + 1);
    const q = times(turned((o.heading ?? 0) + 0.3 * t, 'z'), times(turned(up(t) + shiver, 'x'), turned(roll(t) + shiver, 'y')));
    return { push: (o.push?.(t) ?? 0) + 0.12 * shiver, side: 0.1 * shiver, q };
  });
}
/** From `a` to `b` between `from` and `to` s, gently. */
export const ease = (t: number, from: number, to: number, a: number, b: number): number => a + (b - a) * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, (t - from) / (to - from)))));
