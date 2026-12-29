import { parsePhoneMsg, type Direct, type HostToPhone, type Numbered, type PhoneMsg } from '../shared/protocol.ts';

/** One line to a phone, as the browser has it (rtc.ts). */
export interface Rtc {
  /** What the phone needs to know to answer. */
  offer(): Promise<string>;
  answer(sdp: string): Promise<void>;
  send(raw: string): void;
  close(): void;
}
export interface RtcEvents { open(): void; message(raw: string): void; closed(): void }

/** All times in ms. A line lives as long as something was heard on it so lately. It is asked for a sign so often. */
const ALIVE = 1500;
const ASK = 400;
/** One that is silent for so long, or does not come up, is given up; and offered again after these waits. */
const GIVE_UP = 8000;
/** So long without a picture, and the page was hidden or stood still: nobody was asked for a sign, so the silence says nothing. */
const ASLEEP = 2000;
const AGAIN = [5000, 15_000, 30_000, 60_000] as const;
/** One that has lived this long was a good one: the waits begin anew. */
const GOOD = 30_000;
/** As for the server: no message is longer. A sword says 100 a second. */
const MAX_RAW = 4096;
const MAX_A_SECOND = 500;

/** The app has them from 1.20 on. */
export function speaksDirect(app?: string): boolean {
  const [, major, minor] = /^(\d+)\.(\d+)/.exec(app ?? '') ?? [];
  return major !== undefined && (Number(major) > 1 || (Number(major) === 1 && Number(minor) >= 20));
}

/**
 * Only the addresses on a home network. The app gives no others; but whoever has the link of this game could, and this browser would
 * then knock there and tell them where it is on the internet.
 */
export const homeOnly = (sdp: string): string =>
  sdp.split(/\r?\n/).filter((l) => !l.startsWith('a=candidate') || /^a=candidate:\S+ \d+ udp \d+ (10\.\d+|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d+\.\d+ \d+ typ host\b/i.test(l)).join('\r\n');

interface Phone {
  line: Rtc | null;
  /** Which try this is, for the answer to it. */
  id: number;
  answered: boolean;
  open: boolean;
  began: number;
  heardAt: number;
  askedAt: number;
  /** How many tries in a row came to nothing, and when the next one is due; null: none. */
  failed: number;
  next: number | null;
  second: number;
  count: number;
}

/** The direct lines to the phones that are on the same Wi-Fi as this page. Each is only ever a help: the server's line stays, and does all it did. */
export class DirectLines {
  private readonly phones = new Map<string, Phone>();
  private ids = 0;
  private tickedAt = -Infinity;
  /** Since when the page is looked at. */
  private awake = -Infinity;

  constructor(private readonly o: {
    /** Throws where the browser has no such lines. */
    open(on: RtcEvents): Rtc;
    /** Sends it to the phone by the server. */
    offer(clientId: string, m: Direct): void;
    heard(clientId: string, m: PhoneMsg & Numbered): void;
  }) {}

  /** A phone is there, for the first time or again. */
  joined(clientId: string, app: string | undefined, now: number): void {
    this.left(clientId);
    if (!speaksDirect(app)) return;
    const p: Phone = { line: null, id: 0, answered: false, open: false, began: now, heardAt: -Infinity, askedAt: -Infinity, failed: 0, next: null, second: -Infinity, count: 0 };
    this.phones.set(clientId, p);
    this.begin(clientId, p, now);
  }

  left(clientId: string): void {
    const p = this.phones.get(clientId);
    this.phones.delete(clientId);
    if (!p) return;
    const { line } = p;
    p.line = null; // whatever that try still brings is of no use
    line?.close();
  }

  answered(clientId: string, m: Direct): void {
    const p = this.phones.get(clientId);
    if (!p?.line || p.answered || m.id !== p.id) return;
    p.answered = true;
    const { line } = p;
    line.answer(homeOnly(m.sdp)).catch(() => { if (p.line === line) this.end(p, performance.now()); });
  }

  /** Once a picture. */
  tick(now: number): void {
    if (now - this.tickedAt > ASLEEP) this.awake = now;
    this.tickedAt = now;
    for (const [clientId, p] of this.phones) {
      if (!p.line) {
        if (p.next !== null && now >= p.next) this.begin(clientId, p, now);
      } else if (now - Math.max(p.began, p.heardAt, this.awake) >= GIVE_UP) this.end(p, now);
      else if (p.open && now - p.askedAt >= ASK) {
        p.askedAt = now;
        this.send(clientId, { type: 'ping', id: ++this.ids, h0: now, ...(this.alive(clientId, now) ? { ok: true as const } : {}) });
      }
    }
  }

  alive(clientId: string, now: number): boolean {
    const p = this.phones.get(clientId);
    return p?.open === true && now - p.heardAt <= ALIVE;
  }

  /** False when there is no line; whether it arrives nobody knows. */
  send(clientId: string, m: HostToPhone & Numbered): boolean {
    const p = this.phones.get(clientId);
    if (!p?.line || !p.open) return false;
    p.line.send(JSON.stringify(m));
    return true;
  }

  private begin(clientId: string, p: Phone, now: number): void {
    const id = ++this.ids;
    Object.assign(p, { id, answered: false, open: false, began: now, heardAt: -Infinity, askedAt: -Infinity, next: null });
    /** This try is not over yet. */
    const on = (): boolean => p.id === id && p.line !== null;
    let line: Rtc;
    try {
      line = this.o.open({
        open: () => { if (on()) p.open = true; },
        message: (raw) => { if (on()) this.take(clientId, p, raw); },
        closed: () => { if (on()) this.end(p, performance.now()); },
      });
    } catch {
      return; // never here
    }
    p.line = line;
    line.offer().then((sdp) => { if (on()) this.o.offer(clientId, { type: 'direct', id, sdp }); }, () => { if (on()) this.end(p, performance.now()); });
  }

  private end(p: Phone, now: number): void {
    const { line } = p;
    p.line = null;
    p.open = false;
    if (p.heardAt - p.began >= GOOD) p.failed = 0;
    const wait = AGAIN[p.failed++];
    p.next = wait === undefined ? null : now + wait;
    line?.close();
  }

  private take(clientId: string, p: Phone, raw: string): void {
    const now = performance.now();
    if (now - p.second >= 1000) [p.second, p.count] = [now, 0];
    if (++p.count > MAX_A_SECOND || raw.length > MAX_RAW) return;
    const m = parsePhoneMsg(raw);
    if (!m || m.type === 'join' || m.type === 'direct') return;
    p.heardAt = now;
    this.o.heard(clientId, m);
  }
}
