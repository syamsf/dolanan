import type { Game, Kind } from './game.ts';

/** The wall of games in the selector: which are on it, and how one goes about it. */

export type Filter = 'all' | 'lately' | Kind;
type Sorted = Pick<Game, 'id' | 'kind'>;
const KINDS: readonly Kind[] = ['sports', 'traditional', 'table'];

/** `lately`: the ids of what was played, the last one first. */
export function shownIn<G extends Sorted>(filter: Filter, games: readonly G[], lately: readonly string[]): G[] {
  if (filter === 'lately') return lately.flatMap((id) => games.find((g) => g.id === id) ?? []);
  return games.filter((g) => filter === 'all' || g.kind === filter);
}

/** Those that have something to show. */
export const filtersOf = (games: readonly Sorted[], lately: readonly string[]): Filter[] =>
  (['all', 'lately', ...KINDS] as const).filter((f) => f === 'all' || shownIn(f, games, lately).length > 0);

/** How many tiles stand in a row when there are so many games, whatever the filter: they do not change their size with it. */
export const columnsFor = (games: number): 3 | 4 | 5 => (games <= 6 ? 3 : games <= 12 ? 4 : 5);

export const STEPS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'] as const;
export type Step = (typeof STEPS)[number];

/** The tile that a key leads to from tile `from`. */
export function stepTo(from: number, key: Step, count: number, columns: number): number {
  const last = count - 1;
  switch (key) {
    case 'ArrowLeft': return Math.max(0, from - 1);
    case 'ArrowRight': return Math.min(last, from + 1);
    case 'ArrowUp': return from < columns ? from : from - columns;
    // The last row may be shorter than the one above it.
    case 'ArrowDown': return Math.floor(from / columns) === Math.floor(last / columns) ? from : Math.min(last, from + columns);
    case 'Home': return 0;
    case 'End': return last;
  }
}

/** What plays behind the title, and is chosen after it. Nobody gets one with a warning without having asked for it. */
export function firstGame<G extends Pick<Game, 'id' | 'warning'>>(games: readonly G[], lately: readonly string[]): G {
  const known = lately.flatMap((id) => games.find((g) => g.id === id) ?? [])[0];
  return known && !known.warning ? known : games[0]!;
}
