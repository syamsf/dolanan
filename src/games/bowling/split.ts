import { SPOTS } from './lane.ts';

/** Neighbours in the rack are this far apart at most, m. */
const BESIDE = 0.32;

/** Whether the pins `up` stand in two or more groups with a gap between them, and the front one is down. */
export function isSplit(up: readonly boolean[]): boolean {
  if (up[0]) return false;
  const left = SPOTS.filter((_, i) => up[i]);
  if (left.length < 2) return false;
  const group = [left.pop()!];
  for (const from of group) {
    for (let i = left.length - 1; i >= 0; i--) {
      if (Math.hypot(left[i]!.x - from.x, left[i]!.z - from.z) < BESIDE) group.push(...left.splice(i, 1));
    }
  }
  return left.length > 0;
}
