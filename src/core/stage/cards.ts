import { tongue } from '../lang.ts';
import { el } from '../ui.ts';
import type { Word } from '../words.ts';

/** Drawn 60 by 60. */
const ICONS: Readonly<Record<string, string>> = {
  nail: '<path d="M22 10h16v6l-5 4-3 32-3-32-5-4z" fill="#9aa7b8"/>',
  rubber: '<circle cx="30" cy="30" r="17" fill="none" stroke="#3a4660" stroke-width="9"/>',
  thorns: '<path d="M30 6l6 14 15-3-9 13 9 13-15-3-6 14-6-14-15 3 9-13-9-13 15 3z" fill="#2f9e5a"/>',
  feather: '<path d="M44 8C22 12 12 28 14 50c4-8 8-12 14-14-2-2-2-3-1-5 9 0 17-9 17-23z" fill="#5aa2ff"/>',
  magnet: '<path d="M14 10h11v20a5 5 0 0 0 10 0V10h11v20a16 16 0 0 1-32 0z" fill="#e0311f"/><path d="M14 10h11v8H14zM35 10h11v8H35z" fill="#cfd8e3"/>',
  second: '<path d="M30 10a20 20 0 1 1-19 14l-6-2 12-10 5 14-5-1a13 13 0 1 0 13-8z" fill="#12a594"/>',
  anchor: '<path d="M27 18a7 7 0 1 1 6 0v4h9v6h-9v18c6-1 10-5 11-10l-4 1 7-9 5 10-4-1c-2 10-9 16-18 16S14 47 12 37l-4 1 5-10 7 9-4-1c1 5 5 9 11 10V28h-9v-6h9z" fill="#1d4b6e"/>',
  ember: '<path d="M31 6c4 11 14 15 14 28a15 15 0 0 1-30 0c0-7 4-11 7-15 1 5 3 6 5 7 1-8-1-13 4-20z" fill="#ff7a1a"/>',
  sight: '<path d="M4 30c8-13 17-17 26-17s18 4 26 17c-8 13-17 17-26 17S12 43 4 30z" fill="#1d4b6e"/><circle cx="30" cy="30" r="9" fill="#ffd21f"/>',
  big: '<circle cx="30" cy="30" r="22" fill="#d9b15c"/><circle cx="30" cy="30" r="16" fill="#0c0f14"/>',
  ghost: '<path d="M12 50V28a18 18 0 0 1 36 0v22l-6-5-6 5-6-5-6 5-6-5z" fill="#a9b8cc"/><circle cx="24" cy="28" r="3" fill="#1d2b45"/><circle cx="36" cy="28" r="3" fill="#1d2b45"/>',
  bomb: '<circle cx="27" cy="35" r="18" fill="#1d2433"/><path d="M36 17l6-7 4 4-6 7z" fill="#8a5a34"/><circle cx="48" cy="9" r="5" fill="#ff7a1a"/>',
  heavy: '<circle cx="30" cy="30" r="20" fill="#fdfaf0" stroke="#55637b" stroke-width="5"/><path d="M22 26h16l3 14H19z" fill="#55637b"/>',
  again: '<path d="M30 10a20 20 0 1 1-19 14l-6-2 12-10 5 14-5-1a13 13 0 1 0 13-8z" fill="#c8420e"/>',
  gajah: '<path d="M10 46V27C10 17 18 12 29 12s18 7 18 15v6H36v13h-8V36h-9v10z" fill="#8a9bb2"/><path d="M47 27v12c0 6 6 6 6 1" fill="none" stroke="#8a9bb2" stroke-width="6" stroke-linecap="round"/><path d="M28 18c8-2 12 4 10 12-6 2-11-2-10-12z" fill="#6b7c93"/><circle cx="42" cy="22" r="2" fill="#1d2b45"/>',
  orang: '<circle cx="30" cy="15" r="8" fill="#b9784a"/><path d="M15 50c0-16 5-24 15-24s15 8 15 24z" fill="#2f86ff"/>',
  semut: '<g fill="#8a3a22"><ellipse cx="15" cy="32" rx="9" ry="7.500"/><circle cx="29" cy="32" r="5.500"/><circle cx="42" cy="30" r="7"/></g><path d="M26 36l-6 10M30 37v10M33 36l6 9M26 28l-5-9M31 27l3-9M45 24l4-8M40 24l1-8" fill="none" stroke="#8a3a22" stroke-width="2.600" stroke-linecap="round"/>',
  fast: '<path d="M8 30h34M29 15l16 15-16 15" fill="none" stroke="#e0311f" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>',
  slow: '<path d="M6 30h10m9 0h10m9 0h10" fill="none" stroke="#2f86ff" stroke-width="7" stroke-linecap="round"/>',
  curve: '<path d="M8 14c26 0 38 10 42 34M40 38l10 12 6-15" fill="none" stroke="#8a4fd8" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>',
  bad: '<path d="M15 15l30 30M45 15 15 45" fill="none" stroke="#55637b" stroke-width="8" stroke-linecap="round"/>',
  shaky: '<path d="M8 22q5-9 11 0t11 0 11 0 11 0M8 38q5-9 11 0t11 0 11 0 11 0" fill="none" stroke="#8a4fd8" stroke-width="6" stroke-linecap="round"/>',
};
/** A spinning top, as broad and high as its kind is. */
const top = (k: string): string => `<g transform="translate(30 30) scale(${k}) translate(-30 -30)"><path d="M27 8h6v9l17 9-3 11-15 9-2 8-2-8-15-9-3-11 17-9z" fill="#a9672f"/><path d="M10 26h40l-3 11H13z" fill="#ff6a2b"/></g>`;
const TOPS: Readonly<Record<string, string>> = { topHeavy: '1 1.12', topWide: '1.22 .84', topLight: '.8 .95' };
export const hasIcon = (key: string): boolean => key in ICONS || key in TOPS;

