import type { View } from '../../core/follow.ts';
import type { ShellView } from './match.ts';

/** It is seen with the eyes of one player: against Dalang always, of two friends when only one of them is in front of the screen. */
export const byOne = (v: ShellView, { camera }: View): boolean => v.friends === null || camera === 'solo';

/** As it is to be drawn from there: whoever is alone in front of a screen is the first one on it, and the others come after them as they sit round the table. */
export function seenFrom(v: ShellView, view: View): ShellView {
  const at = v.seats.findIndex((s) => s.slot === view.slot);
  if (!v.friends || !byOne(v, view) || at < 1) return v;
  const from = <T>(all: readonly T[]): T[] => [...all.slice(at), ...all.slice(0, at)];
  return { ...v, seats: from(v.seats), friends: { ...v.friends, names: from(v.friends.names), wins: from(v.friends.wins) } };
}
