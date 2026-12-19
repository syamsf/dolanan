import { ClockSync } from '../sim/clock.ts';

interface PhoneClock {
  sync: ClockSync;
  rtt: number | null;
}

/** One ClockSync per phone (by clientId), plus its latest round-trip time. Times in ms. */
export class PhoneClocks {
  private readonly clocks = new Map<string, PhoneClock>();

  /** Start fresh for a (re)joining phone: a reloaded page has a new clock origin. */
  reset(clientId: string): void {
    this.clocks.set(clientId, { sync: new ClockSync(), rtt: null });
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
    c.rtt = now - h0;
  }

  rtt(clientId: string): number | null {
    return this.clocks.get(clientId)?.rtt ?? null;
  }

  /** Seconds since phone time `t` happened, judged on the host clock (0 without a clock estimate). */
  ageSec(clientId: string, t: number, now: number): number {
    const hostT = this.clocks.get(clientId)?.sync.toHostTime(t) ?? now;
    return Math.max(0, (now - hostT) / 1000);
  }
}
