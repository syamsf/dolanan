import type { Rng } from '../../core/rng.ts';
import { HELPS, T, type Doing, type Level } from './rules.ts';

export type Side = 0 | 1;
export const sideOf = (slot: number): Side => (slot < 2 ? 0 : 1);

export interface Puller {
  slot: number;
  side: Side;
  /** null: a person */
  level: Level | null;
  does: Doing;
  /** s in it, and how long it lasts */
  t: number;
  long: number;
  /** of a load: it is only pretended; of a heave: out of breath */
  fake: boolean;
  breath: number;
  /** wants to dig in */
  brace: boolean;
  /** what this heave has come to, m; it met others who dug in; and it made them slide */
  won: number;
  held: boolean;
  slid: boolean;
  /** what the others did as it began, and for how long one of them had been open then, s */
  faced: Doing;
  opened: number | null;
  /** A computer's next heave; from when until when it digs in; and when it pulls at somebody who is open; s of the pull. */
  next: number;
  from: number;
  until: number;
  react: number | null;
  /** how hard they work, 0..1: for the picture */
  strain: number;
}
export type TugEvent =
  | { is: 'load' | 'done'; who: Puller }
  | { is: 'heave'; who: Puller; tired: boolean }
  | { is: 'held'; who: Puller }
  | { is: 'slip'; side: Side; by: Puller | null }
  | { is: 'caught' | 'together' | 'edge'; side: Side }
  | { is: 'pull'; side: Side; by: 'line' | 'time' }
  | { is: 'start' | 'go' | 'over' };

/**
 * Two sides and a rope that stands still until somebody slips. Hold: one stands, and gets breath back. Heave: a short great pull, and one is open for a moment after it.
 * Dig in: nobody moves you, but it costs breath. A heave at somebody who is open makes them slide; one at somebody who has dug in does nothing, and leaves one open for longer.
 */
export class Tug {
  /** The flag, m: + is towards side 0; its speed, m/s; how hard the rope is pulled, 0..1. */
  x = 0;
  v = 0;
  tension = 0.4;
  /** s into the pull, less than 0 before it. */
  t: number = -T.count;
  pull = 1;
  readonly wins: [number, number] = [0, 0];
  readonly all: Puller[];
  /** Who won this pull, and for how long it is over, s. */
  won: Side | null = null;
  since = 0;
  over: Side | null = null;
  /** Which side slides now. */
  slides: Side | null = null;
  readonly events: TugEvent[] = [];
  private edged = false;

  /** `level`: of a player, null for a person; `need`: pulls to win. */
  constructor(slots: readonly number[], level: (slot: number) => Level | null, private readonly need: number, private readonly rng: Rng) {
    this.all = slots.map((slot) => ({
      slot, side: sideOf(slot), level: level(slot), does: 'hold', t: 0, long: 0, fake: false, breath: 1, brace: false, won: 0, held: false, slid: false, faced: 'hold', opened: null, next: 0, from: 0, until: 0, react: null, strain: 0,
    }));
    this.begin();
  }
  private begin(): void {
    Object.assign(this, { x: 0, v: 0, t: -T.count, won: null, since: 0, slides: null, edged: false });
    for (const p of this.all) Object.assign(p, { does: 'hold', t: 0, breath: 1, from: 0, until: 0, react: null, strain: 0, next: 0.9 + this.rng() * 1.2 });
  }

  of(slot: number): Puller { return this.all.find((p) => p.slot === slot)!; }
  side(s: Side): Puller[] { return this.all.filter((p) => p.side === s); }
  private others(p: Puller): Puller[] { return this.side((1 - p.side) as Side); }
  private mean(s: Side, of: (p: Puller) => number): number { const a = this.side(s); return a.reduce((n, p) => n + of(p), 0) / a.length; }
  tired(p: Puller): boolean { return p.breath < T.tired; }
  /** s until that side is open, or less than 0 for as long as it has been; null when nothing says so. */
  opens(s: Side): number | null {
    const f = this.side(s).map((p) => (p.does === 'heave' ? p.long - p.t : p.does === 'open' ? -p.t : p.does === 'slide' ? -0.01 : null)).filter((x) => x !== null);
    return f.length ? Math.max(...f) : null;
  }
  /** Somebody of that side is about to heave, as it seems. */
  comes(s: Side): boolean { return this.side(s).some((p) => p.does === 'load' && p.t > 0.1); }

