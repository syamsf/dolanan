/** The last pictures that are looked at, s, and what counts as slow and as quick, ms: at 60 a second one takes 16.7, at 50 it takes 20. */
const LOOK = 3;
const SLOW = 21.5;
const QUICK = 17.6;
/** One that takes longer than this is no slow picture: something was loaded. After another one it is, for a very slow computer, */
const GAP = 250;
/** ... unless it took this long: then the page was not on screen. */
const AWAY = 1000;
/** Fewer pixels must bring the time of a picture down to this part of what it was, or they were not the reason. */
const HELPS = 0.87;
/** After so many steps without that, no more are tried. */
const TRIES = 2;
/** Each step leaves this part of the pixels, to each side; and there are never fewer than on a screen of this many. */
const STEP = 0.75;
const LEAST = 960 * 540;
/** With fewer than this many it may be seen. */
const FINE = 1920 * 1080;

/** Notices when pictures take too long and tries a simpler picture, a step at a time: fewer pixels, and at last no shadows. When that does not help it takes it back:
 *  then the screen is slow by itself, or the browser holds back, or something else keeps the computer busy. */
export class Pace {
  /** How many steps are taken now. */
  steps = 0;
  /** They have made the pictures come quicker. */
  helped = false;
  private took: number[] = [];
  private sum = 0;
  /** What it was like before the first step of this try. */
  private before: { ms: number; steps: number } | null = null;
  private useless = false;
  /** The last picture took longer than GAP. */
  private gap = false;

  /** `ms`: how long after the last picture this one came. `more`: whether another step would take something away. True when `steps` has changed. */
  next(ms: number, more: boolean): boolean {
    if (!(ms > 0)) return false;
    const again = this.gap;
    this.gap = ms > GAP;
    if (this.gap && (!again || ms >= AWAY)) {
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
    if (this.before && mean < this.before.ms * HELPS) this.helped = true;
    if (!slow) this.before = null;
    return slow && !this.useless && this.ease(mean, more);
  }

  private ease(ms: number, more: boolean): boolean {
    const { before } = this;
    const vain = before !== null && ms >= before.ms * HELPS;
    if (more && !(vain && this.steps - before.steps >= TRIES)) {
      this.before ??= { ms, steps: this.steps };
      this.steps++;
    } else {
      this.before = null;
      if (!vain) return false;
      this.useless = true; // until it has been quick again
      this.steps = before.steps;
    }
    this.forget();
    return true;
  }

  /** Another sport: all pixels again. */
  begin(): void {
    this.steps = 0;
    this.helped = false;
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
  return Math.max(Math.min(best, Math.sqrt(LEAST / area)), best * STEP ** steps);
}

/** Whether the last of the steps took no pixels, as there were none left to take: then it took the shadows. After that there is nothing more. */
export const bare = (screen: number, steps: number, area: number): boolean => steps > 0 && sharpness(screen, steps, area) === sharpness(screen, steps - 1, area);

/** Whether it may be seen that the picture is simpler. */
export const simpler = (screen: number, steps: number, area: number): boolean =>
  bare(screen, steps, area) || sharpness(screen, steps, area) < Math.min(sharpness(screen, 0, area), Math.sqrt(FINE / area));
