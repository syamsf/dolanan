import { mix } from '../../core/online/blend.ts';
import type { Had, Man, Runner } from './field.ts';
import type { BattingView } from './match.ts';

const man = (a: Man, b: Man, k: number): Man => ({ ...a, x: mix(a.x, b.x, k), z: mix(a.z, b.z, k), t: a.does === b.does ? mix(a.t, b.t, k) : a.t });
const runner = (a: Runner, b: Runner | undefined, k: number): Runner => (!b || b.m !== a.m ? a : { ...a, at: mix(a.at, b.at, k), v: mix(a.v, b.v, k), t: b.t >= a.t ? mix(a.t, b.t, k) : a.t });
const where = (a: Had | null, b: Had | null, k: number): Had | null => (a && b && b.is === a.is && b.by === a.by && b.t >= a.t ? { ...a, t: mix(a.t, b.t, k) } : a);

export function blendBatting(a: BattingView, b: BattingView, k: number): BattingView {
  if (a.phase !== b.phase || a.half !== b.half || a.turn !== b.turn || b.since < a.since) return a;
  const between = (x: number | null, y: number | null): number | null => (x === null || y === null ? x : mix(x, y, k));
  return { ...a, since: mix(a.since, b.since, k), t: mix(a.t, b.t, k), run: mix(a.run, b.run, k), due: between(a.due, b.due), pump: between(a.pump, b.pump), ball: where(a.ball, b.ball, k), men: a.men && b.men ? a.men.map((m, i) => man(m, b.men![i]!, k)) : a.men, runners: a.runners.map((r, i) => runner(r, b.runners[i], k)), grab: a.grab && b.grab ? { ...a.grab, in: mix(a.grab.in, b.grab.in, k) } : a.grab, walk: between(a.walk, b.walk), swing: a.swing && b.swing && b.swing.t >= a.swing.t ? { ...a.swing, t: mix(a.swing.t, b.swing.t, k) } : a.swing };
}
