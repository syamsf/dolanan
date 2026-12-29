import type { ToScreen } from './messages.ts';

/** Written out for another screen. Everything a picture is drawn from is plain data, but for some Maps. */
export const pack = (v: unknown): string => JSON.stringify(v, (_key, x: unknown) => (x instanceof Map ? { $map: [...x] } : x));

/** A moment with shorter numbers: a tenth of a millimetre is more than anyone sees. Its time stays as it is, for by that its copies are known. */
export const packShort = (m: Extract<ToScreen, { type: 'moment' }>): string =>
  JSON.stringify(m, (key, x: unknown) => (typeof x === 'number' && key !== 'at' && !Number.isInteger(x) ? Math.round(x * 1e4) / 1e4 + 0 : x instanceof Map ? { $map: [...x] } : x));

/** What `pack` wrote, or null when it is something else. */
export function unpack<T>(s: string): T | null {
  try {
    return JSON.parse(s, (_key, x: unknown) => {
      const map = x !== null && typeof x === 'object' ? (x as { $map?: unknown }).$map : undefined;
      return Array.isArray(map) ? new Map(map as [unknown, unknown][]) : x;
    }) as T;
  } catch {
    return null;
  }
}
