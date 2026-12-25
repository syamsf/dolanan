import type { SkyLight } from '../../../core/render/skyLight.ts';

/** Warm light from lamps along the ceiling, daylight from the windows at the sides. */
export const HALL_LIGHT: SkyLight = {
  up: '#ffe9cb', horizon: '#ffdcae', down: '#a9794a', strong: 0.2,
  glows: [{ way: [0, 1, -0.35], color: '#fff0d4', wide: 0.5, power: 2.4 }, { way: [1, 0.35, -0.1], color: '#cfe8ff', wide: 0.45, power: 1.5 }, { way: [-1, 0.35, -0.1], color: '#cfe8ff', wide: 0.45, power: 1.5 }],
};
