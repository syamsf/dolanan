import { Group, Vector3 } from 'three';
import { clamp, smooth } from '../../../core/render/ease.ts';
import type { CharmId } from '../charms.ts';
import type { ShellView } from '../match.ts';
import { charmTag } from './charms.ts';
import type { Rack } from './rack.ts';
import { world } from './seats.ts';
import type { Hand, Sitter } from './sitter.ts';

const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
/** How large the charm is in his hand. */
const LARGE = 2.1;
/** Where his hand holds it, and where it comes from: his jacket. */
const [OUT, JACKET] = [v3(0.1, 1.13, -0.56), v3(0.03, 0.98, -0.15)] as const;
/** How long it takes to bring it out, to fly to the rail, and to put it away again, s. */
const SEC = { comes: 0.75, flies: 0.7, away: 0.8 } as const;
const HIM = 1;

/** The black charm that Dalang holds out: to the rail with it, or back into his jacket. */
export class Offer {
  readonly root = new Group();
  private id: CharmId | null = null;
  /** Since it was shown, and since the answer, s. */
  private t = 0;
  private since = 0;
  private readonly from = v3(0, 0, 0);

  constructor() {
    this.root.name = 'offer';
    this.root.visible = false;
  }

  /** It is not on the rail before it has come there. */
  get flying(): CharmId | null { return this.id !== null && this.root.visible ? this.id : null; }

  reset(): void {
    this.id = null;
    this.root.clear();
    this.root.visible = false;
  }

  /** Before he moves. Returns what his right hand does, if it is for this. */
  before({ bargain }: ShellView, dt: number): Hand | null {
    if (!bargain) {
      if (this.id) this.reset();
      return null;
    }
    if (bargain.id !== this.id) {
      this.reset();
      this.id = bargain.id;
      const tag = charmTag(bargain.id);
      tag.name = `charm ${bargain.id}`;
      this.root.add(tag);
      this.t = this.since = 0;
    }
    if (bargain.taken === null) this.t += dt;
    else this.since += dt;
    if (bargain.taken === true && this.since > 0.25) return null;
    const out = bargain.taken === false ? 1 - clamp(this.since / SEC.away / 0.7, 0, 1) : clamp(this.t / SEC.comes, 0, 1);
    return { at: JACKET.clone().lerp(OUT, smooth(out)), thumb: v3(-0.3, 1, 0.1).normalize(), fingers: v3(-0.85, 0, -0.5).normalize(), grip: 0.95, rate: 16 };
  }

  /** After he has moved: it hangs from his hand, or is on its way. */
  after(him: Sitter, rack: Rack, bargain: ShellView['bargain'], t: number, calm: boolean): void {
    const { root } = this;
    if (!bargain || this.id === null) return;
    const { at } = him.palm('R');
    const swing = calm ? 0 : Math.sin(t * 2.3) * 0.07;
    root.rotation.set(0, calm ? 0 : Math.sin(t * 1.7) * 0.3, swing);
    if (bargain.taken === true) {
      const k = smooth(clamp(this.since / SEC.flies, 0, 1));
      const to = rack.next(this.id);
      root.position.lerpVectors(this.from, to, k);
      root.position.y += Math.sin(k * Math.PI) * 0.16;
      root.scale.setScalar(LARGE + (rack.root.scale.x - LARGE) * k);
      root.visible = this.since < SEC.flies;
      return;
    }
    root.position.copy(at);
    this.from.copy(at);
    // Out of the jacket it grows: nobody sees where it was.
    const near = at.distanceTo(world(HIM, JACKET));
    root.scale.setScalar(LARGE * clamp((near - 0.06) / 0.16, 0.05, 1));
    root.visible = bargain.taken === null || this.since < SEC.away;
  }
}
