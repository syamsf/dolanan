/** The last pictures that are looked at, s, and what counts as slow and as quick, ms: at 60 a second one takes 16.7, at 50 it takes 20. */
const LOOK = 3;
const SLOW = 21.5;
const QUICK = 17.6;
/** Longer than this is no slow picture: the page was not on screen, or something was loaded. */
const GAP = 250;
/** Fewer pixels must bring the time of a picture down to this part of what it was, or they were not the reason. */
const HELPS = 0.87;
/** Each step leaves this part of the pixels, to each side; and there are never fewer than on a screen of this many. */
const STEP = 0.75;
const FINE = 1920 * 1080;

/** Notices when pictures take too long and tries fewer pixels, a step at a time. When all steps do not help it takes them back:
 *  then the screen is slow by itself, or the browser holds back, or something else keeps the computer busy. */
export class Pace {
  /** How many steps are taken now. */
  steps = 0;
  private took: number[] = [];
  private sum = 0;
  /** What it was like before the first step of this try. */
  private before: { ms: number; steps: number } | null = null;
  private useless = false;

  /** `ms`: how long after the last picture this one came. `more`: whether another step would take pixels away. True when `steps` has changed. */
  next(ms: number, more: boolean): boolean {
    if (!(ms > 0)) return false;
    if (ms > GAP) {
      this.forget();
      return false;
    }
    this.took.push(ms);
    this.sum += ms;
    if (this.sum < LOOK * 1000) return false;
    const most = (test: (t: number) => boolean): boolean => this.took.filter(test).length > this.took.length / 2;
    const [mean, slow] = [this.sum / this.took.length, most((t) => t > SLOW)];
    if (most((t) => t < QUICK)) this.useless = false;
    while (this.sum >= LOOK * 1000) this.sum -= this.took.shift()!;
    if (!slow) this.before = null;
    return slow && !this.useless && this.ease(mean, more);
  }

  private ease(ms: number, more: boolean): boolean {
    if (more) {
      this.before ??= { ms, steps: this.steps };
      this.steps++;
    } else {
      const { before } = this;
      this.before = null;
      if (!before || ms < before.ms * HELPS) return false;
      this.useless = true; // until it has been quick again
      this.steps = before.steps;
    }
    this.forget();
    return true;
  }

  /** Another sport: all pixels again. */
  begin(): void {
    this.steps = 0;
    this.before = null;
    this.forget();
  }

  private forget(): void {
    this.took = [];
    this.sum = 0;
  }
}

/** So many of the screen's own pixels to one of the page's, which has `area` of them, after so many steps. */
export function sharpness(screen: number, steps: number, area: number): number {
  const best = Math.min(screen || 1, 2);
  return Math.max(Math.min(best, Math.sqrt(FINE / area)), best * STEP ** steps);
}
