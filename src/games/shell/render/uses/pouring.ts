import { CylinderGeometry, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { clamp, smooth } from '../../../../core/render/ease.ts';
import { POUR } from '../../moves.ts';
import type { Air } from '../air.ts';
import type { Thing } from '../loose.ts';
import { local, type Player } from '../seats.ts';
import type { Hand, Sitter } from '../sitter.ts';
import { AtGun, putRound, round, v3, type DrawnMove } from './use.ts';

const BIG = 1.4;
/** How thick it is where the hand has it, at that y, and where its spout ends. */
const BOTTLE = { r: 0.036, y: 0.034, spout: 0.152 } as const;
/** From the hand to the spout, m. */
const LONG = (BOTTLE.spout - BOTTLE.y) * BIG;
/** It is tipped so far, rad, and further while it empties. */
const TIP = [1.72, 0.22] as const;
/** Oil comes out of it from this angle on, rad. */
const RUNS = 1.45;
const DROPS = 0.12;

/** Oil from the lamp runs over the chamber, and all shells can be seen through it. */
export class Pouring extends AtGun {
  protected readonly laid = { at: v3(-0.12, 0.91, -0.45), yaw: -0.8, roll: 0.95 } as const;
  readonly props = new Mesh(new CylinderGeometry(0.0035, 0.0024, 1, 8), new MeshStandardMaterial({ color: '#f0a818', emissive: '#8a5200', roughness: 0.1 }));
  private tip = 0;
  private due = 0;

  constructor() {
    super('R', BIG);
    this.props.name = 'oil';
    this.props.visible = false;
  }

  override reset(): void {
    super.reset();
    this.tip = this.due = 0;
    this.props.visible = false;
  }

  private hand(w: Player, a: Sitter, spout: ReturnType<typeof v3>, tip: number, rate: number): Hand {
    const axis = v3(-Math.sin(tip), Math.cos(tip), 0);
    return round(w, a, 'R', spout.addScaledVector(axis, -LONG), axis, BOTTLE.r, rate, v3(-0.18, -0.12, -1), v3(0.55, -0.9, 0.4));
  }

  protected waits(w: Player, a: Sitter): Hand { return this.hand(w, a, v3(0.2, 1.2, -0.38), 0, 13); }

  protected works(w: Player, a: Sitter, m: DrawnMove): Hand {
    const over = smooth(clamp(m.along, 0, 1) / 0.5);
    this.tip = over * TIP[0] + m.k * TIP[1];
    const port = local(w, m.port);
    const spout = port.clone().add(v3(0, 0.085 + 0.06 * (1 - over), 0));
    // Upright it is beside the gun: over it, the bottle would stand in it.
    spout.x += 0.1 * (1 - smooth(this.tip / 0.8));
    return this.hand(w, a, spout, this.tip, 22);
  }

  protected hold(_w: Player, a: Sitter, o: Object3D): void { putRound(a, 'R', o, BOTTLE.r, BOTTLE.y); }

  override follow(w: Player, a: Sitter, thing: Thing, m: DrawnMove, air: Air): void {
    super.follow(w, a, thing, m, air);
    const { props: oil } = this;
    oil.visible = m.k < 1 && this.near(m) >= 1 && m.along > POUR.tip && this.tip > RUNS;
    if (!oil.visible) return;
    const from = thing.o.localToWorld(v3(0, BOTTLE.spout, 0));
    const to = v3(from.x, m.port.y + 0.012, from.z);
    oil.position.lerpVectors(from, to, 0.5);
    oil.scale.set(1.1 + 0.2 * Math.sin(this.t * 40), Math.max(0.01, from.y - to.y), 1.1);
    if ((this.due += this.step) < DROPS) return;
    this.due = 0;
    air.sparks(to, 1, 0.16, '#ffc04a', 0.4);
  }
}
