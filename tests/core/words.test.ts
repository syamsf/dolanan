import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Game } from '../../src/core/game.ts';
import { mayStart, modeForGame, slotCards, specialNow } from '../../src/core/helpers.ts';
import { Tongue, type Say, type Words } from '../../src/core/lang.ts';
import { Lobby, type Mode } from '../../src/core/lobby.ts';
import { friendView, lobbyView, messageView, resultsView, warningView, type FriendModel, type LobbyModel } from '../../src/core/ui.ts';
import { titleView } from '../../src/core/title.ts';
import { WORDS } from '../../src/core/words.ts';
import { GAME_NAMES, GAMES, shell, tennis } from '../../src/games/index.ts';
import type { OnlineState } from '../../src/shared/protocol.ts';
import { Box, page } from '../games/shell/page.ts';

const fetched = vi.fn(() => Promise.resolve({ ok: true }));
beforeEach(() => {
  page();
  vi.stubGlobal('fetch', fetched);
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
  return [i.name, g.lengthTitle ?? '', ...g.lengths.map((l) => l.label), ...(special ? [special.title, special.off, special.on, ...(special.more ? [special.more] : []), ...(special.friends ? [special.friends] : [])] : []), ...(i.guide ?? g.guide?.map((s) => s.text) ?? [])];
}
const names = GAMES.map((g) => g.name);
const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const INDONESIAN = Object.values(WORDS as Words).map(([, id]) => new RegExp(`^${id.split(/\{\w+\}/).map(escaped).join('([^]+)')}$`));
/** Only names, numbers, addresses and signs. */
const NO_WORDS = new Set(['Ann', 'Ben', 'Cy', 'ABCD', 'http://10.0.0.2/join?room=ABCD', '\u2014', '\u2212', '+', '\u2026', 'ID', 'EN']);

/** The texts of `root` that are not in Indonesian. An English name of a sport in the middle of a sentence is one too. */
function foreign(root: Box, sports: readonly Game[]): string[] {
  const said = new Set([...NO_WORDS, ...GAMES.map((g) => g.indonesian.name), ...sports.flatMap(own)]);
  return root.texts().filter((t) => !said.has(t) && (!INDONESIAN.some((r) => r.test(t)) || names.some((n) => t.includes(n))));
}

const handlers = () => ({ onMode: vi.fn(), onDifficulty: vi.fn(), onGame: vi.fn(), onLength: vi.fn(), onSpecial: vi.fn(), onScreenDelay: vi.fn(), onMeasure: vi.fn(), onStart: vi.fn(), onOnline: vi.fn() });

function lobbyOf(...people: string[]): Lobby {
  const l = new Lobby();
  for (const n of people) { l.join(n, n, '1.11'); l.setReady(n, true); }
  return l;
}

function model(game: Game, lobby: Lobby, more: Partial<LobbyModel> = {}): LobbyModel {
  lobby.setGame(game.id, game.defaultLength);
  lobby.setMode(modeForGame(lobby.mode, game.soloPair === true, game.each === true, game.two === true));
  return {
    room: 'ABCD', url: 'http://10.0.0.2/join?room=ABCD', qr: 'data:', mode: lobby.mode, difficulty: lobby.difficulty,
    games: GAMES, gameId: game.id, sport: game, lengths: game.lengths, lengthTitle: game.lengthTitle, length: lobby.length,
    ...(game.special && specialNow(lobby, game.special).offered ? { special: { chosen: lobby.special } } : {}),
    slots: slotCards(lobby, () => 20), bench: lobby.bench().map((p) => p.name), canStart: mayStart(lobby, game, null),
    calibrate: game.calibration !== undefined, pair: game.soloPair === true, each: game.each === true, two: game.two === true,
    untimed: false, note: null, screenDelay: 40, screenUrl: 'http://10.0.0.2/?room=ABCD', screens: 0, online: { state: 'off' }, ...more,
  };
}

const MODES: Mode[] = ['solo', 'solo2', 'versus', 'doubles', 'friends'];
const ONLINE: OnlineState[] = [
  { state: 'off' }, { state: 'starting' }, { state: 'on', url: 'http://10.0.0.2/join?room=ABCD' },
  ...(['missing', 'failed', 'slow', 'address', 'ended', 'elsewhere', 'dev'] as const).map((why): OnlineState => ({ state: 'off', why })),
];

describe('the lobby in Indonesian', () => {
  const shown = (m: LobbyModel): Box => {
    const ui = lobbyView(handlers(), new Tongue('id'));
    ui.update(m);
    return box(ui.root);
  };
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
    const more: Partial<LobbyModel>[] = [
      ...['getting', 'notLoaded', 'retrying'].map((k) => ({ note: say(k) })), { room: null, url: null, qr: null, screenUrl: null }, { screens: 1 }, { screens: 2 }, ...ONLINE.map((online) => ({ online })),
    ];
    for (const m of more) expect(foreign(shown(model(tennis, lobbyOf('Ann'), m)), [tennis]), JSON.stringify(m)).toEqual([]);
  });
  it('nor on the public site, where a link stands ready and nothing is to be typed or opened', () => {
    const [url, link] = ['https://a.example/join?room=ABCD&key=K', 'https://a.example/?room=ABCD&key=K'];
    for (const screens of [0, 1]) {
      const root = shown(model(tennis, lobbyOf('Ann'), { url, link, screenUrl: link, screens }));
      expect(foreign(root, [tennis])).toEqual([]);
      expect(root.texts()).toContain(WORDS.farFriend[1]);
      expect(root.texts().filter((t) => t.includes('a.example'))).toEqual([]);
      expect(root.all('link')[0]!.value).toBe(link);
      expect([root.button(WORDS.online[1]).hidden, root.button(WORDS.stop[1]).hidden, root.button(WORDS.copy[1]).hidden]).toEqual([true, true, false]);
    }
    expect(shown(model(tennis, lobbyOf('Ann'), { url, link, kept: true })).texts()).toContain(WORDS.whatKept[1]);
    expect(shown(model(tennis, lobbyOf('Ann'))).texts(), 'at home there is no such page').not.toContain(WORDS.whatKept[1]);
    expect(shown(model(tennis, lobbyOf('Ann'), { url, link, qr: null })).texts(), 'without a picture the address is all there is').toContain(url);
  });
  it('would find some', () => {
    const ui = lobbyView(handlers(), new Tongue('en'));
    ui.update(model(shell, lobbyOf('Ann')));
    expect(foreign(box(ui.root), [shell])).toEqual(expect.arrayContaining(['Scan to join', 'Start match', 'Last Shell', 'Play', 'Three rounds']));
  });
});

