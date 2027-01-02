import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Game } from '../../src/core/game.ts';
import { gameConfigFrom, modeForGame } from '../../src/core/helpers.ts';
import { Tongue, type Say, type Words } from '../../src/core/lang.ts';
import type { Lobby, Mode, Special } from '../../src/core/lobby.ts';
import { readyView, selectorView, type SelectorModel } from '../../src/core/selector.ts';
import { friendView, messageView, resultsView, warningView, type FriendModel } from '../../src/core/ui.ts';
import { titleView } from '../../src/core/title.ts';
import { WORDS } from '../../src/core/words.ts';
import { GAME_NAMES, GAMES, shell, tennis } from '../../src/games/index.ts';
import type { OnlineState } from '../../src/shared/protocol.ts';
import { Box, page } from '../games/shell/page.ts';
import { handlers } from './selectorHandlers.ts';
import { lobbyOf, model } from './selectorModel.ts';

const fetched = vi.fn(() => Promise.resolve({ ok: true }));
beforeEach(() => {
  page();
  vi.stubGlobal('fetch', fetched);
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  fetched.mockClear();
});
afterEach(() => { vi.unstubAllGlobals(); });

const box = (n: unknown): Box => n as Box;
const holes = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();

it('every sentence is there twice, with the same parts', () => {
  for (const [key, [en, id]] of Object.entries(WORDS)) {
    expect(en.length * id.length, key).toBeGreaterThan(0);
    expect([...new Set(holes(id))], key).toEqual([...new Set(holes(en))]);
  }
});

/** What a sport says itself, in English where it has no other words. */
function own(g: Game): string[] {
  const { indonesian: i } = g;
  const special = i.special ?? g.special;
  return [i.name, i.line, g.lengthTitle ?? '', ...g.lengths.map((l) => l.label), ...(special ? [special.title, special.off, ...(special.on ? [special.on] : []), ...(g.special?.foes?.map((f) => f.name) ?? []), ...(special.more ? [special.more] : []), ...(special.friends ? [special.friends] : [])] : []), ...(i.guide ?? g.guide?.map((s) => s.text) ?? [])];
}
/** Those that are called the same in both languages say nothing of it. */
const names = GAMES.filter((g) => g.indonesian.name !== g.name).map((g) => g.name);
const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const INDONESIAN = Object.values(WORDS as Words).map(([, id]) => new RegExp(`^${id.split(/\{\w+\}/).map(escaped).join('([^]+)')}$`));
/** Only names, numbers, addresses and signs. */
const NO_WORDS = new Set(['Ann', 'Ben', 'Cy', 'ABCD', 'http://10.0.0.2/join?room=ABCD', '\u2014', '\u2212', '+', '\u2026', 'ID', 'EN']);

/** The texts of `root` that are not in Indonesian. An English name of a sport in the middle of a sentence is one too. */
function foreign(root: Box, sports: readonly Game[]): string[] {
  const said = new Set([...NO_WORDS, 'Dolanan', ...GAMES.map((g) => g.indonesian.name), ...sports.flatMap(own)]);
  return root.texts().filter((t) => !said.has(t) && !/^\d+$/.test(t) && (!INDONESIAN.some((r) => r.test(t)) || names.some((n) => t.includes(n))));
}

const picture = (id: string): string => `/${id}.jpg`;
/** All of it, with More open. */
function shownIn(lang: 'en' | 'id', m: SelectorModel, h = handlers()): { root: Box; update(m: SelectorModel): void } {
  const ui = selectorView(h, picture, new Tongue(lang));
  ui.update(m);
  box(ui.root).all('more-btn')[0]!.click();
  return { root: box(ui.root), update: ui.update };
}

const MODES: Mode[] = ['solo', 'solo2', 'versus', 'doubles', 'friends'];
const ONLINE: OnlineState[] = [
  { state: 'off' }, { state: 'starting' }, { state: 'on', url: 'http://10.0.0.2/join?room=ABCD' },
  ...(['missing', 'failed', 'slow', 'address', 'ended', 'elsewhere', 'dev'] as const).map((why): OnlineState => ({ state: 'off', why })),
];

