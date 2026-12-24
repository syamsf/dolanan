import { v3, type Vec3 } from './vec.ts';

/** Where someone at `from` gets to on the way to `to` in a run of `d` m. */
export function ranTo(from: Vec3, to: Vec3, d: number): Vec3 {
  const far = Math.hypot(to.x - from.x, to.z - from.z);
  const k = far <= d ? 1 : d / far;
  return v3(from.x + (to.x - from.x) * k, 0, from.z + (to.z - from.z) * k);
}