export interface Card { key: string; name: string; what?: string }
/** What there is to choose from and to use. `offers`: everyone who has yet to choose; `hands`: what each holds, `on`: what is used now, `mine`: it is their turn. `spin`: where a ball is struck, -1..1; `power`: 0..1. */
export interface CardsModel {
  title?: string;
  /** How to choose, where that is not as usual. */
  how?: Word;
  /** Whole seconds left to choose. */
  left?: number;
  offers?: readonly { slot: number; color: string; cards: readonly Card[]; at: number }[];
  hands?: readonly { slot: number; color: string; mine: boolean; cards: readonly (Card & { on: boolean })[] }[];
  spin?: { x: number; y: number } | null;
  power?: number | null;
}

/** Someone clicked on a card with the mouse: whose, and which. */
export const CARD = 'card-clicked';
export interface CardClick { slot: number; at: number }

/** Cards below and in the middle of the picture, for createStageBoard. */
export function createCards<V>(of: (v: V) => CardsModel): { root: HTMLElement; update(v: V, names: ReadonlyMap<number, string>): void } {
  const picture = (key: string): HTMLElement => { const i = el('i', 'stage-icon'); i.innerHTML = `<svg viewBox="0 0 60 60" aria-hidden="true">${ICONS[key] ?? top(TOPS[key] ?? '1')}</svg>`; return i; };
  const [offers, hands] = [el('div', 'stage-offers'), el('div', 'stage-hands')];
  const [dot, bar] = [el('i'), el('i')];
  const [spin, power] = [el('div', 'stage-spin', '', [dot]), el('div', 'stage-power', '', [bar])];
  let [offered, held] = ['', ''];
  return {
    root: el('div', 'stage-cards', '', [offers, hands, spin, power]),
    update(v, names) {
      const m = of(v);
      const sig = JSON.stringify([m.title, m.left, m.offers, m.offers?.map((o) => names.get(o.slot))]);
      if (sig !== offered) {
        offered = sig;
        offers.hidden = !m.offers?.length;
        offers.replaceChildren(...(m.offers ?? []).map((o) => {
          const who = el('b', '', names.get(o.slot) ?? '');
          who.style.background = o.color;
          return el('div', 'stage-offer', '', [el('span', 'stage-title', '', [who, el('span', '', m.title ?? ''), ...(m.left === undefined ? [] : [el('em', '', String(m.left))])]), el('div', 'stage-row-of', '', o.cards.map((c, i) => {
            const pick = el('div', `stage-pick${i === o.at ? ' on' : ''}`, '', [picture(c.key), el('strong', '', c.name), el('small', '', c.what ?? '')]);
            pick.addEventListener('pointerdown', () => { document.dispatchEvent(new CustomEvent<CardClick>(CARD, { detail: { slot: o.slot, at: i } })); });
            return pick;
          })), el('small', 'stage-how', tongue().say(m.how ?? 'pickCard'))]);
        }));
      }
      const now = JSON.stringify(m.hands ?? []);
      if (now !== held) {
        held = now;
        hands.replaceChildren(...(m.hands ?? []).map((h) => {
          const box = el('div', `stage-hand${h.mine ? ' mine' : ''}`, '', h.cards.map((c) => el('div', `stage-card${c.on ? ' on' : ''}`, '', [picture(c.key), el('span', '', c.name)])));
          box.style.setProperty('--c', h.color);
          return box;
        }));
      }
      spin.hidden = !m.spin;
      if (m.spin) { dot.style.left = `${50 + m.spin.x * 34}%`; dot.style.top = `${50 - m.spin.y * 34}%`; }
      power.hidden = m.power == null;
      if (m.power != null) { bar.style.width = `${Math.round(m.power * 1000) / 10}%`; bar.style.background = m.power > 0.8 ? '#e0311f' : '#f7a51d'; }
    },
  };
}
