import type { ItemKind } from './game.ts';
import type { Say } from './lang.ts';

/** Two items that make something with a name of its own (WORDS). Any other two do both. */
export type MixKind = 'meteor' | 'storm' | 'trap' | 'mirage';
const MIXES: Record<string, MixKind> = { 'fire fire': 'meteor', 'twin wind': 'storm', 'fire glue': 'trap', 'twin twin': 'mirage' };

export const mixOf = (items: readonly ItemKind[]): MixKind | null => MIXES[[...items].sort().join(' ')] ?? null;

/** What these are called when they are used: 'Fire!', 'Storm!', 'Fire + Glue!'. */
export function usedSay(items: readonly ItemKind[]): Say {
  const [item = 'fire', second] = items;
  const mix = mixOf(items);
  if (mix ?? !second) return { key: 'usedItem', parts: { item: mix ?? item } };
  return second === item ? { key: 'usedTwice', parts: { item } } : { key: 'usedTwo', parts: { item, second: second! } };
}
