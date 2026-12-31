import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Tongue } from '../../src/core/lang.ts';
import { readyView, selectorView } from '../../src/core/selector.ts';
import { GAMES, bowling, gasing, pickle } from '../../src/games/index.ts';
import { Known } from '../../src/host/known.ts';
import { Box, page } from '../games/shell/page.ts';
import { handlers } from './selectorHandlers.ts';
import { lobbyOf, model } from './selectorModel.ts';

beforeEach(() => {
  page();
  Box.active = null;
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: true })));
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('window', new EventTarget());
});
afterEach(() => { vi.unstubAllGlobals(); });

const titles = (root: Box): string[] => root.all('guide-title').map((x) => x.textContent);

it('every game of quick moves says how it is played, in three short steps and both languages', () => {
  const those = GAMES.filter((g) => g.moves);
  expect(those).toHaveLength(10);
  for (const g of those) {
    expect(g.howTo, g.id).toHaveLength(3);
    for (const [, title, why] of g.howTo!) for (const [text, most] of [...title.map((t) => [t, 26] as const), ...why.map((t) => [t, 125] as const)]) {
      expect(text.length, text).toBeGreaterThan(3);
      expect(text.length, text).toBeLessThanOrEqual(most);
    }
  }
});

describe('before the first match', () => {
  const made = (o: { guide: boolean; how: boolean; keys?: boolean }, game = pickle, lang: 'en' | 'id' = 'en') => {
    const [onGo, onBack] = [vi.fn(), vi.fn()];
    const ui = readyView({ game, picture: null, ...o, onGo, onBack }, new Tongue(lang));
    const root = ui.root as unknown as Box;
    return { onGo, ui, root, hidden: () => [root.all('guide')[0]?.hidden, root.all('ready-how')[0]?.hidden] };
  };
  it('first how to hold the phone, then how to play, then it goes', () => {
    const { ui, root, onGo, hidden } = made({ guide: true, how: true });
    expect(hidden()).toEqual([false, true]);
    ui.shown();
    expect(Box.active).toBe(root.button('Next'));
    root.button('Next').click();
    expect([hidden(), titles(root)[0], onGo.mock.calls.length]).toEqual([[true, false], '1. Wait for green', 0]);
    root.button('Go').click();
    root.button('Go').click();
    expect(onGo).toHaveBeenCalledTimes(1);
  });
  it('an Enter still held down does not leaf on', () => {
    const { root } = made({ guide: true, how: true });
    const card = root.all('ready-card')[0]!;
    expect([card.fire('keydown', { key: 'Enter', repeat: true }).prevented, card.fire('keydown', { key: 'Enter', repeat: false }).prevented]).toEqual([true, false]);
  });
  it('at the keyboard only how to play, with the keys', () => {
    const { root } = made({ guide: false, how: true, keys: true });
    expect([root.button('Go').textContent, root.read('guide-keys')]).toEqual(['Go', `On a keyboard: ${pickle.keys}`]);
    expect(made({ guide: false, how: true }).root.all('guide-keys')).toHaveLength(0);
  });
  it('in Indonesian too, and a game that has none shows nothing', () => {
    expect(titles(made({ guide: false, how: true }, gasing, 'id').root)).toEqual(['1. Pilih dengan sentuhan', '2. Lilit, lalu lempar', '3. Seruduk, atau pecah']);
    const { root } = made({ guide: false, how: true }, bowling);
    expect(titles(root)).toEqual([]);
    expect(() => root.button('Go')).toThrow();
  });
});

describe('from the lobby', () => {
  it('it opens over it, stays open in the other language, and closes', () => {
    const t = new Tongue('en');
    const ui = selectorView(handlers(), () => null, t);
    const m = model(pickle, lobbyOf('Ann'));
    ui.update(m);
    const root = ui.root as unknown as Box;
    root.button('How to play').click();
    expect(titles(root)).toHaveLength(3);
    t.set('id');
    ui.update(m);
    expect(titles(root)[0]).toBe('1. Tunggu hijau');
    root.all('how-over')[0]!.button('Tutup').click();
    expect(titles(root)).toEqual([]);
  });
  it('a game without it has no such button', () => {
    const ui = selectorView(handlers(), () => null, new Tongue('en'));
    ui.update(model(bowling, lobbyOf('Ann')));
    expect((ui.root as unknown as Box).all('how-play')[0]!.hidden).toBe(true);
  });
});

it('what was told is kept apart from how to hold the phone', () => {
  const kept = new Map<string, string>();
  const store = () => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } });
  new Known(store).add('pickle');
  expect(new Known(store, 'games-told').has('pickle')).toBe(false);
  new Known(store, 'games-told').add('pickle');
  expect([new Known(store).has('pickle'), new Known(store, 'games-told').has('pickle')]).toEqual([true, true]);
});