  private start(p: Puller, sec: number, fake = false): void {
    const foes = this.others(p);
    const open = foes.find((q) => q.does === 'open' || q.does === 'slide');
    Object.assign(p, { does: 'load', t: 0, long: sec, fake, won: 0, held: false, slid: false, faced: (open ?? foes.find((q) => q.does === 'brace') ?? foes[0]!).does, opened: open?.does === 'open' ? open.t : null });
    this.events.push({ is: 'load', who: p });
    // Each computer over there is ready for it, or not; beside a person it helps them.
    for (const q of foes) {
      if (!q.level || this.tired(q)) continue;
      const helps = this.led(q);
      if (this.rng() < (helps ? HELPS : q.level.guard)) Object.assign(q, { from: this.t + (helps ? Math.max(0, sec - 0.1) : 0), until: this.t + sec + 0.43 });
    }
  }
  /** A person's hand moved, `late` s ago. Whether it is a heave: one who slides or has just heaved cannot. */
  heave(slot: number, late = 0): boolean {
    const p = this.of(slot);
    if (this.won !== null || this.t < 0 || p.does === 'load' || p.does === 'heave' || p.does === 'slide' || (p.does === 'open' && p.t < p.long * 0.55)) return false;
    const foes = this.others(p);
    const seen = foes.some((q) => !q.level) && !foes.some((q) => q.does === 'open' || q.does === 'slide');
    const sec = Math.max(T.least, (seen ? T.seen : T.load) - late);
    this.start(p, sec);
    if (p.opened !== null) p.opened -= late;
    const mate = this.side(p.side).find((q) => q.level && (q.does === 'hold' || q.does === 'brace' || q.does === 'open') && !this.tired(q));
    if (mate) this.start(mate, sec + 0.05 + this.rng() * 0.07);
    return true;
  }
  /** A computer with a person beside it. */
  private led(p: Puller): boolean { return p.level !== null && this.side(p.side).some((q) => !q.level); }
  private think(p: Puller, i: number): void {
    const lv = p.level!;
    if (p.does === 'slide') { p.brace = p.t > 0.25 + lv.late * 1.3 + 0.3 * Math.sin(i * 7 + this.pull); return; }
    p.brace = this.t >= p.from && this.t < p.until;
    if (p.brace || p.does !== 'hold' || this.led(p)) return;
    if (p.react !== null && this.t >= p.react) {
      p.react = null;
      if (!this.tired(p) && this.others(p).some((q) => q.does === 'open')) return this.both(p.side, Math.min(lv.tell, 0.16), false);
    }
    if (this.t >= p.next && p.breath > 0.42) this.both(p.side, lv.tell, this.rng() < lv.feint);
  }
  private both(s: Side, sec: number, fake: boolean): void {
    this.side(s).forEach((q, i) => {
      if (!q.level) return;
      q.next = this.t + q.level.every * (0.6 + 0.8 * this.rng()) + 0.5;
      if (q.does === 'hold' && !this.tired(q)) this.start(q, sec + i * 0.05, fake);
    });
  }

