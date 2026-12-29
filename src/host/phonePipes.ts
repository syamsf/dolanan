import type { ToScreen } from '../core/online/messages.ts';
import type { PhoneLine, PhoneSay } from '../shared/protocol.ts';
import { homeOnly } from './directLines.ts';
import type { Rtc, RtcEvents } from './lines.ts';

/** More phones than a game has. */
const MOST = 8;

/**
 * At another screen: the browser's end of the lines to the phones in front of it, which the page of the match asks for (farPhones.ts). What is said goes
 * through without being looked at: that page judges it, as it does for the phones of its own.
 */
export class PhonePipes {
  private readonly all = new Map<string, { id: number; rtc: Rtc }>();

  constructor(private readonly o: { open(on: RtcEvents): Rtc; tell(m: PhoneLine): void; say(m: PhoneSay): void }) {}

  told(m: ToScreen): void {
    if (m.type !== 'phoneLine') return;
    const { phone, id } = m;
    const at = this.all.get(phone);
    if (m.do === 'open') return this.open(phone, id);
    if (at?.id !== id) return;
    if (m.do === 'close') this.end(phone);
    else if (m.do === 'answer' && m.sdp !== undefined) at.rtc.answer(homeOnly(m.sdp)).catch(() => this.lost(phone, id));
  }

  said(m: PhoneSay): void { this.all.get(m.phone)?.rtc.send(m.raw); }

  /** There is no way to the page of the match any more. */
  close(): void { for (const phone of [...this.all.keys()]) this.end(phone); }

  private open(phone: string, id: number): void {
    this.end(phone);
    if (this.all.size >= MOST) return;
    const on = (): boolean => this.all.get(phone)?.id === id;
    const tell = (m: Pick<PhoneLine, 'sdp' | 'state'>): void => { if (on()) this.o.tell({ type: 'phoneLine', phone, id, ...m }); };
    let rtc: Rtc;
    try {
      rtc = this.o.open({ open: () => tell({ state: 'open' }), message: (raw) => { if (on()) this.o.say({ type: 'phoneSay', phone, raw }); }, closed: () => this.lost(phone, id) });
    } catch {
      return; // a browser without them
    }
    this.all.set(phone, { id, rtc });
    rtc.offer().then((sdp) => tell({ sdp }), () => this.lost(phone, id));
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
