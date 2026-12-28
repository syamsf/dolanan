/** What is done with the hands. `along`, here and in the match: where the hand is, -1 back to 1 forward. */
export type Job = 'saw' | 'pump';

/** So far has the hand to go for a barrel, in so many bites. */
const SAW = 11;
const BITES = 13;
/** The saw follows the hand with so much play to either side: a hand that only trembles does not move it. */
const PLAY = 0.15;
/** The slide is at its back below this, and home again above that. */
const OPEN = -0.55;
const HOME = -0.18;

/** How far a movement is, from where the hand is. The dealer and a movement by itself go through the same. */
export class Move {
  private at = 0;
  private far = 0;
  private quick = 0;
  private back = false;
  private strokes = 0;
  /** Where the saw is; the hand is at `at`. */
  private blade = 0;

  constructor(readonly job: Job) {}

  /** 0..1 */
  get k(): number { return this.far; }
  get along(): number { return this.at; }
  /** How fast the hand is, in reaches a second. */
  get speed(): number { return this.quick; }
  get done(): boolean { return this.far >= 1; }
  /** The pump was at its back. */
  get opened(): boolean { return this.back; }

  /** The hand is `along` after `sec`. Says what just happened, for sound and buzz. */
  to(along: number, sec: number): 'stroke' | 'open' | 'done' | null {
    if (this.done || sec <= 0) return null;
    const way = Math.abs(along - this.at);
    this.quick += (way / sec - this.quick) * Math.min(1, sec * 25);
    this.at = along;
    const what = this.job === 'saw' ? this.saw(along) : this.pump(along);
    if (this.far < 1 - 1e-9) return what;
    this.far = 1;
    return 'done';
  }

  private saw(along: number): 'stroke' | null {
    const way = Math.max(0, Math.abs(along - this.blade) - PLAY);
    this.blade += Math.sign(along - this.blade) * way;
    this.far += way / SAW;
    const strokes = Math.floor(this.far * BITES);
    if (strokes <= this.strokes) return null;
    this.strokes = strokes;
    return 'stroke';
  }

  private pump(along: number): 'open' | null {
    if (this.back) {
      this.far = along > HOME ? 1 : 0.9;
      return null;
    }
    this.back = along < OPEN;
    this.far = Math.min(0.9, Math.max(0, -along * 0.6));
    return this.back ? 'open' : null;
  }
}

/** The same done by itself, `t` s after it began: where the hand is. */
export const byItself = (job: Job, t: number): number =>
  job === 'saw' ? Math.sin(t * 8.5) * 0.95 : -Math.sin(Math.min(1, Math.max(0, t - 0.12) / 0.42) * Math.PI) * 0.95;
