import { appAtLeast } from '../shared/appVersion.ts';
import type { LineWay } from '../shared/protocol.ts';
import { Held, Trips } from './ownLine.ts';

/** Why a phone's messages take longer than they could. `otherWifi` is only likely: some networks keep the devices on them apart. */
export type PhoneWhy = 'appOld' | 'otherWifi' | 'phoneUnsteady';
type Way = LineWay | 'server';

/** From here on it always answers the offer of a direct line. The ones before did that half of the time. */
const GOOD_APP = [1, 24] as const;
/** So long a direct line may take to come about, ms. */
const LINE_MS = 15_000;
const TRIPS = 20;
const WOBBLE = 60;

interface One { app: string | undefined; since: number; way: Way | null; trips: Trips; held: Held<PhoneWhy | null> }

/** The phones in front of this screen, on the public site. Times in ms. */
export class PhoneLines {
  private readonly all = new Map<string, One>();

  joined(id: string, app: string | undefined, now: number): void {
    this.all.set(id, { app, since: now, way: null, trips: new Trips(TRIPS), held: new Held<PhoneWhy | null>(null) });
  }
  left(id: string): void { this.all.delete(id); }
  /** This computer lost its own line: how long things took says nothing any more. */
  anew(): void { for (const p of this.all.values()) p.trips.clear(); }

  /** A sign went there and back in `ms`, by the way that its messages take now. */
  trip(id: string, ms: number, way: Way): void {
    const p = this.all.get(id);
    if (!p) return;
    if (p.way !== way) p.trips.clear();
    p.way = way;
    p.trips.add(ms);
  }

  /** To be asked now and then. `way`: null while that is not known. `own`: this computer may wobble itself, and with it all phones seem to. */
  why(id: string, way: Way | null, own: boolean, now: number): PhoneWhy | null {
    const p = this.all.get(id);
    return p ? p.held.tell(this.now(p, way, own, now), now) : null;
  }

  private now(p: One, way: Way | null, own: boolean, now: number): PhoneWhy | null {
    if (way !== null && way !== 'direct') {
      if (!appAtLeast(p.app, ...GOOD_APP)) return 'appOld';
      if (now - p.since >= LINE_MS) return 'otherWifi';
    }
    const [mid, high] = [p.trips.median(), p.trips.high()];
    return !own && p.trips.n >= TRIPS && mid !== null && high !== null && high - mid >= WOBBLE ? 'phoneUnsteady' : null;
  }
}