describe('the lobby in Indonesian', () => {
  const shown = (m: SelectorModel): Box => shownIn('id', m).root;
  it('has no English in it but the sports\u2019 own words, whichever is chosen, however it is played', () => {
    for (const g of GAMES) {
      for (const mode of MODES) {
        for (const people of [[], ['Ann'], ['Ann', 'Ben'], ['Ann', 'Ben', 'Cy']]) {
          const l = lobbyOf(...people);
          l.setMode(mode);
          expect(foreign(shown(model(g, l)), [g]), `${g.id} ${mode} ${people.length}`).toEqual([]);
        }
      }
    }
  });
  it('and none for whom the match waits', () => {
    const states: ((l: Lobby) => void)[] = [
      (l) => l.setReady('Ann', false), (l) => l.join('Ann', 'Ann', '1.11', 's1'),
      (l) => { l.join('Ann', 'Ann', '1.11', 's1'); l.setReady('Ann', true); l.setDark('s1', true); },
      (l) => { l.join('Ann', 'Ann', '1.0'); l.setReady('Ann', true); }, (l) => l.leave('Ann'),
    ];
    for (const g of GAMES) for (const [i, set] of states.entries()) {
      const l = lobbyOf('Ann');
      set(l);
      expect(foreign(shown(model(g, l)), [g]), `${g.id} ${i}`).toEqual([]);
    }
  });
  it('nor while a sport loads or cannot be loaded, without a room, with other screens, or for a link', () => {
    const say = (key: string): Say => ({ key, parts: { game: 'Bowling' } });
    const more: Partial<SelectorModel>[] = [
      ...['getting', 'retrying'].map((k) => ({ note: say(k) })), { room: null, url: null, qr: null, screenUrl: null }, { screens: 1 }, { screens: 2 }, ...ONLINE.map((online) => ({ online })),
    ];
    for (const m of more) expect(foreign(shown(model(tennis, lobbyOf('Ann'), m)), [tennis]), JSON.stringify(m)).toEqual([]);
  });
  it('nor on the public site, where a link stands ready and nothing is to be typed or opened', () => {
    const [url, link] = ['https://a.example/join?room=ABCD&key=K', 'https://a.example/?room=ABCD&key=K'];
    for (const screens of [0, 1]) {
      const root = shown(model(tennis, lobbyOf('Ann'), { url, link, screenUrl: link, screens }));
      expect(foreign(root, [tennis])).toEqual([]);
      expect(root.texts()).toContain(WORDS.copyFriends[1]);
      if (screens === 0) expect(root.texts()).toContain(WORDS.farFriend[1]);
      expect(root.texts().filter((t) => t.includes('a.example'))).toEqual([]);
      expect(root.all('bar-link')[0]!.value).toBe(link);
    }
    expect(shown(model(tennis, lobbyOf('Ann'), { url, link, kept: true })).all('kept')[0]!.hidden).toBe(false);
    expect(shown(model(tennis, lobbyOf('Ann'))).all('kept')[0]!.hidden, 'at home there is no such page').toBe(true);
    expect(shown(model(tennis, lobbyOf('Ann'), { url, link, qr: null })).texts(), 'without a picture the address is all there is').toContain(url);
  });
  it('nor in the guide to the items, wherever one looks in it', () => {
    const g = GAMES.find((x) => x.id === 'badminton')!;
    const root = shown({ ...model(g, lobbyOf('Ann')), special: { chosen: true } });
    root.all('items-how')[0]!.click();
    for (const tab of ['Dasar', 'Item', 'Pukulan dahsyat']) {
      root.button(tab).click();
      const card = root.all('items-over')[0]!;
      expect(foreign(card, [g]).filter((x) => !/^\d\. $/.test(x)), tab).toEqual([]);
      for (const b of card.all('item-tile')) { b.click(); expect(foreign(card, [g])).toEqual([]); }
    }
  });
  it('nor while a game is made ready', () => {
    for (const g of GAMES) for (const guide of [true, false]) {
      const ui = readyView({ game: g, picture: picture(g.id), guide, onGo: () => {}, onBack: () => {} }, new Tongue('id'));
      for (const key of ['getting', 'retrying']) {
        ui.note({ key, parts: { game: g.name } });
        expect(foreign(box(ui.root), [g]), g.id).toEqual([]);
      }
    }
  });
  it('would find some', () => {
    expect(foreign(shownIn('en', model(shell, lobbyOf('Ann'))).root, [shell])).toEqual(expect.arrayContaining(['Scan with your phone', 'Start match', 'Last Shell', 'Play', 'Three rounds', 'Show me']));
  });
});

