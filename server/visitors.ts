import type { IncomingMessage } from 'node:http';
import { isIP } from 'node:net';

/** The first four groups of an IPv6 address: a home gets all that begin so. */
function network(address: string): string {
  const [head = '', tail = ''] = address.toLowerCase().split('%')[0]!.split('::');
  const [a, b] = [head, tail].map((x) => (x === '' ? [] : x.split(':'))) as [string[], string[]];
  const groups = address.includes('::') ? [...a, ...Array<string>(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b] : a;
  return `${groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':')}::/64`;
}

/** Where someone comes from, for counting only. `header`: see SiteSettings; what is not an address there does not count. */
export function addressOf(req: IncomingMessage, header: string | null): string {
  const said = header === null ? undefined : req.headers[header];
  const address = (typeof said === 'string' && isIP(said) !== 0 ? said : req.socket.remoteAddress ?? '').replace(/^::ffff:(?=\d+\.)/i, '');
  const kind = isIP(address);
  return kind === 0 ? 'unknown' : kind === 4 ? address : network(address);
}

/** For so long nobody new comes in from where someone was cut off, ms: who comes back at once each time would keep the server busy. */
const SHUT_MS = 10_000;
/** New connections a second from one address, once it has made twice as many as it may have at once. */
const AGAIN = 4;
/** So many addresses are looked through for those of which nothing has to be known any more. */
const MANY = 1000;

/** Who is there now, by address. In memory only. */
export class Visitors {
  private readonly each = new Map<string, number>();
  private count = 0;

  /** How many connections an address may still make at once, and since when that is so, ms. */
  private readonly tries = new Map<string, { left: number; at: number }>();
  /** Shut until then, ms. */
  private readonly shutUntil = new Map<string, number>();

  constructor(private readonly most: number, private readonly mostEach: number, private readonly now: () => number = Date.now) {}

  /** Someone from there sent far too much. Whoever else is there from the same address stays. */
  shut(address: string): void {
    const now = this.now();
    if (this.shutUntil.size >= MANY) for (const [a, until] of this.shutUntil) if (until <= now) this.shutUntil.delete(a);
    this.shutUntil.set(address, now + SHUT_MS);
  }

  private mayTry(address: string): boolean {
    const now = this.now();
    const most = 2 * this.mostEach;
    const left = (t: { left: number; at: number }): number => Math.min(most, t.left + ((now - t.at) / 1000) * AGAIN);
    if (this.tries.size >= MANY) for (const [a, t] of this.tries) if (left(t) >= most) this.tries.delete(a);
    const t = this.tries.get(address);
    const n = t ? left(t) : most;
    if (n < 1) return false;
    this.tries.set(address, { left: n - 1, at: now });
    return true;
  }

  /** What to call once they have gone, or null when there is no place for them. */
  enter(address: string): (() => void) | null {
    if ((this.shutUntil.get(address) ?? 0) > this.now() || !this.mayTry(address)) return null;
    const n = this.each.get(address) ?? 0;
    if (this.count >= this.most || n >= this.mostEach) return null;
    this.each.set(address, n + 1);
    this.count++;
    let here = true;
    return () => {
      if (!here) return;
      here = false;
      this.count--;
      const left = this.each.get(address)! - 1;
      if (left > 0) this.each.set(address, left);
      else this.each.delete(address);
    };
  }
}
