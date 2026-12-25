import type { GameBoard } from '../../core/game.ts';
import { el } from '../../core/ui.ts';
import type { SwordView } from './match.ts';
import { looseAt, SHRINK } from './rules.ts';

export const timeText = (clock: number): string => `${Math.floor(clock / 60)}:${String(Math.floor(clock % 60)).padStart(2, '0')}`;

/** What to do before a round, for those who hold a phone. */
export function hintFor({ phase, round, fighters }: SwordView): string {
  const phones = fighters.filter((f) => f.live);
  if (phase !== 'salute' || phones.length === 0) return '';
  const alone = fighters.some((f) => !f.human);
  return [
    phones.some((f) => !f.aimed) ? 'Point your sword at the other one' : 'Ready!',
    ...(round === 1 ? [`Hold on tight. Keep two big steps away from ${alone ? 'everyone' : 'each other'}.`] : []),
  ].join('\n');
}

/** Each player with a dot for every round they need, filled once it is won; between them the time of the round. */
export function createSwordBoard(): GameBoard {
  const sides = ([0, 1] as const).map((i) => ({ name: el('span', 'sword-name'), dots: el('span', 'sword-dots'), i }));
  const time = el('div', 'sword-time');
  const [a, b] = sides.map(({ name, dots, i }) => el('div', `sword-side team-${i}`, '', i === 0 ? [name, dots] : [dots, name]));
  const hint = el('div', 'sword-hint');
  hint.hidden = true;
  const root = el('div', 'sword-board', '', [a!, time, b!, hint]);
  let key = '';
  return {
    root,
    update(scene, names) {
      const view = scene as SwordView;
      const { phase, clock, won, need, fighters } = view;
      const tip = hintFor(view);
      const soon = phase === 'fight' && (looseAt(clock) !== null || clock >= SHRINK.from);
      const now = phase === 'fall' || phase === 'over' ? time.textContent : timeText(clock); // the round is over, though its clock runs on
      const next = JSON.stringify([now, won, need, soon, tip, fighters.map((f) => names.get(f.slot))]);
      if (next === key) return;
      key = next;
      time.textContent = now;
      hint.hidden = tip === '';
      hint.textContent = tip;
      time.classList.toggle('soon', soon);
      for (const { name, dots, i } of sides) {
        name.textContent = names.get(fighters[i].slot) ?? '';
        dots.replaceChildren(...Array.from({ length: need }, (_, k) => el('i', (i === 0 ? need - 1 - k : k) < won[i] ? 'on' : '')));
      }
    },
  };
}