  step(dt: number): void {
    if (this.over !== null) return;
    if (this.won !== null) {
      this.since += dt;
      if (this.since < T.rest) return;
      if (this.wins[this.won] >= this.need) { this.over = this.won; this.events.push({ is: 'over' }); return; }
      this.pull++;
      this.begin();
      this.events.push({ is: 'start' });
      return;
    }
    const was = this.t;
    this.t += dt;
    if (this.t < 0) return;
    if (was < 0) this.events.push({ is: 'go' });
    this.all.forEach((p, i) => { if (p.level) this.think(p, i); this.goes(p, dt); });
    this.moves(dt);
    const far = Math.abs(this.x);
    const by = far >= T.line ? 'line' : this.t >= T.sec && (far > T.level || this.t >= T.sec + T.more) ? 'time' : null;
    if (!by) return;
    this.won = this.x === 0 ? (this.rng() < 0.5 ? 0 : 1) : this.x > 0 ? 0 : 1;
    this.wins[this.won]++;
    this.since = 0;
    this.slides = null;
    this.events.push({ is: 'pull', side: this.won, by });
  }
  private goes(p: Puller, dt: number): void {
    p.t += dt;
    const to = (does: Doing, long = 0): void => { Object.assign(p, { does, t: 0, long }); };
    if (p.does === 'load' && p.t >= p.long) {
      if (p.fake) to('hold');
      else {
        const tired = p.fake = this.tired(p);
        p.breath = Math.max(0, p.breath - T.cost);
        to('heave', T.heave);
        this.events.push({ is: 'heave', who: p, tired });
        if (this.side(p.side).some((q) => q !== p && q.does === 'heave' && q.t < T.together)) this.events.push({ is: 'together', side: p.side });
      }
    } else if (p.does === 'heave' && p.t >= p.long) {
      const held = p.held && p.won < 0.05;
      if (held) this.events.push({ is: 'held', who: p });
      to('open', (held ? T.stuck : p.won > 0.2 ? T.flow : T.open) * (p.level?.slow ?? 1));
      for (const q of this.others(p)) if (q.level && !this.led(q)) q.react = this.rng() < q.level.counter ? this.t + q.level.late * 0.9 : null;
      this.events.push({ is: 'done', who: p });
    } else if (p.does === 'open' && p.t >= p.long) to('hold');
    else if (p.does === 'hold' && p.brace && p.breath > 0.02) to('brace');
    else if (p.does === 'brace' && (!p.brace || p.breath <= 0)) to('hold');
    if (p.does === 'brace') p.breath = Math.max(0, p.breath - T.bracing * dt);
    else if (p.does === 'hold') p.breath = Math.min(1, p.breath + T.back * dt);
    const want = p.does === 'heave' ? 1 : p.does === 'brace' ? 0.85 : p.does === 'load' ? 0.35 : p.does === 'hold' ? 0.5 : 0.2;
    p.strain += (want - p.strain) * (1 - Math.exp(-14 * dt));
  }
  private moves(dt: number): void {
    const force = (s: Side): number => this.mean(s, (p) => T.pull[p.does] * (p.does === 'heave' && p.fake ? 0.62 : 1) * (p.does === 'brace' && this.tired(p) ? 0.75 : 1));
    const [a, b] = [force(0), force(1)];
    const to: Side = a > b ? 0 : 1;
    const them = (1 - to) as Side;
    const dir = to === 0 ? 1 : -1;
    const edge = (them === 0 ? -this.x : this.x) > T.edge;
    const stand = this.mean(them, (p) => T.stand[p.does] * (this.tired(p) ? 0.6 : 1)) + (edge ? T.last : 0);
    const left = Math.abs(a - b);
    this.tension += (Math.min(1, 0.18 + Math.max(a, b) * 0.48) - this.tension) * (1 - Math.exp(-10 * dt));
    // Only a heave moves the rope: who digs in or stands just does not give way.
    const pulled = left > stand && this.side(to).some((p) => p.does === 'heave');
    const sliding = this.slides !== null && Math.sign(this.v) === (this.slides === 0 ? -1 : 1);
    if (pulled) this.v += dir * T.quick * (left - stand * 0.6) * dt;
    const slow = pulled ? 0 : (sliding ? T.loose : T.grip) * dt;
    this.v = Math.abs(this.v) <= slow ? 0 : this.v - Math.sign(this.v) * slow;
    const dx = this.v * dt;
    this.x += dx;
    for (const p of this.all) {
      if (p.does !== 'heave') continue;
      p.won += dx * (p.side === 0 ? 1 : -1);
      const foes = this.others(p);
      if (foes.filter((q) => q.does === 'brace').length * 2 >= foes.length) p.held = true;
    }
    this.footing();
    if (!this.edged && Math.abs(this.x) > T.edge) { this.edged = true; this.events.push({ is: 'edge', side: this.x > 0 ? 1 : 0 }); } else if (Math.abs(this.x) < T.edge - 0.25) this.edged = false;
  }
  /** Whoever was open, and is pulled quickly, slides: until they stand again. */
  private footing(): void {
    const loser: Side | null = this.v > T.slides ? 1 : this.v < -T.slides ? 0 : null;
    if (loser !== null && this.slides === null && this.side(loser).some((p) => p.does === 'open' || this.tired(p))) {
      this.slides = loser;
      for (const p of this.side(loser)) {
        if (p.does === 'heave') this.events.push({ is: 'done', who: p });
        Object.assign(p, { does: 'slide', t: 0, long: 9, brace: p.level ? false : p.brace });
      }
      const by = this.all.filter((p) => p.side !== loser && p.does === 'heave');
      for (const p of by) p.slid = true;
      this.events.push({ is: 'slip', side: loser, by: by.find((p) => !p.level) ?? by[0] ?? null });
    }
    if (this.slides === null) return;
    const s = this.slides;
    for (const p of this.side(s)) if (p.does === 'slide' && p.brace && p.t > 0.12) Object.assign(p, { does: 'brace', t: 0 });
    if (!this.side(s).every((p) => p.does !== 'slide') && Math.abs(this.v) >= 0.04) return;
    for (const p of this.side(s)) if (p.does === 'slide') Object.assign(p, { does: 'hold', t: 0 });
    this.slides = null;
    this.events.push({ is: 'caught', side: s });
  }
}
