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

/** Who is there now, by address. In memory only. */
export class Visitors {
  private readonly each = new Map<string, number>();
  private count = 0;

  constructor(private readonly most: number, private readonly mostEach: number) {}

  /** What to call once they have gone, or null when there is no place for them. */
  enter(address: string): (() => void) | null {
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
