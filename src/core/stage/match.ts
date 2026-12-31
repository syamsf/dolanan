import { slotsOf, type GameConfig, type GameEvent, type GameMatch, type GameView, type PlayerInput } from '../game.ts';
import { near, type Reach } from '../reach.ts';
import { createRng, type Rng } from '../rng.ts';
import { flickOf, type Flick } from './hand.ts';

/** No swing is taken for older than this, s: it was held up on its way, and what it was for is over. */
const OLDEST = 0.35;

/** ... and none that nobody asked for within so many pictures: it was for something before, such as the end of the last swing. */
const KEPT = 3;

/** What the new games' matches have in common: who plays, what each hand did, and what there is to tell. */
export abstract class StageMatch implements GameMatch {
  protected readonly rng: Rng;
  protected readonly slots: readonly number[];
  private readonly who = new Map<number, 'human' | 'ai'>();
  private readonly flicks = new Map<number, { f: Flick; step: number }[]>();
  private steps = 0;
  /** What keys did while the match stood still: whoever let go then does not hold them any more. */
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
  setController(slot: number, c: 'human' | 'ai'): void { this.who.set(slot, c); this.flicks.delete(slot); }
  setPaused(p: boolean): void {
    this.paused = p;
    if (p) return;
    const all = [...this.missed.values()];
    this.missed.clear();
    for (const does of all) does();
  }
  setReach(slot: number, r: Reach): void { this.reach.set(slot, r); }

  input(slot: number, i: PlayerInput): void {
    if (this.paused && (i.kind === 'keys' || i.kind === 'hold')) this.missed.set(`${slot} ${i.kind}`, () => this.input(slot, i));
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
  /** How long ago a move was made, by what its player saw then, s. */
  protected late(slot: number, f: Flick): number { return f.ageSec + (this.reach.get(slot) ?? near(this.cfg.screenDelay ?? 0, 0)).delay; }

  protected tell(...e: GameEvent[]): void { this.told.push(...e); }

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
