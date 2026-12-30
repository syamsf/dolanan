import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Sprite, SpriteMaterial, type CanvasTexture } from 'three';
import { reducedMotion } from '../motion.ts';
import { canvasTexture, drawIcon, EXACT } from './kit.ts';

/** What things look like in every match with items: glows, and the box that holds one. */

export const FIRE_COLORS = ['#ffd23f', '#ff7a1a', '#e8321a'] as const;
export const GOLD_COLORS = ['#fff3b0', '#ffd21f', '#ffb800'] as const;
export const GLUE_COLOR = '#7cc52e';

export const glow = (stops: readonly (readonly [number, string])[]): CanvasTexture | null => canvasTexture(128, 128, (g) => {
  const r = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  for (const [at, color] of stops) r.addColorStop(at, color);
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
});
export const HALO = [[0, 'rgba(255,214,60,.75)'], [0.55, 'rgba(255,200,40,.25)'], [1, 'rgba(255,200,40,0)']] as const;
export const RING = [[0, 'rgba(255,210,31,0)'], [0.78, 'rgba(255,210,31,0)'], [0.86, 'rgba(255,210,31,1)'], [0.93, 'rgba(255,210,31,1)'], [1, 'rgba(255,210,31,0)']] as const;
export const FLAME = [[0, '#fff3b0'], [0.3, '#ffab2e'], [0.65, 'rgba(240,70,20,.55)'], [1, 'rgba(220,40,10,0)']] as const;
export const GOLD = [[0, '#ffffff'], [0.16, '#fff3b0'], [0.4, 'rgba(255,190,30,.6)'], [1, 'rgba(255,170,0,0)']] as const;

/** A flat picture that always faces whoever looks. */
export const sprite = (map: CanvasTexture | null, more: object = {}): Sprite => new Sprite(new SpriteMaterial({ map, transparent: true, depthWrite: false, ...EXACT, ...more }));

export const boxFace = (): CanvasTexture | null => canvasTexture(256, 256, (g) => {
  g.fillStyle = '#e0a800';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#ffd21f';
  g.fillRect(10, 10, 236, 236);
  drawIcon(g, 28, 28, 200);
});

/** How fast it comes, 1/s; how it swings, m and rad; and the ring where it was taken: how many times as large as the box it grows, and for how long, s. */
const COMES = 9;
const SWAY = { up: 0.07, turn: 0.45 } as const;
const TAKEN = { size: 3.8, sec: 0.45 } as const;

/** A box that hangs or stands somewhere, `side` m wide. */
export class ItemBox {
  readonly group = new Group();
  private readonly box = new Group();
  private readonly ring = sprite(glow(RING));
  private readonly cube: Mesh;
  private size = 0;
  private time = 0;
  private age: number = TAKEN.sec;

  constructor(private readonly side: number) {
    this.cube = new Mesh(new BoxGeometry(side, side, side), new MeshBasicMaterial({ map: boxFace(), ...EXACT }));
    this.cube.name = 'item-box';
    this.cube.rotation.x = 0.12;
    const halo = sprite(glow(HALO));
    halo.scale.setScalar(side * 2.7);
    this.box.add(halo, this.cube);
    this.box.visible = this.ring.visible = false;
    this.group.add(this.box, this.ring);
  }

  /** `at`: its middle; null when there is none. */
  update(at: { x: number; y: number; z: number } | null, dt: number): void {
    this.time += dt;
    const still = reducedMotion();
    this.size = at ? this.size + (1 - this.size) * (1 - Math.exp(-COMES * dt)) : 0;
    this.box.visible = at !== null;
    if (at) {
      this.box.position.set(at.x, at.y + (still ? 0 : Math.sin(this.time * 2.2) * SWAY.up * this.side), at.z);
      this.cube.rotation.y = still ? 0.3 : Math.sin(this.time * 1.4) * SWAY.turn;
      this.box.scale.setScalar(Math.max(0.01, this.size));
    }
    this.age += dt;
    const k = this.age / TAKEN.sec;
    this.ring.visible = k < 1;
    if (k >= 1) return;
    this.ring.scale.setScalar(this.side * (1 + (TAKEN.size - 1) * (1 - (1 - k) ** 2)));
    this.ring.material.opacity = 1 - k;
  }

  taken(at: { x: number; y: number; z: number }): void {
    this.ring.position.set(at.x, at.y, at.z);
    this.age = 0;
  }

  cut(): void {
    this.size = 0;
    this.age = TAKEN.sec;
  }
}
