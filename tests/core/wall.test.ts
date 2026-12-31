import { describe, expect, it } from 'vitest';
import type { Kind } from '../../src/core/game.ts';
import { columnsFor, filtersOf, firstGame, shownIn, stepTo } from '../../src/core/wall.ts';
import { SIX as GAMES } from './selectorModel.ts';

const ids = (games: readonly { id: string }[]): string[] => games.map((g) => g.id);

describe('the filters', () => {
  it('are only those with a game in them', () => {
    expect(filtersOf(GAMES, [])).toEqual(['all', 'sports', 'table']);
    expect(filtersOf(GAMES, ['bowling'])).toEqual(['all', 'lately', 'sports', 'table']);
    expect(filtersOf(GAMES, ['a-game-of-long-ago'])).toEqual(['all', 'sports', 'table']);
    expect(filtersOf([...GAMES, { id: 'gasing', kind: 'traditional' as Kind }], [])).toEqual(['all', 'sports', 'traditional', 'table']);
  });
  it('show their games in the usual order, and the last played first', () => {
    expect(shownIn('all', GAMES, [])).toEqual(GAMES);
    expect(ids(shownIn('sports', GAMES, []))).toEqual(['tennis', 'badminton', 'bowling', 'archery', 'sword']);
    expect(ids(shownIn('table', GAMES, []))).toEqual(['shell']);
    expect(ids(shownIn('lately', GAMES, ['shell', 'gone', 'tennis']))).toEqual(['shell', 'tennis']);
  });
});

it('the tiles are larger while there are few games', () => {
  expect([1, 6, 7, 12, 13, 50].map(columnsFor)).toEqual([3, 3, 4, 4, 5, 5]);
});

it('the keys go from tile to tile, and nowhere else', () => {
  const step = (from: number, key: Parameters<typeof stepTo>[1]): number => stepTo(from, key, 7, 3);
  expect([step(2, 'ArrowRight'), step(6, 'ArrowRight'), step(0, 'ArrowLeft'), step(3, 'ArrowLeft')]).toEqual([3, 6, 0, 2]);
  expect([step(3, 'ArrowDown'), step(5, 'ArrowDown'), step(6, 'ArrowDown')]).toEqual([6, 6, 6]);
  expect([step(1, 'ArrowUp'), step(6, 'ArrowUp'), step(4, 'Home'), step(4, 'End')]).toEqual([1, 3, 0, 6]);
  expect(stepTo(5, 'ArrowDown', 6, 3)).toBe(5);
  expect(stepTo(4, 'ArrowDown', 6, 3)).toBe(4); // it is in the last row already
});

it('the first game is the last one played, but none that needs a warning', () => {
  expect(firstGame(GAMES, []).id).toBe('tennis');
  expect(firstGame(GAMES, ['bowling', 'archery']).id).toBe('bowling');
  expect(firstGame(GAMES, ['shell', 'archery']).id).toBe('tennis');
  expect(firstGame(GAMES, ['gone', 'archery']).id).toBe('archery');
});
