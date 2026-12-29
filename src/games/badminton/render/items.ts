import { AdditiveBlending, BoxGeometry, Group, Mesh, MeshBasicMaterial, Sprite, SpriteMaterial, type CanvasTexture } from 'three';
import { reducedMotion } from '../../../core/motion.ts';
import { canvasTexture, drawIcon, EXACT } from '../../../core/render/kit.ts';
import { Sparks } from '../../../core/render/sparks.ts';
import type { Vec3 } from '../../../core/vec.ts';
import type { Box } from '../items.ts';

/** The box as it is drawn, m: smaller than what counts as through it. While it is shut it is this large a part of that, and this much is seen of it. */
const SIDE = 0.7;
const SHUT = { size: 0.75, alpha: 0.65 } as const;
/** How fast it comes, 1/s; how far it swings up and down, m, and how it turns, rad. */
const COMES = 9;
const SWAY = { up: 0.05, turn: 0.45 } as const;
/** The ring where one was taken: how large it grows, m, and for how long, s. */
const RING = { size: 2.6, sec: 0.45 } as const;
const FIRE = { size: 0.62, colors: ['#ffd23f', '#ff7a1a', '#e8321a'], perSec: 70 } as const;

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
  private readonly flame = sprite(glow([[0, '#fff3b0'], [0.3, '#ffab2e'], [0.65, 'rgba(240,70,20,.55)'], [1, 'rgba(220,40,10,0)']]), { blending: AdditiveBlending });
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
    this.flame.name = 'flame';
    this.ring.name = 'taken';
    this.box.visible = this.ring.visible = this.flame.visible = this.group.visible = false;
    this.group.name = 'items';
    this.group.add(this.box, this.ring, this.flame, this.bits.points);
  }

  /** `burning`: where the shuttle on fire is, while there is one. */
  update(box: Box | null, burning: Vec3 | null, dt: number): void {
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
    this.flame.visible = burning !== null;
    if (burning) {
      this.flame.position.set(burning.x, burning.y, burning.z);
      this.flame.scale.setScalar(FIRE.size * (still ? 1 : 1 + 0.14 * Math.sin(this.time * 41)));
      for (this.due += dt * FIRE.perSec; this.due >= 1; this.due--) this.bits.burst(burning, 1, 0.7, FIRE.colors[Math.floor(this.time * 97) % 3]!, 1.1);
    }
    this.bits.update(dt);
  }

  taken(at: Vec3): void {
    this.ring.position.set(at.x, at.y, at.z);
    this.ringAge = 0;
    this.bits.burst(at, 26, 4, '#ffd21f', 1);
  }

  cut(): void {
    this.size = 0;
    this.ringAge = RING.sec;
    this.bits.clear();
  }
}
