import { BLADE } from '../shared/logo.ts';
import type { OnlineState } from '../shared/protocol.ts';
import type { Game } from './game.ts';
import { guideView } from './guide/view.ts';
import { isFull, lineOf, namesOf, sayOf, seatsOf, waysOf, withItems, type SlotCard, type Sport } from './helpers.ts';
import { KINDS, sportOf } from './items.ts';
import { howCard, howSteps } from './howTo.ts';
import { itemsCard, type GuideAt, type GuidePicture } from './itemsCard.ts';
import { tongue, type Lang, type Say, type Tongue } from './lang.ts';
import type { Mode, Special } from './lobby.ts';
import { moreCard, type MoreCard } from './moreCard.ts';
import type { OverCard } from './overCard.ts';
import { slowCard, SLOW_WORDS, type Slow } from './slowCard.ts';
import { wordmark } from './title.ts';
import type { Difficulty } from './types.ts';
import { appLink, button, copied, el, githubLink, keptLink, switcher, thanks } from './ui.ts';
import { columnsFor, filtersOf, shownIn, STEPS, stepTo, type Filter, type Step } from './wall.ts';
import { WORDS } from './words.ts';

/** Where a game is picked and set up, and where players join: a wall of games, the chosen one beside it, and a bar with who is here. */

const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];
const MODES: readonly Mode[] = ['solo', 'solo2', 'versus', 'doubles', 'friends'];
/** Behind the blades, where a game has no picture. */
const ART = ['#d1430b', '#0b4a9e', '#0f7f7b', '#6b3fa0', '#2f7d32', '#c81d74'] as const;

/** What it shows. In no language yet: what is to be read in it comes as sentences, or in both. */
export interface SelectorModel {
  room: string | null;
  url: string | null;
  qr: string | null;
  mode: Mode;
  difficulty: Difficulty;
  games: readonly (Sport & Pick<Game, 'kind' | 'two'>)[];
  /** The chosen one. */
  sport: Sport & Pick<Game, 'kind' | 'two' | 'full'>;
  /** The ids of those played here lately, the last one first. */
  lately: readonly string[];
  lengths: readonly { value: number; label: string }[];
  lengthTitle?: string;
  length: number;
  /** Whether the sport's other way to play it is chosen, or its third one, if there is one now. */
  special?: { chosen: Special };
  slots: SlotCard[];
  bench: string[];
  canStart: { ok: boolean; reason?: Say };
  /** Whom a calibration would be with, or why there can be none now; null for a game without any. */
  calibrate: { ok: boolean; reason?: Say; who?: string; /** they have no phone */ keys?: boolean } | null;
  /** Somebody at this screen is still setting up their phone. */
  settingUp: boolean;
  /** One can play for a pair. */
  pair: boolean;
  /** Everyone plays for themselves: no teams. */
  each: boolean;
  /** One against one only. */
  two: boolean;
  /** Somebody without a phone will have their secrets on the screen. */
  open?: true;
  /** When the picture is seen does not matter for how it is played. */
  untimed: boolean;
  /** Players have a colour of their own, by slot, and not that of their team. */
  colors?: readonly string[];
  /** That the chosen game is on its way, or something else that everybody is to know. */
  note: Say | null;
  /** The screen delay setting, ms. */
  screenDelay: number;
  /** Whether the match stands still for swings on their way, and whether fps and ping are shown (core/switches.ts). */
  standStill: boolean;
  showStats: boolean;
  friendDirect: boolean;
  /** Whether the Wi-Fi may be kept awake. */
  keepAwake: boolean;
  /** Matches are slow at this screen. */
  slow: Slow | null;
  /** What to open for another screen, and how many there are. */
  screenUrl: string | null;
  screens: number;
  /** Whether friends elsewhere can join, and how. */
  online: OnlineState;
  /** On the public site, where everyone comes over the internet: the link for a friend elsewhere. */
  link?: string;
  /** ... which has a page about what it keeps. */
  kept?: boolean;
}

