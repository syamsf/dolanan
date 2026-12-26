import type { Group } from 'three';
import { racketMesh } from '../../../core/render/racket.ts';

/** Lighter and longer than a tennis racket. */
export const buildRacket = (): Group => racketMesh({
  color: '#ff4f6d',
  trim: '#ffffff',
  shaftColor: '#e8ecf5',
  gripColor: '#fafafa',
  grip: { r: 0.021, length: 0.2 },
  shaft: { r: 0.0085, length: 0.34 },
  head: { r: 0.15, rim: 0.0095, deep: 1.3 },
  strings: 14,
});
