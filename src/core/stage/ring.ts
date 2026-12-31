import { CanvasTexture, Color, Group, Sprite, SpriteMaterial } from 'three';
import type { Vec3 } from '../vec.ts';

export type RingWay = 'up' | 'down' | 'left' | 'right' | 'any' | 'hold' | 'push';
/** So near to the moment, s, it is now. */
const NOW = 0.1;
const TURN: Partial<Record<RingWay, number>> = { up: 0, right: 90, down: 180, left: 270 };

/** A picture that always faces whoever looks, over everything else. In a test there is none. */
function picture(draw: (g: CanvasRenderingContext2D) => void, order: number): Sprite {
  let map: CanvasTexture | null = null;
  if (typeof document !== 'undefined') {
    const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 });
    draw(c.getContext('2d')!);
    map = new CanvasTexture(c);
  }
  const o = new Sprite(new SpriteMaterial({ ...(map ? { map } : {}), transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
  o.renderOrder = order;
  return o;
}
function arrow(g: CanvasRenderingContext2D, way: RingWay): void {
  g.fillStyle = 'rgba(29,43,69,.82)';
  g.beginPath();
  g.arc(64, 64, 58, 0, 7);
  g.fill();
  g.fillStyle = '#ffffff';
  g.translate(64, 64);
  g.beginPath();
  if (way === 'hold') g.arc(0, 0, 18, 0, 7);
  else if (way === 'push') g.arc(0, 0, 26, 0, 7);
  else if (way === 'any') for (const s of [-1, 1]) { g.moveTo(0, s * 34); g.lineTo(19, s * 12); g.lineTo(-19, s * 12); g.closePath(); }
  else {
    g.rotate((TURN[way]! * Math.PI) / 180);
    for (const [x, y] of [[0, -36], [30, -2], [12, -2], [12, 34], [-12, 34], [-12, -2], [-30, -2]] as const) g.lineTo(x, y);
  }
  g.fill();
}

/** Shows a hand its moment: a ring that closes on the ball, and which way to move. */
export class RingCue {
  readonly group = new Group();
  private readonly ring = picture((g) => {
    for (const [w, c] of [[17, 'rgba(29,43,69,.55)'], [11, '#ffffff']] as const) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(64, 64, 52, 0, 7); g.stroke(); }
  }, 20);
  private readonly ways = new Map<RingWay, Sprite>();

  constructor() { this.group.add(this.ring); this.group.visible = false; }

  private way(w: RingWay): Sprite {
    let o = this.ways.get(w);
    if (!o) {
      o = picture((g) => arrow(g, w), 21);
      this.ways.set(w, o);
      this.group.add(o);
    }
    return o;
  }

  /** `inSec`: how long until then, s; the ring is open wide `from` s before. `size`: of the closed ring, m. */
  show(at: Vec3 | null, inSec = 0, way: RingWay = 'any', size = 0.42, from = 0.95): void {
    this.group.visible = at !== null;
    if (!at) return;
    this.group.position.set(at.x, at.y, at.z);
    this.ring.scale.setScalar(size * (1 + 1.7 * Math.min(1, Math.max(0, inSec / from))));
    const now = Math.abs(inSec) < NOW;
    (this.ring.material.color as Color).set(now ? '#ffd21f' : '#ffffff');
    const shown = this.way(way);
    for (const o of this.ways.values()) o.visible = o === shown;
    (shown.material.color as Color).set(now ? '#ffe27a' : '#ffffff');
    shown.scale.setScalar(size * 0.72);
    shown.position.y = size * 1.05;
  }
}
