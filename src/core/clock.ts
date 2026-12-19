/**
 * Estimates the offset between a phone clock and the host clock from ping
 * round trips. All times in milliseconds.
 */
const KEEP = 20;
const BEST = 5;

interface Sample {
  offset: number;
  rtt: number;
}

export class ClockSync {
  private samples: Sample[] = [];

  /** h0: host send time, p: phone time on receipt, h1: host receive time. */
  addSample(h0: number, p: number, h1: number): void {
    this.samples.push({ offset: p - (h0 + h1) / 2, rtt: h1 - h0 });
    if (this.samples.length > KEEP) this.samples.shift();
  }

  /** phone − host: median offset of the lowest-RTT samples among the last 20. */
  offset(): number | null {
    if (this.samples.length === 0) return null;
    const best = [...this.samples]
      .sort((a, b) => a.rtt - b.rtt)
      .slice(0, BEST)
      .map((s) => s.offset)
      .sort((a, b) => a - b);
    const mid = best.length >> 1;
    return best.length % 2 === 1 ? best[mid] : (best[mid - 1] + best[mid]) / 2;
  }

  toHostTime(p: number): number | null {
    const off = this.offset();
    return off === null ? null : p - off;
  }
}