it('the title, the messages and the button below the results are in Indonesian too', () => {
  const t = new Tongue('id');
  expect(foreign(box(titleView(() => {}, {}, t)), []).filter((x) => !['Dolanan', 'GitHub'].includes(x))).toEqual([]);
  const site = box(titleView(() => {}, { kept: true }, t));
  expect(site.button(WORDS.start[1]).hidden).toBe(false);
  expect(site.texts()).toContain(WORDS.whatKept[1]);
  const phone = box(titleView(() => {}, { kept: true, phone: true }, t));
  expect(foreign(phone, []).filter((x) => !['Dolanan', 'GitHub'].includes(x))).toEqual([]);
  expect(phone.texts()).toContain(WORDS.needsScreen[1]);
  expect(phone.texts()).not.toContain(WORDS.start[1]);
  expect(foreign(box(messageView(t.say('gone'))), [])).toEqual([]);
  const next = vi.fn();
  const ended = box(messageView(t.say('hostGone'), { label: t.say('newGame'), onClick: next }));
  expect(foreign(ended, [])).toEqual([]);
  ended.button(WORDS.newGame[1]).click();
  expect(next).toHaveBeenCalledTimes(1);
  expect(box(resultsView('Ann', '3 - 1', () => {}, undefined, t).root).button('Main lagi').hidden).toBe(false);
});

it('the title leaves the game in sight: all it says stands in a band, but for the language', () => {
  const t = new Tongue('en');
  const start = vi.fn();
  const root = box(titleView(start, { kept: true }, t));
  expect(root.classList.contains('front')).toBe(true);
  const [band] = root.all('band');
  expect(band!.all('front-go').map((b) => [b.tag, b.textContent])).toEqual([['button', 'Start']]);
  expect(band!.all('wordmark')).toHaveLength(1);
  for (const text of [WORDS.tagline[0], WORDS.app[0], WORDS.whatKept[0]]) expect(band!.texts()).toContain(text);
  expect([band!.all('lang').length, root.all('lang').length]).toEqual([0, 1]);
  band!.all('front-go')[0]!.click();
  expect(start).toHaveBeenCalledTimes(1);
  expect(box(titleView(start, {}, t)).texts()).not.toContain(WORDS.whatKept[0]);
  const phone = box(titleView(start, { kept: true, phone: true }, t));
  expect([phone.all('front-go').length, phone.texts().includes(WORDS.needsScreen[0])]).toEqual([0, true]);
});

it('a dark game has a word before it, in either language', () => {
  expect(GAMES.filter((g) => g.warning).map((g) => g.id)).toEqual(['shell']);
  for (const [lang, i] of [['en', 0], ['id', 1]] as const) {
    const [go, back] = [vi.fn(), vi.fn()];
    const t = new Tongue(lang);
    const root = box(warningView({ game: shell, onGo: go, onBack: back }, t));
    expect(root.texts()).toContain(shell.warning![i]);
    if (lang === 'id') expect(foreign(root, [shell]).filter((x) => x !== shell.warning![1])).toEqual([]);
    root.button(WORDS.playIt[i]).click();
    expect([go.mock.calls.length, back.mock.calls.length]).toEqual([1, 0]);
    root.button(WORDS.otherGame[i]).click();
    expect([go.mock.calls.length, back.mock.calls.length]).toEqual([1, 1]);
  }
});

