import type { ItemKind } from './game.ts';
import { answerTo, doesOf, KINDS, mixesOf, wordFor, type ItemSport } from './items.ts';
import type { Tongue } from './lang.ts';
import { overCard, type OverCard } from './overCard.ts';
import { button, el, switcher } from './ui.ts';
import { STEPS, stepTo, type Step } from './wall.ts';
import type { Word } from './words.ts';

/** The guide to a match with items, over the lobby: how to win and use them, what each does, and the great shot. */

const TABS = { basics: 'basicsTab', items: 'itemsTab', great: 'greatTab' } as const satisfies Record<string, Word>;
type Tab = keyof typeof TABS;
/** What one is looking at. It is kept when the card is made anew, in the other language. */
export interface GuideAt { tab: Tab; item: string }

/** One item, in the language of the screen. */
export interface ItemPage { id: string; name: string; does: string; answer: string; mixes: readonly { name: string; does: string; with: string }[] }
export const pagesOf = (t: Tongue, sport: ItemSport = 'badminton'): ItemPage[] => KINDS.map((k: ItemKind) => ({
  id: k, name: t.say(k), does: t.say(doesOf(k, sport)), answer: t.say(answerTo(k, sport)),
  mixes: mixesOf(k, sport).map((m) => ({ name: t.say(m.mix), does: t.say(doesOf(m.mix, sport)), with: m.with })),
}));

/** How many stand in a row when there are so many. Four rows of six are to be seen at once, the rest by scrolling. */
export const gridFor = (items: number): 2 | 4 | 6 => (items <= 4 ? 2 : items <= 12 ? 4 : 6);

export type GuidePicture = 'box' | 'used' | 'great';

const [INK, GOLD, RED] = ['#1d2b45', '#ffd21f', '#d1430b'];
const WAVES = 'fill="none" stroke-width="4" stroke-linecap="round"';
/** Drawn here: a phone that is tapped at the top or raised, and a team's score with its bar full. */
const DRAWN = {
  tap: `<rect x="34" y="6" width="50" height="104" rx="9" fill="${INK}"/><rect x="39" y="13" width="40" height="42" rx="6" fill="#c2320f"/><rect x="39" y="60" width="40" height="42" rx="6" fill="#3a4a68"/><circle cx="59" cy="34" r="9" fill="#fff"/><circle cx="59" cy="34" r="16" fill="none" stroke="#fff" stroke-width="3"/><rect x="86" y="30" width="5" height="26" rx="2.500" fill="${RED}"/><path d="M98 34q6 9 0 18M106 29q10 14 0 28" stroke="${RED}" ${WAVES}/>`,
  fill: `<rect x="3" y="43" width="112" height="32" rx="16" fill="#ffb800" opacity=".35"/><rect x="7" y="47" width="104" height="24" rx="12" fill="#fff"/><path d="M76 47H99a12 12 0 0 1 0 24H76Z" fill="${RED}"/><path d="M10 66H108A12 12 0 0 1 99 71H19A12 12 0 0 1 10 66Z" fill="#ffb800"/><circle cx="21" cy="57" r="3.500" fill="#ffb800"/><rect x="29" y="54" width="36" height="6" rx="3" fill="#c3cbd8"/><rect x="7" y="47" width="104" height="24" rx="12" fill="none" stroke="#ffb800" stroke-width="3"/>`,
  raise: `<rect x="42" y="36" width="34" height="72" rx="7" fill="${INK}"/><rect x="46" y="42" width="26" height="60" rx="4" fill="${GOLD}"/><path d="M59 28V7M48 17 59 6l11 11" fill="none" stroke="${RED}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="M84 58q7 10 0 22M93 52q12 16 0 34M34 58q-7 10 0 22M25 52q-12 16 0 34" stroke="${RED}" ${WAVES}/>`,
} as const;

type Shown = { photo: GuidePicture } | { drawn: keyof typeof DRAWN };
const STEP_BY_STEP: Readonly<Record<'basics' | 'great', readonly (readonly [Word, Word, Shown])[]>> = {
  basics: [['boxStep', 'boxStepWhy', { photo: 'box' }], ['tapStep', 'tapStepWhy', { drawn: 'tap' }], ['hitStep', 'hitStepWhy', { photo: 'used' }]],
  great: [['fillStep', 'fillStepWhy', { drawn: 'fill' }], ['raiseStep', 'raiseStepWhy', { drawn: 'raise' }], ['swingStep', 'swingStepWhy', { photo: 'great' }]],
};

const icon = (id: string): HTMLElement => el('span', `item-icon item-${id}`);

