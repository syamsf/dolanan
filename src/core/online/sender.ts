import type { GameEvent, GameView } from '../game.ts';
import type { Got } from '../../shared/protocol.ts';
import type { About, ToScreen } from './messages.ts';
import { pack } from './wire.ts';

/** ms. A moment is due after `every`, a little less than two pictures at 60 Hz. */
const EVERY = 30;
/** ... and after this while there is a quicker way, and this one is only the reserve. */
const RESERVE = 95;
/** While so much of the match is still on its way only a moment now and then is sent: more would pile up, and with none it could not get going again. */
const UNCONFIRMED = 500;
const NOW_AND_THEN = 1000;
/** It speaks five times a second, and once a second behind another tab: after this long its people see nothing. */
const QUIET = 3000;

/** The laptop's end of the line to one other screen. */
export class ScreenLink {
  private said = '';
  /** The newest moment that it says has come by this way. */
  private has: number | null = null;
  private sent: number | null = null;
  /** What has not been confirmed goes back to here; null when nothing is on its way. */
  private waiting: number | null = null;
  private heard: number;

  constructor(private readonly send: (m: ToScreen) => void, now: number) {
    this.heard = now;
  }

  /** What it shows around the match; sent when that has changed. */
  about(about: About): void {
    const text = pack(about);
    if (text === this.said) return;
    this.said = text;
    this.send({ type: 'about', about });
  }

  /** Once a picture, in a match. `reserve`: it has all of it by a quicker way. */
  frame(at: number, view: () => GameView, events: readonly GameEvent[], reserve = false): void {
    if (events.length > 0) this.send({ type: 'events', at, events });
    if (this.sent !== null) {
      if (at - this.sent < (reserve ? RESERVE : EVERY)) return;
      if (this.waiting !== null && this.sent - this.waiting > UNCONFIRMED && at - this.sent < NOW_AND_THEN) return;
    }
    this.waiting ??= at;
    this.sent = at;
    this.send({ type: 'moment', at, view: view() });
  }

  got(m: Got, now: number): void {
    this.heard = now;
    this.has = m.at;
    // One later than all that was sent is from before this page was reloaded.
    if (m.at !== null && this.sent !== null && this.waiting !== null && m.at <= this.sent) this.waiting = m.at === this.sent ? null : Math.max(this.waiting, m.at);
    this.send({ type: 'clock', s: m.s, h: now });
  }

  /** Whether what is sent this way arrives, and soon: not only whether it can be heard. */
  current(now: number): boolean {
    return this.has !== null && now - this.has <= UNCONFIRMED;
  }

  /** Nothing has been heard of it for a long time. */
  quiet(now: number): boolean {
    return now - this.heard > QUIET;
  }
}
