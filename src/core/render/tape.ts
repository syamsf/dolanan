import type { ContactView, CourtScene, GameEvent, GameView } from '../game.ts';
import { blendViews, mixVec } from '../online/blend.ts';
import { REPLAY, type ReplayView } from '../replay.ts';
import type { Vec3 } from '../vec.ts';

/** Kept from so long before the last hit, s: the figures have to be running already when the replay begins. */
const KEEP = 1.6;
/** ... but no longer than this, s. */
const LONGEST = 20;
/** Seen from less than this before the hit, or with a hole this long in it, there is nothing to show, s. */
const LEAST = 0.15;
const HOLE = 0.3;

interface Seen { clock: number; view: GameView }
interface Heard { clock: number; e: GameEvent }

/** What a screen has seen and heard of the point so far. */
export class Tape {
  private seen: Seen[] = [];
  private heard: Heard[] = [];
  private hit = -Infinity;

  clear(): void {
    this.seen = [];
    this.heard = [];
    this.hit = -Infinity;
  }

  /** Once a frame: what is drawn. */
  watch(view: GameView): void {
    const { clock } = view;
    const last = this.seen.at(-1);
    if (clock === undefined || clock === last?.clock) return;
    // Another match, or everyone has been put somewhere else for the next serve.
    if (last && (clock < last.clock || (view.atServeBoundary && !last.view.atServeBoundary))) this.clear();
    this.seen.push({ clock, view });
    const from = (this.hit === -Infinity ? clock : Math.max(this.hit, clock - LONGEST)) - KEEP;
    while (this.seen[1] && this.seen[1].clock <= from) this.seen.shift();
    while (this.heard[0] && this.heard[0].clock < from) this.heard.shift();
  }

  /** What has happened by the picture seen last. */
  hear(e: GameEvent): void {
    const { clock } = this.seen.at(-1) ?? {};
    if (clock === undefined || (e.type !== 'hit' && e.type !== 'fx')) return;
    if (e.type === 'fx' && e.name === 'full') return; // that is news only once
    if (e.type === 'hit') this.hit = clock;
    this.heard.push({ clock, e });
  }

  /** What `r` shows, or null when too little of it was seen here. */
  cut(r: ReplayView, how: CourtScene['again']): Reel | null {
    const { seen } = this;
    const [from, to] = [r.hit.clock - REPLAY.before, r.down.clock + REPLAY.past];
    const hit = this.heard.findLast((h) => h.e.type === 'hit');
    if (hit?.e.type !== 'hit' || hit.e.slot !== r.hit.slot || !seen[0] || seen[0].clock > r.hit.clock - LEAST || seen.at(-1)!.clock < r.down.clock) return null;
    if (seen.some((s, i) => i > 0 && s.clock > from && seen[i - 1]!.clock < to && s.clock - seen[i - 1]!.clock > HOLE)) return null;
    // With a swing that came late the ball was seen to bounce, though it had been hit before that: it never did.
    const known = this.heard.indexOf(hit);
    const heard = this.heard.filter((h, i) => i >= known || h.clock < r.hit.clock);
    const lands = heard.find((h) => h.clock >= hit.clock && h.e.type === 'fx' && (h.e.name === 'bounce' || h.e.name === 'floor'));
    const dated = heard.map((h) => (h === hit || (h.clock === hit.clock && h.e.type === 'fx' && h.e.name === 'used') ? { ...h, clock: r.hit.clock } : h === lands ? { ...h, clock: r.down.clock } : h)); // when it really happened
    return new Reel(this.withHit(r, hit, how), dated, r, how);
  }

  /** A swing counts from when it was made, but it is known a little later: from the hit on the ball flies as it was hit, and the player knows it is coming. */
  private withHit({ hit }: ReplayView, heard: Heard, how: CourtScene['again']): Seen[] {
    const known = this.seen.findIndex((s) => s.clock >= heard.clock);
    const after = this.seen[known]!;
    const before = this.seen.slice(0, known).filter((s) => s.clock < hit.clock - 1e-6);
    const early = after.clock - hit.clock;
    const last = this.seen[known - 1] ?? after;
    const { view } = after;
    const made: Seen[] = early > 1e-6 ? [{
      clock: hit.clock,
      view: { ...view, clock: hit.clock, players: (before.at(-1) ?? last).view.players, ball: hit.pos, contact: later(view.contact, -early), scene: how.ball(view.scene, hit.pos) },
    }] : [];
    const expected = before.map(({ clock, view: v }): Seen => ({
      clock, view: v.contact?.slot === hit.slot ? { ...v, contact: { ...v.contact, planned: { inSec: hit.clock - clock, pos: hit.pos, seen: true } } } : v,
    }));
    return [...expected, ...made, ...this.seen.slice(known)];
  }

}

/** The contact as it is `sec` later. */
const later = (c: ContactView | null, sec: number): ContactView | null =>
  c && { ...c, inSec: c.inSec - sec, ...(c.planned ? { planned: { ...c.planned, inSec: c.planned.inSec - sec } } : {}) };

/** The end of a point, to be looked at at any moment of it. */
export class Reel {
  /** The first moment there is. */
  readonly start: number;

  constructor(private readonly seen: Seen[], private readonly heard: Heard[], private readonly about: ReplayView, private readonly how: CourtScene['again']) {
    this.start = seen[0]!.clock;
    this.land();
    heard.sort((a, b) => a.clock - b.clock);
  }

  /** The ball is on the floor when it is, and not between two pictures. */
  private land(): void {
    const { clock, pos } = this.about.down;
    const i = this.seen.findIndex((s) => s.clock > clock + 1e-6);
    if (i < 1 || this.seen[i - 1]!.clock > clock - 1e-6) return;
    const { view } = this.seen[i - 1]!;
    if (!view.ball) return;
    const at = this.at(clock);
    this.seen.splice(i, 0, { clock, view: { ...at, ball: pos, scene: this.how.ball(at.scene, pos) } });
  }

  at(clock: number): GameView {
    const { seen } = this;
    let i = 0;
    for (let [low, high] = [0, seen.length - 1]; low <= high;) {
      const mid = (low + high) >> 1;
      if (seen[mid]!.clock <= clock) [i, low] = [mid, mid + 1];
      else high = mid - 1;
    }
    const [a, b] = [seen[i]!, seen[i + 1]];
    if (!b || clock <= a.clock) return a.view;
    const v = blendViews(a.view, b.view, (clock - a.clock) / (b.clock - a.clock), b.view, this.how.blend);
    // Two pictures may not be about the same hit: until the second one the time to the first runs on.
    return { ...v, contact: later(a.view.contact, clock - a.clock) };
  }

  /** What happened after `from`, up to and with `to`. */
  between(from: number, to: number): readonly Heard[] {
    return this.heard.filter((h) => h.clock > from && h.clock <= to);
  }

  /** Where the ball is, as far as it goes: up to where it came down. */
  ball(clock: number): Vec3 {
    const { hit, down } = this.about;
    if (clock >= down.clock) return down.pos;
    return this.at(Math.max(clock, hit.clock)).ball ?? mixVec(hit.pos, down.pos, Math.max(0, (clock - hit.clock) / (down.clock - hit.clock)));
  }
}
