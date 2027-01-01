import { CanvasTexture, CircleGeometry, Color, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, SphereGeometry, Sprite, SpriteMaterial } from 'three';
import { canvasTexture } from '../../../core/render/kit.ts';

/** The head is gold, the others as they come. */
export const HEAD = '#ffd21f';
export const GLASS = ['#2f86ff', '#2fbf63', '#ff5f93', '#8a4fd8', '#ff8a2b', '#19b8c4'] as const;

/** A glass marble: a pale ball with a twisted ribbon of colour in it; one's own is all in one's colour, with white ribbons. */
export function glass(color: string, r: number, own: boolean): Mesh {
  const map = canvasTexture(256, 128, (g) => {
    g.fillStyle = own ? color : `#${new Color(color).lerp(new Color('#ffffff'), 0.5).getHexString()}`;
    g.fillRect(0, 0, 256, 128);
    const band = (c: string, from: number, wide: number): void => {
      g.fillStyle = c;
      for (const o of [-256, 0, 256]) {
        g.beginPath();
        for (let y = 0; y <= 128; y += 4) g.lineTo(o + from + Math.sin(y / 26) * 30 + y * 0.4, y);
        for (let y = 128; y >= 0; y -= 4) g.lineTo(o + from + wide + Math.sin(y / 26 + 0.5) * 30 + y * 0.4, y);
        g.fill();
      }
    };
    if (own) { band('#ffffff', 40, 34); band('#ffffff', 168, 34); } else { band(color, 0, 78); band(color, 128, 78); band('#ffffff', 26, 12); band('#ffffff', 154, 12); }
  });
  const o = new Mesh(new SphereGeometry(r, 28, 20), new MeshPhysicalMaterial({ ...(map ? { map } : { color }), roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04, emissive: color, emissiveIntensity: own ? 0.28 : 0.16 }));
  o.castShadow = true;
  return o;
}
/** A soft round shade under one. */
export const shade = (r: number): Mesh<CircleGeometry, MeshBasicMaterial> => new Mesh(new CircleGeometry(r * 1.25, 20).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#4a2c10', transparent: true, opacity: 0.34, depthWrite: false }));

/** A number in a round badge over a marble: what its owner has won, and would lose. */
export class Badge {
  readonly sprite: Sprite;
  private was = -1;
  private readonly g: CanvasRenderingContext2D | null = null;
  private readonly map: CanvasTexture | null = null;

  constructor(private readonly color: string) {
    if (typeof document !== 'undefined') {
      const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 });
      this.g = c.getContext('2d');
      this.map = new CanvasTexture(c);
    }
    this.sprite = new Sprite(new SpriteMaterial({ ...(this.map ? { map: this.map } : {}), transparent: true, depthTest: false, toneMapped: false }));
    this.sprite.scale.set(0.34, 0.34, 1);
    this.sprite.renderOrder = 8;
  }
  put(n: number): void {
    const { g } = this;
    if (n === this.was || !g) return;
    this.was = n;
    g.clearRect(0, 0, 128, 128);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(44, 94);
    g.lineTo(64, 126);
    g.lineTo(84, 94);
    g.fill();
    for (const [r, c] of [[50, '#ffffff'], [42, this.color]] as const) { g.fillStyle = c; g.beginPath(); g.arc(64, 54, r, 0, 7); g.fill(); }
    g.font = '900 60px Figtree, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 9;
    g.lineJoin = 'round';
    g.strokeStyle = '#1d2b45';
    g.strokeText(String(n), 64, 57);
    g.fillStyle = '#ffffff';
    g.fillText(String(n), 64, 57);
    this.map!.needsUpdate = true;
  }
}
