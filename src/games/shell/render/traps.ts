import { Group } from 'three';
import { clamp, smooth } from '../../../core/render/ease.ts';
import { drape } from './items12.ts';
import { DOLL, waits } from './lying.ts';
import { MAKE } from './made.ts';
import type { Who } from './seats.ts';

/** How long a cloth or a doll takes to get there by itself, s, and from how high, m. */
const COMES = { sec: 0.35, high: 0.22 } as const;

/** What waits beside the gun: a cloth with something under it, and nobody can see what, and a rag doll. */
export class Traps {
  readonly root = new Group();
  /** `k`: how far it has come, 0..1. */
  private readonly sides = ([0, 1] as const).map((w: Who) => {
    const [cloth, doll] = [drape(), MAKE.doll()];
    for (const [o, what, name] of [[cloth, 'cloth', 'cloth'], [doll, 'doll', 'waiting doll']] as const) {
      o.name = `${name} ${w}`;
      o.visible = false;
      o.position.copy(waits(w, what));
      o.rotation.y = (w ? Math.PI : 0) + (what === 'cloth' ? 0.15 : 0);
      this.root.add(o);
    }
    return { w, cloth: { o: cloth, k: 0 }, doll: { o: doll, k: 0 } };
  });

  update(seats: readonly { cloth: boolean; doll: boolean }[], dt: number): void {
    for (const { w, cloth, doll } of this.sides) {
      const seat = seats[w]!;
      for (const [part, there, what] of [[cloth, seat.cloth, 'cloth'], [doll, seat.doll, 'doll']] as const) {
        part.k = there ? clamp(part.k + dt / COMES.sec, 0, 1) : 0;
        part.o.visible = there;
        const up = 1 - smooth(part.k);
        part.o.position.copy(waits(w, what)).y += COMES.high * up;
        if (what === 'cloth') part.o.scale.set(1 - 0.3 * up, 1 + 1.5 * up, 1 - 0.3 * up);
        else part.o.scale.setScalar(DOLL);
      }
    }
  }

  /** Nothing waits any more. */
  reset(): void { for (const { cloth, doll } of this.sides) for (const part of [cloth, doll]) { part.k = 0; part.o.visible = false; } }
}
