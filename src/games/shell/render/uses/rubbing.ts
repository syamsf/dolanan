import { Group, Mesh, MeshStandardMaterial, type CanvasTexture, type Object3D } from 'three';
import { canvasTexture } from '../../../../core/render/kit.ts';
import { clamp, smooth } from '../../../../core/render/ease.ts';
import { ITEMS, type ItemKind } from '../../rules.ts';
import type { Air } from '../air.ts';
import { ICONS } from '../icons.ts';
import type { Thing } from '../loose.ts';
import { MAKE } from '../made.ts';
import { local, world, type Who } from '../seats.ts';
import { TOP, type Hand, type Sitter } from '../sitter.ts';
import { InHand, over, REACH, v3, type DrawnMove } from './use.ts';

const BIG = 1.85;
/** Where the paper is rubbed, seen from the seat, and how long it slides there, s. */
const PAPER = v3(-0.01, TOP, -0.5);
const SLIDES = 0.32;
/** The picture, px, and the paper, m, as large as it is drawn then. */
const PX = { w: 352, h: 240 } as const;
const SHEET = { w: 0.163, h: 0.111 } as const;
/** The copy stands up out of it, is real, and is gone again, s after the rubbing. */
const RISES = { from: 0.08, sec: 0.6, real: 0.62, goes: 1.35, away: 0.22, high: 0.13, size: 1.5 } as const;

/** Rubbed with the hand, the paper shows the thing that was used last; then that stands up from it. */
export class Rubbing extends InHand {
  private pen: CanvasRenderingContext2D | null = null;
  private readonly picture: CanvasTexture | null;
  private readonly sheet: MeshStandardMaterial;
  private readonly ghosts = new Map<ItemKind, { blue: Group; real: Group }>();
  readonly props = new Group();
  private as: ItemKind | null = null;
  private plain: Mesh['material'] | null = null;
  private last = 0;

