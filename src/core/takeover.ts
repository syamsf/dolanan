import type { Phase } from '../games/tennis/match.ts';

export const TAKEOVER_MS = 10_000;

/**
 * Who controls each human slot through disconnects. A human who leaves is awaited (the match
 * pauses) until they rejoin or the deadline passes, when the AI takes the slot. A phone that
 * (re)joins an AI-held slot gets it back at the next serveWait, never mid-point.
 */
export class Takeover {
  private readonly humans: Set<number>;
  private readonly awaited = new Map<number, number>(); // slot -> deadline (ms)
  private readonly pending = new Set<number>();

  constructor(humanSlots: number[], private readonly delayMs = TAKEOVER_MS) {
    this.humans = new Set(humanSlots);
  }

  get paused(): boolean {
    return this.awaited.size > 0;
  }

  isHuman(slot: number): boolean {
    return this.humans.has(slot);
  }

  isPending(slot: number): boolean {
    return this.pending.has(slot);
  }

  waiting(): { slot: number; deadline: number }[] {
    return [...this.awaited].map(([slot, deadline]) => ({ slot, deadline }));
  }

  leave(slot: number, now: number): void {
    this.pending.delete(slot);
    if (this.humans.has(slot) && !this.awaited.has(slot)) this.awaited.set(slot, now + this.delayMs);
  }

  rejoin(slot: number): void {
    if (this.awaited.delete(slot)) return;
    if (!this.humans.has(slot)) this.pending.add(slot);
  }

  /** Slots whose wait ran out at `now`: they are now the AI's. */
  tick(now: number): number[] {
    const expired: number[] = [];
    for (const [slot, deadline] of this.awaited) {
      if (now < deadline) continue;
      this.awaited.delete(slot);
      this.humans.delete(slot);
      expired.push(slot);
    }
    return expired;
  }

  /** In serveWait, pending slots return to their humans; returns those slots. */
  promote(phase: Phase): number[] {
    if (phase !== 'serveWait' || this.pending.size === 0) return [];
    const back = [...this.pending];
    this.pending.clear();
    for (const s of back) this.humans.add(s);
    return back;
  }
}
