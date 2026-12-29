import { AdditiveBlending, BackSide, BoxGeometry, CircleGeometry, Group, SphereGeometry, Mesh, MeshBasicMaterial, Sprite, SpriteMaterial, type CanvasTexture } from 'three';
import { reducedMotion } from '../../../core/motion.ts';
import { canvasTexture, drawIcon, EXACT } from '../../../core/render/kit.ts';
import { Sparks } from '../../../core/render/sparks.ts';
import type { ItemKind } from '../../../core/game.ts';
import type { Vec3 } from '../../../core/vec.ts';
import type { BPlayer } from '../players.ts';
import type { BadmintonSceneView } from '../match.ts';
import type { Shuttle } from '../shuttle.ts';
import { ShuttleMesh } from './shuttle.ts';

/** The box as it is drawn, m: smaller than what counts as through it. While it is shut it is this large a part of that, and this much is seen of it. */
const SIDE = 0.7;
const SHUT = { size: 0.75, alpha: 0.65 } as const;
/** How fast it comes, 1/s; how far it swings up and down, m, and how it turns, rad. */
const COMES = 9;
const SWAY = { up: 0.05, turn: 0.45 } as const;
/** The ring where one was taken: how large it grows, m, and for how long, s. */
const RING = { size: 2.6, sec: 0.45 } as const;
const FIRE = { size: 0.62, colors: ['#ffd23f', '#ff7a1a', '#e8321a'], perSec: 70 } as const;
const WIND = { colors: ['#9ff3ee', '#ffffff', '#3cc9c2'], perSec: 55 } as const;
/** So much of the floor, m. */
const GLUE = { size: 0.85, color: '#7cc52e' } as const;
/** While the great shot flies the hall is so much darker, and that comes and goes so fast, 1/s; its glow, m. */
const GREAT = { dark: 0.55, speed: 6, size: 1.5, colors: ['#fff3b0', '#ffd21f', '#ffb800'], perSec: 110 } as const;
const PUFF: Record<ItemKind, string> = { fire: '#ff7a1a', wind: '#9ff3ee', twin: '#b98cf0', glue: '#7cc52e' };
/** How many false shuttles there can be. */
const DECOYS = 2;


const face = (): CanvasTexture | null => canvasTexture(256, 256, (g) => {
  g.fillStyle = '#e0a800';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#ffd21f';
  g.fillRect(10, 10, 236, 236);
  drawIcon(g, 28, 28, 200);
});
const glow = (stops: readonly [number, string][]): CanvasTexture | null => canvasTexture(128, 128, (g) => {
  const r = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  for (const [at, color] of stops) r.addColorStop(at, color);
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
});

/** A flat picture that always faces whoever looks. */
const sprite = (map: CanvasTexture | null, more: object = {}): Sprite => new Sprite(new SpriteMaterial({ map, transparent: true, depthWrite: false, ...EXACT, ...more }));

/** The box over the net, and the shuttle on fire. */
export class ItemsLook {
  readonly group = new Group();
  private readonly box = new Group();
  private readonly skin = new MeshBasicMaterial({ map: face(), transparent: true, ...EXACT });
  private readonly halo = sprite(glow([[0, 'rgba(255,214,60,.75)'], [0.55, 'rgba(255,200,40,.25)'], [1, 'rgba(255,200,40,0)']]));
  private readonly ring = sprite(glow([[0, 'rgba(255,210,31,0)'], [0.78, 'rgba(255,210,31,0)'], [0.86, 'rgba(255,210,31,1)'], [0.93, 'rgba(255,210,31,1)'], [1, 'rgba(255,210,31,0)']]));
  private readonly flames = ((map) => Array.from({ length: 1 + DECOYS }, () => sprite(map, { blending: AdditiveBlending })))(
    glow([[0, '#fff3b0'], [0.3, '#ffab2e'], [0.65, 'rgba(240,70,20,.55)'], [1, 'rgba(220,40,10,0)']]));
  /** All round whoever looks, and drawn over the hall: the shuttle's glow and the rings are drawn over it. */
  private readonly dark = new Mesh(new SphereGeometry(60, 12, 8), new MeshBasicMaterial({ color: '#0a1024', transparent: true, opacity: 0, depthTest: false, depthWrite: false, side: BackSide, ...EXACT }));
  private readonly gold = sprite(glow([[0, '#ffffff'], [0.16, '#fff3b0'], [0.4, 'rgba(255,190,30,.6)'], [1, 'rgba(255,170,0,0)']]), { depthTest: false });
  private readonly decoys = Array.from({ length: DECOYS }, () => new ShuttleMesh('false-shuttle'));
  private readonly glue = [0, 1].map(() => new Mesh(new CircleGeometry(GLUE.size, 9), new MeshBasicMaterial({ color: GLUE.color, transparent: true, opacity: 0.75, depthWrite: false })));
  private readonly bits = new Sparks(0.13);
  private size = 0;
  private ringAge: number = RING.sec;
  private time = 0;
  private due = 0;

