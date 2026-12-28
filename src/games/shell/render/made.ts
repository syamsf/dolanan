import type { Group } from 'three';
import type { ItemKind } from '../rules.ts';
import { BELL_MADE, NINE_MADE } from './items.ts';
import { TWELVE } from './items12.ts';

/** Every thing there is, as it lies or stands on the table. */
export const MAKE: Record<ItemKind, () => Group> = { ...NINE_MADE, ...BELL_MADE, ...TWELVE };
