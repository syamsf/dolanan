import type { StrikeFacts, SwordInput } from '../core/game.ts';
import { SwordHand } from '../core/swordHand.ts';
import type { PhoneMsg } from '../shared/protocol.ts';
import { ThrowLog, type Logged } from './throwLog.ts';

/** ms. The fight stands still once a sword is this late, and goes on once it is no later than that. */
const LOST = 600;
const BACK = 250;
/** A phone that has not said anything yet gets this long to begin, ms. */
const START = 3000;
/** Usually this late over so long is slow Wi-Fi, ms. */
const SLOW = { late: 150, over: 5000 } as const;

/** How late the news of one phone's sword is. Times in ms on the host's clock. */
export class BladeWatch {
  private made: number;
  private away = false;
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
    this.away = now - this.made > (this.away ? BACK : LOST);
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

  private hand(id: string): SwordHand {
    let hand = this.hands.get(id);
    if (!hand) this.hands.set(id, hand = new SwordHand());
    return hand;
  }

  /** A phone (re)joined: its clock and its sense of direction may be new. */
  forget(id: string): void {
    this.hands.delete(id);
    this.watches.delete(id);
  }

  /** A match begins, played by the phones `ids`. */
  begin(ids: readonly string[], now: number): void {
    this.watches = new Map(ids.map((id) => [id, new BladeWatch(now)]));
  }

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
  saluting(on: boolean): void { for (const h of this.hands.values()) h.saluting(on); }
  lost(id: string, now: number): boolean { return this.watch(id, now).lost(now); }
  slow(id: string, now: number): boolean { return this.watches.get(id)?.slow(now) ?? false; }

  /** What came of the swing of phone `id`. */
  struck(id: string, { slot: _, ai: _ai, stab: _stab, ...facts }: StrikeFacts): void {
    const entry = this.open.get(id);
    if (entry) entry.came = facts;
    this.open.delete(id);
  }

  /** A computer's cut came at phone `id`, held as the last readings say. */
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
