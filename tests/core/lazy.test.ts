import { expect, it } from 'vitest';
import { GAMES } from '../../src/games/index.ts';
import { onDemand, type GameParts } from '../../src/core/lazy.ts';
import { readFileSync } from 'node:fs';

it('says what a game is before it is fetched, and plays it after', async () => {
  let asked = 0;
  const parts = { createMatch: () => 'a match', createScene: () => 'a scene', blend: () => 'a blend', createBoard: () => 'a board' } as unknown as GameParts;
  const g = onDemand({ id: 'x', name: 'X' } as never, async () => { asked++; return { parts }; });
  expect([g.name, g.createBoard]).toEqual(['X', undefined]);
  expect(() => g.createMatch({} as never)).toThrow('X is played before it was fetched');
  await g.load!();
  await g.load!();
  expect(asked).toBe(1);
  expect([g.createMatch({} as never), g.createScene(), g.createBoard!()]).toEqual(['a match', 'a scene', 'a board']);
});

const read = (file: string): string => readFileSync(new URL(`../../src/games/${file}`, import.meta.url), 'utf8');
it('has nothing of how a game is played in the file that the first page reads', () => {
  const list = read('index.ts');
  for (const g of GAMES.filter((x) => x.code)) {
    const file = new RegExp(`from '\\./(${g.id}/\\w+\\.ts)'`).exec(list)![1]!;
    expect(read(file), file).not.toMatch(/from '\.\/(match|render|board|blend|words)/);
  }
  expect(GAMES.filter((x) => x.code).length).toBeGreaterThanOrEqual(10);
});
