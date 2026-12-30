import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gridFor, itemsCard, pagesOf, type GuideAt } from '../../src/core/itemsCard.ts';
import { handsOf } from '../../src/core/helpers.ts';
import { KINDS } from '../../src/core/items.ts';
import { Tongue } from '../../src/core/lang.ts';
import { selectorView } from '../../src/core/selector.ts';
import { badminton } from '../../src/games/index.ts';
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

function open(at: GuideAt = { tab: 'items', item: '' }, pages?: ReturnType<typeof pagesOf>) {
  const card = itemsCard(new Tongue('en'), { at, picture: (p) => `/${p}.jpg`, again: () => {}, closed: () => {} }, ...(pages ? [pages] as const : []));
  const root = card.root as unknown as Box;
  return {
    at, root, tiles: () => root.all('item-tile'),
    /** The pressed one of the tabs or the tiles, and which of these the Tab key goes to. */
    pressed: (cls: string) => root.all(cls).filter((b) => b.attributes['aria-pressed'] === 'true').map((b) => b.textContent),
    about: () => root.all('item-about')[0]!.texts().join(' | '),
  };
}

describe('the guide to the items', () => {
  it('begins with the basics, in three steps, and has a tab for each part', () => {
    const g = open({ tab: 'basics', item: '' });
    expect(g.pressed('guide-tab')).toEqual(['Basics']);
    expect(g.root.all('guide-title').map((x) => x.textContent)).toEqual(['1. Hit the box', '2. Get ready', '3. Hit']);
    expect(g.root.all('guide-pic').map((p) => p.children[0]?.src)).toEqual(['/box.jpg', undefined, '/used.jpg']);
    g.root.button('Great shot').click();
    expect(g.root.all('guide-title').map((x) => x.textContent)).toEqual(['1. Fill the yellow bar', '2. Raise your phone', '3. Swing!']);
    g.root.button('Items').click();
    expect([g.at.tab, g.tiles().length, g.root.all('guide-step').length]).toEqual(['items', KINDS.length, 0]);
  });

  it('tells all of the chosen one, and only its own mixes', () => {
    const g = open();
    expect(g.pressed('item-tile')[0]).toMatch(/^Fire/);
    expect(g.about()).toBe('Fire | When you use it | The shuttle flies much faster | When they use it | Swing earlier | Mixes | + | Meteor | The fastest of all | + | Trap | Fast, and their feet stick | With any other item: both work at once');
    g.tiles()[1]!.click();
    expect(g.at.item).toBe('wind');
    expect(g.about()).toContain('Storm');
    expect(g.about()).not.toMatch(/Meteor|Trap|Mirage/);
  });

  it('is gone through with the arrow keys, and the Tab key goes to one of them', () => {
    const g = open();
    const grid = g.root.all('item-grid')[0]!;
    const key = (from: number, k: string) => grid.fire('keydown', { target: g.tiles()[from], key: k }).prevented;
    expect(key(0, 'ArrowDown')).toBe(true);
    expect([g.at.item, Box.active === g.tiles()[2]]).toEqual(['twin', true]);
    key(2, 'ArrowRight');
    expect(g.at.item).toBe('glue');
    expect(g.tiles().map((b) => b.tabIndex)).toEqual([-1, -1, -1, 0]);
    expect(key(3, 'x')).toBe(false);
  });

  it('holds many more', () => {
    expect([1, 4, 5, 12, 13, 24, 60].map(gridFor)).toEqual([2, 2, 4, 4, 6, 6, 6]);
    const many = Array.from({ length: 24 }, (_, i) => ({ id: `n${i}`, name: `Item ${i}`, does: 'Does it', answer: 'Do this', mixes: [] }));
    const g = open({ tab: 'items', item: 'n7' }, many);
    expect(g.root.all('items-6')).toHaveLength(1);
    expect([g.tiles().length, g.pressed('item-tile'), g.root.all('item-does').length]).toEqual([24, ['Item 7'], 0]);
    expect(g.about()).toMatch(/^Item 7 \| /);
  });
});

describe('in the lobby', () => {
  const lobby = () => {
    const [h, t] = [handlers(), new Tongue('en')];
    const ui = selectorView(h, (id, which) => `/${id}-${which}.jpg`, t);
    ui.update({ ...model(badminton, lobbyOf('Ann')), special: { chosen: true } });
    const root = ui.root as unknown as Box;
    const main = (): Box => root.all('selector-main')[0]!;
    return { h, t, root, main, how: () => root.all('items-how')[0]! };
  };
  const escape = (): void => { window.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' })); };

  it('opens over it, with the pictures of the game, and closes by Escape with the keys back on its button', () => {
    const l = lobby();
    l.how().click();
    expect([l.root.all('items-over').length, l.main().inert]).toEqual([1, true]);
    expect(l.root.all('guide-pic')[0]!.children[0]!.src).toBe('/badminton-box.jpg');
    escape();
    expect([l.root.all('items-over').length, l.main().inert, Box.active === l.how()]).toEqual([0, false, true]);
    for (const f of Object.values(l.h)) expect(f).not.toHaveBeenCalled();
  });

  it('stays where one was when the language is changed in it, and begins there when it is opened again', () => {
    const l = lobby();
    l.how().click();
    l.root.button('Items').click();
    l.root.all('item-tile')[3]!.click();
    l.root.all('items-over')[0]!.all('lang')[0]!.click();
    expect(l.t.lang).toBe('id');
    const over = l.root.all('items-over');
    expect(over).toHaveLength(1);
    expect(over[0]!.all('item-about')[0]!.texts()[0]).toBe('Lem');
    expect(over[0]!.all('lang')[0]!.focused, 'the keys are on the switch still').toBe(1);
    escape();
    expect([l.main().inert, Box.active === l.how()]).toEqual([false, true]);
    l.how().click();
    expect(l.root.all('item-about')[0]!.texts()[0]).toBe('Lem');
  });
});

describe('the hands of a side', () => {
  it('are their phones, the keys, or an app that does it by itself', () => {
    const l = lobbyOf();
    l.setMode('doubles');
    const add = (id: string, app?: string): void => { l.join(id, id, app); l.setReady(id, true); };
    add('kb-0');
    expect(handsOf(l, 0)).toEqual({ by: 'keys', use: 'E', power: 'R' });
    add('kb-2');
    const second = l.players().find((p) => p.clientId === 'kb-2')!;
    l.pickTeam('kb-2', 1);
    expect(handsOf(l, 1), String(second.slot)).toEqual({ by: 'keys', use: 'P', power: 'O' });
    const m = lobbyOf();
    m.join('a', 'a', '1.20');
    expect(handsOf(m, 0)).toEqual({ by: 'itself' });
    const n = lobbyOf();
    n.join('b', 'b', '1.21');
    expect(handsOf(n, 0)).toEqual({ by: 'phone' });
  });

  it('are told for each screen: with one who has the button, it does not go off by itself for the other', () => {
    const l = lobbyOf();
    l.setMode('doubles');
    l.join('old', 'old', '1.20');
    l.join('new', 'new', '1.22', 's1');
    l.pickTeam('old', 0);
    l.pickTeam('new', 0);
    expect(l.players().map((p) => [p.clientId, p.slot < 2, p.screen])).toEqual([['old', true, undefined], ['new', true, 's1']]);
    expect([handsOf(l, 0), handsOf(l, 0, 's1')]).toEqual([{ by: 'partner' }, { by: 'phone' }]);
    const m = lobbyOf();
    m.join('older', 'older', '1.19', 's1');
    expect(handsOf(m, 0, 's1')).toEqual({ by: 'itself' });
  });
});
