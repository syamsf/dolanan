import type { Numbered, PhoneMsg } from '../shared/protocol.ts';

/**
 * These say how something is until the next one, such as a step aside or how far a string is pulled: only the newest of its kind is of use, and an
 * older one that comes late would undo it. The string is let go by `loose`, so a pull from before that is old too. Everything else counts once, however late it comes.
 */
const KINDS: Readonly<Partial<Record<PhoneMsg['type'], string>>> = { aim: 'aim', arm: 'arm', slide: 'slide', blade: 'blade', draw: 'string' };
const ENDS: Readonly<Partial<Record<PhoneMsg['type'], string>>> = { loose: 'string' };

/** So many numbers are remembered at least: a copy by the server comes seconds later at most. */
const KEEP = 1000;

/** Of one phone, whose messages may come by the direct line, by the server, or by both, and in any order. */
export class Once {
  /** By kind, the number of the newest one. */
  private readonly newest = new Map<string, number>();
  private seen = new Set<number>();
  private before = new Set<number>();

  /** Whether this one counts: it is not a copy, nor one that is of no use any more. Without a number there is only one way. */
  fresh({ type, n }: PhoneMsg & Numbered): boolean {
    if (n === undefined) return true;
    const kind = KINDS[type];
    if (kind !== undefined) {
      if (n <= (this.newest.get(kind) ?? 0)) return false;
      this.newest.set(kind, n);
      return true;
    }
    if (this.seen.has(n) || this.before.has(n)) return false;
    if (this.seen.size >= KEEP) [this.before, this.seen] = [this.seen, new Set()];
    this.seen.add(n);
    const ended = ENDS[type];
    if (ended !== undefined) this.newest.set(ended, Math.max(this.newest.get(ended) ?? 0, n));
    return true;
  }
}
