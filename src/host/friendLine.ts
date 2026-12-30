import type { ToScreen } from '../core/online/messages.ts';
import { unsqueeze } from '../core/online/squeeze.ts';
import { unpack } from '../core/online/wire.ts';
import { MAX_SDP, type Direct, type Got, type LineWay, type PhoneSay } from '../shared/protocol.ts';
import { ALIVE, type RtcEvents } from './lines.ts';
import { UNWANTED, WANTED } from './screenLines.ts';

/** The other end of a line: it answers. */
export interface RtcAnswer { answer: Promise<string>; send(raw: string): void; close(): void }

/** What comes there. All else, such as the end of the game, is only believed by the server. */
export type Near = Extract<ToScreen, { type: 'moment' | 'events' | 'clock' | 'phoneSay' }>;
const NEAR: ReadonlySet<unknown> = new Set(['moment', 'events', 'clock', 'phoneSay']);

/** The direct line of another screen to the page of the match. */
export class FriendLine {
  private line: RtcAnswer | null = null;
  private open = false;
  /** How it goes; null when that is not known yet. */
  private goes: LineWay | null = null;
  private heardAt = -Infinity;
  /** A match is on, or was. */
  private wants = false;

  constructor(
    private readonly o: { answer(offer: string, on: RtcEvents): RtcAnswer; say(m: Direct): void; heard(m: Near): void; /** The line has ended. */ gone?(): void },
    /** Turned off, the computers do not learn each other's address. */
    private on: boolean,
  ) {}

  /** From the first match on. Not before: in the lobby its people can still turn it off, before anybody learns an address. */
  want(): void {
    if (this.wants) return;
    this.wants = true;
    if (this.on) this.o.say({ type: 'direct', id: 0, sdp: WANTED! });
  }

  /** The page of the match knows nothing of this screen any more, or not yet. */
  anew(): void {
    this.close();
    this.wants = false;
  }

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
        packed: (data) => { if (now()) this.unpack(data); },
        way: (w) => { if (now()) this.goes = w; },
        closed: () => { if (now()) this.close(); },
      });
    } catch {
      return; // a browser without them
    }
    this.line = line;
    line.answer.then((sdp) => {
      if (!now()) return;
      if (sdp.length <= MAX_SDP) this.o.say({ type: 'direct', id: m.id, sdp });
      else this.close(); // the server would not take it
    }, () => { if (now()) this.close(); });
  }

  turn(on: boolean): void {
    if (on === this.on) return;
    this.on = on;
    if (!on) this.close();
    if (this.wants) this.o.say({ type: 'direct', id: 0, sdp: (on ? WANTED : UNWANTED)! });
  }

  close(): void {
    const { line } = this;
    this.line = null;
    this.open = false;
    this.goes = null;
    this.heardAt = -Infinity;
    if (!line) return;
    line.close();
    this.o.gone?.();
  }

  alive(now: number): boolean { return this.open && now - this.heardAt <= ALIVE; }

  way(now: number): LineWay | null { return this.alive(now) ? this.goes : null; }

  send(m: Got | PhoneSay): void {
    if (this.open) this.line?.send(JSON.stringify(m.type === 'got' ? { ...m, z: true } : m));
  }

  private unpack(data: ArrayBuffer): void {
    let raw: string;
    try { raw = unsqueeze(data); } catch { return; } // as if it had been lost
    this.take(raw);
  }

  private take(raw: string): void {
    const m = unpack<Near>(raw);
    if (m === null || typeof m !== 'object' || !NEAR.has(m.type)) return;
    this.open = true;
    this.heardAt = performance.now();
    this.o.heard(m);
  }
}
