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