describe('the lobby at another screen', () => {
  const at = (more: Partial<FriendModel> = {}): FriendModel => ({
    room: 'ABCD', url: null, qr: 'data:', players: [{ name: 'Ann', slot: 0, here: true }, { name: 'Ben', slot: 2, here: false }], sport: shell, mode: 'solo', screenDelay: 0, showStats: true, direct: true, unsteady: false, lost: false, ...more,
  });
  it('says when that screen\u2019s own connection is unsteady, and what helps; but first that there is none', () => {
    const ui = friendView(() => {}, () => {}, () => {}, new Tongue('en'));
    const reason = () => (ui.root as unknown as Box).all('reason')[0]!.textContent;
    ui.update(at({ unsteady: true }));
    expect(reason()).toBe('This computer\u2019s connection is unsteady. Move closer to the router, or use a cable.');
    ui.update(at({ unsteady: true, lost: true }));
    expect(reason()).not.toContain('unsteady');
  });
  it('is in its own language', () => {
    for (const g of GAMES) for (const mode of MODES) for (const lost of [true, false]) {
      const ui = friendView(() => {}, () => {}, () => {}, new Tongue('id'));
      ui.update(at({ sport: g, mode, lost }));
      const line = `${g.indonesian.name}, ${WORDS[mode][1]}`;
      expect(foreign(box(ui.root), [g]).filter((x) => x !== line), g.id + mode).toEqual([]);
      expect(box(ui.root).read('line')).toBe(line);
    }
  });
  it('says nothing of a sport it does not know of yet, and changes its language where it stands', () => {
    const t = new Tongue('en');
    const ui = friendView(() => {}, () => {}, () => {}, t);
    ui.update(at({ sport: null, mode: null }));
    expect(box(ui.root).read('line')).toBe('');
    ui.update(at());
    expect(box(ui.root).read('line')).toBe('Last Shell, Solo');
    box(ui.root).all('lang')[0]!.click();
    expect([t.lang, box(ui.root).read('line')]).toEqual(['id', 'Peluru Terakhir, Solo']);
    t.set('en'); // at the table, during the match
    ui.update(at());
    expect(foreign(box(ui.root), [shell])).toContain('Scan with your phone');
  });
});

describe('the ways to play', () => {
  const ways = (g: Game, lang: 'en' | 'id'): string[] => {
    const { root } = shownIn(lang, model(g, lobbyOf('Ann')));
    const s = lang === 'id' ? g.indonesian.special ?? g.special! : g.special!;
    return root.all('rows')[0]!.children.at(-1)!.texts().filter((t) => [s.off, s.on, s.more, s.friends].includes(t));
  };
  it('are three for Last Shell and two for the others, in both languages', () => {
    expect(ways(shell, 'en')).toEqual(['Three rounds', 'Last round only', 'Challenge']);
    expect(ways(shell, 'id')).toEqual(['Tiga babak', 'Babak terakhir saja', 'Tantangan']);
    for (const g of GAMES) if (g !== shell && g.special?.on) expect(ways(g, 'en'), g.id).toEqual([g.special.off, g.special.on]);
  });
  it('are its opponents in boxing, for one player; and it says what beats whoever is chosen', () => {
    const g = GAMES.find((x) => x.id === 'boxing')!, l = lobbyOf('Ann');
    const shown = (lang: 'en' | 'id', chosen: Special): Box => shownIn(lang, { ...model(g, l), special: { chosen } }).root;
    const rows = (lang: 'en' | 'id'): string[] => shown(lang, false).all('rows')[0]!.children.at(-1)!.texts();
    expect(rows('en')).toEqual(expect.arrayContaining(['Rival', 'Basic', 'Sari', 'Bima', 'Rani', 'All 3']));
    expect(rows('id')).toEqual(expect.arrayContaining(['Lawan', 'Biasa', 'Sari', 'Bima', 'Rani', 'Semua']));
    expect(shown('en', false).read('choice-line')).toBe(g.line);
    expect(shown('en', 'foe-bima').read('choice-line')).toContain('Slow');
    expect(shown('id', 'foe-bima').read('choice-line')).toContain('Lambat');
    expect(shown('id', 'more').read('choice-line')).toContain('satu per satu');
    for (const [chosen, cfg] of [['foe-rani', { foe: 'rani' }], ['more', { challenge: true }]] as const) { l.special = chosen; expect(gameConfigFrom(l, 1, 0, g.special)).toMatchObject(cfg); }
    l.special = 'foe-rani';
    l.setMode('versus');
    expect(gameConfigFrom(l, 1, 0, g.special), 'two people box each other').not.toHaveProperty('foe');
  });
  it('badminton has a guide to its items while they are on, and what matters more is said below it', () => {
    const g = GAMES.find((x) => x.id === 'badminton')!;
    const shown = (g: Game, more: Partial<SelectorModel>): Box => shownIn('id', { ...model(g, lobbyOf('Ann')), ...more }).root;
    const on = { special: { chosen: true as const } };
    expect(shown(g, {}).read('items-how')).toBeNull();
    expect(shown(g, on).read('items-how')).toBe('Cara pakai item');
    expect(shown(shell, on).read('items-how'), 'only where there are items').toBeNull();
    const lost = shown(g, { ...on, note: { key: 'lost' } });
    expect([lost.read('items-how'), lost.read('reason')]).toEqual(['Cara pakai item', WORDS.lost[1]]);
  });
  it('friends have two of their own in Last Shell, and it tells which was picked', () => {
    const l = lobbyOf('Ann', 'Ben');
    l.setMode('friends');
    for (const [lang, texts] of [['en', ['Three rounds', 'With the stall']], ['id', ['Tiga babak', 'Dengan warung']]] as const) {
      const h = handlers();
      const ui = shownIn(lang, model(shell, lobbyOf('Ann')), h);
      ui.update(model(shell, l)); // the choice changes with the number of players
      const all = box(ui.root).texts();
      for (const t of texts) expect(all).toContain(t);
      for (const s of [shell.special!, shell.indonesian.special!]) for (const t of [s.on, s.more]) expect(all).not.toContain(t);
      box(ui.root).button(texts[1]).click();
      expect(h.onSpecial.mock.calls).toEqual([['friends']]);
    }
  });
  it('the third one tells that it was picked', () => {
    const h = handlers();
    const ui = shownIn('en', model(shell, lobbyOf('Ann')), h);
    box(ui.root).button('Challenge').click();
    expect(h.onSpecial.mock.calls).toEqual([['more']]);
  });
});

