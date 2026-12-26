import type { GameEvent } from '../game.ts';
import { sideOf, type Side } from '../follow.ts';
import type { Rng } from '../rng.ts';
import { Crowd, type Seat } from './crowd.ts';

/** From so many hits on a rally is one to jump for, whoever wins it. */
const LONG_RALLY = 8;
/** "Oh": the ball was out by less than this, m. */
const JUST_OUT = 0.7;
/** After a first serve that missed they are sorry for so long before they sit still for the second, s. */
const SORRY = 1;

/** The people around a court. They clap for a point, jump for a great one, and hold still when somebody serves. */
export class Fans {
  readonly crowd: Crowd;
  private hits = 0;
  /** Who hit last, and whether that was a smash. */
  private last: { side: Side; hard: boolean } | null = null;
  /** Where the last hit came down, once it has: well enough, or just out. */
  private down: 'well' | 'justOut' | null = null;
  private phase = '';
  private sorry = 0;

  /** `behind`: who sits behind the ball in the picture of whoever plays: they keep still for the whole rally. */
  constructor(seats: readonly Seat[], rng: Rng, behind: (s: Seat) => boolean) {
    this.crowd = new Crowd(seats, rng, { behind, dull: 0.36 });
  }

  /** The ball came down at `z`. `out`: by how much, m, 0 for on the court but not where a serve has to go; null for in. Only the first time after a hit counts. */
  landed(z: number, out: number | null): void {
    const across = this.last?.side !== (z > 0 ? 0 : 1); // else the net stopped it
    this.down ??= across && out !== null && out < JUST_OUT ? 'justOut' : 'well';
  }

  onEvent(e: GameEvent): void {
    if (e.type === 'hit') {
      this.hits++;
      this.last = { side: sideOf(e.slot), hard: e.hard };
      this.down = null;
      if (e.hard) this.crowd.clap();
    } else if (e.type === 'point') {
      if (this.down === 'justOut') this.crowd.sigh();
      else if ((this.last?.hard && this.last.side === e.team) || this.hits >= LONG_RALLY) this.crowd.cheer();
      else this.crowd.clap();
      this.begin();
    } else if (e.type === 'match') this.crowd.cheer();
  }

  /** The next rally. */
  private begin(): void {
    this.hits = 0;
    this.last = this.down = null;
  }

  update(phase: string, dt: number): void {
    // Only as it begins: another screen may hear of the serve a moment before it sees it.
    if (phase === 'serveWait' && this.phase !== phase) {
      const missed = this.down === 'justOut'; // and no point came of it
      this.sorry = missed ? SORRY : 0;
      if (missed) this.crowd.sigh();
      else this.crowd.calm();
      this.begin();
    }
    this.phase = phase;
    this.sorry = Math.max(0, this.sorry - dt);
    // A serve is on its way once it is hit; whoever came later knows it by the rally.
    const over = phase === 'pointOver' || phase === 'matchOver';
    this.crowd.hush(over || (this.sorry > 0 && this.hits === 0) ? 'no' : this.hits > 0 || phase === 'rally' ? 'behind' : 'all');
    this.crowd.update(dt);
  }

  /** Another match. */
  cut(): void {
    this.begin();
    this.phase = '';
    this.sorry = 0;
    this.crowd.reset();
  }
}

/** How far outside a court, m, half as wide and long as said; 0 for inside. */
export const outBy = ({ x, z }: { x: number; z: number }, halfWidth: number, halfLength: number): number =>
  Math.hypot(Math.max(0, Math.abs(x) - halfWidth), Math.max(0, Math.abs(z) - halfLength));
