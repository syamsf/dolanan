import { CanvasTexture, Color, Group, Sprite, SpriteMaterial } from 'three';
import { tongue } from '../lang.ts';
import type { Vec3 } from '../vec.ts';
import type { Word } from '../words.ts';

export type RingWay = 'up' | 'down' | 'left' | 'right' | 'any' | 'hold' | 'push';
/** The words that stand beside an arrow. */
export type CueWord = Extract<Word, `cue${string}`>;
/** The picture of an arrow with its word is so many times as wide as it is high. */
const WIDE = 5;
/** How high it is, whatever the distance: some 7 % of the screen where the camera sees 45 degrees. */
const HIGH = 0.058;
const FONT = '900 74px Figtree, system-ui, sans-serif';
/** So near to the moment, s, it is just right, or good: as in tennis and badminton (render/aids.ts). */
const NOW = 0.065;
const GOOD = 0.16;
const TONES = { far: '#ffffff', near: '#ffe14d', now: '#5dff7a' } as const;
const TURN: Partial<Record<RingWay, number>> = { up: 0, right: 90, down: 180, left: 270 };

/** A picture that always faces whoever looks, over everything else. In a test there is none. */
function picture(draw: (g: CanvasRenderingContext2D) => void, order: number, wide = 1): Sprite {
  let map: CanvasTexture | null = null;
  if (typeof document !== 'undefined') {
    const c = Object.assign(document.createElement('canvas'), { width: 128 * wide, height: 128 });
    draw(c.getContext('2d')!);
    map = new CanvasTexture(c);
  }
  const o = new Sprite(new SpriteMaterial({ ...(map ? { map } : {}), transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
  o.renderOrder = order;
  return o;
}
/** The arrow, and beside it what to do, in the middle of the picture. */
function arrow(g: CanvasRenderingContext2D, way: RingWay, word: string): void {
  g.font = FONT;
  const long = word ? Math.min(128 * WIDE - 150, g.measureText(word).width) : 0;
  const wide = word ? 122 + long + 24 : 116;
  const left = (128 * (word ? WIDE : 1) - wide) / 2;
  g.fillStyle = 'rgba(29,43,69,.82)';
  g.beginPath();
  g.roundRect(left, 6, wide, 116, 58);
  g.fill();
  g.fillStyle = '#ffffff';
  g.textBaseline = 'middle';
  if (word) g.fillText(word, left + 108, 68, long);
  g.translate(left + 58, 64);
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

/** Shows a hand its moment: a ring that closes on another one around the ball, and which way to move. */
export class RingCue {
  readonly group = new Group();
  /** The one that closes, the one that it closes on, and what fills that in the right moment, so that it is not said by colour alone. */
  private readonly ring = RingCue.circle(20);
  private readonly aim = RingCue.circle(20);
  private readonly full = picture((g) => { g.fillStyle = '#ffffff'; g.beginPath(); g.arc(64, 64, 46, 0, 7); g.fill(); }, 19);
  private static circle(order: number): Sprite {
    return picture((g) => {
      for (const [w, c] of [[17, 'rgba(29,43,69,.55)'], [11, '#ffffff']] as const) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(64, 64, 52, 0, 7); g.stroke(); }
    }, order);
  }
  private readonly ways = new Map<string, Sprite>();

  constructor() { this.full.material.opacity = 0.4; this.group.add(this.full, this.aim, this.ring); this.group.visible = false; }

  private way(w: RingWay, word: CueWord | undefined): Sprite {
    const says = word ? tongue().say(word) : '';
    const key = `${w} ${says}`;
    let o = this.ways.get(key);
    if (!o) {
      o = picture((g) => arrow(g, w, says), 21, says ? WIDE : 1);
      if (says) {
        o.material.sizeAttenuation = false;
        o.scale.set(HIGH * WIDE, HIGH, 1);
        o.center.set(0.5, 0); // it stands on the ring
      }
      this.ways.set(key, o);
      this.group.add(o);
    }
    return o;
  }

  /** `inSec`: how long until then, s; the ring is open wide `from` s before. `size`: of the closed ring, m. `word`: beside the arrow. */
  show(at: Vec3 | null, inSec = 0, way: RingWay = 'any', size = 0.42, from = 0.95, word?: CueWord): void {
    this.group.visible = at !== null;
    if (!at) return;
    this.group.position.set(at.x, at.y, at.z);
    this.ring.scale.setScalar(size * (1 + 1.7 * Math.min(1, Math.max(0, inSec / from))));
    this.aim.scale.setScalar(size);
    this.full.scale.setScalar(size);
    const off = Math.abs(inSec);
    const tone = TONES[off < NOW ? 'now' : off < GOOD ? 'near' : 'far'];
    this.full.visible = off < NOW;
    for (const o of [this.ring, this.aim, this.full]) (o.material.color as Color).set(tone);
    const shown = this.way(way, word);
    for (const o of this.ways.values()) o.visible = o === shown;
    (shown.material.color as Color).set(tone);
    if (!word) shown.scale.setScalar(size * 0.72);
    shown.position.y = size * (word ? 0.62 : 1.05);
  }
}
