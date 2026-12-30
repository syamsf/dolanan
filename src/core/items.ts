import type { ItemKind } from './game.ts';
import type { Say } from './lang.ts';
import { WORDS, type Word } from './words.ts';

/** The sports that have them. In the last two one after the other has their turn (core/bags.ts). */
export type ItemSport = 'badminton' | 'bowling' | 'archery';
/** What is said of it in this sport, if that is not the same as in badminton. */
export const wordFor = (word: Word, sport: ItemSport): Word => (`${sport}_${word}` in WORDS ? `${sport}_${word}` as Word : word);
export const sportOf = (game: string): ItemSport => (game === 'bowling' || game === 'archery' ? game : 'badminton');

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
export const doesOf = (what: ItemKind | MixKind, sport: ItemSport = 'badminton'): Word => wordFor(`${what}Does`, sport);
/** What helps whoever it is used on. */
export const answerTo = (item: ItemKind, sport: ItemSport = 'badminton'): Word => wordFor(`${item}Answer`, sport);

/** The mixes with a name that `item` is part of, and what else it takes. Where they go to different players only two of the same have one. */
export const mixesOf = (item: ItemKind, sport: ItemSport = 'badminton'): { mix: MixKind; with: ItemKind }[] =>
  (Object.keys(MIXES) as MixKind[]).flatMap((mix) => {
    const [a, b] = MIXES[mix];
    if (sport !== 'badminton' && a !== b) return [];
    return a === item ? [{ mix, with: b }] : b === item ? [{ mix, with: a }] : [];
  });

/** Of what was used together, that which it matters most to know the answer to: where nothing shows the moment, this comes before all else. */
const HARDEST: Readonly<Record<ItemKind, number>> = { wind: 4, twin: 3, fire: 2, glue: 1 };
export const hardestOf = (items: readonly ItemKind[]): ItemKind | null => [...items].sort((a, b) => HARDEST[b] - HARDEST[a])[0] ?? null;

/** What these are called when they are used: 'Fire!', 'Storm!', 'Fire + Glue!'. */
export function usedSay(items: readonly ItemKind[], sport: ItemSport = 'badminton'): Say {
  const [item = 'fire', second] = items;
  const mix = sport === 'badminton' || item === second ? mixOf(items) : null;
  if (mix ?? !second) return { key: 'usedItem', parts: { item: mix ?? item } };
  return second === item ? { key: 'usedTwice', parts: { item } } : { key: 'usedTwo', parts: { item, second: second! } };
}
