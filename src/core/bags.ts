import type { ItemKind, SideItems } from './game.ts';
import { createRng, type Rng } from './rng.ts';

/** Items in a sport where one after the other has their turn: what each player holds, how full their bar is, and what is on its way to them. What an item does is each sport's own. */

/** So many a player holds; and so often the box has Fire or Twin for somebody well behind, not every other time. */
const ROOM = 2;
const STRONG = 0.75;
/** So many of the same are on their way to one player at most, whoever sent them: more could not be answered. */
const MOST = 2;

/** For oneself: they go with the next ball or arrow. The others go to a rival. */
export const isOwn = (k: ItemKind): boolean => k === 'fire' || k === 'twin';

interface Bag { held: ItemKind[]; set: boolean; power: number; great: boolean; coming: Coming[] }
/** On its way to somebody, and from whom. */
export interface Coming { kind: ItemKind; from: number }
/** What somebody just used. `to`: who gets those that are for a rival. */
export interface Used { items: readonly ItemKind[]; great: boolean; to: number | null }

export class Bags {
  private readonly bags: ReadonlyMap<number, Bag>;
  /** Of its own: a match draws the same numbers with items and without. */
  private readonly rng: Rng;

  constructor(private readonly slots: readonly number[], seed: number) {
    this.rng = createRng(seed ^ 0x17e35);
    this.bags = new Map(slots.map((s) => [s, { held: [], set: false, power: 0, great: false, coming: [] }]));
  }

  private of(slot: number): Bag { return this.bags.get(slot)!; }

  roll(): number { return this.rng(); }
  holds(slot: number): readonly ItemKind[] { return this.of(slot).held; }
  hasRoom(slot: number): boolean { return this.of(slot).held.length < ROOM; }
  isSet(slot: number): boolean { return this.of(slot).set; }
  isFull(slot: number): boolean { return this.of(slot).power >= 100; }
  isGreat(slot: number): boolean { return this.of(slot).great; }

  /** Out of the box. `behind`: they are well behind; `last`: nobody has a turn left after them, so nothing may be for a rival. Null: they have no room. */
  win(slot: number, { behind, last }: { behind: boolean; last: boolean }): ItemKind | null {
    const [kind, first] = [this.rng(), this.rng() < 0.5];
    if (!this.hasRoom(slot)) return null;
    const own = last || kind < (behind ? STRONG : 0.5);
    const item: ItemKind = own ? (first ? 'fire' : 'twin') : first ? 'wind' : 'glue';
    this.of(slot).held.push(item);
    return item;
  }

  /** The next one uses them; said again, it does not. */
  press(slot: number): void {
    const b = this.of(slot);
    if (b.held.length > 0) b.set = !b.set;
  }

  /** With a full bar the next one is the great one. It cannot be taken back. */
  raise(slot: number): boolean {
    const b = this.of(slot);
    if (b.great || b.power < 100) return false;
    b.great = true;
    return true;
  }

  /** Whether the bar is full now, and was not. */
  fill(slot: number, by: number): boolean {
    const b = this.of(slot);
    const was = b.power;
    b.power = Math.min(100, was + by);
    return was < 100 && b.power >= 100;
  }

  /** The ball or arrow leaves, with all that was set. `rivals`: who could get what is for one of them, the best placed first. A great one keeps the items for the next. */
  spend(slot: number, rivals: readonly number[]): Used | null {
    const b = this.of(slot);
    if (b.great) {
      b.great = false;
      b.power = 0;
      return { items: [], great: true, to: null };
    }
    if (!b.set) return null;
    b.set = false;
    const sent = b.held.filter((k) => !isOwn(k));
    const count = (all: readonly ItemKind[], k: ItemKind): number => all.filter((x) => x === k).length;
    // The first with room for it. If nobody is left to get it, it stays, for all the good it does.
    const to = sent.length === 0 ? null : rivals.find((r) => sent.every((k) => count(this.of(r).coming.map((c) => c.kind), k) + count(sent, k) <= MOST)) ?? null;
    const items = b.held.filter((k) => isOwn(k) || to !== null);
    if (items.length === 0) return null;
    b.held = b.held.filter((k) => !items.includes(k));
    if (to !== null) this.of(to).coming.push(...sent.map((kind) => ({ kind, from: slot })));
    return { items, great: false, to };
  }

  /** What is on its way to them: it is with their next ball or arrow, and gone then. */
  meet(slot: number): readonly Coming[] {
    const b = this.of(slot);
    const all = b.coming;
    b.coming = [];
    return all;
  }

  get view(): ReadonlyMap<number, SideItems> {
    return new Map(this.slots.map((s) => {
      const b = this.of(s);
      return [s, { held: [...b.held], power: Math.round(b.power), ...(b.set ? { set: true as const } : {}), ...(b.great ? { great: true as const } : {}) }];
    }));
  }
}

/** What came to somebody, as it is told: from whom, each once, and what. */
export const toldOf = (slot: number, all: readonly Coming[], blows: number): { slot: number; from: readonly number[]; items: ItemKind[]; blows: number } | null =>
  (all.length > 0 ? { slot, from: [...new Set(all.map((c) => c.from))], items: all.map((c) => c.kind), blows } : null);

/** The others, the best placed first; of two with as many points the one whose turn is sooner. `may`: who still has a turn. */
export function rivalsOf(slot: number, slots: readonly number[], points: (slot: number) => number, may: (slot: number) => boolean): number[] {
  const at = slots.indexOf(slot);
  const soon = (s: number): number => (slots.indexOf(s) - at + slots.length) % slots.length;
  return slots.filter((s) => s !== slot && may(s)).sort((a, b) => points(b) - points(a) || soon(a) - soon(b));
}
