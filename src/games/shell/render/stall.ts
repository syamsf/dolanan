import {
  Box3, BoxGeometry, CircleGeometry, Color, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SphereGeometry, TorusGeometry, Vector3, type Object3D, type PointLight, type SpriteMaterial,
} from 'three';
import type { Lang } from '../../../core/lang.ts';
import { number } from '../../../core/lang.ts';
import { clamp } from '../../../core/render/ease.ts';
import { canvasTexture, FONT, surface } from '../../../core/render/kit.ts';
import { createRng, type Rng } from '../../../core/rng.ts';
import type { ItemKind, MaskId } from '../rules.ts';
import type { Good } from '../stall.ts';
import { WORDS } from '../words.ts';
import { charmForSale } from './charms.ts';
import { alike, clear, dyed } from './items.ts';
import { drape } from './items12.ts';
import { MAKE } from './made.ts';
import { mask } from './masks.ts';
import { shadow, type Draw } from './room.ts';
import { BRASS, glow, group, lampBowl, lathe, paint, shell, solid, WOOD } from './things.ts';

/** What is for sale and what is looked at, as the match says it. */
export interface Shown { goods: readonly Good[]; focus: string | null; /** Of the night. */ masks?: readonly MaskId[]; /** Friends at a stall for all of them. */ friends?: readonly { name: string; dye: string; ready: boolean }[] | null }

/** The height of the counter, and of the bar that charms hang from, m. */
const [TOP, BAR] = [0.93, 1.76];
const HANG = [-0.06, 0.27, 0.6] as const;
const SHELF = { item: 0.05, shell: 0.255, lamp: 0.46 } as const;
/** Things that lie on the table lean on a little stand here, so far, rad. */
const LEANS: Record<ItemKind, number> = { magnifier: 0.95, tea: 0, matches: 0.5, saw: 0.95, cuffs: 0.95, coin: 0.95, card: 0.95, glove: 0.95, remedy: 0, bell: 0, mirror: 0.95, cracker: 0.95, driver: 0.95, shaker: 0, spare: 0, oil: 0, dice: 0, bag: 0, carbon: 0.95, chili: 0, doll: 0, chalk: 0.95 };
/** Of what is sold to friends: four things beside each other, and two charms. */
const FOUR = [-0.155, 0.068, 0.291, 0.514] as const;
const TWO = [0.27, 0.6] as const;
const TAG = { w: 0.15, h: 0.066 } as const;
/** Friends have a paper lantern each, before the roof, so far apart, m. */
const LANTERNS = { at: new Vector3(0, 1.79, 0.56), apart: 0.4 } as const;
/** Where the cart stands, beside the cloth. */
const PLACE = { at: new Vector3(2.35, 0, -0.35), turn: -1.08 } as const;
/** All that can hang or stand there falls into its place one after the other, so long apart, s. */
const APART = 0.13;
/** How long what is bought flies, and what is swept off, s. */
const AWAY = { sold: 0.59, swept: 0.385 } as const;

