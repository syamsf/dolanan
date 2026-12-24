import type { GameBoard } from '../../core/game.ts';
import { PLAYER_COLORS } from '../../core/render/player.ts';
import { el } from '../../core/ui.ts';
import { ARROWS } from './course.ts';
import type { ArcheryView } from './match.ts';

/** `next`: which arrow is about to be shot, or -1. */
export interface BoardRow { slot: number; name: string; up: boolean; arrows: string[]; next: number; total: string }

/** Each player's arrows at this target, and the points of all their arrows. */
export function boardRows(v: Pick<ArcheryView, 'phase' | 'slot' | 'slots' | 'target' | 'arrow' | 'scores'>, names: ReadonlyMap<number, string>): BoardRow[] {
  return v.slots.map((slot) => {
    const all = v.scores.get(slot) ?? [];
    const here = all[v.target] ?? [];
    const up = slot === v.slot && v.phase !== 'over';
    return {
      slot, up, name: names.get(slot) ?? '',
      arrows: Array.from({ length: ARROWS }, (_, i) => (here[i] === undefined ? '' : here[i] === 0 ? 'M' : String(here[i]))),
      next: up && v.phase === 'aim' ? v.arrow : -1,
      total: String(all.flat().reduce((a, b) => a + b, 0)),
    };
  });
}

export const windText = (wind: number): string => (wind === 0 ? 'No wind' : `${Math.abs(wind).toFixed(1)} m/s`);

/** A row per player along the top; beside it how far the target is, and the wind with an arrow that is longer the more it blows. */
export function createArcheryBoard(): GameBoard {
  const sheet = el('div', 'arch-sheet');
  const place = el('div', 'arch-place');
  const arrow = el('i', 'arch-arrow');
  const wind = el('b');
  const root = el('div', 'arch-board', '', [sheet, el('div', 'arch-side', '', [place, el('div', 'arch-wind', '', [arrow, wind])])]);
  let key = '';
  return {
    root,
    update(scene, names) {
      const v = scene as ArcheryView;
      const rows = boardRows(v, names);
      const next = JSON.stringify([rows, v.target, v.wind, v.phase]);
      if (next === key) return;
      key = next;
      sheet.replaceChildren(...rows.map(row));
      root.classList.toggle('over', v.phase === 'over');
      root.classList.toggle('one-row', v.slots.length > 2 && (v.phase === 'fly' || v.phase === 'show')); // more reach down to the target
      place.textContent = `${v.spec.dist} m`;
      place.dataset.of = `Target ${v.target + 1} of ${v.targetCount}`;
      wind.textContent = windText(v.wind);
      arrow.hidden = v.wind === 0;
      arrow.style.width = `${1.1 + Math.abs(v.wind) * 0.55}em`;
      arrow.classList.toggle('left', v.wind < 0);
    },
  };
}

function row(r: BoardRow): HTMLElement {
  const node = el('div', `arch-row${r.up ? ' up' : ''}`, '', [
    el('span', 'arch-name', r.name),
    ...r.arrows.map((a, i) => el('span', `arch-shot${i === r.next ? ' next' : ''}${a === '10' ? ' ten' : ''}`, a)),
    el('span', 'arch-total', r.total),
  ]);
  node.style.setProperty('--player', PLAYER_COLORS[r.slot]!);
  return node;
}
