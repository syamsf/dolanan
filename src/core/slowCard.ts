import { browserOf, type Browser } from './graphics.ts';
import type { Tongue } from './lang.ts';
import type { Word } from './words.ts';
import { cardRow, cardText, overCard, type OverCard } from './overCard.ts';
import { button, copied, el, thanks } from './ui.ts';

/** Why matches are slow at this screen: the graphics card is not used, or it is a weak one, by the pictures a second of the last match; or its connection is unsteady, with `ms` there and back at its slow moments. `ask`: the help for it has not opened by itself yet. */
export type Slow = { why: 'card'; ask: boolean } | { why: 'match'; fps: number; ask: boolean } | { why: 'line'; ms: number; ask: boolean };

/** What is told of it: beside the filters, there with few words, on what opens the card, and over that. */
export const SLOW_WORDS = {
  card: { note: 'slowNote', short: 'slowShort', fix: 'slowFix', title: 'slowTitle' },
  match: { note: 'slowMatchNote', short: 'slowShort', fix: 'slowMatchFix', title: 'slowMatchTitle' },
  line: { note: 'lineNote', short: 'lineShort', fix: 'slowMatchFix', title: 'lineNote' },
} as const satisfies Record<Slow['why'], Record<string, Word>>;

const NAMES: Readonly<Record<Exclude<Browser, 'other'>, { name: string; settings: string }>> = {
  chrome: { name: 'Chrome', settings: 'chrome://settings/system' },
  edge: { name: 'Edge', settings: 'edge://settings/system' },
  firefox: { name: 'Firefox', settings: 'about:preferences' },
};

/** A page may not open a browser's settings, nor a terminal: what belongs there is to be copied. */
function addressRow(t: Tongue, title: string, address: string, why = t.say('slowPaste'), copyIt = t.say('copyAddress'), look = 'slow-address'): HTMLElement {
  const link = el('input', look);
  link.value = address;
  link.readOnly = true;
  link.setAttribute('aria-label', title);
  link.addEventListener('focus', () => link.select());
  const copy = button(copyIt, () => {
    void copied(link).then((ok) => { if (ok) thanks(copy, t.say('copied')); else link.focus(); });
  });
  return cardRow(title, el('div', 'more-text slow-paste', '', [el('span', '', why), link]), copy);
}

function cardSteps(t: Tongue, browser: Browser): HTMLElement[] {
  if (browser === 'other') return [cardRow(t.say('slowOther'), cardText(t.say('slowOtherWhy')))];
  const { name, settings } = NAMES[browser];
  const parts = { browser: name };
  const steps = [
    addressRow(t, t.say({ key: browser === 'firefox' ? 'slowOpenAll' : 'slowOpen', parts }), settings),
    browser === 'firefox' ? cardRow(t.say('slowTurnFirefox'), cardText(t.say('slowTurnFirefoxWhy'))) : cardRow(t.say(browser === 'edge' ? 'slowTurnEdge' : 'slowTurn'), cardText(t.say('slowOnAlready'))),
    cardRow(browser === 'chrome' ? t.say('slowRelaunch') : t.say({ key: 'slowQuit', parts }), cardText(t.say('slowNewCode'))),
  ];
  steps.forEach((s, i) => s.prepend(el('span', 'slow-step', String(i + 1))));
  return steps;
}

/** The words that ended it on the computer where it was found (2026-12-30). */
const AWAKE = "printf '[connection]\\nwifi.powersave = 2\\n' | sudo tee /etc/NetworkManager/conf.d/zz-wifi-powersave-off.conf && sudo systemctl reload NetworkManager";

function lineRows(t: Tongue): HTMLElement[] {
  const linux = /X11|Linux/.test(navigator.userAgent ?? '') && !/Android|CrOS/.test(navigator.userAgent);
  return [
    ...(['closer', 'downloads'] as const).map((k) => cardRow(t.say(k), cardText(t.say(`${k}Why`)))),
    cardRow(t.say('charger'), cardText(t.say('dozeWhy'))),
    ...(linux ? [addressRow(t, t.say('dozeLinux'), AWAKE, t.say('dozeLinuxWhy'), t.say('copyWords'), 'slow-address slow-words')] : []),
  ];
}

/** What helps a slow computer. `onPlay`: play all the same; only there when the card came between Start and the match. */
export function slowCard(t: Tongue, slow: Slow, o: { onPlay: (() => void) | null; closed(): void }, browser = browserOf(navigator.userAgent ?? '')): OverCard {
  const elsewhere = cardRow(t.say(slow.why === 'card' ? 'noLuck' : 'stillSlow'), cardText(t.say('slowElsewhere')));
  const lead = (text: string): HTMLElement => el('p', 'slow-lead', text);
  const play = o.onPlay;
  const rows = slow.why === 'card'
    ? [lead(t.say({ key: 'slowWhy', parts: { browser: browser === 'other' ? t.say('thisBrowser') : NAMES[browser].name } })), ...cardSteps(t, browser), elsewhere]
    : slow.why === 'line' ? [lead(t.say({ key: 'lineWhy', parts: { n: Math.round(slow.ms) } })), ...lineRows(t)] : [
      lead(t.say({ key: 'slowMatchWhy', parts: { n: slow.fps } })),
      ...(['charger', 'tabs', 'smaller'] as const).map((k) => cardRow(t.say(k), cardText(t.say(`${k}Why`)))), elsewhere,
    ];
  const card = overCard(t, t.say(SLOW_WORDS[slow.why].title), [
    ...rows, ...(play ? [el('div', 'slow-foot', '', [button(t.say('playAnyway'), () => { card.close(); play(); }, 'btn primary')])] : []),
  ], o.closed);
  card.root.className += ' slow-over';
  return card;
}
