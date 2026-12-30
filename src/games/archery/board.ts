import type { GameBoard, SideItems } from '../../core/game.ts';
import { PLAYER_COLORS } from '../../core/render/player.ts';
import { bagOf, el } from '../../core/ui.ts';
import { ARROWS } from './course.ts';
import type { ArcheryView } from './match.ts';

/** `next`: which arrow is about to be shot, or -1. `golden`: the last of these arrows counts double. */
export interface BoardRow { slot: number; name: string; up: boolean; arrows: string[]; next: number; golden: boolean; total: string }

/** Each player's arrows at this target, and the points of all their arrows. */
export function boardRows(v: Pick<ArcheryView, 'phase' | 'slot' | 'slots' | 'target' | 'targetCount' | 'arrow' | 'scores'>, names: ReadonlyMap<number, string>): BoardRow[] {
  return v.slots.map((slot) => {
    const all = v.scores.get(slot) ?? [];
    const here = all[v.target] ?? [];
    const up = slot === v.slot && v.phase !== 'over';
    return {
      slot, up, name: names.get(slot) ?? '',
      arrows: Array.from({ length: ARROWS }, (_, i) => (here[i] === undefined ? '' : here[i] === 0 ? 'M' : String(here[i]))),
      golden: v.target === v.targetCount - 1,
      next: up && v.phase === 'aim' ? v.arrow : -1,
      total: String(all.flat().reduce((a, b) => a + b, 0)),
    };
  });
}

/** Whether it is the most that this arrow can count. */
export const isTen = ({ arrows, golden }: Pick<BoardRow, 'arrows' | 'golden'>, i: number): boolean => arrows[i] === (golden && i === ARROWS - 1 ? '20' : '10');

export const windText = (wind: number): string => (Math.abs(wind) < 0.05 ? 'No wind' : `${Math.abs(wind).toFixed(1)} m/s`);

/** A row per player along the top; beside it how far the target is, and the wind with an arrow that is longer the more it blows: while an arrow flies, and until the next, the one it flew in. */
export function createArcheryBoard(): GameBoard {
  const sheet = el('div', 'arch-sheet');
  const place = el('div', 'arch-place');
  const arrow = el('i', 'arch-arrow');
  const wind = el('b');
  const root = el('div', 'arch-board', '', [sheet, el('div', 'arch-side', '', [place, el('div', 'arch-wind', '', [arrow, wind])])]);
  let key = '';
  let blows = '';
  let had: ReadonlyMap<number, SideItems> = new Map();
  return {
    root,
    update(scene, names, bags) {
      const v = scene as ArcheryView;
      const speed = v.flew ?? v.wind;
      const text = windText(speed);
      if (`${text} ${speed < 0}` !== blows) {
        blows = `${text} ${speed < 0}`;
        wind.textContent = text;
        arrow.hidden = Math.abs(speed) < 0.05;
        arrow.style.width = `${1.1 + Math.abs(speed) * 0.45}em`;
        arrow.classList.toggle('left', speed < 0);
      }
      const rows = boardRows(v, names);
      const next = JSON.stringify([rows, v.target, v.phase, ...(bags ?? [])]);
      if (next === key) return;
      key = next;
      sheet.replaceChildren(...rows.map((r) => row(r, bags?.get(r.slot), had.get(r.slot)?.held.length)));
      had = bags ?? new Map();
      root.classList.toggle('over', v.phase === 'over');
      root.classList.toggle('one-row', v.slots.length > 2 && (v.phase === 'fly' || v.phase === 'show')); // more reach down to the target
      place.textContent = `${v.spec.dist} m`;
      place.dataset.of = `Target ${v.target + 1} of ${v.targetCount}`;
    },
  };
}

function row(r: BoardRow, bag?: SideItems, had = 0): HTMLElement {
  const own = bag && bagOf(bag, had);
  const node = el('div', `arch-row${r.up ? ' up' : ''}`, '', [
    el('span', 'arch-name', r.name, own ? [own.meter] : []),
    ...r.arrows.map((a, i) => el('span', `arch-shot${i === r.next ? ' next' : ''}${isTen(r, i) ? ' ten' : ''}${r.golden && i === ARROWS - 1 ? ' golden' : ''}`, a || (r.golden && i === ARROWS - 1 ? '\u00d72' : ''))),
    el('span', 'arch-total', r.total),
  ]);
  node.style.setProperty('--player', PLAYER_COLORS[r.slot]!);
  return own ? el('div', 'turn-line', '', [own.places, node]) : node;
}
