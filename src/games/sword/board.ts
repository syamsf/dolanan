import type { GameBoard } from '../../core/game.ts';
import { el } from '../../core/ui.ts';
import type { SwordView } from './match.ts';
import { looseAt, SHRINK } from './rules.ts';

export const timeText = (clock: number): string => `${Math.floor(clock / 60)}:${String(Math.floor(clock % 60)).padStart(2, '0')}`;

/** Each player with a dot for every round they need, filled once it is won; between them the time of the round. */
export function createSwordBoard(): GameBoard {
  const sides = ([0, 1] as const).map((i) => ({ name: el('span', 'sword-name'), dots: el('span', 'sword-dots'), i }));
  const time = el('div', 'sword-time');
  const [a, b] = sides.map(({ name, dots, i }) => el('div', `sword-side team-${i}`, '', i === 0 ? [name, dots] : [dots, name]));
  const root = el('div', 'sword-board', '', [a!, time, b!]);
  let key = '';
  return {
    root,
    update(scene, names) {
      const { phase, clock, won, need, fighters } = scene as SwordView;
      const soon = phase === 'fight' && (looseAt(clock) !== null || clock >= SHRINK.from);
      const now = phase === 'fall' || phase === 'over' ? time.textContent : timeText(clock); // the round is over, though its clock runs on
      const next = JSON.stringify([now, won, need, soon, fighters.map((f) => names.get(f.slot))]);
      if (next === key) return;
      key = next;
      time.textContent = now;
      time.classList.toggle('soon', soon);
      for (const { name, dots, i } of sides) {
        name.textContent = names.get(fighters[i].slot) ?? '';
        dots.replaceChildren(...Array.from({ length: need }, (_, k) => el('i', (i === 0 ? need - 1 - k : k) < won[i] ? 'on' : '')));
      }
    },
  };
}
