import { ClockSync } from './clock.ts';

/** Round trips kept for the latency dot: their median rides out single jittery samples. */
const RTT_SAMPLES = 5;
const AGE_SAMPLES = 10;

interface PhoneClock {
  sync: ClockSync;
  /** By the server, and on the direct line (host/directLines.ts). */
  rtts: Record<'server' | 'direct', number[]>;
  /** How long the last swings were on their way, s. */
  ages: number[];
  /** What `phoneTime` goes by: how far the phone's clock is ahead, and when that was last looked at. */
  even: { ahead: number; at: number } | null;
}

/** `phoneTime` comes closer to the best estimate by this part of the time that goes by, so that it never jumps; unless it is off by more than so many ms. */
const EVEN = { by: 0.02, most: 100 } as const;

/** One ClockSync per phone (by clientId), plus its recent round-trip times. Times in ms. */
export class PhoneClocks {
  private readonly clocks = new Map<string, PhoneClock>();

  /** Start fresh for a (re)joining phone: a reloaded page has a new clock origin. */
  reset(clientId: string): void {
    this.clocks.set(clientId, { sync: new ClockSync(), rtts: { server: [], direct: [] }, ages: [], even: null });
  }

  remove(clientId: string): void {
    this.clocks.delete(clientId);
  }

  has(clientId: string): boolean {
    return this.clocks.has(clientId);
  }

  pong(clientId: string, h0: number, p: number, now: number, direct = false): void {
    const c = this.clocks.get(clientId);
    if (!c) return;
    c.sync.addSample(h0, p, now);
    const rtts = c.rtts[direct ? 'direct' : 'server'];
    rtts.push(now - h0);
    if (rtts.length > RTT_SAMPLES) rtts.shift();
  }

  /** Median of the last 5 round trips by that way (null before the first pong). */
  rtt(clientId: string, direct = false): number | null {
    const r = this.clocks.get(clientId)?.rtts[direct ? 'direct' : 'server'];
    if (!r || r.length === 0) return null;
    const s = [...r].sort((a, b) => a - b);
    const mid = s.length >> 1;
    return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  }

  /** A swing of theirs came, `ageSec` after it was made. */
  swung(clientId: string, ageSec: number): void {
    const ages = this.clocks.get(clientId)?.ages;
    if (ages && ages.push(ageSec) > AGE_SAMPLES) ages.shift();
  }

  /** How long their slow swings take lately, s: the second longest of the last ones, as one alone may be chance. */
  slow(clientId: string): number {
    const ages = this.clocks.get(clientId)?.ages ?? [];
    return [...ages].sort((a, b) => b - a)[1] ?? 0;
  }

  /** Seconds since phone time `t` happened, judged on the host clock (0 without a clock estimate). */
  ageSec(clientId: string, t: number, now: number): number {
    const hostT = this.clocks.get(clientId)?.sync.toHostTime(t) ?? now;
    return Math.max(0, (now - hostT) / 1000);
  }

  /** What the phone's clock says at `now`; to be asked once a picture. Null without a clock estimate. */
  phoneTime(clientId: string, now: number): number | null {
    const c = this.clocks.get(clientId);
    const ahead = c?.sync.offset() ?? null;
    if (!c || ahead === null) return null;
    const { even } = c;
    if (!even || Math.abs(ahead - even.ahead) > EVEN.most) c.even = { ahead, at: now };
    else {
      const step = EVEN.by * Math.max(0, now - even.at);
      c.even = { ahead: even.ahead + Math.min(step, Math.max(-step, ahead - even.ahead)), at: now };
    }
    return now + c.even!.ahead;
  }
}
