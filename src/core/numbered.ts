import type { Numbered, PhoneMsg } from '../shared/protocol.ts';

/** Where something is now, many times a second: only the newest is of use. Everything else counts once, however late it comes. */
export const STREAMS: ReadonlySet<PhoneMsg['type']> = new Set(['draw', 'blade', 'slide', 'arm', 'throwTrace'] as const);

/** So many numbers are remembered at least: a copy by the server comes seconds later at most. */
const KEEP = 1000;

/** Of one phone, whose messages may come by the direct line, by the server, or by both. */
export class Once {
  private newest = 0;
  private seen = new Set<number>();
  private before = new Set<number>();

  /** Whether this one counts: it is not a copy, nor one that is of no use any more. Without a number there is only one way. */
  fresh({ type, n }: PhoneMsg & Numbered): boolean {
    if (n === undefined) return true;
    if (STREAMS.has(type)) {
      if (n <= this.newest) return false;
    } else {
      if (this.seen.has(n) || this.before.has(n)) return false;
      if (this.seen.size >= KEEP) [this.before, this.seen] = [this.seen, new Set()];
      this.seen.add(n);
    }
    this.newest = Math.max(this.newest, n);
    return true;
  }
}
