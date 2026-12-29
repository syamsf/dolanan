import type { GameEvent, GameView } from '../core/game.ts';
import type { About, ToScreen } from '../core/online/messages.ts';
import { ScreenLink } from '../core/online/sender.ts';
import { farReach, PAST, type Reach } from '../core/reach.ts';
import type { Got } from '../shared/protocol.ts';

/** `there`: it has a line to the relay; `dark`: nothing has been heard of it for a while, so its players cannot see. */
interface Screen { link: ScreenLink; /** The same by the direct line (screenLines.ts), and whether that lives. */ near: ScreenLink; direct: boolean; there: boolean; dark: boolean; /** How late its people see the match, ms; null until it has said so. */ late: number | null }

/** For the record only, and the phones' business: not to be shown elsewhere. */
const UNSEEN: ReadonlySet<GameEvent['type']> = new Set(['thrown', 'arrow', 'strike', 'buzz', 'act', 'run', 'round']);

/** Without what each phone shows, and what is only for the first screen: it might be somebody's secret, and whoever looks for it there would find it. */
function abroad({ phones: _, elsewhere, ...v }: GameView): GameView { return elsewhere === undefined ? v : { ...v, scene: elsewhere }; }

/** The other screens of this match, as seen from the page that runs it. */
export class Screens {
  private readonly all = new Map<string, Screen>();

  constructor(
    private readonly send: (screen: string, m: ToScreen) => void,
    /** A screen has been gone for a while (true), or is there again. */
    private readonly onDark: (screen: string, dark: boolean) => void,
    /** Sends it by the direct line too; false while there is none that lives. */
    private readonly sendNear: (screen: string, m: ToScreen) => boolean = () => false,
  ) {}

  /** How many are there. */
  get count(): number {
    return [...this.all.values()].filter((s) => s.there).length;
  }

  isDark(id: string): boolean {
    return this.all.get(id)?.dark === true;
  }

  joined(id: string, now: number): void {
    const dark = this.all.get(id)?.dark === true;
    const s: Screen = { link: new ScreenLink((m) => this.send(id, m), now), near: new ScreenLink((m) => { s.direct = this.sendNear(id, m); }, now), direct: false, there: true, dark: false, late: null };
    this.all.set(id, s);
    if (dark) this.onDark(id, false);
  }

  left(id: string): void {
    const s = this.all.get(id);
    if (s) s.there = false;
  }

  /** `near`: it came by the direct line. Each way has its own: `m.at` is the newest that came by that one. */
  got(id: string, m: Got, now: number, near = false): void {
    const s = this.all.get(id);
    if (!s) return;
    s[near ? 'near' : 'link'].got(m, now);
    s.late = m.late;
    if (!s.dark) return;
    s.dark = false; // it had only fallen silent
    this.onDark(id, false);
  }

  /** Now and then: finds the ones that have gone. */
  tick(now: number): void {
    for (const [id, s] of this.all) {
      if (s.dark || !s.link.quiet(now) || !s.near.quiet(now)) continue;
      s.dark = true;
      this.onDark(id, true);
    }
  }

  /** How far a player in front of `id` is; `rtt`: to their phone and back, ms; `stands`: whether the match waits for their swings. */
  reach(id: string, rtt: number | null, stands: boolean): Reach {
    return farReach(this.all.get(id)?.late ?? PAST.least, rtt, stands);
  }

  about(of: (screen: string) => About): void {
    for (const [id, s] of this.all) if (s.there) s.link.about(of(id));
  }

  /** Once a picture, in a match. */
  frame(at: number, view: () => GameView, events: readonly GameEvent[]): void {
    const seen = events.filter((e) => !UNSEEN.has(e.type));
    for (const s of this.all.values()) {
      if (!s.there) continue;
      s.near.frame(at, () => abroad(view()), seen);
      s.link.frame(at, () => abroad(view()), seen, s.direct);
    }
  }
}
