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
}

const W = 1024;
const H = 2048;

/** The coloured surface a court is painted on: rounded corners, and one broad light band across its surround. */
export function buildMat(o: MatOptions): Mesh {
  const width = 2 * (o.halfWidth + o.marginX);
  const length = 2 * (o.halfLength + o.marginZ);
  const paint = canvasTexture(W, H, (c) => {
    c.fillStyle = o.edge;
    c.fillRect(0, 0, W, H);
    c.fillStyle = 'rgba(255,255,255,0.1)';
    c.beginPath();
    for (const [x, y] of [[0, 0.62], [1, 0.3], [1, 0.46], [0, 0.78]] as const) c.lineTo(x * W, y * H);
    c.fill();
    c.fillStyle = o.court;
    c.fillRect((o.marginX / width) * W, (o.marginZ / length) * H, ((2 * o.halfWidth) / width) * W, ((2 * o.halfLength) / length) * H);
    speckle(c, W, H, 12000, 0.04, createRng(3));
  });
  return roundedFloor(width, length, 1, surface(paint, o.court, o.roughness), 0.004);
}
