import { Vector3 } from 'three';
import { turned, type Player } from './seats.ts';
import { SEAT, TOP } from './sitter.ts';

const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** How much room a lamp takes, m from its middle. */
export const LAMP = 0.0375;
/** Lamp `n` of the one who looks lies at their right; those of the other one along the edge of the table. */
export function lampPlace(w: Player, n: number): Vector3 {
  if (!w && n === 4) return v3(0.505, TOP, 0.3); // one that was bought: a fifth would hang over the edge
  if (!w) return v3(0.3 + n * 0.082, TOP, SEAT - 0.6 + n * 0.018);
  const a = 0.5 + n * 0.125;
  return v3(-Math.sin(a) * 0.665, TOP, -Math.cos(a) * 0.665);
}

/** Where a trap lies under its cloth, and where a doll sits: beside the gun, in front of nobody's things. */
export const waits = (w: Player, what: 'cloth' | 'doll'): Vector3 => (what === 'cloth' ? (w ? v3(-0.42, TOP, -0.13) : v3(0.5, TOP, 0.1)) : w ? v3(-0.585, TOP, -0.16) : v3(0.655, TOP, 0.02));
/** How large the doll sits there. */
export const DOLL = 1.3;

/** So many things lie there as large as they are; more of them are smaller, and lie closer. */
export const LARGE = 8;
const SMALL = 0.72;
/** From the middle of the table, m: x to the right of whoever they belong to, and towards them. In each row the first of so many, and how far apart. They leave room for the lamps, the shells and Dalang's cup. */
interface Row { z: number; from: number; n: number }
const ROWS: Record<'large' | 'small', { apart: number; of: readonly [readonly Row[], readonly Row[]] }> = {
  large: { apart: 0.173, of: [[{ z: 0.335, from: -0.361, n: 4 }, { z: 0.46, from: -0.361, n: 4 }], [{ z: 0.335, from: -0.368, n: 5 }, { z: 0.46, from: -0.195, n: 3 }]] },
  small: { apart: 0.124, of: [[{ z: 0.3, from: -0.554, n: 7 }, { z: 0.386, from: -0.554, n: 7 }, { z: 0.472, from: -0.43, n: 6 }], [{ z: 0.3, from: -0.496, n: 9 }, { z: 0.386, from: -0.496, n: 8 }, { z: 0.472, from: -0.24, n: 3 }]] },
};

/** Where thing `n` (from 0) of `of` lies, in the room, and how large it is. */
export function lie(by: Player, n: number, of: number): { at: Vector3; size: number } {
  const { apart, of: both } = ROWS[of <= LARGE ? 'large' : 'small'];
  let left = n;
  for (const { z, from, n: many } of both[by]) {
    if (left < many) return { at: turned(by, v3(from + left * apart, TOP, z)), size: of <= LARGE ? 1 : SMALL };
    left -= many;
  }
  throw new Error(`no room for thing ${n}`);
}

/** Which place each thing has: it keeps it, and a new one gets the first that is free. */
export class Places {
  private readonly at = new Map<number, number>();

  /** The things that are there now. */
  keep(ids: readonly number[]): ReadonlyMap<number, number> {
    const there = new Set(ids);
    for (const [id, n] of this.at) if (!there.has(id) || (ids.length <= LARGE && n >= LARGE)) this.at.delete(id);
    const taken = new Set(this.at.values());
    let n = 0;
    for (const id of ids) {
      if (this.at.has(id)) continue;
      while (taken.has(n)) n++;
      taken.add(n);
      this.at.set(id, n);
    }
    return this.at;
  }

  clear(): void { this.at.clear(); }
}
