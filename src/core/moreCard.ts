import { sayOf, namesOf } from './helpers.ts';
import type { Tongue } from './lang.ts';
import { heldIn, type SelectorHandlers, type SelectorModel } from './selector.ts';
import { button, delayField, el, onlineField } from './ui.ts';

export interface MoreCard { root: HTMLElement; update(m: SelectorModel): void; open(): void; close(): void; readonly isOpen: boolean }

/**
 * What is needed rarely, on a card over the selector. `hold`: shows how to hold the phone beside the game. `copy`: copies the link for friends.
 * `links`: of the app and the page about what is kept. `closed`: it was open, and is not any more.
 */
export function moreCard(t: Tongue, h: SelectorHandlers, also: { hold(): void; copy(b: HTMLButtonElement): void; closed(): void; links: HTMLElement }): MoreCard {
  const row = (title: string, text: HTMLElement, ...rest: HTMLElement[]): HTMLElement =>
    el('div', 'more-row', '', [el('div', 'more-words', '', [el('div', 'more-title', title), text]), ...rest]);
  const words = (): HTMLElement => el('div', 'more-text');

  const [calText, holdText, keysText, screenText] = [words(), words(), words(), words()];
  const calStart = button(t.say('startCalibration'), () => { close(); h.onCalibrate(); });
  const calibrate = row(t.say('calibrate'), calText, calStart);
  const lateness = delayField(t, h.onScreenDelay, [button(t.say('measure'), () => { close(); h.onMeasure(); })]);
  const delay = row(t.say('delay'), el('div', 'more-text', t.say('delayWhy')), lateness.node);
  const hold = row(t.say('holdPhone'), holdText, button(t.say('showMe'), () => { close(); also.hold(); }));
  const keys = row(t.say('noPhone'), keysText);
  const copy = button(t.say('copy'), () => also.copy(copy));
  const screen = row(t.say('otherScreen'), screenText, copy);
  const line = onlineField(t, h.onOnline);
  const online = row(t.say('online'), line.node);

  const shut = button(t.say('close'), () => close());
  const card = el('div', 'more-card', '', [el('div', 'more-head', '', [el('h2', '', t.say('more')), shut]), calibrate, delay, hold, keys, screen, online, also.links]);
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-label', t.say('more'));
  card.tabIndex = -1; // a click on its text leaves the keys here
  const root = el('div', 'more-over', '', [card]);
  root.hidden = true;
  root.addEventListener('click', (e) => { if (e.target === root) close(); });
  /** Wherever the keys are: a button lets go of them when it is disabled or hidden. */
  function onKey(e: KeyboardEvent): void {
    if (e.key !== 'Escape') return;
    e.stopPropagation(); // it means this card, and nothing behind it
    close();
  }

  function close(): void {
    if (root.hidden) return;
    root.hidden = true;
    window.removeEventListener('keydown', onKey, { capture: true });
    also.closed();
  }

  return {
    root,
    get isOpen() { return !root.hidden; },
    open() {
      root.hidden = false;
      window.addEventListener('keydown', onKey, { capture: true });
      shut.focus();
    },
    close,
    update(m) {
      const names = namesOf(m.games);
      const sport = sayOf(m.sport, t.lang);
      calibrate.hidden = m.calibrate === null;
      calStart.disabled = m.calibrate?.ok !== true;
      calText.textContent = m.calibrate?.ok ? t.say({ key: m.calibrate.keys ? 'teachKeys' : 'teach', parts: { game: m.sport.name, name: m.calibrate.who ?? '' } }, names) : m.calibrate?.reason ? t.say(m.calibrate.reason, names) : '';
      delay.hidden = m.untimed; // it is about timing
      lateness.set(m.screenDelay);
      holdText.textContent = heldIn(m.sport, t.lang).texts[0] ?? '';
      keysText.textContent = t.say({ key: 'keyboard', parts: { keys: sport.keys ?? t.say('swingKeys') } }) + (m.open ? ` ${t.say('keysSecret')}` : '');
      screenText.textContent = m.screens > 0 ? (m.screens === 1 ? t.say('screenOne') : t.say({ key: 'screenSome', parts: { n: m.screens } })) : m.link !== undefined ? t.say('farFriend') : m.screenUrl ? t.say({ key: 'screenOpen', parts: { url: m.screenUrl } }) : t.say('making');
      copy.hidden = m.link === undefined;
      online.hidden = m.link !== undefined;
      line.set(m.online);
    },
  };
}
