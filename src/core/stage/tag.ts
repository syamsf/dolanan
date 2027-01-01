import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace, type Vector3 } from 'three';
import { tongue } from '../lang.ts';
import type { Word } from '../words.ts';

/** A word over somebody's head, that says who they are; the same size however far away they are. */
export class Tag {
  readonly sprite: Sprite;
  constructor(word: Word, color: string, high = 0.042) {
    let map: CanvasTexture | null = null;
    if (typeof document !== 'undefined') {
      const c = Object.assign(document.createElement('canvas'), { width: 384, height: 112 });
      const g = c.getContext('2d')!;
      const text = tongue().say(word);
      g.font = '900 60px Figtree, system-ui, sans-serif';
      const wide = Math.min(372, g.measureText(text).width + 52);
      g.fillStyle = color;
      g.beginPath();
      g.roundRect((384 - wide) / 2, 4, wide, 80, 40);
      g.fill();
      g.beginPath();
      g.moveTo(174, 82);
      g.lineTo(210, 82);
      g.lineTo(192, 108);
      g.fill();
      g.fillStyle = '#ffffff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text, 192, 46, 340);
      map = new CanvasTexture(c);
      map.colorSpace = SRGBColorSpace;
    }
    this.sprite = new Sprite(new SpriteMaterial({ ...(map ? { map } : {}), transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false, sizeAttenuation: false }));
    this.sprite.scale.set((384 / 112) * high, high, 1);
    this.sprite.center.set(0.5, 0);
    this.sprite.renderOrder = 18;
    this.sprite.visible = false;
  }
  put(at: Vector3 | null): void {
    this.sprite.visible = at !== null;
    if (at) this.sprite.position.copy(at);
  }
}