describe('the button for the other language', () => {
  const pressed = (root: Box): string[] => [...root.all('tile'), ...root.all('choice-btn')].filter((b) => b.attributes['aria-pressed'] === 'true').map((b) => b.textContent);
  it('changes every word at once, keeps all that was chosen, and does nothing else', () => {
    const h = handlers();
    const l = lobbyOf('Ann');
    l.difficulty = 'hard';
    const { root } = shownIn('en', { ...model(shell, l), special: { chosen: true }, difficulty: 'hard' as const, screens: 1, online: { state: 'starting' } as const, note: { key: 'getting', parts: { game: 'Bowling' } } }, h);
    expect(pressed(root)).toEqual(['Last Shell', 'Solo', 'Hard', 'Last round only']);
    fetched.mockClear();
    root.all('lang')[0]!.click();
    expect(pressed(root)).toEqual(['Peluru Terakhir', 'Solo', 'Sulit', 'Babak terakhir saja']);
    expect(foreign(root, [shell])).toEqual([]);
    expect(root.read('reason')).toBe('Menyiapkan Boling\u2026');
    root.all('lang')[0]!.click();
    expect(pressed(root)).toEqual(['Last Shell', 'Solo', 'Hard', 'Last round only']);
    for (const [name, f] of Object.entries(h)) expect(f, name).not.toHaveBeenCalled();
    expect(fetched).not.toHaveBeenCalled();
  });
  it('leaves buttons that work', () => {
    const h = handlers();
    const { root } = shownIn('en', model(tennis, lobbyOf('Ann')), h);
    root.all('lang')[0]!.click();
    root.button('Bulu tangkis').click();
    root.button('Mulai main').click();
    expect([h.onGame.mock.calls, h.onStart.mock.calls.length]).toEqual([[['badminton']], 1]);
  });
  it('is on the title as well', () => {
    const t = new Tongue('en');
    const start = vi.fn();
    const root = box(titleView(start, {}, t));
    root.button('Start');
    root.all('lang')[0]!.click();
    root.button('Mulai').click();
    expect([t.lang, start.mock.calls.length]).toEqual(['id', 1]);
  });
});

it('Last Shell is for one, or for up to four against each other', () => {
  expect(modeForGame('versus', false, shell.each === true, shell.two === true)).toBe('friends');
});

it('the names of the sports are known where a sentence has one in it', () => {
  expect(new Tongue('id').say({ key: 'retrying', parts: { game: 'Tennis' } }, GAME_NAMES)).toBe('Tenis gagal dimuat.\nMencoba lagi\u2026');
});
