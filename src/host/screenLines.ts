import type { ToScreen } from '../core/online/messages.ts';
import { squeeze } from '../core/online/squeeze.ts';
import { pack, packShort } from '../core/online/wire.ts';
import { parseGot, parsePhoneSay, type Direct, type Got, type LineWay, type PhoneSay } from '../shared/protocol.ts';
import { Lines, type Rtc, type RtcEvents } from './lines.ts';

/** A screen may ask for a line again after this long, ms: each one is work for this page. */
const ASK_AGAIN = 5000;
/** A text of this length fits into one packet as it is. */
const SHORT = 1000;

/** What a screen says with the id 0: that it wants a line, or none any more. */
export const [WANTED, UNWANTED] = ['again', 'off'];

/**
 * The direct lines to the other screens of this match, wherever they are. They speak five times a second by themselves. An offer has this computer's
 * internet address in it: it only goes to a screen that has asked for a line.
 */
export class ScreenLines {
  private readonly lines: Lines;
  /** The screens that are there: whether each wants a line, and when one was last begun. */
  private readonly there = new Map<string, { wants: boolean; began: number; /** It can take small moments. */ small: boolean }>();

  constructor(
    o: { open(on: RtcEvents): Rtc; offer(screen: string, m: Direct): void; got(screen: string, m: Got): void; /** A phone in front of it has said something. */ said?(screen: string, m: PhoneSay): void },
    /** Turned off, the computers do not learn each other's address. */
    private on: boolean,
  ) {
    this.lines = new Lines({
      open: o.open, offer: o.offer,
      take: (screen, raw) => {
        const m = parseGot(raw);
        if (m) {
          const s = this.there.get(screen);
          if (s) s.small = m.z === true;
          o.got(screen, m);
        }
        const say = m ? null : parsePhoneSay(raw);
        if (say) o.said?.(screen, say);
        return m !== null || say !== null;
      },
    });
  }

  joined(screen: string): void {
    this.left(screen);
    this.there.set(screen, { wants: false, began: -Infinity, small: false });
  }

  left(screen: string): void {
    this.there.delete(screen);
    this.lines.left(screen);
  }

  turn(on: boolean, now: number): void {
    if (on === this.on) return;
    this.on = on;
    for (const [screen, s] of this.there) if (!on) this.lines.left(screen); else if (s.wants) this.begin(screen, s, now);
  }

  /** Its answer to an offer, or with the id 0 whether it wants one. */
  said(screen: string, m: Direct, now: number): void {
    if (m.id !== 0) return this.lines.answered(screen, m);
    const s = this.there.get(screen);
    if (!s) return;
    s.wants = m.sdp === WANTED;
    if (!s.wants) this.lines.left(screen);
    else if (this.on && now - s.began >= ASK_AGAIN && !this.lines.alive(screen, now)) this.begin(screen, s, now);
  }

  alive(screen: string, now: number): boolean { return this.lines.alive(screen, now); }
  way(screen: string): LineWay | null { return this.lines.way(screen); }
  tick(now: number): void { this.lines.tick(now); }

  /** False when there is no line; whether it arrives, only the screen can say. */
  send(screen: string, m: ToScreen): boolean {
    const raw = pack(m);
    const small = m.type === 'moment' && raw.length > SHORT && this.there.get(screen)?.small === true;
    return this.lines.send(screen, small ? squeeze(packShort(m)).buffer : raw);
  }

  private begin(screen: string, s: { began: number }, now: number): void {
    s.began = now;
    this.lines.joined(screen, now);
  }
}
