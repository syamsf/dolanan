import type { Tongue } from './lang.ts';
import { button, el } from './ui.ts';

export interface OverCard { root: HTMLElement; open(): void; close(): void; readonly isOpen: boolean }

/** One line of a card: what it is about, more words on it, and what to press. */
export const cardRow = (title: string, text: HTMLElement, ...rest: HTMLElement[]): HTMLElement =>
  el('div', 'more-row', '', [el('div', 'more-words', '', [el('div', 'more-title', title), text]), ...rest]);
export const cardText = (text = ''): HTMLElement => el('div', 'more-text', text);

/** A card over the selector, with a way out of it. `closed`: it was open, and is not any more. `head`: stands before the way out. */
export function overCard(t: Tongue, title: string, rows: Node[], closed: () => void, head: Node[] = []): OverCard {
  const shut = button(t.say('close'), () => close());
  const card = el('div', 'more-card', '', [el('div', 'more-head', '', [el('h2', '', title), ...head, shut]), ...rows]);
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-label', title);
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
    closed();
  }

  return {
    root, close,
    get isOpen() { return !root.hidden; },
    open() {
      root.hidden = false;
      window.addEventListener('keydown', onKey, { capture: true });
      shut.focus();
    },
  };
}
