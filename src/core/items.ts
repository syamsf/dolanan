import type { ItemKind } from './game.ts';
import type { Say } from './lang.ts';
import type { Word } from './words.ts';

/**
 * All items, in the order of the guide. A new one has its place here, its name, `<name>Does` and `<name>Answer` among the words, a colour and an icon
 * (`.item-<name>` in style.css) and the same in the app (ItemButton.kt): what is missing does not compile, or fails a test.
 */
const ORDER: Readonly<Record<ItemKind, number>> = { fire: 1, wind: 2, twin: 3, glue: 4 };
export const KINDS: readonly ItemKind[] = (Object.keys(ORDER) as ItemKind[]).sort((a, b) => ORDER[a] - ORDER[b]);

/** Two items that make something with a name of its own (WORDS). Any other two do both. */
export type MixKind = 'meteor' | 'storm' | 'trap' | 'mirage';
export const MIXES: Readonly<Record<MixKind, readonly [ItemKind, ItemKind]>> = { meteor: ['fire', 'fire'], storm: ['wind', 'twin'], trap: ['fire', 'glue'], mirage: ['twin', 'twin'] };

const together = (items: readonly ItemKind[]): string => [...items].sort().join(' ');
const NAMED = new Map((Object.keys(MIXES) as MixKind[]).map((m) => [together(MIXES[m]), m]));
export const mixOf = (items: readonly ItemKind[]): MixKind | null => NAMED.get(together(items)) ?? null;

/** What it does for whoever uses it. */
export const doesOf = (what: ItemKind | MixKind): Word => `${what}Does`;
/** What helps whoever it is used on. */
export const answerTo = (item: ItemKind): Word => `${item}Answer`;

/** The mixes with a name that `item` is part of, and what else it takes. */
export const mixesOf = (item: ItemKind): { mix: MixKind; with: ItemKind }[] =>
  (Object.keys(MIXES) as MixKind[]).flatMap((mix) => {
    const [a, b] = MIXES[mix];
    return a === item ? [{ mix, with: b }] : b === item ? [{ mix, with: a }] : [];
  });

/** Of what was used together, that which it matters most to know the answer to: where nothing shows the moment, this comes before all else. */
const HARDEST: Readonly<Record<ItemKind, number>> = { wind: 4, twin: 3, fire: 2, glue: 1 };
export const hardestOf = (items: readonly ItemKind[]): ItemKind | null => [...items].sort((a, b) => HARDEST[b] - HARDEST[a])[0] ?? null;

/** What these are called when they are used: 'Fire!', 'Storm!', 'Fire + Glue!'. */
export function usedSay(items: readonly ItemKind[]): Say {
  const [item = 'fire', second] = items;
  const mix = mixOf(items);
  if (mix ?? !second) return { key: 'usedItem', parts: { item: mix ?? item } };
  return second === item ? { key: 'usedTwice', parts: { item } } : { key: 'usedTwo', parts: { item, second: second! } };
}
