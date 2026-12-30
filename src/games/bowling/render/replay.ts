import type { Body } from '../lane.ts';
import { between, IMPACT, TENSE, type BowlingView, type ItemsView } from '../match.ts';

/** From so long before the ball got to the pins to so long after, s on the lane, whatever slow motion there was. */
const SPAN = { before: 0.22, after: 0.62 } as const;

interface Moment { at: number; ball: Body | null; pins: readonly (Body | null)[]; beside: readonly Body[] }

/** Keeps the last hit as it was seen, to show it again. */
export class Replay {
  private moments: Moment[] = [];
  private clock = 0;
  private hitAt: number | null = null;
  /** How long the slow motion of the impact has lasted, s. */
  private slow = 0;
  private rolling = false;

  get ready(): boolean {
    return this.hitAt !== null && this.moments.length > 5;
  }

  clear(): void {
    this.moments = [];
    this.clock = this.slow = 0;
    this.hitAt = null;
    this.rolling = false;
  }

  watch(v: BowlingView, dt: number): void {
    if (v.phase !== 'roll') {
      this.rolling = false;
      return;
    }
    if (!this.rolling) this.clear();
    this.rolling = true;
    const slow = v.hit && this.slow < IMPACT.sec;
    if (slow) this.slow += dt;
    this.clock += dt * (slow ? IMPACT.speed : v.tense !== null ? TENSE.speed : 1);
    if (v.hit) this.hitAt ??= this.clock;
    if (this.hitAt !== null && this.clock > this.hitAt + SPAN.after) return;
    this.moments.push({ at: this.clock, ball: v.rolling, pins: v.pins, beside: v.items?.beside ?? [] });
    if (this.hitAt === null) while (this.moments[1] && this.moments[1].at < this.clock - SPAN.before) this.moments.shift();
  }

  /** What was seen `k` of the way through, 0 to 1. `items`: what else was on the lane. */
  at(k: number, items?: ItemsView): { rolling: Body | null; pins: (Body | null)[]; items?: ItemsView } {
    const [first, last] = [this.moments[0]!, this.moments.at(-1)!];
    const at = first.at + (last.at - first.at) * Math.min(1, Math.max(0, k));
    const i = Math.max(1, this.moments.findIndex((m) => m.at >= at));
    const [a, b] = [this.moments[i - 1]!, this.moments[i]!];
    const part = b.at > a.at ? Math.min(1, Math.max(0, (at - a.at) / (b.at - a.at))) : 1;
    return { rolling: between(a.ball, b.ball, part), pins: b.pins.map((p, n) => between(a.pins[n], p, part)), ...(items ? { items: { ...items, box: null, beside: b.beside.map((x, n) => between(a.beside[n], x, part)!) } } : {}) };
  }
}
