import { DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3, type CanvasTexture } from 'three';
import { canvasTexture, EXACT } from '../../../core/render/kit.ts';

type Dot = readonly [number, number];
/** Letters as the hand writes them, in a box one wide and one high: LIVE, BLANK, TAJAM, HAMPA. */
const LETTERS: Record<string, readonly (readonly Dot[])[]> = {
  L: [[[0.1, 0], [0.1, 1], [0.9, 1]]],
  I: [[[0.5, 0], [0.5, 1]]],
  V: [[[0, 0], [0.5, 1], [1, 0]]],
  E: [[[0.9, 0], [0.1, 0], [0.1, 1], [0.9, 1]], [[0.1, 0.48], [0.75, 0.48]]],
  B: [[[0.1, 0], [0.1, 1]], [[0.1, 0], [0.65, 0.02], [0.82, 0.22], [0.62, 0.46], [0.1, 0.48], [0.7, 0.52], [0.92, 0.74], [0.7, 0.98], [0.1, 1]]],
  A: [[[0, 1], [0.5, 0], [1, 1]], [[0.2, 0.64], [0.8, 0.64]]],
  N: [[[0.08, 1], [0.08, 0], [0.92, 1], [0.92, 0]]],
  K: [[[0.1, 0], [0.1, 1]], [[0.9, 0], [0.12, 0.54], [0.92, 1]]],
  T: [[[0, 0], [1, 0]], [[0.5, 0], [0.5, 1]]],
  J: [[[0.75, 0], [0.75, 0.74], [0.55, 1], [0.25, 0.98], [0.08, 0.76]]],
  M: [[[0, 1], [0.08, 0], [0.5, 0.62], [0.92, 0], [1, 1]]],
  H: [[[0.1, 0], [0.1, 1]], [[0.9, 0], [0.9, 1]], [[0.1, 0.5], [0.9, 0.5]]],
  P: [[[0.1, 1], [0.1, 0], [0.7, 0.02], [0.92, 0.26], [0.7, 0.52], [0.1, 0.54]]],
};
/** The picture is so large, px, and one metre of it so many; a letter is so wide, with so much between two. */
const PX = { w: 512, h: 160, m: 4000, letter: 84, gap: 22, top: 26, high: 108 } as const;
/** Where it is on the gun: so far to each side, and the middle of the word. */
const ON = { x: 0.0232, y: 0.003, z: 0.02 } as const;
/** Lifted off the metal the hand is so much faster. */
const LIFTED = 0.6;

/** `from`, `to`: how far the hand has come when it begins and ends this line. */
interface Line { dots: readonly Dot[]; from: number; to: number }
const far = (a: Dot, b: Dot): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
const between = (a: Dot, b: Dot, k: number): Dot => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
/** The part of a line that is `left` long. */
function part(dots: readonly Dot[], left: number): Dot[] {
  const done = [dots[0]!];
  for (let i = 1; i < dots.length && left > 0; i++) {
    const d = far(dots[i - 1]!, dots[i]!);
    done.push(between(dots[i - 1]!, dots[i]!, Math.min(1, left / d)));
    left -= d;
  }
  return done;
}

/** A word in chalk on both sides of the gun, in its own space. */
export class Scrawl {
  readonly root = new Group();
  /** How much of the word is there, 0..1. */
  done = 0;
  private text: string | null = null;
  private lines: Line[] = [];
  private long = 1;
  private shown = -1;
  private pen: CanvasRenderingContext2D | null = null;
  private readonly picture: CanvasTexture | null;

  constructor() {
    this.picture = canvasTexture(PX.w, PX.h, (g) => { this.pen = g; });
    const chalk = new MeshBasicMaterial({ map: this.picture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, side: DoubleSide, ...EXACT });
    for (const s of [-1, 1]) {
      const o = new Mesh(new PlaneGeometry(PX.w / PX.m, PX.h / PX.m), chalk);
      o.position.set(s * ON.x, ON.y, ON.z);
      o.rotation.y = (s * Math.PI) / 2;
      this.root.add(o);
    }
    this.root.visible = false;
  }

  get word(): string | null { return this.text; }

  /** Another word, not yet begun; null wipes it off. */
  set word(text: string | null) {
    if (text === this.text) return;
    this.text = text;
    this.done = 0;
    this.shown = -1;
    this.lines = [];
    this.root.visible = text !== null;
    if (text === null) return;
    const left = (PX.w - text.length * (PX.letter + PX.gap) + PX.gap) / 2;
    let at = 0;
    let last: Dot | null = null;
    [...text].forEach((letter, n) => {
      for (const line of LETTERS[letter]!) {
        const dots = line.map(([x, y]): Dot => [left + n * (PX.letter + PX.gap) + x * PX.letter, PX.top + y * PX.high]);
        if (last) at += far(last, dots[0]!) * LIFTED;
        const from = at;
        for (let i = 1; i < dots.length; i++) at += far(dots[i - 1]!, dots[i]!);
        this.lines.push({ dots, from, to: at });
        last = dots.at(-1)!;
      }
    });
    this.long = at;
  }

  /** Where the chalk is once `k` of the word is there, on the right side of the gun, and whether it touches it. */
  tip(k: number): { at: Vector3; down: boolean } {
    const s = k * this.long;
    const put = ([x, y]: Dot, down: boolean): { at: Vector3; down: boolean } => ({ at: new Vector3(ON.x, ON.y + (PX.h / 2 - y) / PX.m, ON.z - (x - PX.w / 2) / PX.m), down });
    let last: Line | null = null;
    for (const l of this.lines) {
      if (last && s < l.from) return put(between(last.dots.at(-1)!, l.dots[0]!, (s - last.to) / (l.from - last.to)), false);
      if (s <= l.to) return put(part(l.dots, s - l.from).at(-1)!, true);
      last = l;
    }
    return last ? put(last.dots.at(-1)!, true) : put([PX.w / 2, PX.h / 2], false);
  }

  update(): void {
    const { pen: c, picture } = this;
    if (!c || !picture || this.text === null || Math.abs(this.shown - this.done) < 0.002) return;
    this.shown = this.done;
    const s = this.done * this.long;
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    c.clearRect(0, 0, PX.w, PX.h);
    c.strokeStyle = '#ffffff';
    c.lineWidth = 17;
    c.lineCap = c.lineJoin = 'round';
    for (const { dots, from } of this.lines) {
      if (s <= from) break;
      c.beginPath();
      part(dots, s - from).forEach(([x, y], i) => { if (i) c.lineTo(x, y); else c.moveTo(x, y); });
      c.stroke();
    }
    // Chalk does not cover: little grains of it are missing.
    c.globalCompositeOperation = 'destination-out';
    c.globalAlpha = 0.5;
    for (let i = 0; i < 1100; i++) c.fillRect((i * 197) % PX.w, (i * 331) % PX.h, 3, 2);
    picture.needsUpdate = true;
  }
}