export interface SelectorHandlers {
  onMode(m: Mode): void;
  onDifficulty(d: Difficulty): void;
  onGame(id: string): void;
  onLength(n: number): void;
  onSpecial(on: Special): void;
  onScreenDelay(ms: number): void;
  onStandStill(on: boolean): void;
  onShowStats(on: boolean): void;
  onFriendDirect(on: boolean): void;
  onKeepAwake(on: boolean): void;
  /** The help for a slow computer has opened by itself. */
  onSlowTold(): void;
  onMeasure(): void;
  onStart(): void;
  onOnline(on: boolean): void;
  onCalibrate(): void;
}

/** Where a game's picture is, if it has one: for the wall, or for the guide to its items. */
export type Pictures = (id: string, which: 'tile' | 'panel' | GuidePicture) => string | null;

export interface Selector {
  root: HTMLElement;
  update(m: SelectorModel): void;
  /** It has come on the page: the chosen tile is in sight, and has the keys. `played`: after a match. */
  shown(played?: boolean): void;
}

const SET_UP = [{ clip: 'still', text: WORDS.setUp[0] }] as const;
const NO_GUIDE: NonNullable<Sport['guide']> = [];

/** How the phone is held in the game itself, once it is set up. */
export function heldIn(g: Sport, lang: Lang): { steps: NonNullable<Sport['guide']>; texts: string[] } {
  const texts = sayOf(g, lang).guide;
  const all = (g.guide ?? NO_GUIDE).map((step, i) => ({ step, text: texts[i] ?? step.text })).filter((x) => x.step.clip !== 'still');
  return { steps: all.map((x) => x.step), texts: all.map((x) => x.text) };
}

function image(src: string, lazy: boolean): HTMLImageElement {
  const i = el('img', 'pic');
  i.alt = '';
  i.decoding = 'async';
  if (lazy) i.loading = 'lazy';
  i.addEventListener('error', () => { i.hidden = true; }); // what is behind it does as well
  i.src = src;
  return i;
}

/** The pinwheel's blades on a colour: `no` is the game's place among them all. */
function blades(no: number): HTMLElement {
  const n = Math.max(0, no);
  const root = el('span', 'blades');
  root.style.setProperty('background', ART[n % ART.length]!);
  root.innerHTML = `<svg viewBox="-180 -180 360 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g transform="rotate(${(n * 50) % 360})">${[0, 90, 180, 270].map((a) => `<path d="${BLADE}" transform="rotate(${a})"/>`).join('')}</g></svg>`; // our own constants
  return root;
}

/** Runs `make` when `key` is another than the last time. */
function when(): (key: unknown, make: () => void) => void {
  let last: string | undefined;
  return (key, make) => {
    const now = JSON.stringify(key);
    if (now === last) return;
    last = now;
    make();
  };
}

/** What one is at, kept when all of it is made anew in the other language. */
interface At { filter: Filter; guide: boolean; items: GuideAt }
/** One part of it in one language. */
interface Part { root: HTMLElement; update(m: SelectorModel): void }

