import type { PhoneLine, PhoneSay } from '../shared/protocol.ts';
import type { Rtc, RtcEvents } from './lines.ts';

interface Far { screen: string; id: number; on: RtcEvents; offered(sdp: string): void }

/**
 * Lines to the phones at other screens, as the page of the match has them: the browser's end is at the screen in front of the phone (phonePipes.ts),
 * which is on its Wi-Fi, and passes on what is said over its own direct line. For DirectLines it is a line like any other.
 */
export class FarPhones {
  private readonly all = new Map<string, Far>();
  private ids = 0;

  constructor(private readonly o: {
    /** To that screen by the server: how a line begins and ends. */
    tell(screen: string, m: PhoneLine): void;
    /** ... and by the direct line only. */
    say(screen: string, m: PhoneSay): void;
  }) {}

  open(screen: string, on: RtcEvents): Rtc {
    const id = ++this.ids;
    const phone = `p${id}`; // the screen need not know by what the phone is known here
    const tell = (m: Pick<PhoneLine, 'do' | 'sdp'>): void => this.o.tell(screen, { type: 'phoneLine', phone, id, ...m });
    return {
      offer: () => new Promise((offered) => {
        this.all.set(phone, { screen, id, on, offered });
        tell({ do: 'open' });
      }),
      answer: (sdp) => { tell({ do: 'answer', sdp }); return Promise.resolve(); },
      send: (raw) => { if (typeof raw === 'string') this.o.say(screen, { type: 'phoneSay', phone, raw }); }, // phones are told nothing else
      close: () => { if (this.all.delete(phone)) tell({ do: 'close' }); },
    };
  }

  /** What a screen tells of a line that it was asked for. */
  told(screen: string, m: PhoneLine): void {
    const f = this.of(screen, m.phone);
    if (!f || f.id !== m.id) return;
    if (m.sdp !== undefined) f.offered(m.sdp);
    else if (m.state === 'open') {
      f.on.open();
      if (m.relay !== undefined) f.on.way?.(m.relay ? 'relay' : 'direct');
    }
    else if (m.state === 'closed') f.on.closed();
  }

  /** What the phone has said there. */
  said(screen: string, m: PhoneSay): void { this.of(screen, m.phone)?.on.message(m.raw); }

  private of(screen: string, phone: string): Far | undefined {
    const f = this.all.get(phone);
    return f?.screen === screen ? f : undefined;
  }
}
