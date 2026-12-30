import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { seatsOf } from '../../src/core/helpers.ts';
import { Tongue } from '../../src/core/lang.ts';
import { Lobby } from '../../src/core/lobby.ts';
import { readyView, selectorView, type SelectorModel } from '../../src/core/selector.ts';
import { WORDS } from '../../src/core/words.ts';
import { archery, bowling, GAMES, shell, sword, tennis } from '../../src/games/index.ts';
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

const picture = (id: string, size: string): string => `/${id}-${size}.jpg`;
function open(m: SelectorModel, lang: 'en' | 'id' = 'en') {
  const [h, t] = [handlers(), new Tongue(lang)];
  const ui = selectorView(h, picture, t);
  ui.update(m);
  const root = ui.root as unknown as Box;
  const one = (cls: string): Box => { const all = root.all(cls); expect(all, cls).toHaveLength(1); return all[0]!; };
  /** The rows of settings that are to be seen: what each is about, and its buttons, the pressed one in brackets. */
  const rows = (): string[] => one('rows').children.map((r) => `${r.all('row-title')[0]!.textContent}: ${r.all('choice-btn').map((b) => (b.attributes['aria-pressed'] === 'true' ? `[${b.textContent}]` : b.textContent)).join(' ')}`);
  const tiles = (): string[] => root.all('tile').map((b) => (b.attributes['aria-pressed'] === 'true' ? `[${b.textContent}]` : b.textContent));
  return { h, t, ui, root, one, rows, tiles, update: (more: Partial<SelectorModel>) => { ui.update({ ...m, ...more }); } };
}
const NAMES = ['Tennis', 'Badminton', 'Bowling', 'Archery', 'Sword duel', 'Last Shell'];
const pretend = (n: number) => Array.from({ length: n }, (_, i) => ({ ...tennis, id: `g${i}`, name: `Game ${i}`, kind: i % 2 ? 'table' as const : 'traditional' as const }));

