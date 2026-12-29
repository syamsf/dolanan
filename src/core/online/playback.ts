import type { GameEvent, GameView } from '../game.ts';
import { PAST } from '../reach.ts';
import { blendViews, type SceneBlend } from './blend.ts';

/** How long arrivals are remembered, and what part of them may come too late for the picture. */
const ARRIVALS = { ms: 10_000, late: 0.01 } as const;
/** How fast the picture falls back and catches up, ms a second: nobody sees the match run a little slower or faster. */
const DRIFT = { back: 100, on: 30 } as const;
/** An event this much older than the picture is not worth a sound any more, and between two moments this far apart nothing is known, ms. */
const STALE = 1000;
/** What is this much older than the newest will not be shown any more: behind another tab nothing is, and it would pile up. */
const KEPT = PAST.most + STALE + 700;

interface Moment { at: number; view: GameView; arrived: number }

/**
 * The match as another screen shows it: a little in the past, so that the next moment is nearly always there already.
 * All times in ms, on the laptop's clock.
 */
export class Playback {
  private moments: Moment[] = [];
  private queue: { at: number; events: readonly GameEvent[] }[] = [];
  /** The times of the events that have come lately. */
  private readonly had = new Set<number>();
  /** How old the newest moment had become each time another one came. */
  private ages: { at: number; age: number }[] = [];
  private shown = -Infinity;
  private last: number | null = null;
  private behind: number = PAST.least;

  /** How far in the past the picture is, ms. */
  get past(): number {
    return this.behind;
  }

  /** The newest moment there is. */
  get newest(): number | null {
    return this.moments.at(-1)?.at ?? null;
  }

  clear(): void {
    this.moments = [];
    this.queue = [];
    this.had.clear();
    this.ages = [];
    this.shown = -Infinity;
    this.last = null;
    this.behind = PAST.least;
  }

  moment(at: number, view: GameView, now: number): void {
    const before = this.newest;
    if (before !== null) {
      if (at <= before) return;
      if (at - before < STALE) this.ages.push({ at: now, age: now - before });
    }
    this.moments.push({ at, view, arrived: now });
    while (this.moments.length > 2 && this.moments[1]!.at < at - KEPT) this.moments.shift();
    while (this.ages.length > 0 && now - this.ages[0]!.at >= ARRIVALS.ms) this.ages.shift();
  }

  /** All events of one picture come together, so their time tells a copy that came by the other way. In any order: what was lost directly comes later by the server. */
  events(at: number, events: readonly GameEvent[]): void {
    if (this.had.has(at)) return;
    this.had.add(at);
    let i = this.queue.length;
    while (i > 0 && this.queue[i - 1]!.at > at) i--;
    this.queue.splice(i, 0, { at, events });
    const old = Math.max(at, this.newest ?? at) - KEPT;
    while (this.queue.length > 0 && this.queue[0]!.at < old) this.queue.shift();
    for (const t of this.had) {
      if (t >= old) break; // about in their order
      this.had.delete(t);
    }
  }

  /** How far back it takes for all but a few moments to be there in time. */
  private wanted(now: number): number {
    this.ages = this.ages.filter((a) => now - a.at < ARRIVALS.ms);
    const ages = this.ages.map((a) => a.age).sort((a, b) => b - a);
    return Math.min(PAST.most, Math.max(PAST.least, ages[Math.floor(ages.length * ARRIVALS.late)] ?? 0));
  }

  /** The picture at `now`, and what has happened since the last one. `stalled`: nothing new for a second. */
  frame(now: number, scene?: SceneBlend): { view: GameView | null; events: GameEvent[]; stalled: boolean } {
    const dt = Math.max(0, now - (this.last ?? now)) / 1000;
    this.last = Math.max(now, this.last ?? now);
    const off = this.wanted(now) - this.behind;
    this.behind += Math.min(DRIFT.back * dt, Math.max(-DRIFT.on * dt, off));
    this.shown = Math.max(this.shown, now - this.behind);

    while (this.moments.length > 2 && this.moments[1]!.at <= this.shown) this.moments.shift();
    const events: GameEvent[] = [];
    while (this.queue.length > 0 && this.queue[0]!.at <= this.shown) {
      const e = this.queue.shift()!;
      if (this.shown - e.at < STALE) events.push(...e.events);
    }
    const newest = this.newest;
    return { view: this.picture(now, scene), events, stalled: newest === null || now - newest > STALE };
  }

  private picture(now: number, scene?: SceneBlend): GameView | null {
    const [a, b] = this.moments;
    if (!a) return null;
    if (!b || this.shown <= a.at) return a.view;
    if (this.shown >= b.at) return b.view;
    if (b.at - a.at > STALE) return a.view;
    return blendViews(a.view, b.view, (this.shown - a.at) / (b.at - a.at), scene && this.latest(now, scene), scene);
  }

  /** What is steered directly, without waiting: from the moment before to the last one, over the time until the next should come. */
  private latest(now: number, scene: SceneBlend): GameView {
    const [p, q] = this.moments.slice(-2) as [Moment, Moment];
    const k = Math.min(1, Math.max(0, (now - q.arrived) / (q.at - p.at)));
    return { ...q.view, scene: scene(p.view.scene, q.view.scene, k, q.view.scene) };
  }
}
