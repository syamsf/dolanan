import type { MeshStandardMaterial } from 'three';
import { canvasTexture, speckle, surface } from '../../render/kit.ts';
import { createRng } from '../../rng.ts';

/** Court lines on a floor: `more` paints below them. */
export function painted(wide: number, long: number, back: string, more: (g: CanvasRenderingContext2D, X: (x: number) => number, Z: (z: number) => number) => void, lines: readonly (readonly [number, number, number, number])[], line: number): MeshStandardMaterial {
  const w = 1024, h = Math.round((1024 * long) / wide), map = canvasTexture(w, h, (g) => { const X = (x: number): number => w / 2 + (x / wide) * w, Z = (z: number): number => h / 2 + (z / long) * h; g.fillStyle = back; g.fillRect(0, 0, w, h); more(g, X, Z); speckle(g, w, h, 9000, 0.05, createRng(2)); g.strokeStyle = '#ffffff'; g.lineWidth = (line / wide) * w; g.lineCap = 'square'; for (const [a, b, c, d] of lines) { g.beginPath(); g.moveTo(X(a), Z(b)); g.lineTo(X(c), Z(d)); g.stroke(); } }); return surface(map, back, 0.75);
}