describe('the wall', () => {
  it('has a tile for each game, and the chosen one is pressed', () => {
    const s = open(model(bowling, lobbyOf('Ann')));
    expect(s.tiles()).toEqual(NAMES.map((n) => (n === 'Bowling' ? '[Bowling]' : n)));
    s.root.button('Archery').click();
    expect(s.h.onGame.mock.calls).toEqual([['archery']]);
    s.update({ sport: archery });
    expect(s.tiles()[3]).toBe('[Archery]');
  });
  it('makes nothing anew when nothing is new', () => {
    const m = model(tennis, lobbyOf('Ann'));
    const s = open(m);
    const [tile, start, row, seat] = [s.root.all('tile')[0], s.one('start'), s.root.all('choice-btn')[0], s.root.all('seat')[0]];
    s.ui.update({ ...m });
    expect([s.root.all('tile')[0] === tile, s.one('start') === start, s.root.all('choice-btn')[0] === row, s.root.all('seat')[0] === seat]).toEqual([true, true, true, true]);
  });
  it('is filtered, which chooses nothing', () => {
    const s = open(model(tennis, lobbyOf('Ann'), { lately: ['shell', 'bowling'] }));
    expect(s.root.all('filter').map((b) => b.textContent)).toEqual(['All', 'Played lately', 'Sports', 'Table']);
    s.root.button('Played lately').click();
    expect(s.tiles()).toEqual(['Last Shell', 'Bowling']);
    s.root.button('Table').click();
    expect(s.tiles()).toEqual(['Last Shell']);
    expect(s.root.all('filter').filter((b) => b.attributes['aria-pressed'] === 'true').map((b) => b.textContent)).toEqual(['Table']);
    for (const f of Object.values(s.h)) expect(f).not.toHaveBeenCalled();
    s.update({ games: GAMES.filter((g) => g !== shell), lately: [] });
    expect(s.tiles(), 'the filter has gone').toHaveLength(5);
  });
  it('has larger tiles while there are few, whatever the filter', () => {
    expect(open(model(tennis, lobbyOf())).one('wall').classList.contains('cols-3')).toBe(true);
    const s = open(model(tennis, lobbyOf(), { games: pretend(13), sport: pretend(13)[0]! }));
    s.root.button('Traditional').click();
    expect(s.tiles()).toHaveLength(7);
    expect(s.one('wall').classList.contains('cols-5')).toBe(true);
  });
  it('is gone about with the arrows', () => {
    const s = open(model(bowling, lobbyOf()));
    const tiles = s.root.all('tile');
    expect(tiles.map((b) => b.tabIndex)).toEqual([-1, -1, 0, -1, -1, -1]);
    expect(s.one('wall').fire('keydown', { target: tiles[2], key: 'ArrowDown' }).prevented).toBe(true);
    expect(Box.active).toBe(tiles[5]);
    s.one('wall').fire('keydown', { target: tiles[5], key: 'ArrowLeft' });
    expect(Box.active).toBe(tiles[4]);
    expect(s.one('wall').fire('keydown', { target: tiles[4], key: 'Enter' }).prevented).toBe(false);
    s.root.button('Table').click();
    expect(s.root.all('tile').map((b) => b.tabIndex), 'one can be reached also when the chosen one is not there').toEqual([0]);
  });
  it('shows the chosen one when it comes on the page', () => {
    const s = open(model(sword, lobbyOf()));
    s.ui.shown();
    const tile = s.root.all('tile')[4]!;
    expect([tile.scrolled, Box.active === tile]).toEqual([1, true]);
  });
  it('or the first, where the filter leaves it out', () => {
    const s = open(model(sword, lobbyOf()));
    s.root.button('Table').click();
    s.ui.shown();
    expect(Box.active).toBe(s.root.all('tile')[0]);
  });
  it('shows blades where there is no picture', () => {
    const ui = selectorView(handlers(), () => null, new Tongue('en'));
    ui.update(model(tennis, lobbyOf()));
    const root = ui.root as unknown as Box;
    expect([root.all('tile-pic').flatMap((p) => p.children.filter((c) => c.tag === 'img')).length, root.all('blades').length >= 6]).toEqual([0, true]);
  });
});