function stepsOf(t: Tongue, sport: ItemSport, tab: 'basics' | 'great', picture: (p: GuidePicture) => string | null): HTMLElement {
  return el('div', 'guide-steps', '', STEP_BY_STEP[tab].map(([title, why, shown], i) => {
    const pic = el('div', 'guide-pic');
    if ('drawn' in shown) pic.innerHTML = `<svg viewBox="0 0 118 118" aria-hidden="true">${DRAWN[shown.drawn]}</svg>`; // our own
    else {
      const src = picture(shown.photo);
      if (src) {
        const img = el('img');
        img.alt = '';
        img.src = src;
        pic.append(img);
      }
    }
    return el('div', 'guide-step', '', [pic, el('div', 'guide-title', '', [el('span', '', `${i + 1}. `), el('span', '', t.say(wordFor(title, sport)))]), el('p', 'guide-why', t.say(wordFor(why, sport)))]);
  }));
}

function aboutOf(t: Tongue, p: ItemPage): HTMLElement[] {
  const part = (title: Word, text: string): HTMLElement => el('div', 'about-part', '', [el('div', 'about-title', t.say(title)), el('div', 'about-text', text)]);
  return [
    el('div', 'about-head', '', [icon(p.id), el('span', 'about-name', p.name)]),
    part('whenYou', p.does), part('whenThey', p.answer),
    el('div', 'about-part about-mixes', '', [
      el('div', 'about-title', t.say('mixes')),
      ...p.mixes.map((m) => el('div', 'about-mix', '', [el('span', 'about-plus', '+'), icon(m.with), el('div', '', '', [el('b', '', m.name), el('span', 'about-does', m.does)])])),
      el('div', 'about-rest', t.say('otherMixes')),
    ]),
  ];
}

/** `at` is changed as one goes about in it. `again`: the language was changed. */
export function itemsCard(t: Tongue, o: { sport?: ItemSport; at: GuideAt; picture: (p: GuidePicture) => string | null; again(): void; closed(): void }, pages = pagesOf(t, o.sport)): OverCard & { /** Puts the keys back where they were when the language was changed. */ toLang(): void } {
  const { at, sport = 'badminton' } = o;
  const body = el('div', 'guide-body');
  const other = switcher(t, o.again);
  other.say();

  function itemsPart(): HTMLElement {
    const chosen = (): ItemPage | undefined => pages.find((p) => p.id === at.item) ?? pages[0];
    const about = el('div', 'item-about');
    about.setAttribute('aria-live', 'polite');
    const columns = gridFor(pages.length);
    const tiles = pages.map((p) => {
      const b = button('', () => pick(p.id), 'item-tile');
      b.append(icon(p.id), el('span', 'item-name', p.name), ...(columns === 2 ? [el('span', 'item-does', p.does)] : []));
      return { id: p.id, b };
    });
    const grid = el('div', `item-grid items-${columns}`, '', tiles.map((x) => x.b));
    /** As they stand: in a narrow window there are fewer. */
    const across = (): number => (typeof getComputedStyle === 'function' ? getComputedStyle(grid).gridTemplateColumns.split(' ').length : columns);
    grid.addEventListener('keydown', (e) => {
      const from = tiles.findIndex((x) => x.b === e.target);
      if (from < 0 || !(STEPS as readonly string[]).includes(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault(); // it would scroll
      const to = tiles[stepTo(from, e.key as Step, tiles.length, across())]!;
      pick(to.id);
      to.b.focus();
    });
    function pick(id: string): void {
      at.item = id;
      const now = chosen();
      for (const x of tiles) { // the Tab key goes to one of them only, and the arrows from there
        x.b.setAttribute('aria-pressed', String(x.id === now?.id));
        x.b.tabIndex = x.id === now?.id ? 0 : -1;
      }
      about.replaceChildren(...(now ? aboutOf(t, now) : []));
    }
    pick(at.item);
    return el('div', 'guide-items', '', [grid, about]);
  }

  const tabs = (Object.keys(TABS) as Tab[]).map((tab) => ({ tab, b: button(t.say(wordFor(TABS[tab], sport)), () => turnTo(tab), 'guide-tab') }));
  function turnTo(tab: Tab): void {
    at.tab = tab;
    for (const x of tabs) x.b.setAttribute('aria-pressed', String(x.tab === tab));
    body.replaceChildren(tab === 'items' ? itemsPart() : stepsOf(t, sport, tab, o.picture));
  }
  turnTo(at.tab);

  const card = overCard(t, t.say('itemsHow'), [el('div', 'guide-tabs', '', tabs.map((x) => x.b)), body, el('div', 'guide-keys', t.say(wordFor('itemsKeys', sport)))], o.closed, [other.root]);
  card.root.className += ' items-over';
  card.root.setAttribute('data-sport', sport);
  return { ...card, get isOpen() { return card.isOpen; }, toLang: () => other.root.focus() };
}
