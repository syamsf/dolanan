import type { Group } from 'three';
import { racketMesh } from '../../../core/render/racket.ts';

/** Lighter and longer than a tennis racket. */
export const buildRacket = (): Group => racketMesh({
  color: '#ff4f6d',
  shaftColor: '#e8ecf5',
  grip: { r: 0.026, length: 0.2 },
  shaft: { r: 0.012, length: 0.34 },
  head: { r: 0.15, rim: 0.015 },
});
