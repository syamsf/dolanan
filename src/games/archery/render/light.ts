import type { SkyColors } from '../../../core/render/complex.ts';
import { COMPLEX_SKY, DAY_SKY } from '../../../core/render/complex.ts';
import type { Sky } from '../../../core/game.ts';
import type { SkyLight } from '../../../core/render/skyLight.ts';

/** A time of day at the range. Colours of what is far away are multiplied by `towers`. */
export interface Light {
  name: 'morning' | 'noon' | 'sunset' | 'night';
  sky: Sky & { light: SkyLight };
  dome: SkyColors;
  towers: string;
  water: string;
  /** From above, from the grass, and how strong. */
  around: { above: string; below: string; strong: number };
  /** The one light with shadows; at night a lamp behind the archer. */
  sun: { color: string; strong: number; from: readonly [number, number, number] };
  /** The sun or the moon in the sky: which way it is, and how big, as a part of how far away it is. */
  disc: { color: string; way: readonly [number, number, number]; size: number; glow: number } | null;
  lanterns: boolean;
}

const MORNING: Light = {
  name: 'morning',
  sky: {
    background: '#e6ebe4', fogNear: 50, fogFar: 170,
    light: { up: '#79b4ea', horizon: '#ffe9cc', down: '#5f7a45', strong: 0.36, glows: [{ way: [13, 9, 8], color: '#ffd9a0', wide: 0.5, power: 3 }, { way: [0.62, 0.3, -1], color: '#ffe6b8', wide: 0.45, power: 2.4 }] },
  },
  dome: [[0, '#4f9fe0'], [0.34, '#a6d3ec'], [0.47, '#ffe6c2'], [0.5, '#fff1da'], [1, '#a9cfcb']],
  towers: '#fff0e2', water: '#79c3cf',
  around: { above: '#f6f2ec', below: '#b4cf9c', strong: 0.85 },
  sun: { color: '#ffdfa8', strong: 2.9, from: [13, 9, 8] },
  disc: { color: '#fff3cf', way: [0.62, 0.3, -1], size: 0.03, glow: 0.7 },
  lanterns: false,
};

const NOON: Light = {
  name: 'noon',
  sky: {
    ...COMPLEX_SKY,
    light: { up: '#5fa8f0', horizon: '#e4f3fb', down: '#64824a', strong: 0.36, glows: [{ way: [9, 16, 7], color: '#fff0d2', wide: 0.5, power: 3 }, { way: [-0.5, 0.45, -1], color: '#e8f5ff', wide: 0.6, power: 1.4 }] },
  },
  dome: DAY_SKY, towers: '#ffffff', water: '#4fb3cf',
  around: { above: '#f2f8ff', below: '#b9d3a6', strong: 0.85 },
  sun: { color: '#fff4e0', strong: 2.7, from: [9, 16, 7] },
  disc: null,
  lanterns: false,
};

const SUNSET: Light = {
  name: 'sunset',
  sky: {
    background: '#f0b48c', fogNear: 50, fogFar: 180,
    light: { up: '#6f6cb4', horizon: '#ffb27c', down: '#6d6a44', strong: 0.5, glows: [{ way: [-14, 7, 6], color: '#ffa863', wide: 0.55, power: 2.6 }, { way: [-0.3, 0.115, -1], color: '#ffc27a', wide: 0.4, power: 5 }] },
  },
  dome: [[0, '#41529f'], [0.28, '#9a6fae'], [0.4, '#f08a6c'], [0.47, '#ffb86e'], [0.5, '#ffdc9c'], [1, '#8c7796']],
  towers: '#c98f94', water: '#d98a74',
  around: { above: '#ffe0cc', below: '#a3b585', strong: 1.05 },
  sun: { color: '#ffb071', strong: 2.7, from: [-14, 7, 6] },
  disc: { color: '#ffe2a0', way: [-0.3, 0.115, -1], size: 0.05, glow: 1 },
  lanterns: false,
};

const NIGHT: Light = {
  name: 'night',
  sky: {
    background: '#22315c', fogNear: 45, fogFar: 170,
    light: { up: '#1b2c66', horizon: '#46609f', down: '#1d2a2c', strong: 0.75, glows: [{ way: [6, 12, 9], color: '#ffcf94', wide: 0.45, power: 1.6 }, { way: [0.36, 0.35, -1], color: '#b9cdff', wide: 0.5, power: 1.5 }] },
  },
  dome: [[0, '#0a1233'], [0.34, '#17265a'], [0.47, '#34488a'], [0.5, '#4a5f9c'], [1, '#16223f']],
  towers: '#33447c', water: '#20407a',
  around: { above: '#93a9ea', below: '#33475a', strong: 0.75 },
  sun: { color: '#ffd9a2', strong: 1.7, from: [6, 12, 9] },
  disc: { color: '#f4f1df', way: [0.36, 0.2, -1], size: 0.026, glow: 0.45 },
  lanterns: true,
};

export const LIGHTS: readonly Light[] = [MORNING, NOON, SUNSET, NIGHT];

/** Each target is shot at another time of day. */
export const lightAt = (dist: number): Light => (dist < 20 ? MORNING : dist < 28 ? NOON : dist < 35 ? SUNSET : NIGHT);
