import type { GameView, StrikeFacts } from './game.ts';
import { Tally } from './tally.ts';

/** Keeps a match as a whole, for a sport whose hits are not stored one by one. */
export class PlainRecorder extends Tally {
  frame(view: GameView, dt: number, frameMs: number, isHuman: (slot: number) => boolean): null {
    this.tick(view, dt, frameMs, isHuman);
    return null;
  }

  struck({ slot, ai, ageSec }: StrikeFacts): void {
    if (!ai) this.delayed(slot, ageSec);
  }
}
