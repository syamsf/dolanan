import { Group, Vector3 } from 'three';
import { clamp, smooth } from '../../../core/render/ease.ts';
import type { ShellView } from '../match.ts';
import type { MaskId } from '../rules.ts';
import { mask } from './masks.ts';
import { PUPPET, shadow, type Draw } from './room.ts';

/** Somebody with a hat, in three pieces: the legs, arms and body, the head. */
const piece = (part: 0 | 1 | 2): Draw => (g) => {
  const [from, high] = ([[500, 268], [236, 258], [0, 230]] as const)[part];
  g.beginPath();
  g.rect(0, from, 512, high);
  g.clip();
  g.beginPath(); // the head and its hair
  g.arc(256, 140, 78, 0, 7);
  g.fill();
  g.beginPath();
  g.moveTo(180, 110);
  g.quadraticCurveTo(230, 20, 340, 70);
  g.lineTo(330, 130);
  g.fill();
  g.fillRect(236, 200, 40, 60);
  g.beginPath(); // the body
  g.moveTo(170, 270);
  g.quadraticCurveTo(256, 230, 342, 270);
  g.lineTo(330, 520);
  g.lineTo(182, 520);
  g.fill();
  g.lineWidth = 46; // the arms
  g.beginPath();
  g.moveTo(180, 290);
  g.lineTo(130, 400);
  g.lineTo(90, 490);
  g.moveTo(332, 290);
  g.lineTo(384, 400);
  g.lineTo(420, 490);
  g.stroke();
  g.lineWidth = 60; // the legs
  g.beginPath();
  g.moveTo(215, 500);
  g.lineTo(200, 740);
  g.moveTo(297, 500);
  g.lineTo(312, 740);
  g.stroke();
};
const DARK = 0.86;
const SIZE = { w: 0.94, h: 1.41 } as const;
const PLACE = new Vector3(-1.12, 1.35, -2.965);
/** A piece comes back to the player, in so long, s: to their place at the table. */
const COMES = { sec: 1.1, to: new Vector3(-0.35, 0.95, 0.35) } as const;
/** Pieces come and go in so long where nothing flies, s. */
const FADES = 0.5;
/** Who was behind a mask: stands there first, then the mask falls, then they run. */
const RUN = { x: -0.75, y: 1.3, h: 1.6, falls: 0.35, runs: 0.75, speed: 1.75, sec: 3.4, floor: 0.35 } as const;

interface Piece { o: ReturnType<typeof shadow>; on: boolean; /** Since it left the cloth, s. */ gone: number | null }

/** What the cloth tells besides its puppets: the player's shadow in pieces, and those who run free. */
export class Cloth {
  readonly root = new Group();
  private readonly pieces: Piece[] = ([0, 1, 2] as const).map((part) => ({ o: shadow(piece(part), SIZE.w, SIZE.h, DARK), on: false, gone: null }));
  private readonly runner = shadow(PUPPET, RUN.h * 0.67, RUN.h, DARK);
  private readonly fallen = new Group();
  private readonly full: number;
  private since = Infinity;

  constructor() {
    this.pieces.forEach(({ o }, i) => {
      o.name = `piece ${i + 1}`;
      o.material.opacity = 0;
    });
    this.full = this.runner.material.map ? DARK : 0.01; // without a canvas there is nothing to see
    this.runner.name = 'runner';
    this.runner.scale.x = -1; // the way they run
    this.fallen.name = 'fallen mask';
    this.root.add(...this.pieces.map((p) => p.o), this.runner, this.fallen);
    this.reset();
  }

  /** None of the player's shadow hangs here any more. */
  get empty(): boolean { return this.pieces.every((p) => !p.on); }

  reset(): void {
    this.since = Infinity;
    this.runner.visible = this.fallen.visible = false;
    for (const p of this.pieces) {
      p.on = false;
      p.gone = null;
      p.o.visible = false;
      p.o.material.opacity = 0;
      p.o.position.copy(PLACE);
    }
  }

  /** This piece goes back to whom it belongs. */
  comes(n: number): void {
    const p = this.pieces[n - 1];
    if (p?.on) p.gone = 0;
  }
  /** This mask is beaten. */
  frees(id: MaskId): void {
    this.since = 0;
    this.fallen.clear();
    const o = mask(id);
    o.rotation.y = Math.PI;
    this.fallen.add(o);
    this.fallen.scale.setScalar(1.15);
  }

  update({ night, shadow: back, tale }: ShellView, dt: number, calm: boolean): void {
    // The story shows them with its last line.
    const known = night !== null && !(tale?.moment === 'start' && tale.at < tale.keys.length - 1);
    const waits = tale !== null && (tale.moment === 'back' || tale.moment === 'freed');
    this.pieces.forEach((p, i) => {
      const { o } = p;
      if (p.gone !== null) p.gone += dt;
      const flown = p.gone !== null && p.gone >= COMES.sec;
      // One that is won stays there until it is told of.
      p.on = known && !flown && (i + 1 > back || (p.on && waits));
      if (!p.on && !waits) p.gone = null;
      const k = p.gone === null || calm ? 0 : smooth(clamp(p.gone / COMES.sec, 0, 1));
      o.position.lerpVectors(PLACE, COMES.to, k).setZ(PLACE.z + i * 0.001 + (COMES.to.z - PLACE.z) * k);
      o.position.y += Math.sin(k * Math.PI) * 0.2;
      o.rotation.z = Math.sin(k * Math.PI * 2) * 0.25;
      o.scale.setScalar(1 - 0.6 * k);
      const want = p.on ? (p.gone === null ? 1 : 1 - clamp((p.gone / COMES.sec - 0.4) / 0.6, 0, 1)) : 0;
      const m = o.material;
      m.opacity = p.gone === null || !p.on ? m.opacity + clamp(want * this.full - m.opacity, -dt / FADES, dt / FADES) : want * this.full;
      o.visible = m.opacity > 0.005;
    });
    this.runs(dt, calm);
  }

  private runs(dt: number, calm: boolean): void {
    const { runner, fallen } = this;
    this.since += dt;
    const t = this.since;
    runner.visible = t < RUN.sec;
    fallen.visible = t < RUN.sec - 0.5;
    if (!runner.visible) return;
    const on = Math.max(0, t - RUN.runs);
    const x = calm ? 0 : on * RUN.speed * Math.min(1, 0.5 + on);
    runner.position.set(RUN.x + x, RUN.y + (calm ? 0 : Math.abs(Math.sin(on * 11)) * 0.09), PLACE.z + 0.02);
    runner.rotation.z = calm ? 0 : -Math.min(0.2, on * 0.4) + Math.sin(on * 11) * 0.05;
    runner.material.opacity = this.full * (1 - clamp((t - RUN.sec + 0.9) / 0.8, 0, 1));
    const falls = Math.max(0, t - RUN.falls);
    fallen.position.set(RUN.x + 0.02, Math.max(RUN.floor, RUN.y + 0.42 - (calm ? 0 : 3.4 * falls * falls)), PLACE.z + 0.25);
    fallen.rotation.set(calm ? 0 : Math.min(0.7, falls * 1.1), 0, calm ? 0 : falls * 0.5);
    fallen.scale.setScalar(1.15 * (1 - clamp((t - RUN.sec + 1.1) / 0.6, 0, 1)));
  }
}
