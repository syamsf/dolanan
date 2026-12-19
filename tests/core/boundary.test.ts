import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

/** Every `from '…'`, `import '…'`, `import('…')` and `export … from '…'` specifier in a source file. */
const IMPORT = /(?:\bfrom|\bimport)\s*\(?\s*['"]([^'"]+)['"]/g;

function specifiers(src: string): string[] {
  return [...src.matchAll(IMPORT)].map((m) => m[1]!);
}

function sources(dir: string): { file: string; text: string }[] {
  return readdirSync(dir, { recursive: true })
    .map(String)
    .filter((f) => f.endsWith('.ts'))
    .map((f) => ({ file: join(dir, f), text: readFileSync(join(dir, f), 'utf8') }));
}

it('the import scanner sees every import form', () => {
  const src = [
    "import a from '../games/x.ts';",
    'import b from "../games/y.ts";',
    "import '../games/z.ts';",
    'import "../games/w.ts";',
    "export { c } from '../games/v.ts';",
    "export * from \"../games/u.ts\";",
    "const d = await import('../games/t.ts');",
  ].join('\n');
  expect(specifiers(src)).toHaveLength(7);
});

it('core never imports games', () => {
  for (const { file, text } of sources('src/core')) {
    expect(specifiers(text).filter((s) => /(^|\/)games\//.test(s)), file).toEqual([]);
  }
});

it('a game never imports another game', () => {
  const games = readdirSync('src/games', { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  expect(games.length).toBeGreaterThan(1);
  for (const g of games) {
    const others = games.filter((o) => o !== g);
    for (const { file, text } of sources(join('src/games', g))) {
      for (const s of specifiers(text)) {
        for (const o of others) expect(/(^|\/)games\/|\.\.\//.test(s) && new RegExp(`(^|/)${o}(/|$)`).test(s), `${file} imports ${s}`).toBe(false);
      }
    }
  }
});
