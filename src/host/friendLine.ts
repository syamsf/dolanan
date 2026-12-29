import type { ToScreen } from '../core/online/messages.ts';
import { unpack } from '../core/online/wire.ts';
import type { Direct, Got } from '../shared/protocol.ts';
import { ALIVE, type RtcEvents } from './lines.ts';

/** The other end of a line: it answers. */
export interface RtcAnswer { answer: Promise<string>; send(raw: string): void; close(): void }

/** What comes there. All else, such as the end of the game, is only believed by the server. */
export type Near = Extract<ToScreen, { type: 'moment' | 'events' | 'clock' }>;
const NEAR: ReadonlySet<unknown> = new Set(['moment', 'events', 'clock']);

/** The direct line of another screen to the page of the match. */
export class FriendLine {
  private line: RtcAnswer | null = null;
  private open = false;
  private heardAt = -Infinity;

  constructor(
    private readonly o: { answer(offer: string, on: RtcEvents): RtcAnswer; say(m: Direct): void; heard(m: Near): void },
    /** Turned off, the computers do not learn each other's address. */
    private on: boolean,
  ) {}

  /** The page only offers a new one when it has given up the last. */
  offered(m: Direct): void {
    this.close();
    if (!this.on) return;
    /** This one is the present one. */
    const now = (): boolean => line !== null && this.line === line;
    let line: RtcAnswer | null = null;
    try {
      line = this.o.answer(m.sdp, {
        open: () => { if (now()) this.open = true; },
        message: (raw) => { if (now()) this.take(raw); },
        closed: () => { if (now()) this.close(); },
      });
    } catch {
      return; // a browser without them
    }
    this.line = line;
    line.answer.then((sdp) => { if (now()) this.o.say({ type: 'direct', id: m.id, sdp }); }, () => { if (now()) this.close(); });
  }

  turn(on: boolean): void {
    if (on === this.on) return;
    this.on = on;
    if (on) this.o.say({ type: 'direct', id: 0, sdp: 'again' });
    else this.close();
  }

  close(): void {
    const { line } = this;
    this.line = null;
    this.open = false;
    this.heardAt = -Infinity;
    line?.close();
  }

  alive(now: number): boolean { return this.open && now - this.heardAt <= ALIVE; }

  send(m: Got): void {
    if (this.open) this.line?.send(JSON.stringify(m));
  }

  private take(raw: string): void {
    const m = unpack<Near>(raw);
    if (m === null || typeof m !== 'object' || !NEAR.has(m.type)) return;
    this.open = true;
    this.heardAt = performance.now();
    this.o.heard(m);
  }
}