/** The games to choose from, and what they are filtered by. */
function wallPart(t: Tongue, h: SelectorHandlers, pictures: Pictures, at: At, help: () => void): Part & { /** Of that game, or the first where the filter leaves it out. */ tile(id: string): HTMLButtonElement | undefined; readonly wall: HTMLElement } {
  const filters = el('div', 'filters');
  const wall = el('div', 'wall');
  const slowText = el('span', 'slow-text');
  const slowFix = button('', help, 'slow-fix');
  const slow = el('div', 'slow-note', '', [el('span', 'slow-sign'), slowText, slowFix]);
  slow.setAttribute('role', 'status');
  const [filtersNew, tilesNew] = [when(), when()];
  let marks: { f: Filter; b: HTMLButtonElement }[] = [];
  let tiles: { id: string; b: HTMLButtonElement }[] = [];
  let last: SelectorModel | null = null;

  wall.addEventListener('keydown', (e) => {
    const from = tiles.findIndex((x) => x.b === e.target);
    if (from < 0 || !(STEPS as readonly string[]).includes(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault(); // it would scroll
    tiles[stepTo(from, e.key as Step, tiles.length, columns())]!.b.focus();
  });
  /** As they stand: in a narrow window there are fewer. */
  const columns = (): number => (typeof getComputedStyle === 'function' ? getComputedStyle(wall).gridTemplateColumns.split(' ').length : columnsFor(last!.games.length));

  function update(m: SelectorModel): void {
    last = m;
    const offered = filtersOf(m.games, m.lately);
    if (!offered.includes(at.filter)) at.filter = 'all';
    filtersNew(offered, () => {
      marks = offered.map((f) => ({ f, b: button(t.say(f), () => { at.filter = f; wall.scrollTop = 0; if (last) update(last); }, 'filter') }));
      filters.replaceChildren(...marks.map((x) => x.b));
    });
    for (const { f, b } of marks) b.setAttribute('aria-pressed', String(f === at.filter));
    slow.hidden = m.slow === null;
    if (m.slow) {
      const words = SLOW_WORDS[m.slow.why];
      const full = offered.length > 4; // with all the filters there is only room for the button
      slowText.hidden = full;
      slowText.textContent = full ? '' : t.say(words.note);
      slowFix.textContent = t.say(full ? words.short : words.fix);
    }
    const shown = shownIn(at.filter, m.games, m.lately);
    tilesNew(shown.map((g) => g.id), () => {
      wall.className = `wall cols-${columnsFor(m.games.length)}`;
      tiles = shown.map((g) => {
        const src = pictures(g.id, 'tile');
        const b = button('', () => h.onGame(g.id), 'tile');
        b.append(el('span', 'tile-pic', '', [blades(m.games.indexOf(g)), ...(src ? [image(src, true)] : [])]), el('span', 'tile-name', sayOf(g, t.lang).name));
        return { id: g.id, b };
      });
      wall.replaceChildren(...tiles.map((x) => x.b));
    });
    const chosen = tiles.some((x) => x.id === m.sport.id);
    // The Tab key goes to one of them only, and the arrows from there.
    tiles.forEach(({ id, b }, i) => {
      b.setAttribute('aria-pressed', String(id === m.sport.id));
      b.tabIndex = (chosen ? id === m.sport.id : i === 0) ? 0 : -1;
    });
  }
  return { root: el('div', 'wall-side', '', [el('div', 'wall-top', '', [filters, slow]), wall]), wall, update, tile: (id) => (tiles.find((x) => x.id === id) ?? tiles[0])?.b };
}

/** What a length is called where its row already says what it counts: its number. */
const short = (label: string): string => /\d+/.exec(label)?.[0] ?? label;

/** The chosen game: what it is, how it will be played, and Start. */
function choicePart(t: Tongue, h: SelectorHandlers, pictures: Pictures, at: At, guide: ReturnType<typeof guideView>, onItems: () => void, onHow: () => void): Part & { /** Opens the guide to the items. */ how: HTMLButtonElement; /** Opens how it is played. */ play: HTMLButtonElement } {
  const [pics, name, line, who] = [el('div', 'pics'), el('h1', 'choice-name'), el('p', 'choice-line'), el('p', 'choice-who')];
  const held = el('div', 'choice-guide', '', [guide.root]);
  const hold = button('', () => { at.guide = !at.guide; if (last) update(last); }, 'hold');
  const pic = el('div', 'choice-pic', '', [pics, held, hold]);
  const rows = el('div', 'rows');
  const start = button(t.say('startMatch'), h.onStart, 'start');
  const how = button('', onItems, 'items-how');
  how.append(el('span', 'items-few', '', KINDS.slice(0, 4).map((k) => el('span', `item-icon item-${k}`))), el('span', '', t.say('itemsHow')));
  const play = button(t.say('howTo'), onHow, 'items-how how-play');
  const reason = el('div', 'reason');
  reason.setAttribute('role', 'status');
  const [picNew, rowsNew] = [when(), when()];
  let marks: { b: HTMLButtonElement; what: string; on(m: SelectorModel): boolean }[] = [];
  let last: SelectorModel | null = null;

  function row<T>(title: string, options: readonly [value: T, label: string, whole?: string][], pick: (v: T) => void, now: (m: SelectorModel) => T): HTMLElement {
    const buttons = options.map(([v, label, whole]) => {
      const b = button(label, () => pick(v), 'choice-btn');
      if (whole !== undefined && whole !== label) b.setAttribute('aria-label', whole);
      marks.push({ b, what: `${title} ${label}`, on: (m) => now(m) === v });
      return b;
    });
    const set = el('div', 'choice-set', '', buttons);
    set.setAttribute('role', 'group');
    set.setAttribute('aria-label', title);
    return el('div', 'row', '', [el('div', 'row-title', title), set]);
  }

  function update(m: SelectorModel): void {
    if (last && last.sport.id !== m.sport.id) at.guide = false;
    last = m;
    const names = namesOf(m.games);
    const sport = sayOf(m.sport, t.lang);
    picNew(m.sport.id, () => {
      const all = (['tile', 'panel'] as const).flatMap((size) => pictures(m.sport.id, size) ?? []); // the large one over the small one, which is there already
      pics.replaceChildren(blades(m.games.findIndex((g) => g.id === m.sport.id)), ...all.map((src) => image(src, false)));
      pics.setAttribute('role', 'img');
      pics.setAttribute('aria-label', t.say({ key: 'being', parts: { game: m.sport.name } }, names));
    });
    const guided = m.settingUp || at.guide;
    pics.hidden = guided;
    held.hidden = !guided;
    hold.hidden = m.settingUp || !m.sport.guide;
    hold.textContent = t.say(at.guide ? 'close' : 'holdPhone');
    if (guided) guide.set(m.settingUp ? SET_UP : m.sport.guide ?? NO_GUIDE, { title: t.say('holdPhone'), mirror: t.say('mirror'), texts: m.settingUp ? [t.say('setUp')] : sport.guide });
    name.textContent = sport.name;
    name.className = `choice-name${sport.name.length > 12 ? ' long' : ''}`;
    line.textContent = lineOf(m.special?.chosen ?? false, m.sport.special, t.lang) ?? sport.line;
    who.textContent = t.say({ key: 'upTo', parts: { n: seatsOf(m.sport) } });

    const modes = MODES.filter((x) => (x === 'solo2' ? m.pair : x === 'versus' ? !m.each : x === 'doubles' ? !m.each && !m.two : x === 'friends' ? m.each : true));
    const ways = m.special ? waysOf(m.mode, sport.special) : [];
    const ai = m.mode !== 'friends' || isFull(m.sport.full, m.special?.chosen === true); // else no AI plays there
    rowsNew([modes, ai, m.lengthTitle, m.lengths, sport.special?.title, ways], () => {
      const had = marks.find((x) => x.b === document.activeElement)?.what; // the keys stay on what was just chosen
      marks = [];
      rows.replaceChildren(
        row(t.say('mode'), modes.map((x) => [x, t.say(x)] as const), h.onMode, (now) => now.mode),
        ...(ai ? [row(t.say('ai'), DIFFICULTIES.map((d) => [d, t.say(d)] as const), h.onDifficulty, (now) => now.difficulty)] : []),
        ...(m.lengths.length > 0 ? [row(m.lengthTitle ?? t.say('length'), m.lengths.map((l) => [l.value, short(l.label), l.label] as const), h.onLength, (now) => now.length)] : []),
        ...(ways.length > 0 && sport.special ? [row(sport.special.title, ways, h.onSpecial, (now) => now.special?.chosen ?? false)] : []),
      );
      if (had !== undefined) marks.find((x) => x.what === had)?.b.focus();
    });
    for (const { b, on } of marks) b.setAttribute('aria-pressed', String(on(m)));
    start.disabled = !m.canStart.ok;
    const why = m.canStart.ok || !m.canStart.reason ? m.note : m.canStart.reason;
    reason.textContent = why ? t.say(why, names) : '';
    how.setAttribute('data-sport', sportOf(m.sport.id));
    play.hidden = m.sport.howTo === undefined;
    how.hidden = !withItems(m.special?.chosen ?? false, m.sport.special);
  }
  return { root: el('div', 'choice', '', [pic, el('div', 'choice-body', '', [name, line, who, rows, start, how, play, reason])]), update, how, play };
}

/** The bar for joining. `end`: what stands at its right. */
function barPart(t: Tongue, qr: HTMLImageElement, link: HTMLInputElement, copy: HTMLButtonElement, end: Node[]): Part {
  const [code, url, seats, bench] = [el('div', 'room-code'), el('div', 'bar-url'), el('div', 'seats'), el('div', 'bench')];
  const seatsNew = when();
  qr.alt = t.say('qr');
  link.setAttribute('aria-label', t.say('link'));
  return {
    root: el('div', 'joinbar', '', [
      qr, el('div', 'bar-room', '', [el('div', 'bar-scan', t.say('scanHere')), code, url]),
      el('div', 'bar-people', '', [seats, bench]), el('div', 'bar-end', '', [link, copy, ...end]),
    ]),
    update(m) {
      if (m.qr && qr.src !== m.qr) qr.src = m.qr;
      qr.hidden = !m.qr;
      code.textContent = m.room ?? '\u2026';
      // With the key in it the address is too long to type: the picture is enough.
      url.textContent = m.link !== undefined && m.qr !== null ? '' : m.url ?? t.say('making');
      copy.hidden = m.link === undefined;
      if (m.link === undefined) link.hidden = true;
      else if (link.value !== m.link) link.value = m.link;
      seatsNew([m.slots, m.colors !== undefined], () => {
        seats.replaceChildren(...m.slots.filter((s) => s.kind !== 'off').map((s) => {
          const label = typeof s.label === 'string' ? s.label : t.say(s.label);
          const more = s.kind !== 'human' ? '' : !s.ready && s.connected ? t.say('settingUp') : s.elsewhere ? t.say(s.elsewhere) : s.why ? t.say(s.why) : '';
          const words = el('div', 'seat-words', '', [el('div', 'seat-name', label), ...(more ? [el('div', 'seat-more', more)] : [])]);
          const seat = el('div', `seat seat-${s.kind} colour-${m.colors ? s.slot : s.team * 2}${s.connected ? '' : ' gone'}`, '', [words, ...(s.kind === 'human' ? [el('span', `dot dot-${s.latency}`)] : [])]);
          if (s.why && s.kind === 'human') seat.title = t.say(`${s.why}More`);
          return seat;
        }));
      });
      bench.textContent = m.bench.length ? t.say({ key: 'bench', parts: { name: m.bench.join(', ') } }) : '';
    },
  };
}

export function selectorView(h: SelectorHandlers, pictures: Pictures, t: Tongue = tongue()): Selector {
  const root = el('div', 'selector');
  const at: At = { filter: 'all', guide: false, items: { tab: 'basics', item: '' } };
  // These stay when the rest is put into the other language.
  const [guide, app, qr, link] = [guideView(), appLink('app-link'), el('img', 'qr'), el('input', 'link bar-link')];
  link.readOnly = true;
  link.hidden = true;
  link.addEventListener('focus', () => link.select());
  const other = switcher(t, () => { if (last) update(last); });
  let last: SelectorModel | null = null;
  let made: { lang: Lang; wall: ReturnType<typeof wallPart>; choice: ReturnType<typeof choicePart>; bar: Part; more: MoreCard; main: HTMLElement } | null = null;
  /** The help for a slow computer, while it is open. `go`: it came between Start and the match. */
  let help: { card: OverCard; go: boolean } | null = null;
  /** The guide to the items, while it is open. */
  let items: ReturnType<typeof itemsCard> | null = null;
  /** How it is played, while it is open. */
  let plays: ReturnType<typeof howCard> | null = null;

  /** `b`: says for a moment that it was done. Otherwise the link is there to be copied by hand. */
  function copyLink(b: HTMLButtonElement): void {
    void copied(link).then((ok) => {
      link.hidden = ok;
      if (ok) return thanks(b, t.say('copied'));
      made?.more.close();
      link.focus();
    });
  }

  /** Opens it. `go`: from there one can still go on to the match. */
  function openHelp(go: boolean): void {
    if (!made || !last?.slow) return;
    const { main, bar } = made;
    const back = document.activeElement as HTMLElement | null;
    const card = slowCard(t, last.slow, {
      onPlay: go ? h.onStart : null,
      closed: () => { main.inert = bar.root.inert = false; card.root.remove(); help = null; back?.focus(); },
    });
    help = { card, go };
    main.inert = bar.root.inert = true;
    root.append(card.root);
    card.open();
    if (last.slow.ask) h.onSlowTold();
  }

  function openItems(): void {
    if (!made || !last) return;
    const { main, bar } = made;
    const { id } = last.sport;
    const card = items = itemsCard(t, {
      sport: sportOf(id), at: at.items, picture: (p) => pictures(id, p),
      again: () => { if (last) update(last); items?.toLang(); },
      closed: () => { main.inert = bar.root.inert = false; card.root.remove(); items = null; made?.choice.how.focus(); },
    });
    main.inert = bar.root.inert = true;
    root.append(card.root);
    card.open();
  }

  function openHow(): void {
    if (!made || !last?.sport.howTo) return;
    const { main, bar } = made;
    const card = plays = howCard(t, {
      steps: last.sport.howTo, keys: sayOf(last.sport, t.lang).keys,
      again: () => { if (last) update(last); plays?.toLang(); },
      closed: () => { main.inert = bar.root.inert = false; card.root.remove(); plays = null; made?.choice.play.focus(); },
    });
    main.inert = bar.root.inert = true;
    root.append(card.root);
    card.open();
  }

  function make(): NonNullable<typeof made> {
    const wall = wallPart(t, h, pictures, at, () => openHelp(false));
    // Once, whoever begins a match on a computer without its graphics card is told before it.
    const onStart = (): void => { if (last?.slow?.why === 'card' && last.slow.ask) openHelp(true); else h.onStart(); };
    const choice = choicePart(t, { ...h, onStart }, pictures, at, guide, openItems, openHow);
    const more = button(t.say('more'), () => { main.inert = bar.root.inert = true; card.open(); }, 'btn more-btn');
    const copy = button(t.say('copyFriends'), () => copyLink(copy), 'btn copy');
    const github = githubLink(false);
    github.say(t);
    const bar = barPart(t, qr, link, copy, [more, github.node, other.root, wordmark()]);
    const kept = keptLink(t);
    app.say(t);
    const links = el('div', 'more-links', '', [app.node, kept]);
    kept.hidden = true;
    const card = moreCard(t, h, {
      links, copy: copyLink,
      hold: () => { at.guide = true; if (last) choice.update(last); },
      closed: () => { main.inert = bar.root.inert = false; more.focus(); },
    });
    const main = el('div', 'selector-main', '', [wall.root, choice.root]);
    root.replaceChildren(main, bar.root, card.root);
    return { lang: t.lang, main, wall, choice, bar, more: { ...card, get isOpen() { return card.isOpen; }, update(m) { kept.hidden = !m.kept; card.update(m); } } };
  }

  function update(m: SelectorModel): void {
    last = m;
    if (made?.lang !== t.lang) { // also when it was changed elsewhere, on the board of a game
      const before = made && { top: made.wall.wall.scrollTop, more: made.more.isOpen, help: help && { go: help.go }, items: items !== null, plays: plays !== null };
      help?.card.close(); // it is made anew
      items?.close();
      plays?.close();
      made = make();
      other.say();
      for (const p of [made.wall, made.choice, made.bar, made.more]) p.update(m);
      if (before) made.wall.wall.scrollTop = before.top;
      if (before?.more) made.more.open();
      if (before?.help) openHelp(before.help.go);
      if (before?.items) openItems();
      if (before?.plays) openHow();
      return;
    }
    for (const p of [made.wall, made.choice, made.bar, made.more]) p.update(m);
  }

  return {
    root, update,
    shown(played = false) {
      const tile = last && made?.wall.tile(last.sport.id);
      tile?.scrollIntoView({ block: 'nearest' });
      tile?.focus({ preventScroll: true });
      if (last && made) made.choice.update(last); // its moving pictures begin anew
      if (played && last?.slow && last.slow.why !== 'card' && last.slow.ask) openHelp(false);
    },
  };
}

/**
 * Between Start and the match: what is made ready. The first time here also, one after the other, how to hold the phone (`guide`) and how it is
 * played (`how`), until somebody says Go. `keys`: somebody plays from the keyboard.
 */
export function readyView(o: { game: Sport; picture: string | null; guide: boolean; how?: boolean; keys?: boolean; onGo(): void; onBack(): void }, t: Tongue = tongue()): { root: HTMLElement; note(what: Say | null): void; /** It has come on the page: it gets the keys. */ shown(): void } {
  const sport = sayOf(o.game, t.lang);
  const note = el('p', 'ready-note');
  note.setAttribute('role', 'status');
  const guide = o.guide ? guideView() : null;
  const held = heldIn(o.game, t.lang);
  guide?.set(held.steps, { title: t.say('holdPhone'), mirror: t.say('mirror'), texts: held.texts });
  const steps = o.how ? o.game.howTo : undefined;
  const plays = steps ? el('div', 'ready-how', '', [howSteps(steps, t.lang), ...(o.keys && sport.keys ? [el('div', 'guide-keys', `${t.say('onKeys')} ${sport.keys}`)] : [])]) : null;
  const pages = [guide?.root, plays].filter((x) => x != null);
  let page = 0;
  const go = button('', () => {
    if (++page < pages.length) return turn();
    go.disabled = true;
    o.onGo();
  }, 'btn primary big');
  const card = el('div', 'ready-card', '', [
    el('h1', 'ready-name', sport.name), ...pages, note,
    el('div', 'ready-buttons', '', [button(t.say('otherGame'), o.onBack), ...(pages.length > 0 ? [go] : [])]),
  ]);
  function turn(): void {
    pages.forEach((p, i) => { p.hidden = i !== page; });
    go.textContent = t.say(page < pages.length - 1 ? 'next' : 'go');
    card.className = `ready-card${pages[page] === plays && plays ? ' wide' : ''}`;
  }
  turn();
  card.tabIndex = -1;
  card.addEventListener('keydown', (e) => { if (e.repeat && e.key === 'Enter') e.preventDefault(); }); // still held down from the page before: that one was not read
  return {
    shown() { (pages.length > 0 ? go : card).focus(); }, // not on the way back: Enter may still be held down
    root: el('div', 'ready', '', [...(o.picture ? [image(o.picture, false)] : []), card]),
    note(what) { note.textContent = what ? t.say(what, namesOf([o.game])) : ''; },
  };
}
