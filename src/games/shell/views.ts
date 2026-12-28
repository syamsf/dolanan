import type { View } from '../../core/follow.ts';
import type { ShellView } from './match.ts';

/** It is seen with the eyes of one player: against Dalang always, of two friends when only one of them is in front of the screen. */
export const byOne = (v: ShellView, { camera }: View): boolean => v.friends === null || camera === 'solo';

/** As it is to be drawn from there: whoever sits in slot 2 is the first one on their own screen. */
export function seenFrom(v: ShellView, view: View): ShellView {
  if (!v.friends || !byOne(v, view) || view.side === 0) return v;
  const back = <T>([a, b]: readonly [T, T]): [T, T] => [b, a];
  return { ...v, seats: [...v.seats].reverse(), friends: { names: back(v.friends.names), wins: back(v.friends.wins) } };
}
