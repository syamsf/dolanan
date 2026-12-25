import { blendSword } from '../blend.ts';
import type { SwordView } from '../match.ts';
import { REPLAY, replayAt } from '../rules.ts';

/** Keeps the last few seconds as they were seen, to show how the match was won once more. */
export class Tape {
  private seen: SwordView[] = [];
  /** When the blow fell, by the clock of the round. */
  private blow = 0;

  get ready(): boolean { return this.seen.length > 5; }

  /** Where whoever fell stood as the blow fell, m along the deck. */
  get where(): number { return this.seen.find((v) => v.phase === 'fall')?.fighters.find((f) => f.fallen)?.pos.z ?? 0; }

  clear(): void {
    this.seen = [];
  }

  watch(v: SwordView): void {
    if (v.replay !== null || (v.phase !== 'fight' && v.phase !== 'fall')) return;
    if (this.seen.at(-1) && this.seen.at(-1)!.round !== v.round) this.clear();
    const falls = v.phase === 'fall';
    if (falls) this.blow = v.clock - v.t;
    if (falls && v.t > REPLAY.parts.at(-1)!.to + 0.1) return;
    if (this.seen.at(-1)?.clock === v.clock) return;
    this.seen.push(v);
    if (!falls) while (this.seen[1] && this.seen[1].clock < v.clock - REPLAY.before - 0.1) this.seen.shift();
  }

  /** What was seen `k` of the way through the replay, 0..1. */
  at(k: number): SwordView {
    const clock = this.blow + replayAt(k);
    const last = this.seen.at(-1)!;
    if (clock >= last.clock) return last;
    const i = Math.max(1, this.seen.findIndex((v) => v.clock >= clock));
    const [a, b] = [this.seen[i - 1]!, this.seen[i]!];
    return blendSword(a, b, b.clock > a.clock ? Math.min(1, Math.max(0, (clock - a.clock) / (b.clock - a.clock))) : 1);
  }
}