describe('the chosen game', () => {
  it('says what it is and how many can play', () => {
    const s = open(model(sword, lobbyOf('Ann')));
    expect([s.root.read('choice-name'), s.root.read('choice-line'), s.root.read('choice-who')]).toEqual(['Sword duel', sword.line, `1 to ${seatsOf(sword)} players`]);
  });
  it('has the settings that it has', () => {
    const alone = lobbyOf('Ann');
    expect(open(model(tennis, alone)).rows()).toEqual(['Mode: [Solo] Solo 2v2 Versus Doubles', 'AI: Easy [Normal] Hard', 'Games: 1 [3] 5']);
    expect(open(model(bowling, lobbyOf('Ann'))).rows()).toEqual(['Mode: [Solo] Friends', 'AI: Easy [Normal] Hard', 'Frames: 3 [5] 10', 'Lane: [Normal] Obstacles Items']);
    expect(open(model(sword, lobbyOf('Ann'))).rows()).toEqual(['Mode: [Solo] Versus', 'AI: Easy [Normal] Hard', 'First to: [2] 3', 'Play: [One duel] Challenge']);
    const two = lobbyOf('Ann', 'Ben');
    two.setMode('friends');
    expect(open(model(shell, two)).rows()).toEqual(['Mode: Solo [Friends]', 'Play: [Three rounds] With the stall']);
    two.setMode('versus');
    expect(open(model(sword, two)).rows()).toEqual(['Mode: Solo [Versus]', 'AI: Easy [Normal] Hard', 'First to: [2] 3']);
    // The challenge always has its own length.
    expect(open(model(sword, lobbyOf('Ann'), { lengths: [], special: { chosen: true } })).rows()).toEqual(['Mode: [Solo] Versus', 'AI: Easy [Normal] Hard', 'Play: One duel [Challenge]']);
  });
  it('tells which was picked', () => {
    const s = open(model(bowling, lobbyOf('Ann')));
    for (const b of ['Friends', 'Hard', '10', 'Obstacles', 'Start match']) s.root.button(b).click();
    expect([s.h.onMode.mock.calls, s.h.onDifficulty.mock.calls, s.h.onLength.mock.calls, s.h.onSpecial.mock.calls, s.h.onStart.mock.calls.length]).toEqual([[['friends']], [['hard']], [[10]], [[true]], 1]);
    expect(s.root.button('10').attributes['aria-label']).toBe('10 frames');
  });
  it('leaves the keys on the setting that was chosen, though the others change', () => {
    const two = lobbyOf('Ann', 'Ben');
    const s = open(model(bowling, lobbyOf('Ann')));
    s.root.button('Friends').focus();
    two.setMode('friends');
    s.ui.update(model(bowling, two));
    expect(s.rows()).toHaveLength(3);
    expect([Box.active === s.root.button('Friends'), Box.active?.textContent]).toEqual([true, 'Friends']);
    s.root.all('tile')[0]!.focus();
    s.ui.update(model(bowling, lobbyOf('Ann')));
    expect(Box.active, 'nor does it take them').toBe(s.root.all('tile')[0]);
  });
  it('says why it cannot start, but may while its files are on their way', () => {
    const s = open(model(tennis, lobbyOf()));
    expect([s.one('start').disabled, s.root.read('reason')]).toEqual([true, WORDS.noOne[0]]);
    s.ui.update(model(tennis, lobbyOf('Ann'), { note: { key: 'getting', parts: { game: 'Tennis' } } }));
    expect([s.one('start').disabled, s.root.read('reason')]).toEqual([false, 'Getting Tennis ready\u2026']);
    s.ui.update(model(tennis, lobbyOf('Ann')));
    expect([s.one('start').disabled, s.root.read('reason')]).toEqual([false, '']);
  });
  it('shows its picture, with that of the tile until the large one is there', () => {
    const s = open(model(archery, lobbyOf()));
    const pics = (): string[] => s.one('choice-pic').all('pic').filter((i) => !i.hidden).map((i) => i.src);
    expect(pics()).toEqual(['/archery-tile.jpg', '/archery-panel.jpg']);
    s.one('choice-pic').all('pic')[1]!.fire('error');
    expect(pics()).toEqual(['/archery-tile.jpg']);
    s.ui.update(model(bowling, lobbyOf()));
    expect(pics()).toEqual(['/bowling-tile.jpg', '/bowling-panel.jpg']);
  });
  it('shows how to hold the phone when somebody sets theirs up, or when asked', () => {
    const s = open(model(bowling, lobbyOf('Ann')));
    const guide = (): string | null => (s.one('guide').hidden || s.one('choice-guide').hidden ? null : 'guide');
    expect(guide()).toBeNull();
    s.root.button('How to hold your phone').click();
    expect(guide()).toBe('guide');
    s.one('choice-pic').button('Close').click();
    expect(guide()).toBeNull();
    s.update({ settingUp: true });
    expect([guide(), s.one('hold').hidden]).toEqual(['guide', true]);
    s.update({ settingUp: false });
    expect(guide()).toBeNull();
  });
});

