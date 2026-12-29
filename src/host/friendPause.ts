import { SETTLE_MS } from '../core/picker.ts';

/** On a friend's screen: the game that the host has chosen is fetched when nobody clicks on there, and not every one they go past. */
export class FriendPause {
  private last: string | null = null;
  private pause: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly fetch: (id: string) => void) {}

  /** The lobby has this one now. */
  told(id: string): void {
    if (id === this.last) return;
    this.drop();
    this.last = id;
    this.pause = setTimeout(() => this.fetch(id), SETTLE_MS);
  }

  /** There is nothing to wait for any more. */
  drop(): void {
    clearTimeout(this.pause);
    this.last = null;
  }
}
