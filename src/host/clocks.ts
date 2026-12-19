import { ClockSync } from '../sim/clock.ts';

/** Round trips kept for the latency dot: their median rides out single jittery samples. */
const RTT_SAMPLES = 5;

interface PhoneClock {
  sync: ClockSync;
  rtts: number[];
}

/** One ClockSync per phone (by clientId), plus its recent round-trip times. Times in ms. */
export class PhoneClocks {
  private readonly clocks = new Map<string, PhoneClock>();

  /** Start fresh for a (re)joining phone: a reloaded page has a new clock origin. */
  reset(clientId: string): void {
    this.clocks.set(clientId, { sync: new ClockSync(), rtts: [] });
  }

  remove(clientId: string): void {
    this.clocks.delete(clientId);
  }

  has(clientId: string): boolean {
    return this.clocks.has(clientId);
  }

  pong(clientId: string, h0: number, p: number, now: number): void {
    const c = this.clocks.get(clientId);
    if (!c) return;
    c.sync.addSample(h0, p, now);
    c.rtts.push(now - h0);
    if (c.rtts.length > RTT_SAMPLES) c.rtts.shift();
  }

  /** Median of the last 5 round trips (null before the first pong). */
  rtt(clientId: string): number | null {
    const r = this.clocks.get(clientId)?.rtts;
    if (!r || r.length === 0) return null;
    const s = [...r].sort((a, b) => a - b);
    const mid = s.length >> 1;
    return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  }

  /** Seconds since phone time `t` happened, judged on the host clock (0 without a clock estimate). */
  ageSec(clientId: string, t: number, now: number): number {
    const hostT = this.clocks.get(clientId)?.sync.toHostTime(t) ?? now;
    return Math.max(0, (now - hostT) / 1000);
  }
}
