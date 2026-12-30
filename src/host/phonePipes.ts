import type { ToScreen } from '../core/online/messages.ts';
import { MAX_SDP, type PhoneLine, type PhoneSay } from '../shared/protocol.ts';
import { homeOnly, toPhone } from './addresses.ts';
import type { Rtc, RtcEvents } from './lines.ts';

/** More phones than a game has. */
const MOST = 8;
/** Of one phone in a second, as by the server; and no message is longer than this once it is wrapped. All phones here share one line. */
const MAX_A_SECOND = 200;
const MAX_SAY = 4000;

/**
 * At another screen: the browser's end of the lines to the phones in front of it, which the page of the match asks for (farPhones.ts). What is said goes
 * through without being looked at: that page judges it, as it does for the phones of its own.
 */
export class PhonePipes {
  private readonly all = new Map<string, { id: number; rtc: Rtc }>();

  constructor(private readonly o: { open(on: RtcEvents): Rtc; tell(m: PhoneLine): void; say(m: PhoneSay): void; /** Where our relay is, now. */ relay?(): string | null }) {}

  told(m: ToScreen): void {
    if (m.type !== 'phoneLine') return;
    const { phone, id } = m;
    const at = this.all.get(phone);
    if (m.do === 'open') return this.open(phone, id);
    if (at?.id !== id) return;
    if (m.do === 'close') this.end(phone);
    else if (m.do === 'answer' && m.sdp !== undefined) at.rtc.answer(homeOnly(m.sdp, this.o.relay?.() ?? null)).catch(() => this.lost(phone, id));
  }

  said(m: PhoneSay): void { this.all.get(m.phone)?.rtc.send(m.raw); }

  /** There is no way to the page of the match any more. */
  close(): void { for (const phone of [...this.all.keys()]) this.end(phone); }

  private open(phone: string, id: number): void {
    this.end(phone);
    /** Else the page of the match would wait for it. */
    const never = (): void => this.o.tell({ type: 'phoneLine', phone, id, state: 'closed' });
    if (this.all.size >= MOST) return never();
    let [second, count] = [-Infinity, 0];
    const say = (raw: string): void => {
      const now = performance.now();
      if (now - second >= 1000) [second, count] = [now, 0];
      if (!on() || ++count > MAX_A_SECOND || raw.length > MAX_SAY || JSON.stringify(raw).length > MAX_SAY) return;
      this.o.say({ type: 'phoneSay', phone, raw });
    };
    const on = (): boolean => this.all.get(phone)?.id === id;
    const tell = (m: Pick<PhoneLine, 'sdp' | 'state' | 'relay'>): void => { if (on()) this.o.tell({ type: 'phoneLine', phone, id, ...m }); };
    let rtc: Rtc;
    try {
      rtc = this.o.open({ open: () => tell({ state: 'open' }), message: say, way: (w) => tell({ state: 'open', relay: w === 'relay' }), closed: () => this.lost(phone, id) });
    } catch {
      return never(); // a browser without them
    }
    this.all.set(phone, { id, rtc });
    rtc.offer().then((all) => { const sdp = toPhone(all); if (sdp.length <= MAX_SDP) tell({ sdp }); else this.lost(phone, id); }, () => this.lost(phone, id));
  }

  private lost(phone: string, id: number): void {
    if (this.all.get(phone)?.id !== id) return;
    this.o.tell({ type: 'phoneLine', phone, id, state: 'closed' });
    this.end(phone);
  }

  private end(phone: string): void {
    const at = this.all.get(phone);
    this.all.delete(phone);
    at?.rtc.close();
  }
}