  constructor() {
    super('R', BIG);
    this.picture = canvasTexture(PX.w, PX.h, (g) => { this.pen = g; });
    this.sheet = new MeshStandardMaterial({ map: this.picture, roughness: 0.9 });
    const blue = new MeshStandardMaterial({ color: '#3f5cff', emissive: '#0c1a70', roughness: 0.5, transparent: true, opacity: 0.6, depthWrite: false });
    for (const kind of ITEMS) {
      const [ghost, real] = [MAKE[kind](), MAKE[kind]()];
      ghost.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        o.material = blue;
        o.castShadow = o.receiveShadow = false;
      });
      ghost.name = `ghost ${kind}`;
      real.name = `copy ${kind}`;
      this.ghosts.set(kind, { blue: ghost, real });
      this.props.add(ghost, real);
    }
    // One of these is drawn before the match, so that the paper is ready too.
    const sheet = MAKE.carbon().children[1] as Mesh;
    sheet.material = this.sheet;
    sheet.name = 'paper';
    sheet.visible = false;
    this.props.add(sheet);
    this.reset();
  }

  override reset(): void {
    super.reset();
    this.as = null;
    this.plain = null;
    this.last = 0;
    for (const o of this.props.children) o.visible = false;
  }

  /** Where the paper is, seen from the seat. */
  private paper(lay: ReturnType<typeof v3>): ReturnType<typeof v3> { return lay.lerp(PAPER, this.slid); }
  private get slid(): number { return smooth((this.t - REACH) / SLIDES); }
  /** The hand on it. It rubs from one side to the other, and slowly down. */
  private hand(at: ReturnType<typeof v3>, m: DrawnMove): ReturnType<typeof v3> {
    return at.clone().add(this.slid < 1 ? v3(0.07, 0.03, 0.045) : v3(0.005 + clamp(m.along, -1.2, 1.2) * 0.066, 0.022, 0.045 - (m.k - 0.5) * 0.055));
  }

  protected use(): Hand { return over('R', v3(0.2, TOP + 0.04, -0.38), [0.35, 0.3, 0.15, 0.1], 12); }
  protected hold(): void {}

  override goals(w: Who, a: Sitter, thing: Thing, m: DrawnMove, dt: number): void {
    super.goals(w, a, thing, m, dt);
    if (this.t < REACH || this.over > 0.12) return;
    const at = this.paper(local(w, thing.home.clone()));
    a.goal.R = over('R', this.hand(at, m), [0.35, 0.3, 0.15, 0.1], this.slid < 1 ? 18 : 45, v3(-0.15, -0.2, -1));
    if (this.slid > 0.4) a.goal.L = over('L', at.clone().add(v3(-0.1, 0.022, 0.05)), [0.12, 0.15, 0, 0], 14, v3(0.25, -0.15, -1));
  }

  override follow(w: Who, _a: Sitter, thing: Thing, m: DrawnMove, air: Air): void {
    if (this.t < REACH) return;
    const { o } = thing;
    if (this.plain === null) this.begin(o, m.as);
    const at = this.paper(local(w, thing.home.clone()));
    o.position.copy(world(w, at.clone().add(v3(0, 0.002, 0))));
    o.rotation.set(0, w ? Math.PI : 0, 0);
    o.scale.setScalar(this.size + (thing.o.userData.lay - this.size) * (1 - this.slid));
    if (this.slid >= 1) this.rub(at, m);
    this.rise(w, at, air);
  }

  private begin(o: Object3D, as: ItemKind | null): void {
    const top = o.children[1] as Mesh;
    this.plain = top.material;
    top.material = this.sheet;
    o.userData.lay = o.scale.x;
    this.as = as;
    if (!this.pen) return;
    this.pen.fillStyle = '#f6f3ff';
    this.pen.fillRect(0, 0, PX.w, PX.h);
    this.picture!.needsUpdate = true;
  }

  /** Blue comes where the hand is. */
  private rub(at: ReturnType<typeof v3>, m: DrawnMove): void {
    const c = this.pen;
    if (!c || !this.as || m.k === this.last) return;
    this.last = m.k;
    const hand = this.hand(at, m);
    const [x, y] = [PX.w / 2 + ((hand.x - at.x - 0.006) / SHEET.w) * PX.w, PX.h / 2 + ((hand.z - 0.045 - at.z) / SHEET.h) * PX.h];
    const done = m.k >= 1;
    c.save();
    if (!done) {
      c.beginPath();
      c.ellipse(x, y, 44, 74, 0.1, 0, 7);
      c.clip();
      c.globalAlpha = 0.3;
    }
    c.translate((PX.w - PX.h) / 2 + 24, 24);
    c.scale(8, 8);
    c.strokeStyle = '#2440d8';
    c.lineWidth = 1.7;
    c.lineCap = c.lineJoin = 'round';
    c.stroke(new Path2D(ICONS[this.as]));
    c.restore();
    if (!done) {
      c.save();
      c.globalAlpha = 0.05;
      c.strokeStyle = '#5b74ff';
      c.lineWidth = 3;
      for (let i = 0; i < 5; i++) {
        const q = y - 60 + ((this.t * 977 + i * 37) % 120);
        c.beginPath();
        c.moveTo(x - 34, q);
        c.lineTo(x + 34, q + 8);
        c.stroke();
      }
      c.restore();
    }
    this.picture!.needsUpdate = true;
  }

  /** The copy, blue at first, and then as real as the thing itself. */
  private rise(w: Who, at: ReturnType<typeof v3>, air: Air): void {
    const copy = this.as && this.ghosts.get(this.as);
    if (!copy) return;
    const k = smooth((this.over - RISES.from) / RISES.sec);
    const left = 1 - smooth((this.over - RISES.goes) / RISES.away);
    const real = this.over > RISES.real;
    copy.blue.visible = !real && k > 0;
    copy.real.visible = real && left > 0.02;
    const o = real ? copy.real : copy.blue;
    o.position.copy(world(w, at.add(v3(0, 0.01 + RISES.high * k, 0))));
    o.scale.set(RISES.size * left, RISES.size * left * Math.max(0.02, k), RISES.size * left);
    o.rotation.set(0, (w ? Math.PI : 0) + 0.6 * k, 0);
    if (k > 0 && k < 0.3) air.sparks(o.position, 1, 0.3, '#8fa4ff', 0.4);
    if (real && this.over - this.step <= RISES.real) air.sparks(o.position, 8, 0.5, '#8fa4ff', 0.5);
  }

  leave({ o }: Thing, used: boolean): void {
    if (this.plain && !used) (o.children[1] as Mesh).material = this.plain;
    for (const p of this.props.children) p.visible = false;
  }
}
