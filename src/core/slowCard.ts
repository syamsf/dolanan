import { browserOf, type Browser } from './graphics.ts';
import type { Tongue } from './lang.ts';
import { cardRow, cardText, overCard, type OverCard } from './overCard.ts';
import { button, copied, el, thanks } from './ui.ts';

/** Why matches are slow at this screen: the graphics card is not used, or it is a weak one, by the pictures a second of the last match. `ask`: the help for it has not opened by itself yet. */
export type Slow = { why: 'card'; ask: boolean } | { why: 'match'; fps: number; ask: boolean };

const NAMES: Readonly<Record<Exclude<Browser, 'other'>, { name: string; settings: string }>> = {
  chrome: { name: 'Chrome', settings: 'chrome://settings/system' },
  edge: { name: 'Edge', settings: 'edge://settings/system' },
  firefox: { name: 'Firefox', settings: 'about:preferences' },
};

/** A page may not open a browser's settings, so their address is there to be copied. */
function addressRow(t: Tongue, title: string, address: string): HTMLElement {
  const link = el('input', 'slow-address');
  link.value = address;
  link.readOnly = true;
  link.setAttribute('aria-label', title);
  link.addEventListener('focus', () => link.select());
  const copy = button(t.say('copyAddress'), () => {
    void copied(link).then((ok) => { if (ok) thanks(copy, t.say('copied')); else link.focus(); });
  });
  return cardRow(title, el('div', 'more-text slow-paste', '', [el('span', '', t.say('slowPaste')), link]), copy);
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

/** What helps a slow computer. `onPlay`: play all the same; only there when the card came between Start and the match. */
export function slowCard(t: Tongue, slow: Slow, o: { onPlay: (() => void) | null; closed(): void }, browser = browserOf(navigator.userAgent ?? '')): OverCard {
  const elsewhere = cardRow(t.say(slow.why === 'card' ? 'noLuck' : 'stillSlow'), cardText(t.say('slowElsewhere')));
  const lead = (text: string): HTMLElement => el('p', 'slow-lead', text);
  const play = o.onPlay;
  const rows = slow.why === 'card'
    ? [lead(t.say({ key: 'slowWhy', parts: { browser: browser === 'other' ? t.say('thisBrowser') : NAMES[browser].name } })), ...cardSteps(t, browser), elsewhere]
    : [
      lead(t.say({ key: 'slowMatchWhy', parts: { n: slow.fps } })),
      ...(['charger', 'tabs', 'smaller'] as const).map((k) => cardRow(t.say(k), cardText(t.say(`${k}Why`)))), elsewhere,
    ];
  const card = overCard(t, t.say(slow.why === 'card' ? 'slowTitle' : 'slowMatchTitle'), [
    ...rows, ...(play ? [el('div', 'slow-foot', '', [button(t.say('playAnyway'), () => { card.close(); play(); }, 'btn primary')])] : []),
  ], o.closed);
  card.root.className += ' slow-over';
  return card;
}