describe('the bar', () => {
  const seats = (root: Box): string[] => root.all('seat').map((b) => b.textContent);
  it('shows who sits where, and who waits', () => {
    const l = lobbyOf('Ann');
    expect(seats(open(model(tennis, l)).root)).toEqual(['Ann', 'AI']);
    l.setMode('doubles');
    expect(seats(open(model(tennis, l)).root)).toEqual(['Ann', 'AI', 'AI', 'AI']);
    l.setMode('friends');
    expect(seats(open(model(bowling, l)).root)).toEqual(['Ann', 'Free', 'Free', 'Free']);
    const all = lobbyOf('Ann', 'Ben', 'Cy');
    all.setMode('versus');
    all.setReady('Ann', false);
    all.join('Ben', 'Ben', '1.19', 'tv');
    all.setReady('Ben', true);
    const s = open(model(sword, all));
    expect(seats(s.root)).toEqual(['AnnSetting up\u2026', 'BenAt another screen']);
    expect(s.root.read('bench')).toBe('Bench: Cy');
    all.setDark('tv', true);
    expect(seats(open(model(sword, all)).root)[1]).toBe('BenScreen gone');
  });
  it('has the address to type at home, and the link for friends on the site', () => {
    const home = open(model(tennis, lobbyOf()));
    expect(home.root.read('bar-url')).toBe('http://10.0.0.2/join?room=ABCD');
    expect(home.one('copy').hidden).toBe(true);
    const link = 'https://a.example/?room=ABCD&key=K';
    const site = open(model(tennis, lobbyOf(), { url: 'https://a.example/join?room=ABCD&key=K', link, screenUrl: link }));
    expect([site.root.read('bar-url'), site.one('copy').hidden, site.root.texts().filter((x) => x.includes('a.example'))]).toEqual(['', false, []]);
    const noPicture = open(model(tennis, lobbyOf(), { url: 'https://a.example/join', link, qr: null }));
    expect(noPicture.root.read('bar-url'), 'without a picture the address is all there is').toBe('https://a.example/join');
  });
  it('copies the link, or shows it to be copied by hand', async () => {
    const link = 'https://a.example/?room=ABCD&key=K';
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    vi.stubGlobal('setTimeout', () => 0);
    const s = open(model(tennis, lobbyOf(), { link }));
    s.one('copy').click();
    for (let i = 0; i < 5; i++) await Promise.resolve();
    expect([writeText.mock.calls, s.one('copy').textContent, s.one('bar-link').hidden]).toEqual([[[link]], 'Copied', true]);
    writeText.mockImplementation(() => Promise.reject(new Error('no')));
    s.one('copy').click();
    for (let i = 0; i < 5; i++) await Promise.resolve();
    expect([s.one('bar-link').hidden, s.one('bar-link').value]).toEqual([false, link]);
  });
});

