import type { PlayerInput } from '../game.ts';

/** What a thumb on the phone does, and what is pressed on it (Pad in src/shared/protocol.ts). */
export class Thumb {
  /** Of a stick: to the right and up, -1..1. */
  x = 0;
  y = 0;
  /** It has been touched at all: from then on it says where to, and not how the phone is held. */
  used = false;
  private was: { x: number; y: number } | null = null;
  private gone = 0;
  private readonly held = new Set<string>();
  private pressed: string[] = [];

  /** Whether that was for it. */
  hears(i: PlayerInput): boolean {
    if (i.kind === 'pad') {
      this.x = Math.min(1, Math.max(-1, i.x));
      this.y = Math.min(1, Math.max(-1, i.y));
      if (i.x !== 0 || i.y !== 0) this.used = true;
      const by = this.was ? i.x - this.was.x : 0;
      if (Math.abs(by) < 1) this.gone += by; // more than that is another beginning
      this.was = { x: i.x, y: i.y };
      return true;
    }
    if (i.kind !== 'choose') return false;
    const [id, how] = i.what.split(':') as [string, string?];
    if (how === 'up') this.held.delete(id);
    else {
      if (how === 'down') this.held.add(id);
      this.pressed.push(how === 'down' ? id : i.what);
    }
    return true;
  }
  /** How far it has turned since the last time this was asked, in widths of the pad, + to the right. */
  turned(): number { const by = this.gone; this.gone = 0; return by; }
  holds(id: string): boolean { return this.held.has(id); }
  /** What was pressed since the last time this was asked, the first of it. */
  press(): string | null { const one = this.pressed.shift() ?? null; if (this.pressed.length > 3) this.pressed = []; return one; }
  forget(): void { this.pressed = []; this.gone = 0; }
}

/** How far to turn for so much of the pad, rad: little for a thumb that goes slowly, so that one can aim finely, and more for a quick one. */
export const aimBy = (went: number, slow: number, quick: number): number => went * (slow + (quick - slow) * Math.min(1, Math.max(0, (Math.abs(went) - 0.012) / 0.05)));
