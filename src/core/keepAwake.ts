import type { OwnLine } from './ownLine.ts';

/** How often a word is said to the server, which answers it, ms. Measured 2026-12-30 with a Wi-Fi that dozed: 134 ms usually, with this 57, with its power saving off 43; without an answer 69. */
export const WORD_MS = 20;
/** From so much between the usual and the worst tenth on it is tried, ms; it has helped when the two together are down to this part. */
const WOBBLE = 20;
const HELPED = 0.8;

/**
 * A laptop's Wi-Fi dozes between two messages, and whatever comes then waits. A steady trickle of words keeps it awake. It is work for the server, so only a computer whose line wobbles
 * tries it, and only goes on when that helps. To be asked once a second.
 */
export class KeepAwake {
  private state: 'watch' | 'try' | 'on' | 'no use' = 'watch';
  private before = 0;

  constructor(private readonly line: OwnLine) {}

  get on(): boolean { return this.state === 'try' || this.state === 'on'; }

  /** Whether the words are to be said from now on. `wanted`: it is turned on, and the server answers them. */
  tick(wanted: boolean): boolean {
    if (!wanted) {
      if (this.on) this.state = 'watch';
      return false;
    }
    const known = this.line.known;
    if (known && this.state === 'watch' && known.high - known.mid >= WOBBLE) {
      this.before = known.high + known.mid;
      this.next('try');
    } else if (known && this.state === 'try') {
      if (known.high + known.mid <= HELPED * this.before) this.state = 'on';
      else this.next('no use');
    }
    return this.on;
  }

  /** What was measured before says nothing of how it is from now on. */
  private next(state: 'try' | 'no use'): void {
    this.state = state;
    this.line.clear();
  }
}
