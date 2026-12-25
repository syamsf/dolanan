import { CHANNELS, STAND, type Channels, type Part } from './channels.ts';

interface Curve { at: number[]; to: number[]; slope: number[] }
/** A movement: a curve for each number that changes. */
export type Track = Partial<Record<keyof Channels, Curve>>;

/** Curves through the keys, each a time, s, and what is reached then. A number rests where it turns back and flows through the other keys. What `base` has and no key does stays. */
export function track(base: Part, keys: readonly (readonly [at: number, Part])[]): Track {
  const out: Track = {};
  for (const n of CHANNELS) {
    const own = keys.filter(([, p]) => p[n] !== undefined);
    const [at, to] = [own.map(([t]) => t), own.map(([, p]) => p[n]!)];
    if (!at.length) {
      if (base[n] !== undefined) out[n] = { at: [0], to: [base[n]], slope: [0] };
      continue;
    }
    if (at[0]! > 0) {
      at.unshift(0);
      to.unshift(base[n] ?? STAND[n]);
    }
    const slope = at.map((t, i) => {
      if (i === 0 || i === at.length - 1) return 0;
      const [before, after] = [t - at[i - 1]!, at[i + 1]! - t];
      const [a, b] = [(to[i]! - to[i - 1]!) / before, (to[i + 1]! - to[i]!) / after];
      return a * b <= 0 ? 0 : (3 * (before + after)) / ((2 * after + before) / a + (after + 2 * before) / b);
    });
    out[n] = { at, to, slope };
  }
  return out;
}

/** The chest and the head come a little after the hips, s. */
const LATE: Partial<Record<keyof Channels, number>> = { cyaw: 0.03, cbend: 0.03, ctilt: 0.03, nyaw: 0.02, nbend: 0.05, ntilt: 0.06 };

function valueAt({ at, to, slope }: Curve, t: number): number {
  if (t <= at[0]!) return to[0]!;
  if (t >= at.at(-1)!) return to.at(-1)!;
  let i = 0;
  while (t > at[i + 1]!) i++;
  const long = at[i + 1]! - at[i]!;
  const u = (t - at[i]!) / long;
  const [u2, u3] = [u * u, u * u * u];
  return (2 * u3 - 3 * u2 + 1) * to[i]! + (u3 - 2 * u2 + u) * long * slope[i]! + (3 * u2 - 2 * u3) * to[i + 1]! + (u3 - u2) * long * slope[i + 1]!;
}

export function play(m: Track, t: number): Channels {
  const out = { ...STAND };
  for (const n of CHANNELS) {
    const c = m[n];
    if (c) out[n] = valueAt(c, t - (LATE[n] ?? 0));
  }
  return out;
}
