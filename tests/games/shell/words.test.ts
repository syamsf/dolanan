import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { PHONE_KEYS, WORDS } from '../../../src/games/shell/words.ts';

const all = Object.entries(WORDS);
const holes = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();

it('says everything in both languages, with the same parts', () => {
  expect(all.length).toBeGreaterThan(50);
  for (const [key, [en, id]] of all) {
    expect(en.trim(), key).not.toBe('');
    expect(id.trim(), key).not.toBe('');
    expect(holes(id), key).toEqual(holes(en));
  }
});
it('talks to a friend in Indonesian', () => {
  for (const [key, [, id]] of all) expect(id, key).not.toMatch(/\banda\b/i);
});
it('gives the app the same words', () => {
  const file: unknown = JSON.parse(readFileSync(new URL('../../../protocol-fixtures/table-words.json', import.meta.url), 'utf8'));
  expect(file).toEqual(Object.fromEntries(PHONE_KEYS.map((k) => [k, [...WORDS[k]]])));
});
