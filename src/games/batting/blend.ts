import { mix } from '../../core/online/blend.ts';
import type { BattingView } from './match.ts';

export function blendBatting(a: BattingView, b: BattingView, k: number): BattingView {
  if (a.phase !== b.phase || a.half !== b.half || a.turn !== b.turn || b.since < a.since) return a;
  const between = (x: number | null, y: number | null): number | null => (x === null || y === null ? x : mix(x, y, k));
  return { ...a, since: mix(a.since, b.since, k), t: mix(a.t, b.t, k), run: mix(a.run, b.run, k), walk: between(a.walk, b.walk), swing: a.swing && b.swing && b.swing.t >= a.swing.t ? { ...a.swing, t: mix(a.swing.t, b.swing.t, k) } : a.swing };
}