const cord = paint('#c9a56a', 0.9);
const string = new CylinderGeometry(0.0025, 0.0025, 0.12, 6);
const tagShape = new PlaneGeometry(TAG.w, TAG.h);
const spot = new PlaneGeometry(1, 1);
const balloon = new SphereGeometry(0.085, 20, 14).scale(1, 0.92, 1);
const WARM = new Color('#ffe2a4');
let soft: MeshBasicMaterial | null = null;
/** The soft shadow of a thing on the counter. */
function under(size: number): Mesh {
  soft ??= new MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.6, color: '#ffffff', map: canvasTexture(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 4, 32, 32, 32);
    r.addColorStop(0, 'rgba(8,2,8,1)');
    r.addColorStop(1, 'rgba(8,2,8,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  }) });
  if (!soft.map) soft.opacity = 0;
  const o = new Mesh(spot, soft);
  o.rotation.x = -Math.PI / 2;
  o.position.y = 0.002;
  o.scale.setScalar(size);
  return o;
}
/** A price on a card. */
function priceTag(text: string, sold: boolean): Mesh {
  const map = canvasTexture(256, 112, (g) => {
    g.fillStyle = sold ? '#4a3a52' : '#f7ead0';
    g.beginPath();
    g.roundRect(6, 6, 244, 100, 16);
    g.fill();
    g.strokeStyle = sold ? '#2c2036' : '#b8322a';
    g.lineWidth = 7;
    g.stroke();
    g.fillStyle = sold ? '#b7a6c4' : '#2a1238';
    g.font = `900 68px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 128, 60, 216);
  });
  const o = new Mesh(tagShape, new MeshBasicMaterial({ transparent: true, fog: false, toneMapped: false, map }));
  o.name = 'tag';
  o.userData.text = text;
  return o;
}
function dispose({ material: m }: Mesh): void {
  (m as MeshBasicMaterial).map?.dispose();
  (m as MeshBasicMaterial).dispose();
}
const stand = (lean: number): Group => group(dyed([solid(new BoxGeometry(0.23, 0.012, 0.17), WOOD, [0, 0.075, -0.006], [lean, 0, 0]), solid(new BoxGeometry(0.2, 0.09, 0.012), WOOD, [0, 0.045, -0.05])], 0.55));
const stands = new Map<number, Group>();

const saying = (g: Good, lang: Lang): string => {
  const at = lang === 'id' ? 1 : 0;
  return g.sold ? WORDS.sold[at] : g.price === 0 ? WORDS.free[at] : number(g.price, lang);
};

/** One thing for sale: it hangs from the bar, or stands on the counter. */
class OnSale {
  readonly root = new Group();
  private readonly body = new Group();
  private tag: Mesh;
  private readonly hangs: boolean;
  private lamp: ReturnType<typeof lampBowl> | null = null;
  /** How far it is above its place, m, and how it swings. */
  private high = 0.75;
  private falls = 0;
  private swing = 0;
  private speed = 0;
  private lift = 0;
  private landed = false;
  private left: { t: number; sold: boolean; from: Vector3; spin: number } | null = null;
  looked = false;
  gone = false;
  /** How hard it came down since it was asked last, m/s. */
  struck = 0;

  constructor(readonly good: Good, x: number, private wait: number, lang: Lang, private readonly rng: Rng) {
    const { ware } = good;
    const { root, body } = this;
    root.name = `good ${good.id}`;
    body.name = 'body';
    this.hangs = ware.kind === 'charm';
    this.tag = priceTag(saying(good, lang), good.sold);
    if (ware.kind === 'charm') {
      root.position.set(x, BAR, 0.05);
      const o = charmForSale(ware.what);
      o.scale.setScalar(2.5);
      o.position.y = -0.1;
      this.tag.position.set(0, -0.425, 0.012);
      body.add(solid(string, cord, [0, -0.055, 0]), o, this.tag);
    } else {
      root.position.set(x, TOP, 0.16);
      let o: Object3D;
      if (ware.kind === 'lamp') {
        this.lamp = lampBowl();
        o = this.lamp.o;
        o.scale.setScalar(2.1);
      } else if (ware.kind === 'shell') {
        o = shell(ware.what);
        o.scale.setScalar(1.7);
        o.position.y = 0.047 * 1.7;
      } else {
        o = MAKE[ware.what]();
        o.scale.setScalar(1.7);
        if (ware.what === 'doll') o.rotation.y = Math.PI; // her face to whoever may buy her
        const lean = LEANS[ware.what];
        if (lean > 0) {
          if (!stands.has(lean)) stands.set(lean, stand(lean));
          root.add(stands.get(lean)!.clone());
          o.rotation.x = lean;
          o.position.set(0, 0.083, 0.002);
          o.position.y -= Math.min(0, new Box3().setFromObject(o, true).min.y); // its foot on the counter
        }
      }
      body.add(o);
      this.tag.position.set(0, -0.03, 0.176);
      root.add(under(0.24), this.tag);
    }
    root.add(body);
    root.visible = false;
    root.traverse((m) => { m.castShadow = false; });
  }

  label(good: Good, lang: Lang): void {
    const text = saying(good, lang);
    if (this.tag.userData.text === text) return;
    const o = priceTag(text, good.sold);
    o.position.copy(this.tag.position);
    this.tag.parent?.add(o);
    this.tag.removeFromParent();
    dispose(this.tag);
    this.tag = o;
  }

  nudge(v: number): void { this.speed += v; }

  /** Off with it: its card was made for it alone. */
  remove(): void {
    this.root.removeFromParent();
    dispose(this.tag);
  }

  /** Bought: it flies to the player, and its tag stays. Else it is swept off. */
  leave(sold: boolean): void {
    if (this.left) {
      if (!sold) this.gone = true;
      return;
    }
    this.left = { t: 0, sold, from: this.body.position.clone(), spin: (this.rng() - 0.5) * 8 };
    if (!sold || !this.hangs) return;
    this.root.add(this.tag, solid(string, cord, [0, -0.055, 0]));
    this.tag.position.set(0, -0.15, 0.012);
  }

  update(dt: number, t: number, calm: boolean): void {
    if (this.wait > 0 && !calm) {
      this.wait -= dt;
      return;
    }
    this.root.visible = true;
    this.lamp?.set(true, t);
    if (this.left) return this.leaves(this.left, dt, calm);
    if (calm) this.high = this.swing = this.speed = 0;
    else for (let left = dt; left > 1e-6; left -= 1 / 120) this.falling(Math.min(1 / 120, left));
    this.lift += ((this.looked ? 1 : 0) - this.lift) * (1 - Math.exp(-dt * 11));
    const { body, lift, high } = this;
    const sways = calm ? 0 : 1;
    if (this.hangs) {
      body.position.set(0, high - lift * 0.015, lift * 0.1);
      body.rotation.set(lift * -0.1, (Math.sin(t * 2.6) * 0.16 * lift + Math.sin(t * 0.9 + this.root.position.x * 9) * 0.07) * sways, this.swing * 0.2);
      body.scale.setScalar(1 + lift * 0.16);
    } else {
      body.position.set(0, high + lift * 0.06, lift * 0.03);
      body.rotation.set(lift * 0.12, Math.sin(t * 2.2) * 0.3 * lift * sways, Math.sin(t * 3.1) * 0.05 * lift * sways);
      body.scale.setScalar(1 + lift * 0.14);
    }
  }
  private falling(h: number): void {
    this.falls += (this.hangs ? -this.high * 150 - this.falls * 13 : -9.8) * h;
    this.high += this.falls * h;
    if (this.hangs) {
      if (!this.landed && this.high < 0.02) {
        this.landed = true;
        this.speed += (this.rng() < 0.5 ? -1 : 1) * 3;
        this.struck = 1.4;
      }
    } else if (this.high < 0) {
      this.high = 0;
      if (this.falls < -0.3) this.struck = -this.falls;
      this.falls *= this.falls < -0.3 ? -0.3 : 0;
    }
    this.speed += (-this.swing * 46 - this.speed * 2.2) * h;
    this.swing += this.speed * h;
  }
  private leaves(l: NonNullable<OnSale['left']>, dt: number, calm: boolean): void {
    const { body, root } = this;
    l.t = Math.min(1, l.t + dt / (l.sold ? AWAY.sold : AWAY.swept));
    const e = calm ? (l.t < 1 ? 0 : 1) : l.t * l.t;
    if (l.sold) {
      body.position.set(-root.position.x * e * 0.8, l.from.y + (calm ? 0 : Math.sin(l.t * Math.PI) * 0.12) + (this.hangs ? -0.35 : 0.1) * e, l.from.z + 1.25 * e);
      body.rotation.y = e * 7;
      body.scale.setScalar(1.12 * (1 - 0.75 * e));
    } else {
      body.position.set(l.spin * 0.05 * e, l.from.y + 0.9 * e, l.from.z);
      body.rotation.z = l.spin * e;
      body.scale.setScalar(Math.max(0.001, 1 - e));
      if (!this.hangs) root.scale.setScalar(Math.max(0.001, 1 - e));
    }
    if (l.t < 1) return;
    body.visible = false;
    if (!l.sold) this.gone = true;
  }
}

/** A paper lantern in somebody's colour, with their name under it: it is lit once they are ready. */
class Lantern {
  readonly root = new Group();
  private readonly paper = new MeshBasicMaterial({ toneMapped: false, fog: false });
  private readonly shine = glow('#ffd28a', 0.4, 0);
  private readonly tag: Mesh;
  private k = 0;
  /** Since it was lit, s. */
  private since = 9;

  constructor(i: number, of: number, readonly name: string, private readonly dye: string) {
    const { root, paper, shine } = this;
    root.name = `lantern ${i}`;
    root.userData = { on: false, dye };
    root.position.copy(LANTERNS.at).setX((i - (of - 1) / 2) * LANTERNS.apart);
    this.tag = priceTag(name, false);
    this.tag.scale.setScalar(1.25);
    this.tag.position.set(0, -0.15, 0.01);
    shine.position.z = 0.1; // before the paper, which is lit from inside
    root.add(alike(...[-0.077, 0.077].map((y) => solid(new CylinderGeometry(0.036, 0.036, 0.014, 18), WOOD, [0, y, 0])), solid(string, WOOD, [0, 0.14, 0])), new Mesh(balloon, paper), shine, this.tag);
    root.traverse((o) => { o.castShadow = false; });
  }

  update(ready: boolean, dt: number, t: number, calm: boolean): void {
    const { root } = this;
    if (ready && !root.userData.on) this.since = 0;
    this.since += dt;
    root.userData.on = ready;
    this.k += ((ready ? 1 : 0) - this.k) * (calm ? 1 : 1 - Math.exp(-dt * 9));
    const flicker = calm ? 1 : 0.94 + 0.06 * Math.sin(t * 9 + root.position.x * 7);
    this.paper.color.set(this.dye).multiplyScalar(0.25 + 0.95 * this.k * flicker).lerp(WARM, 0.3 * this.k);
    this.shine.material.opacity = 0.62 * this.k * flicker;
    // It swings a little, and more when it is lit.
    root.rotation.z = calm ? 0 : Math.sin(t * 1.3 + root.position.x * 5) * 0.03 + 0.25 * Math.exp(-this.since * 2.5) * Math.sin(this.since * 9);
  }

  remove(): void {
    this.root.removeFromParent();
    dispose(this.tag);
    this.paper.dispose();
  }
}

const BODY: Draw = (g) => {
  g.beginPath();
  g.moveTo(222, 300);
  g.lineTo(296, 300);
  g.quadraticCurveTo(300, 338, 372, 356);
  g.quadraticCurveTo(432, 376, 424, 470);
  g.lineTo(404, 768);
  g.lineTo(112, 768);
  g.lineTo(96, 470);
  g.quadraticCurveTo(90, 376, 152, 356);
  g.quadraticCurveTo(222, 338, 222, 300);
  g.fill();
  g.globalCompositeOperation = 'destination-out';
  g.lineWidth = 5;
  for (let i = 0; i < 7; i++) {
    g.beginPath();
    g.arc(256, 440 + i * 46, 15, 0, 7);
    g.stroke();
  }
  g.beginPath();
  g.moveTo(226, 352);
  g.quadraticCurveTo(258, 400, 294, 352);
  g.stroke();
};
const HEAD: Draw = (g) => {
  g.beginPath();
  g.ellipse(256, 330, 96, 116, 0.06, 0, 7);
  g.fill();
  g.beginPath(); // the face, from the side
  g.moveTo(330, 268);
  g.quadraticCurveTo(356, 318, 392, 352);
  g.quadraticCurveTo(372, 366, 352, 366);
  g.lineTo(364, 392);
  g.lineTo(346, 402);
  g.quadraticCurveTo(350, 440, 296, 446);
  g.lineTo(256, 400);
  g.fill();
  g.beginPath(); // the bun, with a pin through it
  g.ellipse(132, 330, 66, 58, -0.3, 0, 7);
  g.fill();
  g.lineWidth = 9;
  g.beginPath();
  g.moveTo(70, 252);
  g.lineTo(188, 392);
  g.stroke();
  g.beginPath();
  g.arc(68, 248, 15, 0, 7);
  g.fill();
  g.fillRect(222, 420, 70, 110);
  g.globalCompositeOperation = 'destination-out';
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(318, 316);
  g.quadraticCurveTo(338, 306, 352, 322);
  g.stroke();
  g.beginPath();
  g.arc(238, 378, 11, 0, 7);
  g.stroke();
};
const ARM: Draw = (g) => {
  for (const [wide, x, y, toX, toY] of [[62, 50, 384, 250, 400], [46, 250, 400, 410, 370], [17, 415, 368, 494, 330], [17, 415, 368, 504, 356], [17, 415, 368, 498, 382]] as const) {
    g.lineWidth = wide;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(toX, toY);
    g.stroke();
  }
};
const batik = (): MeshStandardMaterial => surface(canvasTexture(1024, 460, (g) => {
  g.fillStyle = '#2b1440';
  g.fillRect(0, 0, 1024, 460);
  g.strokeStyle = '#c98f35';
  g.lineWidth = 5;
  for (let y = 0; y < 5; y++) for (let x = 0; x < 11; x++) {
    const [cx, cy] = [x * 102 + (y % 2) * 51, y * 102 + 26];
    for (let k = 0; k < 4; k++) {
      const a = k * (Math.PI / 2) + Math.PI / 4;
      g.beginPath();
      g.ellipse(cx + Math.cos(a) * 25, cy + Math.sin(a) * 25, 25, 12, a, 0, 7);
      g.stroke();
    }
    g.beginPath();
    g.arc(cx, cy, 6, 0, 7);
    g.stroke();
  }
}), '#2b1440', 0.9);
const stripes = (): MeshStandardMaterial => surface(canvasTexture(1024, 256, (g) => {
  for (let i = 0; i < 16; i++) {
    g.fillStyle = i % 2 ? '#efe0c0' : '#a92f28';
    g.fillRect(i * 64, 0, 64, 256);
  }
  g.fillStyle = 'rgba(30,8,30,.35)';
  g.fillRect(0, 226, 1024, 30);
}), '#a92f28', 0.9);
const bamboo = (): MeshStandardMaterial => surface(canvasTexture(64, 512, (g) => {
  for (let i = 0; i < 40; i++) {
    g.fillStyle = ['#a87c40', '#9a6f37', '#b58a4b'][i % 3]!;
    g.fillRect(0, i * 12.8, 64, 12);
    g.fillStyle = '#4a2f16';
    g.fillRect(0, i * 12.8 + 11, 64, 2);
  }
}), '#a87c40', 0.85);
const lit = (): MeshBasicMaterial => new MeshBasicMaterial({ fog: false, map: canvasTexture(512, 384, (g) => {
  const q = g.createRadialGradient(170, 190, 10, 230, 200, 330);
  for (const [at, color] of [[0, '#ffe6a6'], [0.45, '#e89a45'], [1, '#5a1f2c']] as const) q.addColorStop(at, color);
  g.fillStyle = q;
  g.fillRect(0, 0, 512, 384);
}) });

/** What every such cart has: a tin of crackers, food in brown paper, and a kettle on the coals. */
function food(): Object3D[] {
  const [tin, snack, leaf, tie, pot] = [paint('#b8322a', 0.5), paint('#f3d9a0', 0.9), paint('#8a5c33', 0.95), paint('#c8442f'), paint('#7c8494', 0.35, 0.7)];
  const jar = group(
    dyed([
      solid(new BoxGeometry(0.2, 0.05, 0.16), tin, [0, 0.025, 0]), solid(new BoxGeometry(0.2, 0.035, 0.16), tin, [0, 0.255, 0]),
      ...Array.from({ length: 13 }, (_, i) => solid(new TorusGeometry(0.026, 0.0105, 7, 12), snack, [((i % 4) - 1.5) * 0.042, 0.075 + Math.floor(i / 4) * 0.045, ((i % 3) - 1) * 0.035], [i * 1.3, i * 0.9, 0])),
    ], 0.7),
    solid(new BoxGeometry(0.19, 0.19, 0.15), clear('#dff1ff', 0.22), [0, 0.145, 0]),
  );
  jar.position.set(-0.72, TOP, 0.08);
  jar.rotation.y = 0.2;
  const packs = dyed(([[-0.44, 0, 0.12, 0.5], [-0.33, 0, 0.05, 0.9], [-0.45, 0, 0, 0.2], [-0.4, 0.066, 0.06, 0.7]] as const).flatMap(([x, y, z, a]) => [
    solid(new CylinderGeometry(0.012, 0.056, 0.07, 4), leaf, [x, TOP + y + 0.035, z], [0, a, 0]),
    solid(new TorusGeometry(0.028, 0.0035, 6, 12), tie, [x, TOP + y + 0.046, z], [Math.PI / 2, 0, 0]),
  ]), 0.9);
  const kettle = group(
    dyed([solid(new CylinderGeometry(0.085, 0.07, 0.07, 20), paint('#8a4a30', 0.9), [0, 0.035, 0]), solid(new SphereGeometry(0.011, 10, 8), WOOD, [0, 0.2, 0])], 0.8),
    alike(
      solid(lathe([[0, 0], [0.075, 0], [0.08, 0.04], [0.06, 0.09], [0.03, 0.105], [0, 0.11]], 26), pot, [0, 0.085, 0]),
      solid(new CylinderGeometry(0.009, 0.015, 0.09, 10), pot, [-0.09, 0.145, 0], [0, 0, 0.85]), solid(new TorusGeometry(0.06, 0.006, 8, 20, Math.PI), pot, [0, 0.175, 0]),
    ),
    new Mesh(new CircleGeometry(0.075, 20).rotateX(-Math.PI / 2).translate(0, 0.071, 0), new MeshBasicMaterial({ color: '#ff5a1e' })),
  );
  kettle.position.set(0.76, TOP, 0.06);
  const spots = ([[-0.72, 0.08, 0.34], [-0.4, 0.06, 0.34], [0.76, 0.06, 0.28]] as const).map(([x, z, size]) => {
    const o = under(size);
    o.position.set(x, TOP + 0.001, z);
    return o;
  });
  return [jar, packs, kettle, ...spots];
}

/** A night cart beside the cloth, whose seller is only a shadow. It shows what is for sale and decides nothing. */
export class Stall {
  readonly root = new Group();
  /** How far it is lit, 0..1: at 0 it is not there. */
  lit = 0;
  /** One of each thing that may be sold here, for the first picture (see ShellScene.samples). */
  readonly samples = new Group();
  private goods: OnSale[] = [];
  private lanterns: Lantern[] = [];
  /** What is only on the phones lies under these. */
  private readonly covered = FOUR.map((x, i) => {
    const o = drape();
    o.name = 'covered';
    o.position.set(x, TOP, 0.14);
    o.rotation.y = [0.12, -0.2, 0.06, -0.1][i]!;
    o.scale.set(1.2, 2.6 + 0.5 * (i % 3), 1.35);
    return o;
  });
  private readonly inside = new Group();
  /** The mask of the night hangs there too, so that one can buy for it. */
  private readonly face = new Group();
  private readonly cloth = lit();
  private readonly seller = new Group();
  private readonly head = shadow(HEAD, 0.5, 0.75, 0.97);
  private readonly arm = shadow(ARM, 0.56, 0.84, 0.97);
  private readonly lantern = new Group();
  private readonly shine = glow('#ffd28a', 0.5, 0.75);
  private readonly steam = Array.from({ length: 5 }, () => glow('#c9c2dc', 0.1, 0));
  private readonly blind = new Mesh(new PlaneGeometry(1.8, 1.06).translate(0, -0.53, 0), bamboo());
  private readonly roll = solid(new CylinderGeometry(0.03, 0.03, 1.82, 14), paint('#a87c40', 0.85), [0, 1.97, 0.33], [0, 0, Math.PI / 2]);
  /** How far the blind is up, 0..1, and how fast it goes. */
  private up = 0;
  private rises = 0;
  private open = false;
  /** What the seller does, each from 1 down to 0: points at something, nods, shakes the head, waves things away. */
  private reach = 0;
  private nod = 0;
  private no = 0;
  private wave = 0;
  private t = 0;
  private readonly rng = createRng(17);
  /** How hard things came down since this was asked last, m/s. */
  private struck: number[] = [];

  constructor() {
    const { root, seller, head, arm, lantern } = this;
    root.position.copy(PLACE.at);
    root.rotation.y = PLACE.turn;
    root.visible = false;
    const roof = stripes();
    roof.side = DoubleSide;
    this.blind.material.side = DoubleSide;
    this.blind.position.set(0, 1.97, 0.33);
    const lip = new PlaneGeometry(2.1, 0.16, 32, 1);
    const edge = lip.attributes.position!;
    for (let i = 0; i < edge.count; i++) if (edge.getY(i) < 0) edge.setY(i, -0.05 - 0.03 * Math.abs(Math.sin(edge.getX(i) * 12)));
    const back = new Mesh(new PlaneGeometry(1.8, 1.2), this.cloth);
    back.position.set(0, 1.5, -0.285);
    root.add(
      solid(new BoxGeometry(1.9, 0.05, 0.62), paint('#4a2616'), [0, TOP - 0.025, 0.02]),
      alike(
        solid(new BoxGeometry(1.8, 0.8, 0.5), WOOD, [0, 0.48, 0]), solid(new CylinderGeometry(0.011, 0.011, 1.84, 10), WOOD, [0, BAR + 0.005, 0.05], [0, 0, Math.PI / 2]),
        ...[-0.92, 0.92].flatMap((x) => [-0.28, 0.3].map((z) => solid(new CylinderGeometry(0.018, 0.022, 2.2, 10), WOOD, [x, 1.1, z]))),
      ),
      solid(new PlaneGeometry(1.8, 0.78), batik(), [0, 0.49, 0.256]),
      solid(new BoxGeometry(2.1, 0.012, 0.95), roof, [0, 2.16, 0.06], [0.2, 0, 0]), solid(lip, roof, [0, 1.99, 0.527]), back,
    );
    // Behind the counter a lit cloth, and on it the one who sells.
    const trunk = shadow(BODY, 0.68, 1.02, 0.97);
    [trunk, head, arm].forEach((o, i) => {
      o.material.depthWrite = false;
      o.renderOrder = i + 1;
    });
    head.geometry.translate(0, -0.03, 0);
    head.position.set(0, 0.25, 0.002);
    arm.geometry.translate(0.23, 0, 0);
    arm.position.set(0.15, -0.06, 0.004);
    arm.rotation.z = -1.1;
    seller.add(trunk, arm, head);
    seller.position.set(-0.5, 1.31, -0.27);
    lantern.add(
      alike(solid(new CylinderGeometry(0.003, 0.003, 0.14, 6), BRASS, [0, 0.13, 0]), solid(new CylinderGeometry(0.02, 0.055, 0.03, 18), BRASS, [0, 0.055, 0]), solid(new CylinderGeometry(0.046, 0.05, 0.03, 18), BRASS, [0, -0.055, 0])),
      new Mesh(new CylinderGeometry(0.036, 0.036, 0.08, 18), new MeshBasicMaterial({ color: '#ffe2a4', toneMapped: false })), this.shine,
    );
    lantern.position.set(-0.13, 1.86, 0.2);
    this.face.position.set(-0.76, 1.46, 0.12);
    this.face.rotation.y = 0.12;
    this.face.scale.setScalar(0.62);
    root.add(...this.covered, seller, this.face, this.inside, this.blind, this.roll, lantern, ...food(), ...this.steam);
    this.samples.add(charmForSale('kendang'), priceTag('', false), stand(0.5), stand(0.95), solid(string, cord), under(0.1));
    root.traverse((o) => { o.castShadow = false; });
  }

  /** From here one looks at it. */
  eye(): { at: Vector3; look: Vector3; fov: number } {
    const g = this.goods.find((x) => x.looked);
    const x = g?.root.position.x ?? 0;
    const to = (at: Vector3): Vector3 => at.applyAxisAngle(new Vector3(0, 1, 0), PLACE.turn).add(PLACE.at);
    if (!g && this.lanterns.length > 0) return { at: to(new Vector3(0, 1.5, 2.3)), look: to(new Vector3(0, 1.4, 0)), fov: 50 };
    return g
      ? { at: to(new Vector3(0.17 + x * 0.22, 1.5, 1.5)), look: to(new Vector3(0.17 + (x - 0.02) * 0.3, g.good.ware.kind === 'charm' ? 1.24 : 1.2, 0)), fov: 47 }
      : { at: to(new Vector3(0.15, 1.5, 1.66)), look: to(new Vector3(0.15, 1.28, 0)), fov: 52 };
  }

  /** Something happened there. */
  onEvent(name: string): void {
    if (name === 'look') this.reach = 1;
    if (name === 'bought') [this.nod, this.reach] = [1, 1.6];
    if (name === 'refuse') this.no = 1;
    if (name === 'fresh') this.wave = 1;
  }

  /** How hard things came down there since this was asked last, m/s. */
  noises(): number[] { return this.struck.splice(0); }

  reset(): void {
    for (const g of [...this.goods, ...this.lanterns]) g.remove();
    this.goods = [];
    this.lanterns = [];
    this.lit = this.up = this.rises = this.reach = this.nod = this.no = this.wave = 0;
    this.open = this.root.visible = false;
    this.struck = [];
  }

  /** `light`: that shines on it while it is open. */
  update(shown: Shown | null, dt: number, calm: boolean, lang: Lang, light?: PointLight): void {
    if (shown) this.stock(shown, lang);
    else this.open = false;
    const { open } = this;
    for (const g of this.goods) g.looked &&= open;
    this.root.visible = open || this.lit >= 0.01;
    if (!this.root.visible) {
      this.lit = 0;
      this.calls([], dt, calm);
      return;
    }
    const t = this.t += dt;
    if (shown) this.calls(shown.friends ?? [], dt, calm);
    this.lit += ((open ? 1 : 0) - this.lit) * (1 - Math.exp(-dt * (open ? 5 : 3.5)));
    const flicker = calm ? 1 : 0.96 + 0.05 * Math.sin(t * 13) + 0.03 * Math.sin(t * 31);
    const k = this.lit * flicker;
    this.rolls(dt);
    if (light) {
      light.color.set('#ffc078');
      light.position.set(0.1, 1.9, 1).applyAxisAngle(new Vector3(0, 1, 0), PLACE.turn).add(PLACE.at);
      light.intensity = 5 * k;
    }
    this.shine.scale.setScalar(0.5 * k);
    this.cloth.color.set(this.cloth.map ? '#ffffff' : '#e89a45').multiplyScalar(0.12 + 0.78 * k);
    this.lantern.rotation.z = calm ? 0 : Math.sin(t * 1.4) * 0.05;
    this.sells(dt, calm ? 0 : t, calm);
    this.steam.forEach((s, i) => {
      const a = (t * 0.45 + i / 5) % 1;
      s.position.set(0.68 - a * 0.05 + Math.sin(t + i * 2) * 0.012, TOP + 0.2 + a * 0.34, 0.06);
      s.scale.setScalar(0.04 + a * 0.13);
      (s.material as SpriteMaterial).opacity = calm ? 0 : Math.sin(a * Math.PI) * 0.16 * this.lit;
    });
    for (const g of this.goods) {
      g.update(dt, t, calm);
      if (g.struck > 0) this.struck.push(g.struck);
      g.struck = 0;
      if (g.gone) g.remove();
    }
    this.goods = this.goods.filter((g) => !g.gone);
  }

  /** Who is at the stall, and who is ready. */
  private calls(friends: NonNullable<Shown['friends']>, dt: number, calm: boolean): void {
    if (friends.map((f) => f.name + f.dye).join() !== this.lanterns.map((l) => l.name + (l.root.userData.dye as string)).join()) {
      for (const l of this.lanterns) l.remove();
      this.lanterns = friends.map((f, i) => new Lantern(i, friends.length, f.name, f.dye));
      if (friends.length > 0) this.root.add(...this.lanterns.map((l) => l.root));
    }
    const close = this.goods.some((g) => g.looked);
    this.lanterns.forEach((l, i) => {
      l.root.visible = !close; // the picture is of that one thing then
      l.update(friends[i]!.ready, dt, this.t, calm);
    });
  }

  /** What is there now: new things come, others go, and one of them is looked at. */
  private stock({ goods, focus, masks = [], friends }: Shown, lang: Lang): void {
    for (const o of this.covered) o.visible = !!friends && goods.length === 0;
    const now = masks.join();
    if (this.face.userData.now !== now) {
      this.face.userData.now = now;
      this.face.clear();
      masks.forEach((id, i) => {
        const o = mask(id).rotateY(Math.PI);
        o.position.y = 0.5 * i;
        this.face.add(o);
      });
      this.face.traverse((o) => { o.castShadow = false; });
    }
    const fresh = !this.open;
    if (fresh) {
      for (const g of this.goods) g.remove();
      this.goods = [];
      this.up = this.rises = 0;
      this.open = true;
    }
    let wait = fresh ? 1 : 0.32;
    for (const g of this.goods) if (!goods.some((x) => x.id === g.good.id)) g.leave(false);
    const [hung, laid] = [goods.filter((g) => g.ware.kind === 'charm'), goods.filter((g) => g.ware.kind === 'item')];
    const place = (g: Good): number => (g.ware.kind === 'charm' ? (friends ? TWO : HANG)[Math.max(0, hung.indexOf(g))]! : friends ? FOUR[laid.indexOf(g)]! : SHELF[g.ware.kind]);
    for (const good of goods) {
      let g = this.goods.find((x) => x.good.id === good.id);
      if (!g) {
        g = new OnSale(good, place(good), wait, lang, this.rng);
        wait += APART;
        this.goods.push(g);
        this.inside.add(g.root);
      }
      g.label(good, lang);
      if (good.sold) g.leave(true);
      const looked = focus === `good:${good.id}` && !good.sold;
      if (looked && !g.looked) g.nudge(4);
      g.looked = looked;
    }
  }

  /** The blind goes up once the lantern is lit. */
  private rolls(dt: number): void {
    for (let left = dt; left > 1e-6; left -= 1 / 120) {
      const h = Math.min(1 / 120, left);
      this.rises += (((this.open && this.lit > 0.75 ? 1 : 0) - this.up) * 60 - this.rises * 11) * h;
      this.up = clamp(this.up + this.rises * h, 0, 1.03);
    }
    const down = Math.max(0.05, 1 - this.up * 0.95);
    this.blind.scale.y = down;
    this.roll.position.y = 1.97 - 1.06 * down;
    this.roll.scale.set(0.6 + this.up * 0.7, 1, 0.6 + this.up * 0.7);
  }

  private sells(dt: number, t: number, calm: boolean): void {
    this.reach = Math.max(0, this.reach - dt * 0.8);
    this.nod = Math.max(0, this.nod - dt / 0.9);
    this.no = Math.max(0, this.no - dt / 0.8);
    this.wave = Math.max(0, this.wave - dt / 0.9);
    const want = this.wave > 0 && !calm ? 0.15 + Math.sin(t * 15) * 0.4 : -1.12 + 1.15 * Math.min(1, this.reach) + Math.sin(t * 1.2) * 0.04;
    this.arm.rotation.z += (want - this.arm.rotation.z) * (1 - Math.exp(-dt * 9));
    this.head.rotation.z = Math.sin(t * 0.8) * 0.03 - Math.sin(this.nod * Math.PI * 2) * 0.16;
    this.head.scale.x = 1 - 0.22 * Math.abs(Math.sin(this.no * Math.PI * 3)); // from side to side
    this.seller.position.set(-0.5 + Math.sin(t * 0.7) * 0.012, 1.31 + Math.sin(t * 1.5) * 0.004, -0.27);
  }
}
