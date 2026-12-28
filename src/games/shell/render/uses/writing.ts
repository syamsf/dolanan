import { Quaternion, type Object3D } from 'three';
import type { Air } from '../air.ts';
import { HIGH } from '../items12.ts';
import type { Thing } from '../loose.ts';
import { world, type Player } from '../seats.ts';
import type { Hand, Sitter } from '../sitter.ts';
import { alongGun, AtGun, lengthwise, onGun, v3, type DrawnMove } from './use.ts';

const BIG = 1.2;
/** From the tip of the chalk to where the fingers have it, and to its middle, m. */
const LONG = 0.034;
const HALF = 0.028 * BIG;
/** The fingers have it so far on, out of the palm and to the thumb's side, m; and it points that way, by the same three. */
const PINCH = [0.028, 0.018, 0.034] as const;
const WAY = v3(0.6, 0.72, -0.36).normalize();
/** Lifted off the metal it is so far from it, m. */
const LIFTED = 0.012;
const DUST = 0.16;

/** Held like a pen it follows the letters. */
export class Writing extends AtGun {
  protected readonly laid = { at: v3(-0.12, 0.95, -0.47), yaw: -1.12, roll: 0.95 } as const;
  private due = 0;

  constructor() { super('R', BIG); }

  override reset(): void {
    super.reset();
    this.due = 0;
  }

  /** The tip is at `tip`; the thumb's side and the fingers point about there. */
  private pen(tip: ReturnType<typeof v3>, thumb: ReturnType<typeof v3>, ahead: ReturnType<typeof v3>, rate: number): Hand {
    const fingers = ahead.addScaledVector(thumb, -ahead.dot(thumb)).normalize();
    const palm = thumb.clone().cross(fingers);
    const by = (x: number, y: number, z: number): ReturnType<typeof v3> => fingers.clone().multiplyScalar(x).addScaledVector(palm, y).addScaledVector(thumb, z);
    const at = tip.addScaledVector(by(...WAY.toArray()), -LONG).sub(by(...PINCH));
    return { at, thumb, fingers, grip: 0.5, curl: [0.85, 0.65, 0.8, 0.3], rate, elbow: v3(0.6, -0.7, 0.5) };
  }

  protected waits(): Hand { return this.pen(v3(0.16, 1.02, -0.42), v3(-0.8, 0.5, 0.2).normalize(), v3(-0.3, 0, -1).normalize(), 14); }

  protected works(w: Player, _a: Sitter, m: DrawnMove): Hand {
    const { at, down } = m.gun.chalk.tip(m.k);
    // Along the word, up the letters, and out of the metal.
    const [right, up, out] = [v3(0, 0, -1), v3(0, 1, 0), v3(1, 0, 0)].map((v) => alongGun(w, m, v)) as [ReturnType<typeof v3>, ReturnType<typeof v3>, ReturnType<typeof v3>];
    const mixed = (x: number, y: number, z: number): ReturnType<typeof v3> => right.clone().multiplyScalar(x).addScaledVector(up, y).addScaledVector(out, z).normalize();
    return this.pen(onGun(w, m, at.add(v3(down ? 0.001 : LIFTED, 0, 0))), mixed(-0.8, -0.3, 0.42), mixed(-0.42, 0.85, -0.12), 48);
  }

  protected hold(_w: Player, a: Sitter, o: Object3D): void {
    const p = a.palm('R');
    const by = (x: number, y: number, z: number): ReturnType<typeof v3> => p.fingers.clone().multiplyScalar(x).addScaledVector(p.out, y).addScaledVector(p.up, z);
    const way = by(...WAY.toArray());
    lengthwise(o, p.at.clone().add(by(...PINCH)).addScaledVector(way, LONG - HALF), new Quaternion().setFromUnitVectors(v3(0, -1, 0), way), HIGH.chalk);
  }

  override follow(w: Player, a: Sitter, thing: Thing, m: DrawnMove, air: Air): void {
    super.follow(w, a, thing, m, air);
    if (m.k >= 1 || m.speed < 1 || this.near(m) < 1 || (this.due += this.step) < DUST) return;
    this.due = 0;
    const { at, down } = m.gun.chalk.tip(m.k);
    if (down) air.puff(world(w, onGun(w, m, at)), 1, 0.012, 0.3, '#ffffff', v3(0, -0.15, 0));
  }
}