it('the title, the messages and the button below the results are in Indonesian too', () => {
  const t = new Tongue('id');
  expect(foreign(box(titleView(() => {}, {}, t)), []).filter((x) => x !== 'Dolanan')).toEqual([]);
  const site = box(titleView(() => {}, { kept: true }, t));
  expect(site.button(WORDS.start[1]).hidden).toBe(false);
  expect(site.texts()).toContain(WORDS.whatKept[1]);
  const phone = box(titleView(() => {}, { kept: true, phone: true }, t));
  expect(foreign(phone, []).filter((x) => x !== 'Dolanan')).toEqual([]);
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
  expect(band!.all('go').map((b) => [b.tag, b.textContent])).toEqual([['button', 'Start']]);
  expect(band!.all('wordmark')).toHaveLength(1);
  for (const text of [WORDS.tagline[0], WORDS.app[0], WORDS.whatKept[0]]) expect(band!.texts()).toContain(text);
  expect([band!.all('lang').length, root.all('lang').length]).toEqual([0, 1]);
  band!.all('go')[0]!.click();
  expect(start).toHaveBeenCalledTimes(1);
  expect(box(titleView(start, {}, t)).texts()).not.toContain(WORDS.whatKept[0]);
  const phone = box(titleView(start, { kept: true, phone: true }, t));
  expect([phone.all('go').length, phone.texts().includes(WORDS.needsScreen[0])]).toEqual([0, true]);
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
    room: 'ABCD', url: null, qr: 'data:', players: [{ name: 'Ann', slot: 0, here: true }, { name: 'Ben', slot: 2, here: false }], sport: shell, mode: 'solo', screenDelay: 0, lost: false, ...more,
  });
  it('is in its own language', () => {
    for (const g of GAMES) for (const mode of MODES) for (const lost of [true, false]) {
      const ui = friendView(() => {}, new Tongue('id'));
      ui.update(at({ sport: g, mode, lost }));
      const line = `${g.indonesian.name}, ${WORDS[mode][1]}`;
      expect(foreign(box(ui.root), [g]).filter((x) => x !== line), g.id + mode).toEqual([]);
      expect(box(ui.root).read('line')).toBe(line);
    }
  });
  it('says nothing of a sport it does not know of yet, and changes its language where it stands', () => {
    const t = new Tongue('en');
    const ui = friendView(() => {}, t);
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
    const ui = lobbyView(handlers(), new Tongue(lang));
    ui.update(model(g, lobbyOf('Ann')));
    const s = lang === 'id' ? g.indonesian.special ?? g.special! : g.special!;
    const all = box(ui.root).texts();
    const from = all.indexOf(s.title) + 1;
    return all.slice(from, from + 4).filter((t) => [s.off, s.on, s.more, s.friends].includes(t));
  };
  it('are three for Last Shell and two for the others, in both languages', () => {
    expect(ways(shell, 'en')).toEqual(['Three rounds', 'Last round only', 'Challenge']);
    expect(ways(shell, 'id')).toEqual(['Tiga babak', 'Babak terakhir saja', 'Tantangan']);
    for (const g of GAMES) if (g !== shell && g.special) expect(ways(g, 'en'), g.id).toEqual([g.special.off, g.special.on]);
  });
  it('friends have two of their own in Last Shell, and it tells which was picked', () => {
    const l = lobbyOf('Ann', 'Ben');
    l.setMode('friends');
    for (const [lang, texts] of [['en', ['Three rounds', 'With the stall']], ['id', ['Tiga babak', 'Dengan warung']]] as const) {
      const h = handlers();
      const ui = lobbyView(h, new Tongue(lang));
      ui.update(model(shell, lobbyOf('Ann')));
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
    const ui = lobbyView(h, new Tongue('en'));
    ui.update(model(shell, lobbyOf('Ann')));
    box(ui.root).button('Challenge').click();
    expect(h.onSpecial.mock.calls).toEqual([['more']]);
  });
});

