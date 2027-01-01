import type { StrikeFacts, SwordInput } from '../core/game.ts';
import { SwordHand } from '../core/swordHand.ts';
import type { PhoneMsg } from '../shared/protocol.ts';
import { ThrowLog, type Logged } from './throwLog.ts';

/** ms. The fight stands still once a sword is this late. It goes on once it is no later than that, or has not been that late for so long. */
const LOST = 600;
const BACK = 250;
const STEADY = 1000;
/** A phone that is still lost after this long is given up, as if it had left: the computer takes over 10 s later. */
const GIVE_UP = 2000;
/** One that is back in mid-fight gets this long to show where the other one is, ms. */
const AIM = 5000;
/** A phone that has not said anything yet gets this long to begin, ms. */
const START = 3000;
/** Usually this late over so long is slow Wi-Fi, ms. */
const SLOW = { late: 150, over: 5000 } as const;

/** How late the news of one phone's sword is. Times in ms on the host's clock. */
export class BladeWatch {
  private made: number;
  private away = false;
  /** Since when it is better, while it is away. */
  private better: number | null = null;
  private lately: { at: number; late: number }[] = [];

  constructor(now: number) {
    this.made = now + START - LOST;
  }

  /** A message that was made `late` ago. */
  heard(late: number, now: number): void {
    this.made = now - late;
    this.lately = [...this.lately.filter((x) => now - x.at < SLOW.over), { at: now, late }];
  }

  /** Whether the fight has to wait for it. */
  lost(now: number): boolean {
    const late = now - this.made;
    if (late > LOST) [this.away, this.better] = [true, null];
    else if (this.away) {
      this.better ??= now;
      if (late <= BACK || now - this.better >= STEADY) [this.away, this.better] = [false, null];
    }
    return this.away;
  }

  slow(now: number): boolean {
    const all = this.lately;
    if (all.length < 50 || now - all[0]!.at < SLOW.over * 0.8) return false;
    return all.map((x) => x.late).sort((a, b) => a - b)[all.length >> 1]! > SLOW.late;
  }
}

/** Every phone that is a sword: what its hand does, how late that is, and a log of its moves for tuning. */
export class Blades {
  private readonly hands = new Map<string, SwordHand>();
  private watches = new Map<string, BladeWatch>();
  private readonly log = new ThrowLog('moves');
  /** A phone's swing whose result is not known yet. */
  private readonly open = new Map<string, Logged>();

  /** Those that fought at the last check; since when some are lost; which are given up; and until when some may still point. */
  private there = new Set<string>();
  private lostAt = new Map<string, number>();
  private readonly givenUp = new Set<string>();
  private points = new Map<string, number>();

  /** A quick move upwards counts too, in a game that is not about swords. */
  private lifts: number | null = null;
  private pushMost: number | undefined;

  private hand(id: string): SwordHand {
    let hand = this.hands.get(id);
    if (!hand) this.hands.set(id, hand = new SwordHand(this.lifts, this.pushMost));
    return hand;
  }

  /** A phone (re)joined: its clock and its sense of direction may be new. */
  forget(id: string): void {
    this.hands.delete(id);
    for (const known of [this.watches, this.lostAt, this.givenUp, this.points]) known.delete(id);
  }

  /** A match begins, played by the phones `ids`. */
  begin(ids: readonly string[], now: number, lifts: number | null = null, pushMost?: number): void {
    if (lifts !== this.lifts || pushMost !== this.pushMost) this.hands.clear();
    this.lifts = lifts;
    this.pushMost = pushMost;
    this.watches = new Map(ids.map((id) => [id, new BladeWatch(now)]));
    this.there = new Set(ids);
    for (const old of [this.lostAt, this.givenUp, this.points]) old.clear();
  }

  /** Once a frame. `ids`: the phones that fight now, and those given up. `waits`: whose sword the fight stands still for, until there is news of it or it
   * has shown where the other one is. `gone`: just given up, `back`: there again. */
  check(ids: readonly string[], now: number, salute: boolean): { waits: { id: string; for: 'news' | 'aim' } | null; gone: string[]; back: string[] } {
    const out: ReturnType<Blades['check']> = { waits: null, gone: [], back: [] };
    for (const id of ids) {
      if (!this.there.has(id)) this.watches.set(id, new BladeWatch(now)); // it said nothing while the computer had its place
      if (this.lost(id, now)) {
        const since = this.lostAt.get(id) ?? now;
        this.lostAt.set(id, since);
        if (this.givenUp.has(id)) continue;
        if (now - since < GIVE_UP) out.waits ??= { id, for: 'news' };
        else {
          this.givenUp.add(id);
          out.gone.push(id);
        }
        continue;
      }
      this.lostAt.delete(id);
      if (this.givenUp.delete(id)) out.back.push(id);
      const hand = this.hands.get(id);
      if (!hand) continue;
      const until = salute || !hand.guessed ? null : this.points.get(id) ?? now + AIM;
      if (until === null || now >= until) this.points.delete(id);
      else {
        this.points.set(id, until);
        out.waits ??= { id, for: 'aim' };
      }
      hand.saluting(salute || this.points.has(id));
    }
    this.there = new Set(ids);
    return out;
  }

  /** Given up, until it is heard again. */
  gone(id: string): boolean { return this.givenUp.has(id); }

  feed(id: string, msg: Extract<PhoneMsg, { type: 'blade' }>, ageSec: number, now: number): SwordInput[] {
    const hand = this.hand(id);
    const inputs = hand.feed(msg, ageSec);
    if (inputs.length === 0) return inputs;
    this.watch(id, now).heard(ageSec * 1000, now);
    for (const m of hand.take()) {
      const entry = this.log.add(id, m, {});
      if (m.move !== 'none') this.open.set(id, entry);
    }
    return inputs;
  }

  private watch(id: string, now: number): BladeWatch {
    let w = this.watches.get(id);
    if (!w) this.watches.set(id, w = new BladeWatch(now));
    return w;
  }

  aimHere(id: string): void { this.hands.get(id)?.aimHere(); }
  lost(id: string, now: number): boolean { return this.watch(id, now).lost(now); }
  slow(id: string, now: number): boolean { return this.watches.get(id)?.slow(now) ?? false; }

  /** What came of the swing of phone `id`. */
  struck(id: string, { slot: _, ai: _ai, stab: _stab, ...facts }: StrikeFacts): void {
    const entry = this.open.get(id);
    if (entry) entry.came = facts;
    this.open.delete(id);
  }

  /** A swing of the other one came at phone `id`, held as the last readings say. */
  met(id: string, { slot: _, ai: _ai, stab: _stab, ...facts }: StrikeFacts): void {
    this.log.add(id, { move: 'theirs', trace: this.hands.get(id)?.lately() ?? [] }, { came: facts });
  }

  take(): ReturnType<ThrowLog['take']> {
    this.open.clear();
    return this.log.take();
  }
}

const KNOWN = 'sword-phones';
type Store = () => Pick<Storage, 'getItem' | 'setItem'>;
const known = (store: Store): string[] => {
  try {
    const all: unknown = JSON.parse(store().getItem(KNOWN) ?? '[]');
    return Array.isArray(all) ? all.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
};
/** Whether a phone has not fought a match on this computer yet. */
export const isNew = (store: Store, id: string): boolean => !known(store).includes(id);
export function hasFought(store: Store, id: string): void {
  try {
    store().setItem(KNOWN, JSON.stringify([id, ...known(store).filter((x) => x !== id)].slice(0, 50)));
  } catch { /* then its next match begins gently too */ }
}
