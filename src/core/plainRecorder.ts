import type { GameView } from './game.ts';
import { Tally } from './tally.ts';

/** For a sport of which only the match as a whole is kept: who played, how it ended, and how it ran. */
export class PlainRecorder extends Tally {
  frame(view: GameView, dt: number, frameMs: number, isHuman: (slot: number) => boolean): null {
    this.tick(view, dt, frameMs, isHuman);
    return null;
  }
}