describe('More', () => {
  const opened = (m: SelectorModel) => { const s = open(m); s.one('more-btn').click(); return s; };
  const about = (root: Box): string[] => root.all('more-row').filter((r) => !r.hidden).map((r) => r.all('more-title')[0]!.textContent);
  it('has what is needed rarely, as far as the game has it', () => {
    expect(about(opened(model(tennis, lobbyOf('Ann'))).root)).toEqual(['Calibrate', 'Screen delay', 'Show fps and ping', 'How to hold your phone', 'No phone?', 'Another screen', 'Play online']);
    expect(about(opened(model(bowling, lobbyOf('Ann'), { untimed: true })).root)).toEqual(['Show fps and ping', 'How to hold your phone', 'No phone?', 'Another screen', 'Play online']);
    expect(about(opened(model(tennis, lobbyOf('Ann'), { link: 'https://a.example/?room=ABCD&key=K' })).root)).not.toContain('Play online');
  });
  it('lets the ball wait for swings or not, and says what that is, where they come by the internet or from another screen', () => {
    const title = 'Stand still for swings';
    for (const more of [{ link: 'https://a.example/?room=ABCD&key=K' }, { screens: 1 }]) {
      const s = opened(model(tennis, lobbyOf('Ann', 'Ben'), more));
      const row = s.root.all('more-row').find((r) => r.all('more-title')[0]!.textContent === title)!;
      const pressed = (): string[] => ['Off', 'On'].filter((n) => row.button(n).attributes['aria-pressed'] === 'true');
      expect(row.hidden).toBe(false);
      expect(row.texts().join(' ')).toMatch(/On: the ball stops.*Off: the ball never stops/);
      expect(pressed()).toEqual(['Off']);
      row.button('On').click();
      expect(s.h.onStandStill).toHaveBeenLastCalledWith(true);
      s.update({ ...more, standStill: true });
      expect(pressed()).toEqual(['On']);
      row.button('Off').click();
      expect(s.h.onStandStill).toHaveBeenLastCalledWith(false);
    }
    expect(about(opened(model(tennis, lobbyOf('Ann', 'Ben'))).root), 'everyone at home, at one screen').not.toContain(title);
    expect(about(opened(model(bowling, lobbyOf('Ann', 'Ben'), { untimed: true, screens: 1 })).root)).not.toContain(title);
  });
  it('shows fps and ping or not, in every game', () => {
    for (const game of [tennis, bowling, shell]) {
      const s = opened(model(game, lobbyOf('Ann')));
      const row = s.root.all('more-row').find((r) => r.all('more-title')[0]!.textContent === 'Show fps and ping')!;
      const pressed = (): string[] => ['Off', 'On'].filter((n) => row.button(n).attributes['aria-pressed'] === 'true');
      expect([row.hidden, pressed()]).toEqual([false, ['On']]);
      row.button('Off').click();
      expect(s.h.onShowStats).toHaveBeenLastCalledWith(false);
      s.update({ showStats: false });
      expect(pressed()).toEqual(['Off']);
    }
  });
  it('has the direct line to friends only where they may be elsewhere, and says what it tells them', () => {
    const title = 'Direct line to friends';
    expect(about(opened(model(tennis, lobbyOf('Ann'), { screens: 1 })).root)).not.toContain(title);
    const s = opened(model(tennis, lobbyOf('Ann'), { link: 'https://a.example/?room=ABCD&key=K' }));
    const row = s.root.all('more-row').find((r) => r.all('more-title')[0]!.textContent === title)!;
    expect([row.hidden, row.button('On').attributes['aria-pressed']]).toEqual([false, 'true']);
    expect(row.texts().join(' ')).toContain('internet address');
    row.button('Off').click();
    expect(s.h.onFriendDirect).toHaveBeenLastCalledWith(false);
  });

  it('lets one say whether the Wi-Fi may be kept awake, on the public site only', () => {
    const title = 'Keep the Wi-Fi awake';
    expect(about(opened(model(tennis, lobbyOf('Ann'), { screens: 1 })).root)).not.toContain(title);
    const s = opened(model(tennis, lobbyOf('Ann'), { link: 'https://a.example/?room=ABCD&key=K' }));
    const row = s.root.all('more-row').find((r) => r.all('more-title')[0]!.textContent === title)!;
    expect([row.hidden, row.button('On').attributes['aria-pressed']]).toEqual([false, 'true']);
    expect(row.texts().join(' ')).toContain('does not doze');
    row.button('Off').click();
    expect(s.h.onKeepAwake).toHaveBeenLastCalledWith(false);
  });
  it('closes by its button, by Esc and by a click beside it', () => {
    const s = open(model(tennis, lobbyOf('Ann')));
    expect(s.one('more-over').hidden).toBe(true);
    // Wherever the keys are: a button that has just been disabled lets go of them.
    const esc = (): boolean => window.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }));
    for (const close of [() => s.one('more-over').button('Close').click(), esc, () => { s.one('more-over').fire('click'); }]) {
      s.one('more-btn').click();
      expect(s.one('more-over').hidden).toBe(false);
      s.one('more-over').fire('click', { target: s.one('more-card') });
      expect(s.one('more-over').hidden, 'a click on it').toBe(false);
      close();
      expect([s.one('more-over').hidden, Box.active === s.one('more-btn')]).toEqual([true, true]);
    }
    for (const f of Object.values(s.h)) expect(f).not.toHaveBeenCalled();
  });
  it('listens to Esc only while it is open', () => {
    const s = open(model(tennis, lobbyOf('Ann')));
    const stop = vi.spyOn(Event.prototype, 'stopPropagation');
    window.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }));
    expect(stop).not.toHaveBeenCalled();
    s.one('more-btn').click();
    window.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }));
    window.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }));
    expect(stop).toHaveBeenCalledTimes(1);
    stop.mockRestore();
  });
  it('says when it is the keyboard that it would calibrate', () => {
    const s = opened(model(tennis, lobbyOf('kb-0')));
    expect(s.one('more-over').texts()).toContain('Teach Tennis how you swing. Uses the keyboard: kb-0.');
  });
  it('calibrates the one whom it names, or says why not', () => {
    const s = opened(model(tennis, lobbyOf('Ann', 'Ben')));
    expect(s.one('more-over').texts()).toContain('Teach Tennis how you swing. Uses Ann\u2019s phone.');
    s.root.button('Start calibration').click();
    expect(s.h.onCalibrate).toHaveBeenCalledTimes(1);
    const none = opened(model(tennis, lobbyOf()));
    expect([none.root.button('Start calibration').disabled, none.one('more-over').texts().includes(WORDS.noOne[0])]).toEqual([true, true]);
  });
  it('shows how to hold the phone beside the game', () => {
    const s = opened(model(tennis, lobbyOf('Ann')));
    s.root.button('Show me').click();
    expect([s.one('more-over').hidden, s.one('choice-guide').hidden]).toEqual([true, false]);
  });
  it('tells of other screens, and what a keyboard gives away', () => {
    expect(opened(model(tennis, lobbyOf('Ann'), { screens: 2 })).one('more-over').texts()).toContain('2 other screens are connected');
    expect(opened(model(tennis, lobbyOf('Ann'))).one('more-over').texts()).toContain('Another screen? Open http://10.0.0.2/?room=ABCD on it');
    expect(JSON.stringify(opened(model(shell, lobbyOf('Ann', 'Ben'), { open: true })).one('more-over').texts())).toContain('for all to see');
  });
});

