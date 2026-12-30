import { sayOf, namesOf } from './helpers.ts';
import type { Tongue } from './lang.ts';
import { cardRow, cardText, overCard, type OverCard } from './overCard.ts';
import { heldIn, type SelectorHandlers, type SelectorModel } from './selector.ts';
import { button, delayField, el, onlineField, segmented } from './ui.ts';

export interface MoreCard extends OverCard { update(m: SelectorModel): void }

/**
 * What is needed rarely, on a card over the selector. `hold`: shows how to hold the phone beside the game. `copy`: copies the link for friends.
 * `links`: of the app and the page about what is kept. `closed`: it was open, and is not any more.
 */
export function moreCard(t: Tongue, h: SelectorHandlers, also: { hold(): void; copy(b: HTMLButtonElement): void; closed(): void; links: HTMLElement }): MoreCard {
  const [row, words] = [cardRow, cardText];
  const [calText, holdText, keysText, screenText] = [words(), words(), words(), words()];
  const calStart = button(t.say('startCalibration'), () => { close(); h.onCalibrate(); });
  const calibrate = row(t.say('calibrate'), calText, calStart);
  const lateness = delayField(t, h.onScreenDelay, [button(t.say('measure'), () => { close(); h.onMeasure(); })]);
  const delay = row(t.say('delay'), el('div', 'more-text', t.say('delayWhy')), lateness.node);
  const standing = segmented(t.say('stand'), [[false, t.say('turnedOff')], [true, t.say('turnedOn')]], h.onStandStill);
  const stand = row(t.say('stand'), el('div', 'more-text', t.say('standWhy')), standing.node);
  const counting = segmented(t.say('stats'), [[false, t.say('turnedOff')], [true, t.say('turnedOn')]], h.onShowStats);
  const statsText = words();
  const stats = row(t.say('stats'), statsText, counting.node);
  const lines = segmented(t.say('friendDirect'), [[false, t.say('turnedOff')], [true, t.say('turnedOn')]], h.onFriendDirect);
  const near = row(t.say('friendDirect'), words(t.say('friendDirectWhy')), lines.node);
  const waking = segmented(t.say('awake'), [[false, t.say('turnedOff')], [true, t.say('turnedOn')]], h.onKeepAwake);
  const awake = row(t.say('awake'), words(t.say('awakeWhy')), waking.node);
  const hold = row(t.say('holdPhone'), holdText, button(t.say('showMe'), () => { close(); also.hold(); }));
  const keys = row(t.say('noPhone'), keysText);
  const copy = button(t.say('copy'), () => also.copy(copy));
  const screen = row(t.say('otherScreen'), screenText, copy);
  const line = onlineField(t, h.onOnline);
  const online = row(t.say('online'), line.node);

  const card = overCard(t, t.say('more'), [calibrate, delay, stand, stats, hold, keys, screen, near, awake, online, also.links], also.closed);
  const { root, open, close } = card;

  return {
    root, open, close,
    get isOpen() { return card.isOpen; },
    update(m) {
      const names = namesOf(m.games);
      const sport = sayOf(m.sport, t.lang);
      calibrate.hidden = m.calibrate === null;
      calStart.disabled = m.calibrate?.ok !== true;
      calText.textContent = m.calibrate?.ok ? t.say({ key: m.calibrate.keys ? 'teachKeys' : 'teach', parts: { game: m.sport.name, name: m.calibrate.who ?? '' } }, names) : m.calibrate?.reason ? t.say(m.calibrate.reason, names) : '';
      delay.hidden = m.untimed; // it is about timing
      lateness.set(m.screenDelay);
      stand.hidden = m.untimed || (m.link === undefined && m.screens === 0); // at one screen at home nothing is waited for
      standing.set(m.standStill);
      counting.set(m.showStats);
      statsText.textContent = t.say('statsWhy') + (m.link === undefined ? '' : ` ${t.say('statsOwn')}`); // at home there is no such server
      awake.hidden = m.link === undefined; // at home the server is this computer
      waking.set(m.keepAwake);
      near.hidden = m.link === undefined; // at home both are on one network, and nobody learns anything new
      lines.set(m.friendDirect);
      holdText.textContent = heldIn(m.sport, t.lang).texts[0] ?? '';
      keysText.textContent = t.say({ key: 'keyboard', parts: { keys: sport.keys ?? t.say('swingKeys') } }) + (m.open ? ` ${t.say('keysSecret')}` : '');
      screenText.textContent = m.screens > 0 ? (m.screens === 1 ? t.say('screenOne') : t.say({ key: 'screenSome', parts: { n: m.screens } })) : m.link !== undefined ? t.say('farFriend') : m.screenUrl ? t.say({ key: 'screenOpen', parts: { url: m.screenUrl } }) : t.say('making');
      copy.hidden = m.link === undefined;
      online.hidden = m.link !== undefined;
      line.set(m.online);
    },
  };
}
