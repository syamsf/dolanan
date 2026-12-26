import type { CanvasTexture } from 'three';
import { createRng } from '../rng.ts';
import { canvasTexture } from './kit.ts';

/** Boards side by side, each a little different. */
export function boards(base: string, dark: string, n: number, long: number): CanvasTexture | null {
  const rng = createRng(7);
  return canvasTexture(512, 1024, (g) => {
    const w = 512 / n;
    const shade = (alpha: number, x: number, y: number, wide: number, high: number): void => {
      g.globalAlpha = alpha;
      g.fillStyle = dark;
      g.fillRect(x, y, wide, high);
      g.globalAlpha = 1;
    };
    for (let i = 0; i < n; i++) {
      for (let y = -rng() * 500, h = 0; y < 1024; y += h) {
        h = long * (0.6 + rng() * 0.8);
        g.fillStyle = base;
        g.fillRect(i * w, y, w, h);
        shade(rng() * 0.28, i * w, y, w, h);
        for (let k = 0; k < 5; k++) shade(0.09, i * w + rng() * w, y, 1, h);
        shade(0.3, i * w, y, 0.8, h);
        shade(0.3, i * w, y, w, 1);
      }
    }
  });
}
