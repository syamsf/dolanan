/** The value that so large a part of them does not go beyond. */
function within(all: readonly number[], part: number): number {
  const s = [...all].sort((a, b) => a - b);
  return Math.round(s[Math.max(0, Math.ceil(s.length * part) - 1)] ?? 0);
}

/** For trying out play over the internet: how long the swings of one match were on their way to this page, and how long a message to a phone and back takes. */
export class OnTheWay {
  private readonly swings: number[] = [];
  private readonly trips: number[] = [];
  private late = 0;
  private direct = 0;

  /** `allowedSec`: one that takes longer may no longer count. `direct`: it was here first by the direct line. */
  swing(ageSec: number, allowedSec: number, direct = false): void {
    if (direct) this.direct++;
    this.swings.push(ageSec * 1000);
    if (ageSec > allowedSec) this.late++;
  }

  trip(rttMs: number): void { this.trips.push(rttMs); }

  /** One line for whoever tries it, in English only; '' without a swing. */
  text(): string {
    const n = this.swings.length;
    if (n === 0) return '';
    const trips = this.trips.length > 0 ? ` Round trip: ${within(this.trips, 0.5)} ms, 95% within ${within(this.trips, 0.95)} ms.` : '';
    return `Swings: ${n}. On the way: ${within(this.swings, 0.5)} ms, 95% within ${within(this.swings, 0.95)} ms, longest ${within(this.swings, 1)} ms. Too late: ${this.late} (${((this.late / n) * 100).toFixed(1)}%).${this.direct > 0 ? ` Direct: ${this.direct}.` : ''}${trips}`;
  }
}
