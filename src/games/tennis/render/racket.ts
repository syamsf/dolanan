import type { Group } from 'three';
import { racketMesh } from '../../../core/render/racket.ts';

export const buildRacket = (): Group => racketMesh({
  color: '#f4c92f',
  trim: '#1d2540',
  shaftColor: '#f4c92f',
  gripColor: '#23262f',
  grip: { r: 0.027, length: 0.24 },
  shaft: { r: 0.022, length: 0.18 },
  head: { r: 0.19, rim: 0.0155, deep: 1.35 },
  throat: 0.13,
  strings: 13,
});
