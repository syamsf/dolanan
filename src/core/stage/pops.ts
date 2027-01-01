import { CanvasTexture, Group, Sprite, SpriteMaterial, type Vector3 } from 'three';
import { smooth } from '../render/ease.ts';

/** So wide may a word be on its picture, px. */
const ROOM = 226;
/** Stars, a word or a number that pops up in the scene. */
export class Pops {
  readonly group = new Group();
  private all: { o: Sprite; t: number }[] = [];

  /** `stay`: it stands still for so much longer, s. */
  add(text: string, at: Vector3, color: string, size = 0.5, stay = 0): void {
    if (typeof document === 'undefined') return;
    const c = Object.assign(document.createElement('canvas'), { width: 256, height: 128 });
    const g = c.getContext('2d')!;
    const font = (px: number): void => { g.font = `900 ${px}px Figtree, sans-serif`; };
    font(92);
    const wide = g.measureText(text).width;
    if (wide > ROOM) font(Math.floor((92 * ROOM) / wide));
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 20;
    g.lineJoin = 'round';
    g.strokeStyle = '#1d2b45';
    g.strokeText(text, 128, 66);
    g.fillStyle = color;
    g.fillText(text, 128, 66);
    const o = new Sprite(new SpriteMaterial({ map: new CanvasTexture(c), transparent: true, depthTest: false, toneMapped: false }));
    o.position.copy(at);
    o.scale.set(size * 2, size, 1);
    o.renderOrder = 9;
    this.group.add(o);
    this.all.push({ o, t: -stay });
  }
  update(dt: number): void {
    this.all = this.all.filter((p) => {
      p.t += dt;
      if (p.t > 0) p.o.position.y += dt * 0.55 * Math.max(0, 1 - p.t);
      p.o.material.opacity = 1 - smooth((p.t - 0.7) / 0.4);
      if (p.t < 1.1) return true;
      this.group.remove(p.o);
      p.o.material.map?.dispose();
      p.o.material.dispose();
      return false;
    });
  }
}
