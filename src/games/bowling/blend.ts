import { mix } from '../../core/online/blend.ts';
import { dist2D } from '../../core/vec.ts';
import type { Body } from './lane.ts';
import { between, type BowlingView } from './match.ts';

/** Further than this between two moments a pin has not rolled but been set down somewhere else, m. */
const SET = 0.6;

const pin = (a: Body | null, b: Body | null | undefined, k: number): Body | null => (a && b && dist2D(a.pos, b.pos) < SET ? between(a, b, k) : a);

export function blendBowling(a: BowlingView, b: BowlingView, k: number): BowlingView {
  const turn = a.slot === b.slot && a.frame === b.frame && a.ball === b.ball;
  // The blocks slide on from the run-up to the roll; only for the next turn do they start anew.
  const course = turn && a.course && b.course ? { no: a.course.no, t: mix(a.course.t, b.course.t, k) } : a.course;
  if (!turn || a.phase !== b.phase) return { ...a, course, pins: a.pins.map((p, i) => pin(p, b.pins[i], k)) };
  return {
    ...a,
    course,
    t: mix(a.t, b.t, k),
    aim: { x: mix(a.aim.x, b.aim.x, k), angle: mix(a.aim.angle, b.aim.angle, k) },
    throwing: a.throwing === null || b.throwing === null ? a.throwing : mix(a.throwing, b.throwing, k),
    rolling: a.rolling && b.rolling ? between(a.rolling, b.rolling, k) : a.rolling,
    pins: a.pins.map((p, i) => pin(p, b.pins[i], k)),
    ...(a.items ? { items: { ...a.items, beside: a.items.beside.map((x, i) => between(x, b.items?.beside[i] ?? x, k)!) } } : {}),
    replay: a.replay === null || b.replay === null ? a.replay : mix(a.replay, b.replay, k),
  };
}
