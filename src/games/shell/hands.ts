import type { PhoneMsg } from '../../shared/protocol.ts';

export type Blade = Pick<Extract<PhoneMsg, { type: 'blade' }>, 't' | 'q' | 'step' | 'g'>;

/** `stroke`: so far is a full reach, m. `push`, `place`: the speed and the place are forgotten in so long, ms. `gap`: no news for longer. `quiet`: pushes below this are nothing, cm/s2. Guesses, until real hands are recorded. */
export const HAND = { stroke: 0.12, push: 350, place: 600, gap: 300, quiet: 25 } as const;
/** What readings are off by is their average over so long, ms. */
const SLOW = 1500;
const MOST = 1.25;

/** From a phone's readings to where the hand is along the phone's long side: + while its top end goes forward. */
export class TableHand {
  private job: string | null = null;
  private last = -Infinity;
  private off = 0;
  private speed = 0;
  private place = 0;

  /** Where the hand is now, -1 back to 1 forward, or null: nothing to tell. */
  feed({ t, step, g }: Blade, job: string | null): number | null {
    if (job !== this.job) this.anew(job);
    if (job === null || t <= this.last) return null;
    if (t - this.last > HAND.gap) this.speed = 0;
    this.last = t;
    for (let i = 4; i < g.length; i += 6) this.push(g[i]!, step);
    return Math.min(MOST, Math.max(-MOST, this.place / HAND.stroke));
  }

  private anew(job: string | null): void {
    this.job = job;
    this.last = -Infinity;
    this.off = this.speed = this.place = 0;
  }

  private push(along: number, ms: number): void {
    this.off += (along - this.off) * (ms / SLOW);
    const a = along - this.off;
    this.speed = (this.speed + (Math.abs(a) < HAND.quiet ? 0 : a / 100) * (ms / 1000)) * Math.exp(-ms / HAND.push);
    this.place = (this.place + this.speed * (ms / 1000)) * Math.exp(-ms / HAND.place);
  }
}
