import { describe, expect, it } from 'vitest';
import { programOf, shouldReload } from '../../src/host/fresh.ts';
import { mayReload } from '../../src/host/fresh.ts';

const page = (src: string): string => `<head><script>x</script><script type="module" crossorigin src="${src}"></script></head>`;
const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe('a page older than the game', () => {
  it('knows the program of a page', () => {
    expect(programOf(page('/assets/index-A1.js'))).toBe('/assets/index-A1.js');
    expect(programOf('<script type="module" src="/src/host/start.ts"></script>')).toBe('/src/host/start.ts');
    expect(programOf('<h1>502</h1>')).toBeNull();
  });

  it('is reloaded for a newer one, but not again and again', () => {
    const m = memory();
    expect(shouldReload('/a.js', '/b.js', m)).toBe(true);
    expect(shouldReload('/a.js', '/b.js', m)).toBe(false);
    expect(shouldReload('/a.js', '/c.js', m)).toBe(true);
  });

  it('goes on when it is the newest, or when that cannot be told', () => {
    expect(shouldReload('/a.js', '/a.js', memory())).toBe(false);
    expect(shouldReload('/a.js', null, memory())).toBe(false);
    expect(shouldReload(null, '/b.js', memory())).toBe(false);
  });
});

it('a page is not loaded again over and over', () => {
  const m = memory();
  expect([1e9, 1e9 + 5000, 1e9 + 61_000].map((t) => mayReload(t, m))).toEqual([true, false, true]);
});