describe('the other language', () => {
  it('changes all of it and keeps what one was at', () => {
    const s = open(model(shell, lobbyOf('Ann')));
    s.root.button('Table').click();
    s.one('wall').scrollTop = 40;
    s.one('more-btn').click();
    s.one('lang').click();
    expect(s.t.lang).toBe('id');
    expect([s.tiles(), s.root.read('choice-name'), s.one('more-over').hidden, s.one('wall').scrollTop]).toEqual([['[Peluru Terakhir]'], 'Peluru Terakhir', false, 40]);
    expect(Box.active).toBe(s.one('lang'));
    s.one('lang').click();
    s.one('more-over').button('Close').click();
    expect(s.tiles()).toEqual(['[Last Shell]']);
    for (const f of Object.values(s.h)) expect(f).not.toHaveBeenCalled();
  });
  it('that was picked elsewhere, as on the board of a game, is taken over with the next change', () => {
    const m = model(tennis, new Lobby());
    const s = open(m);
    s.t.set('id');
    s.ui.update(m);
    expect(s.tiles()[1]).toBe('Bulu tangkis');
  });
});

describe('while a game is made ready', () => {
  const made = (guide: boolean) => {
    const [onGo, onBack] = [vi.fn(), vi.fn()];
    const ui = readyView({ game: bowling, picture: '/x.jpg', guide, onGo, onBack }, new Tongue('en'));
    return { onGo, onBack, ui, root: ui.root as unknown as Box };
  };
  it('one sees which, and can go back', () => {
    const { ui, root, onBack } = made(false);
    ui.note({ key: 'getting', parts: { game: 'Bowling' } });
    expect([root.read('ready-name'), root.read('ready-note'), root.all('guide').length]).toEqual(['Bowling', 'Getting Bowling ready\u2026', 0]);
    root.button('Another game').click();
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(() => root.button('Go')).toThrow();
    ui.shown(); // not on the button: whoever still holds Enter down would go back at once
    expect(Box.active).toBe(root.all('ready-card')[0]);
  });
  it('and the first time how to hold the phone, until one says Go', () => {
    const { ui, root, onGo } = made(true);
    expect(root.all('guide')).toHaveLength(1);
    ui.shown();
    expect(Box.active).toBe(root.button('Go'));
    root.button('Go').click();
    root.button('Go').click();
    expect(onGo).toHaveBeenCalledTimes(1);
  });
});

