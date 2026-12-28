import type { Thing } from '../loose.ts';
import type { Player } from '../seats.ts';
import type { Sitter } from '../sitter.ts';
import { v3, type DrawnMove, type Use } from './use.ts';

/** The middle of a shell is so high over its foot, m. */
const MIDDLE = 0.047;

/** A shell of one's own is pushed into the gun: loading.ts does it, and this hides the one that lay on the table. */
export class Adding implements Use {
  reset(): void {}
  goals(): void {}

  follow(_w: Player, _a: Sitter, { o }: Thing, { ball, k }: DrawnMove): void {
    o.visible = !ball.visible && k < 1;
    if (o.visible) return;
    o.quaternion.copy(ball.quaternion);
    o.position.copy(ball.position).sub(v3(0, MIDDLE * o.scale.y, 0).applyQuaternion(o.quaternion));
  }

  /** Used it is in the gun, and nothing of it is left. */
  leave({ o }: Thing, used: boolean): void { o.visible = !used; }
}
