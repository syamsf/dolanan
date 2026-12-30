import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Tongue } from '../../src/core/lang.ts';
import { selectorView } from '../../src/core/selector.ts';
import { titleView } from '../../src/core/title.ts';
import { Box, page } from '../games/shell/page.ts';
import { handlers } from './selectorHandlers.ts';
import { lobbyOf, model } from './selectorModel.ts';
import { bowling } from '../../src/games/index.ts';

beforeEach(() => {
  page();
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: true })));
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('window', new EventTarget());
});
afterEach(() => { vi.unstubAllGlobals(); });

const box = (n: unknown): Box => n as Box;
const link = (root: Box) => { const [a, more] = root.all('github'); expect(more).toBeUndefined(); return a as unknown as Box & { href: string; target: string; rel: string }; };

it('the title and the lobby lead to where it is made, in a tab of its own, beside the languages', () => {
  const t = new Tongue('id');
  const title = box(titleView(() => {}, {}, t));
  const lobby = selectorView(handlers(), () => null, t);
  lobby.update(model(bowling, lobbyOf('Ann')));
  for (const root of [title, box(lobby.root)]) {
    const a = link(root);
    expect([a.href, a.target, a.rel, a.attributes['aria-label']]).toEqual(['https://github.com/syamsf/dolanan', '_blank', 'noopener', 'Dolanan di GitHub']);
  }
  expect(link(title).texts()).toEqual(['Dolanan di GitHub', 'GitHub']);
  expect(link(box(lobby.root)).texts()).toEqual(['Dolanan di GitHub']); // to be read out: only the mark is seen
  t.set('en');
  lobby.update(model(bowling, lobbyOf('Ann')));
  expect(link(box(lobby.root)).attributes['aria-label']).toBe('Dolanan on GitHub');
  const next = (root: Box): string => { const all = root.all('github')[0]!; const row = [...root.all('bar-end'), ...root.all('front-lang')][0]!; return row.children[row.children.indexOf(all) + 1]!.className; };
  expect([next(title), next(box(lobby.root))]).toEqual(['lang', 'lang']);
});