it('a seat has a short word on why its phone is slow, and the whole of it to look up', () => {
  const l = lobbyOf('Ann', 'Budi');
  const m = model(tennis, l);
  const s = open({ ...m, slots: m.slots.map((c) => (c.kind === 'human' ? { ...c, why: 'appOld' as const } : c)) });
  const seat = s.root.all('seat-human')[0]!;
  expect(seat.texts()).toContain('Old app');
  expect((seat as unknown as { title: string }).title).toContain('Update the app');
  s.update({ slots: m.slots });
  expect(s.root.all('seat-human')[0]!.texts()).not.toContain('Old app');
});

describe('a slow computer', () => {
  const agent = (more: string) => vi.stubGlobal('navigator', { userAgent: `Mozilla/5.0 (Windows NT 10.0) ${more}` });
  const slow = (why: SelectorModel['slow'], lang: 'en' | 'id' = 'en') => open(model(tennis, lobbyOf('Ann'), { slow: why }), lang);
  const cards = (root: Box): Box[] => root.all('more-over').filter((c) => !c.hidden);
  beforeEach(() => agent('Chrome/159.0.0.0 Safari/537.36'));

  it('is told beside the filters, and others hear nothing of it', () => {
    const s = slow(null);
    expect(s.one('slow-note').hidden).toBe(true);
    s.update({ slow: { why: 'card', ask: true } });
    expect([s.one('slow-note').hidden, s.one('slow-text').textContent, s.one('slow-fix').textContent]).toEqual([false, 'Games will run slowly on this computer', 'How to fix it']);
    s.update({ slow: { why: 'match', fps: 14, ask: false } });
    expect([s.one('slow-text').textContent, s.one('slow-fix').textContent]).toEqual(['The last match ran slowly', 'What helps']);
    expect(cards(s.root)).toHaveLength(0);
  });

  it('has short words where all the filters are', () => {
    const s = open(model(tennis, lobbyOf('Ann'), { slow: { why: 'card', ask: false }, games: [...GAMES, ...pretend(4)], lately: ['tennis'] }));
    expect([s.root.all('filter').length, s.one('slow-text').hidden, s.one('slow-fix').textContent]).toEqual([5, true, 'Slow computer']);
  });

  it('gets the steps for its browser', () => {
    const steps = (more: string): string => { agent(more); const s = slow({ why: 'card', ask: false }); s.one('slow-fix').click(); return [...s.root.all('slow-address').map((x) => x.value), ...cards(s.root)[0]!.texts()].join('|'); };
    expect(steps('Chrome/159.0.0.0 Safari/537.36')).toMatch(/^chrome:\/\/settings\/system\|.*Chrome is not using.*Use graphics acceleration when available.*Press Relaunch.*another computer/);
    expect(steps('Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0')).toMatch(/^edge:\/\/settings\/system\|.*Edge is not using.*Close Edge completely/);
    expect(steps('Gecko/20100101 Firefox/153.0')).toMatch(/^about:preferences\|.*Under Performance.*recommended.*Close Firefox completely/);
    expect(steps('Version/26.0 Safari/605.1.15')).toMatch(/^Games will run.*This browser is not using.*open Dolanan in Chrome/);
  });

  it('is asked about once between Start and the match, and may play all the same', () => {
    const s = slow({ why: 'card', ask: true });
    const start = s.root.all('start')[0]!;
    start.click();
    expect([cards(s.root).length, s.h.onStart.mock.calls.length, s.h.onSlowTold.mock.calls.length]).toEqual([1, 0, 1]);
    s.root.button('Play anyway').click();
    expect([cards(s.root).length, s.h.onStart.mock.calls.length]).toEqual([0, 1]);
    s.update({ slow: { why: 'card', ask: false } });
    start.click();
    expect([cards(s.root).length, s.h.onStart.mock.calls.length]).toEqual([0, 2]);
  });

  it('may also go back to the lobby from there, and has no such button when it was only looked up', () => {
    const s = slow({ why: 'card', ask: true });
    s.root.all('start')[0]!.click();
    window.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }));
    expect([cards(s.root).length, s.h.onStart.mock.calls.length]).toEqual([0, 0]);
    s.one('slow-fix').click();
    expect(cards(s.root)[0]!.texts()).not.toContain('Play anyway');
  });

  it('hears what helps once it is back from a slow match, by itself only the first time', () => {
    const s = slow({ why: 'match', fps: 14, ask: true });
    expect(cards(s.root)).toHaveLength(0);
    s.ui.shown(true);
    expect(cards(s.root)[0]!.texts().join(' ')).toMatch(/That match ran slowly.*managed 14 pictures a second.*Plug in the charger/);
    expect(s.h.onSlowTold).toHaveBeenCalledTimes(1);
    cards(s.root)[0]!.button('Close').click();
    s.update({ slow: { why: 'match', fps: 14, ask: false } });
    s.ui.shown(true);
    expect(cards(s.root)).toHaveLength(0);
    s.root.all('start')[0]!.click();
    expect(s.h.onStart, 'a weak computer is not asked before a match').toHaveBeenCalledTimes(1);
  });

  it('may also have an unsteady connection: that is told in the same place, and what helps', () => {
    const s = slow({ why: 'line', ms: 118, ask: true });
    expect([s.one('slow-text').textContent, s.one('slow-fix').textContent]).toEqual(['This computer\u2019s connection is unsteady', 'What helps']);
    s.root.all('start')[0]!.click();
    expect([cards(s.root).length, s.h.onStart.mock.calls.length], 'nobody is held up by it').toEqual([0, 1]);
    s.ui.shown(true);
    const text = cards(s.root)[0]!.texts().join(' ');
    expect(text).toMatch(/connection is unsteady.*118 ms.*closer to the router.*downloads.*charger/);
    expect(text).not.toContain('terminal');
    expect(s.h.onSlowTold).toHaveBeenCalledTimes(1);
  });

  it('... on Linux with the words that keep the Wi-Fi awake', () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/159.0.0.0 Safari/537.36' });
    const s = slow({ why: 'line', ms: 118, ask: false });
    s.one('slow-fix').click();
    expect(s.root.all('slow-address').map((x) => x.value)).toEqual([expect.stringContaining('wifi.powersave = 2')]);
  });

  it('hears nothing by itself when it comes back from anywhere but a match', () => {
    for (const why of [{ why: 'line', ms: 118, ask: true }, { why: 'match', fps: 14, ask: true }] as const) {
      const s = slow(why);
      s.ui.shown();
      expect([cards(s.root).length, s.h.onSlowTold.mock.calls.length]).toEqual([0, 0]);
    }
  });

  it('stays open in the other language, and can still go on from there', () => {
    const s = slow({ why: 'card', ask: true });
    s.root.all('start')[0]!.click();
    s.t.set('id');
    s.update({ slow: { why: 'card', ask: false } });
    expect(cards(s.root)).toHaveLength(1);
    expect(cards(s.root)[0]!.texts()).toContain('Nyalakan \u201cGunakan akselerasi grafis jika tersedia\u201d');
    s.root.button('Tetap main').click();
    expect(s.h.onStart).toHaveBeenCalledTimes(1);
  });
});
