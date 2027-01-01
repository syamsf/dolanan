import { slotsOf, type GameConfig, type GameEvent, type GameMatch, type GameView, type MoveFacts, type PlayerInput } from '../game.ts';
import { near, type Reach } from '../reach.ts';
import { createRng, type Rng } from '../rng.ts';
import { flickOf, type Flick } from './hand.ts';

/** No swing is taken for older than this, s: it was held up on its way, and what it was for is over. */
const OLDEST = 0.35;

/** ... and none that nobody asked for within so many pictures: it was for something before, such as the end of the last swing. */
const KEPT = 3;
/** A move weaker than this, some 500 deg/s, may be a wind-up: people swing at 550 to 1400 (2026-12-31). It waits so long for the real one, s. */
const WEAK = 0.4;
const WAITS = 0.65;

/** What the new games' matches have in common: who plays, what each hand did, and what there is to tell. */
export abstract class StageMatch implements GameMatch {
  protected readonly rng: Rng;
  protected readonly slots: readonly number[];
  private readonly who = new Map<number, 'human' | 'ai'>();
  private readonly flicks = new Map<number, { f: Flick; step: number }[]>();
  /** Weak moves that came too early, and when. */
  private readonly wound = new Map<number, { f: Flick; at: number }>();
  private steps = 0;
  /** What keys, a thumb and buttons that are held did while the match stood still: whoever let go then does not hold them any more. */
  private readonly missed = new Map<string, () => void>();
  private readonly reach = new Map<number, Reach>();
  private told: GameEvent[] = [];
  protected paused = false;
  /** Match time, s. */
  protected clock = 0;

  constructor(protected readonly cfg: GameConfig) {
    this.rng = createRng(cfg.seed);
    this.slots = slotsOf(cfg);
    for (const s of this.slots) this.who.set(s, cfg.controllers[s] ?? 'ai');
  }

  abstract get view(): GameView;
  protected abstract go(dt: number): void;

  protected human(slot: number): boolean { return this.who.get(slot) === 'human'; }
  setController(slot: number, c: 'human' | 'ai'): void { this.who.set(slot, c); this.flicks.delete(slot); this.wound.delete(slot); }
  setPaused(p: boolean): void {
    this.paused = p;
    if (p) return;
    const all = [...this.missed.values()];
    this.missed.clear();
    for (const does of all) does();
  }
  setReach(slot: number, r: Reach): void { this.reach.set(slot, r); }

  input(slot: number, i: PlayerInput): void {
    const held = i.kind === 'keys' || i.kind === 'hold' || i.kind === 'pad' ? i.kind : i.kind === 'choose' && /:(up|down)$/.test(i.what) ? i.what.split(':')[0]! : null;
    if (this.paused && held) this.missed.set(`${slot} ${held}`, () => this.input(slot, i));
    if (this.paused || !this.human(slot)) return;
    const f = flickOf(i);
    if (f && f.ageSec < OLDEST) this.flicks.set(slot, [...(this.flicks.get(slot) ?? []), { f, step: this.steps }].slice(-3));
    else if (!f) this.hears(slot, i);
  }
  /** Whatever else a hand does. */
  protected hears(_slot: number, _i: PlayerInput): void {}

  /** What that hand did since it was asked last, the first of it. */
  protected flick(slot: number): Flick | null {
    const all = this.flicks.get(slot);
    this.flicks.delete(slot);
    return all?.find((q) => this.steps - q.step <= KEPT)?.f ?? null;
  }
  /**
   * What that hand did about a ball, if it can be meant for it. A weak move that is too early may only be the wind-up of the real one: it waits for that, and
   * counts after all if there is none until `last`. `early`: how much too early a move is, s; more than `good` is too early.
   */
  protected meant(slot: number, early: (f: Flick) => number, good: number, last: boolean): Flick | null {
    const f = this.flick(slot);
    if (f && f.power < WEAK && early(f) > good) {
      this.wound.set(slot, { f, at: this.clock });
      this.moved(slot, 'swing', 'weak', { late: -early(f) }, f);
      return null;
    }
    const w = this.wound.get(slot);
    if (!f && !last) return null;
    this.wound.delete(slot);
    if (f || !w || this.clock - w.at > WAITS) return f;
    return { ...w.f, ageSec: w.f.ageSec + this.clock - w.at }; // as early as it was
  }
  /** How long ago a move was made, by what its player saw then, s. */
  protected late(slot: number, f: Flick): number { return f.ageSec + (this.reach.get(slot) ?? near(this.cfg.screenDelay ?? 0, 0)).delay; }

  protected tell(...e: GameEvent[]): void { this.told.push(...e); }
  /** For the record: what somebody did, with which move of the hand if with one, and what came of it. */
  protected moved(slot: number, what: string, came: string, o: Omit<MoveFacts, 'slot' | 'ai' | 'what' | 'came'> = {}, f?: Flick | null): void {
    this.tell({ type: 'moved', move: { slot, ai: !this.human(slot), what, came, ...(f ? { way: f.push ? 'push' : f.way, strength: f.power, age: f.ageSec } : {}), ...o } });
  }

  step(dt: number): GameEvent[] {
    if (!this.paused && dt > 0) {
      this.clock += dt;
      this.steps++;
      this.go(dt);
    }
    const all = this.told;
    this.told = [];
    return all;
  }
}
