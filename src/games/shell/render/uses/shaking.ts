import { Group, Mesh, MeshStandardMaterial, SphereGeometry, type Object3D } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, smooth } from '../../../../core/render/ease.ts';
import { DRINK } from '../../work.ts';
import type { Air } from '../air.ts';
import { cork, CORK } from '../items.ts';
import type { Thing } from '../loose.ts';
import { putInHand, turned, type Player } from '../seats.ts';
import type { Hand, Sitter } from '../sitter.ts';
import { toMouth, upright } from './mouth.ts';
import { InHand, rod, v3, type Drop, type DrawnMove } from './use.ts';

const BIG = 1.12;
const AT = 0.036 * BIG;
const BOTTLE = { r: 0.0305, rim: 0.112 * BIG - AT, wide: 0.012 } as const;
/** The mouth of the bottle in its own space. */
const NECK = 0.108;
/** So much of the drinking goes by on the way to the mouth. */
const COMES = 0.35;

/** Bubbles that push out under the cork. */
function foam(): Mesh {
  const all = Array.from({ length: 11 }, (_, i) => {
    const [a, r] = [i * 2.4, 0.005 + 0.0035 * ((i * 7) % 5) / 4];
    return new SphereGeometry(r, 9, 7).translate(Math.cos(a) * 0.011, 0.002 + ((i * 3) % 4) * 0.0022, Math.sin(a) * 0.011);
  });
  const o = new Mesh(mergeGeometries(all), new MeshStandardMaterial({ color: '#fff3d6', roughness: 0.9 }));
  o.name = 'foam';
  return o;
}

/** The old remedy: held up and shaken until it foams, then the cork comes off and down it goes. */
export class Shaking extends InHand {
  readonly props = new Group();
  readonly drops: Drop[] = [];
  private readonly foam = foam();
  private was = 0;

  constructor() {
    super('R', BIG);
    this.props.add(this.foam);
    this.foam.visible = false;
  }

  override reset(): void {
    super.reset();
    this.was = 0;
    this.drops.length = 0;
    this.foam.visible = false;
  }

  protected override get away(): number { return smooth((this.over - DRINK) / 0.35); }

  protected use(w: Player, a: Sitter, m: DrawnMove): Hand {
    if (m.k < 1) {
      const y = clamp(m.along, -1.2, 1.2);
      return rod(w, a, 'R', v3(0.13, 1.06 + y * 0.055, -0.45), v3(-0.12, 1, y * 0.3), BOTTLE.r, 34, v3(-0.75, 0, -0.65));
    }
    const back = 1 - this.away;
    const tip = smooth((this.over - DRINK * COMES) / (DRINK * 0.45)) * back;
    a.lean = -0.15 * tip;
    return toMouth(w, a, BOTTLE, smooth(this.over / (DRINK * COMES)) * back, 0.25 + tip * 1.5, v3(0.13, 1.06, -0.45));
  }

  protected override grab(w: Player, a: Sitter, at: ReturnType<typeof v3>): Hand { return upright(w, a, at.add(v3(0, AT, 0)), BOTTLE.r); }
  protected hold(_w: Player, a: Sitter, o: Object3D): void { putInHand(a, 'R', o, BOTTLE.r, AT); }

  override follow(w: Player, a: Sitter, thing: Thing, m: DrawnMove, air: Air): void {
    super.follow(w, a, thing, m, air);
    const { o } = thing;
    const top = o.localToWorld(v3(0, NECK, 0));
    if (m.k > this.was) air.puff(top, 2, 0.025, 0.35, '#fff3d6');
    if (m.k >= 1 && this.was < 1) {
      const c = cork();
      c.position.copy(o.localToWorld(v3(0, CORK.y, 0)));
      c.quaternion.copy(o.quaternion);
      this.drops.push({ o: c, r: CORK.r, half: CORK.half, v: turned(w, v3(-0.35, 1.9, -0.9)), spin: 10 });
      air.puff(top, 7, 0.035, 0.45, '#fff3d6', v3(0, 0.9, 0));
    }
    this.was = m.k;
    o.children[2]!.visible = m.k < 1;
    const { foam } = this;
    foam.visible = m.k > 0 && this.away < 0.5;
    foam.position.copy(top);
    foam.quaternion.copy(o.quaternion);
    foam.scale.setScalar(BIG * (0.35 + 0.95 * m.k * (1 - 0.8 * smooth(this.over / DRINK))));
  }

  leave({ o }: Thing, used: boolean): void { if (!used) o.children[2]!.visible = true; }
}