describe('the button for the other language', () => {
  const pressed = (root: Box): string[] => root.all('on').filter((b) => b.tag === 'button').map((b) => b.textContent);
  it('changes every word at once, keeps all that was chosen, and does nothing else', () => {
    const t = new Tongue('en');
    const h = handlers();
    const l = lobbyOf('Ann');
    l.difficulty = 'hard';
    const ui = lobbyView(h, t);
    const m = { ...model(shell, l), special: { chosen: true }, difficulty: 'hard' as const, screens: 1, online: { state: 'starting' } as const, note: { key: 'getting', parts: { game: 'Bowling' } } };
    ui.update(m);
    const root = box(ui.root);
    expect(pressed(root)).toEqual(['Last Shell', 'Solo', 'Hard', 'Last round only']);
    fetched.mockClear();
    root.all('lang')[0]!.click();
    expect(t.lang).toBe('id');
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
    const ui = lobbyView(h, new Tongue('en'));
    ui.update(model(tennis, lobbyOf('Ann')));
    box(ui.root).all('lang')[0]!.click();
    box(ui.root).button('Bulu tangkis').click();
    box(ui.root).button('Mulai main').click();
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

it('Last Shell is for one, or for up to four against each other, and says what a keyboard gives away', () => {
  const ui = lobbyView(handlers(), new Tongue('en'));
  const text = (m: LobbyModel): string => { ui.update(m); return JSON.stringify(box(ui.root).all('hint').map((h) => h.textContent)); };
  expect(modeForGame('versus', false, shell.each === true, shell.two === true)).toBe('friends');
  expect(text(model(shell, lobbyOf('Ann')))).not.toContain('for all to see');
  expect(text(model(shell, lobbyOf('Ann', 'Ben'), { open: true }))).toContain('what you look at is on the screen for all to see');
});

it('the names of the sports are known where a sentence has one in it', () => {
  expect(new Tongue('id').say({ key: 'retrying', parts: { game: 'Tennis' } }, GAME_NAMES)).toBe('Tenis gagal dimuat.\nMencoba lagi\u2026');
});
