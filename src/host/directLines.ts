import { parsePhoneMsg, type Direct, type HostToPhone, type Numbered, type PhoneMsg } from '../shared/protocol.ts';
import { Lines, type Rtc, type RtcEvents } from './lines.ts';

export type { Rtc } from './lines.ts';

/** A phone answers every 400 ms. After this long without, ms, it is told so: it streams for another 1.5 s, and a sword that is not heard is soon given up (blades.ts). */
const HEARD = 600;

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

/** The direct lines to the phones that are on the same Wi-Fi as this page, or as the friend's screen in front of them (farPhones.ts). */
export class DirectLines {
  private readonly lines: Lines;
  private pings = 0;

  constructor(o: {
    /** Throws where the browser has no such lines. */
    open(on: RtcEvents, clientId: string): Rtc;
    /** Sends it to the phone by the server. */
    offer(clientId: string, m: Direct): void;
    heard(clientId: string, m: PhoneMsg & Numbered): void;
    /** Whether this way is no slower than that by the server: else what goes one way only is better off there. */
    quick?(clientId: string): boolean;
  }) {
    this.lines = new Lines({
      open: o.open, offer: o.offer,
      take(clientId, raw) {
        const m = parsePhoneMsg(raw);
        if (!m || m.type === 'join' || m.type === 'direct') return false;
        o.heard(clientId, m);
        return true;
      },
      ask: (clientId, now) => JSON.stringify({ type: 'ping', id: ++this.pings, h0: now, ...(this.lines.alive(clientId, now, HEARD) && o.quick?.(clientId) !== false ? { ok: true } : {}) } satisfies HostToPhone),
    });
  }

  /** A phone is there, for the first time or again. */
  joined(clientId: string, app: string | undefined, now: number): void {
    if (speaksDirect(app)) this.lines.joined(clientId, now);
    else this.lines.left(clientId);
  }

  knows(clientId: string): boolean { return this.lines.knows(clientId); }
  left(clientId: string): void { this.lines.left(clientId); }
  answered(clientId: string, m: Direct): void { this.lines.answered(clientId, { ...m, sdp: homeOnly(m.sdp) }); }
  tick(now: number): void { this.lines.tick(now); }
  alive(clientId: string, now: number): boolean { return this.lines.alive(clientId, now); }
  /** False when there is no line; whether it arrives nobody knows. */
  send(clientId: string, m: HostToPhone & Numbered): boolean { return this.lines.send(clientId, JSON.stringify(m)); }
}
