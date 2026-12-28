import { countsAs } from '../../rules.ts';
import { Matrix4, type Material, type Mesh, type Object3D } from 'three';
import { clamp, mix, smooth } from '../../../../core/render/ease.ts';
import type { Air } from '../air.ts';
import { cardFace } from '../items.ts';
import type { Thing } from '../loose.ts';
import type { Who } from '../seats.ts';
import type { Hand, Sitter } from '../sitter.ts';
import { InHand, v3, type DrawnMove } from './use.ts';

const BIG = 1.6;
/** The hand has it by its edge: its middle is so far on along the fingers and out of the palm, m. */
const ON = 0.1;
const OUT = 0.006;

/** The fortune card is turned over with the hand, and back. Its face is empty until it has told what it knows, and then only the player sees it. */
export class Turning extends InHand {
  /** Every face once, for as long as this is there. */
  private readonly faces = new Map<string, Material>();

  constructor() { super('R', BIG); }

  protected use(w: Who, a: Sitter, m: DrawnMove): Hand {
    // Once it is read the player holds it to be seen.
    const over = m.k < 1 ? clamp(m.along, 0, 1) : mix(clamp(m.along, 0, 1), m.told ? 1 : 0, smooth(this.over / 0.22));
    const turn = over * Math.PI;
    const at = v3(0.11, 1.06 + Math.sin(turn) * 0.03, -0.45);
    a.look = at.clone().add(v3(0, 0.03, -0.1));
    if (w === 0) a.look = null;
    return { at, thumb: v3(-Math.cos(turn), Math.sin(turn), 0), fingers: v3(-0.12, 0.2 + 0.45 * over, -1).normalize(), grip: 0.12, rate: 26 };
  }

  /** Its back is on the back of the hand's side, its face towards the palm. */
  protected hold(_w: Who, a: Sitter, o: Object3D): void {
    const p = a.palm('R');
    const [y, z] = [p.out.clone().negate(), p.fingers.clone().negate()];
    o.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(y.clone().cross(z), y, z));
    o.position.copy(p.at).addScaledVector(p.fingers, ON).addScaledVector(p.out, OUT);
  }

  override follow(w: Who, a: Sitter, thing: Thing, m: DrawnMove, air: Air): void {
    super.follow(w, a, thing, m, air);
    if (!m.told) return;
    const face = thing.o.children[2] as Mesh;
    const { kind, place } = m.told;
    const name = `${kind} ${place}`;
    if (face.name === name) return;
    if (!this.faces.has(name)) this.faces.set(name, cardFace(countsAs(kind), place));
    face.material = this.faces.get(name)!;
    face.name = name;
  }

}