  constructor() {
    const cube = new Mesh(new BoxGeometry(SIDE, SIDE, SIDE), this.skin);
    cube.name = 'item-box';
    this.halo.scale.setScalar(1.9);
    this.box.add(this.halo, cube);
    this.box.name = 'item';
    this.flames[0]!.name = 'flame';
    this.dark.name = 'dark';
    this.gold.name = 'gold';
    this.dark.renderOrder = 5;
    this.gold.renderOrder = 6;
    this.bits.points.renderOrder = 6;
    this.decoys.forEach((d, i) => { d.group.name = `decoy-${i}`; });
    for (const g of this.glue) {
      g.name = 'glue';
      g.rotation.x = -Math.PI / 2;
      g.visible = false;
    }
    this.ring.name = 'taken';
    for (const o of [this.box, this.ring, this.group, this.dark, this.gold, ...this.flames]) o.visible = false;
    this.group.name = 'items';
    this.group.add(this.dark, this.gold, this.box, this.ring, ...this.flames, ...this.glue, ...this.decoys.map((d) => d.group), this.bits.points);
  }

  /** `shuttle`: the real one as it is drawn, while it flies. */
  update({ box = null, decoys = [], glued, great, players }: Pick<BadmintonSceneView, 'box' | 'decoys' | 'glued' | 'great'> & { players: readonly BPlayer[] }, shuttle: Shuttle | null, dt: number): void {
    this.time += dt;
    const still = reducedMotion();
    const want = box ? (box.shut ? SHUT.size : 1) : 0;
    this.size = box ? this.size + (want - this.size) * (1 - Math.exp(-COMES * dt)) : 0;
    this.box.visible = box !== null && this.size > 0.01;
    if (box) {
      this.box.position.set(box.x, box.y + (still ? 0 : Math.sin(this.time * 2.2) * SWAY.up), 0);
      this.box.children[1]!.rotation.y = still ? 0 : Math.sin(this.time * 1.4) * SWAY.turn;
      this.box.scale.setScalar(this.size);
      this.skin.opacity = box.shut ? SHUT.alpha : 1;
      this.halo.visible = !box.shut;
    }
    this.ringAge += dt;
    const k = this.ringAge / RING.sec;
    this.ring.visible = k < 1;
    if (k < 1) {
      this.ring.scale.setScalar(0.6 + (RING.size - 0.6) * (1 - (1 - k) ** 2));
      this.ring.material.opacity = 1 - k;
    }
    // Whatever is seen of the real one is seen of the false ones too.
    const all = shuttle ? [shuttle, ...decoys.slice(0, DECOYS)] : [];
    this.decoys.forEach((d, n) => {
      const at = all[n + 1] ?? null;
      d.group.visible = at !== null;
      d.update(at, false, dt);
    });
    const material = this.dark.material;
    material.opacity += ((great ? GREAT.dark : 0) - material.opacity) * (1 - Math.exp(-GREAT.speed * dt));
    this.dark.visible = material.opacity > 0.01;
    this.gold.visible = great === true && shuttle !== null;
    if (great && shuttle) {
      const { x, y, z } = shuttle.pos;
      this.gold.position.set(x, y, z);
      this.gold.scale.setScalar(GREAT.size * (still ? 1 : 1 + 0.12 * Math.sin(this.time * 12)));
      for (this.due += dt * GREAT.perSec; this.due >= 1; this.due--) this.bits.burst(shuttle.pos, 1, 0.5, GREAT.colors[Math.floor(this.time * 97) % 3]!, 0.6);
    }
    const [burns, swerves] = [!great && shuttle?.pace !== undefined, shuttle?.swerve !== undefined];
    this.flames.forEach((f, n) => {
      const at = burns ? all[n]?.pos : undefined;
      f.visible = at !== undefined;
      if (at) f.position.set(at.x, at.y, at.z);
      f.scale.setScalar(FIRE.size * (still ? 1 : 1 + 0.14 * Math.sin(this.time * 41 + n)));
    });
    if (burns || swerves) {
      const { colors, perSec } = burns ? FIRE : WIND;
      for (this.due += dt * perSec; this.due >= 1; this.due--) for (const { pos } of all) this.bits.burst(pos, 1, 0.7, colors[Math.floor(this.time * 97) % 3]!, burns ? 1.1 : 0);
    }
    const stuck = players.filter((p) => p.team === glued);
    this.glue.forEach((g, n) => {
      const p = stuck[n];
      g.visible = p !== undefined;
      if (p) g.position.set(p.pos.x, 0.016, p.pos.z);
    });
    this.bits.update(dt);
  }

  /** A hit with items: a puff of its colour. */
  used(at: Vec3, items: readonly ItemKind[], great = false): void {
    if (great) this.bits.burst(at, 40, 6, GREAT.colors[1], 1);
    for (const i of new Set(items)) this.bits.burst(at, 14, 3.5, PUFF[i], 0.5);
  }

  taken(at: Vec3): void {
    this.ring.position.set(at.x, at.y, at.z);
    this.ringAge = 0;
    this.bits.burst(at, 26, 4, '#ffd21f', 1);
  }

  cut(): void {
    this.dark.material.opacity = 0;
    this.size = 0;
    this.ringAge = RING.sec;
    this.bits.clear();
  }
}
