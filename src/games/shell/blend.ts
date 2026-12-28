import { mix } from '../../core/online/blend.ts';
import type { ShellView } from './match.ts';

/** Times and the hand run on between two moments; everything else is as in `a`. */
export function blendShell(a: ShellView, b: ShellView, k: number): ShellView {
  if (a.phase.name !== b.phase.name || a.load !== b.load || a.move?.job !== b.move?.job || a.move?.by !== b.move?.by || a.move?.part !== b.move?.part || a.move?.id !== b.move?.id || b.phase.t < a.phase.t) return a;
  return {
    ...a,
    t: mix(a.t, b.t, k),
    phase: { ...a.phase, t: mix(a.phase.t, b.phase.t, k) },
    clock: a.clock !== null && b.clock !== null && b.clock < a.clock ? mix(a.clock, b.clock, k) : a.clock,
    // Letting go is at once.
    trigger: b.trigger > a.trigger ? mix(a.trigger, b.trigger, k) : a.trigger,
    move: a.move && b.move ? { ...a.move, age: mix(a.move.age, b.move.age, k), over: mix(a.move.over, b.move.over, k), k: mix(a.move.k, b.move.k, k), along: mix(a.move.along, b.move.along, k) } : a.move,
  };
}
