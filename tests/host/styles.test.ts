import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const read = (name: string): string => readFileSync(new URL(`../../src/host/${name}.css`, import.meta.url), 'utf8').replaceAll(/\/\*[^]*?\*\//g, '');
/** What the rules of a sheet are for, one by one. */
const selectors = (css: string): string[] => [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1]!.trim()).filter((s) => !s.startsWith('@') && !/^(from|to|[\d.]+%)/.test(s)).flatMap((s) => s.split(/,(?![^(]*\))/)).map((s) => s.trim());
const classes = (s: string): string[] => [...s.matchAll(/\.([a-z][\w-]*)/gi)].map((m) => m[1]!);

it('the title and the selector have names of their own: a rule of theirs never meets a scoreboard or another panel', () => {
  const others = new Set(selectors(read('style')).flatMap(classes));
  expect(others.size).toBeGreaterThan(100);
  for (const sheet of ['title', 'selector']) {
    const all = selectors(read(sheet)).filter((s) => s !== ':root');
    expect(all.length).toBeGreaterThan(15);
    // Inside something of its own a rule may speak of a button or a guide as all have them.
    const loose = all.filter((s) => classes(s).every((c) => others.has(c)));
    expect(loose, sheet).toEqual([]);
  }
});
