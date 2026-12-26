import type { Mesh } from 'three';
import { createRng } from '../rng.ts';
import { canvasTexture, roundedFloor, speckle, surface } from './kit.ts';

export interface MatOptions {
  /** The outer lines: half the court's width and length, m. */
  halfWidth: number;
  halfLength: number;
  /** How far the mat goes on beyond them, m. */
  marginX: number;
  marginZ: number;
  /** Colours inside the lines and around them. */
  court: string;
  edge: string;
  roughness: number;
  /** Where people stand most, behind both ends, the paint is worn: how much, 0..1. */
  wear?: number;
}

const W = 1024;
const H = 2048;

/** The coloured surface a court is painted on: rounded corners, and a fine grain. */
export function buildMat(o: MatOptions): Mesh {
  const width = 2 * (o.halfWidth + o.marginX);
  const length = 2 * (o.halfLength + o.marginZ);
  const paint = canvasTexture(W, H, (c) => {
    c.fillStyle = o.edge;
    c.fillRect(0, 0, W, H);
    c.fillStyle = o.court;
    c.fillRect((o.marginX / width) * W, (o.marginZ / length) * H, ((2 * o.halfWidth) / width) * W, ((2 * o.halfLength) / length) * H);
    if (o.wear) worn(c, o, width, length);
    speckle(c, W, H, 26000, 0.07, createRng(3));
  });
  return roundedFloor(width, length, 1, surface(paint, o.court, o.roughness), 0.004);
}

/** Soft, paler scuffs about the middle of both ends, thicker on the line and thinner further off. */
function worn(c: CanvasRenderingContext2D, o: MatOptions, width: number, length: number): void {
  const rng = createRng(17);
  const spread = (): number => (rng() + rng() + rng()) * (2 / 3) - 1;
  for (const end of [-1, 1]) for (let i = 0; i < 420; i++) {
    const x = spread() * o.halfWidth * 0.8;
    const z = end * (o.halfLength + 0.35 + spread() * 1.5);
    c.save();
    c.translate((x / width + 0.5) * W, (z / length + 0.5) * H);
    c.rotate(spread() * 1.2);
    c.fillStyle = `rgba(240,236,215,${(0.05 * o.wear! * (0.4 + rng())).toFixed(3)})`;
    c.beginPath();
    c.ellipse(0, 0, 10 + rng() * 34, 3 + rng() * 9, 0, 0, 2 * Math.PI);
    c.fill();
    c.restore();
  }
}
