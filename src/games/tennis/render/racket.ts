import type { Group } from 'three';
import { racketMesh } from '../../../core/render/racket.ts';

export const buildRacket = (): Group => racketMesh({
  color: '#f4d03f',
  shaftColor: '#f4d03f',
  grip: { r: 0.036, length: 0.24 },
  shaft: { r: 0.025, length: 0.18 },
  head: { r: 0.19, rim: 0.024 },
});
