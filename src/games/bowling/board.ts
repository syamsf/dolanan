import type { GameBoard, SideItems } from '../../core/game.ts';
import { bagOf, el } from '../../core/ui.ts';
import { PLAYER_COLORS } from '../../core/render/player.ts';
import { LANE, SPOTS } from './lane.ts';
import type { BowlingView } from './match.ts';
import { marks, type Frame } from './scoring.ts';

export interface SheetRow { slot: number; name: string; up: boolean; total: string; frames: { boxes: string[]; total: string; now: boolean }[] }

/** The score sheet as it is written: two boxes to a frame, three in the last, a strike in the second of the two. */
export function sheetRows(v: BowlingView, names: ReadonlyMap<number, string>): SheetRow[] {
  return v.slots.map((slot) => {
    const sheet = v.sheets.get(slot) ?? [];
    const up = slot === v.slot && v.phase !== 'over';
    return {
      slot, up, name: names.get(slot) ?? '',
      total: String(sheet.reduce((sum, f) => f.total ?? sum, 0)),
      frames: Array.from({ length: v.frameCount }, (_, i) => ({
        boxes: boxes(sheet[i], i === v.frameCount - 1), total: String(sheet[i]?.total ?? ''), now: up && i === v.frame,
      })),
    };
  });
}

function boxes(f: Frame | undefined, last: boolean): string[] {
  const m = f ? marks(f) : [];
  if (!last && m[0] === 'X') return ['', 'X'];
  return Array.from({ length: last ? 3 : 2 }, (_, i) => m[i] ?? '');
}

/** A row per player along the top, and beside it the pins that still stand and how fast the ball was. */
export function createBowlingBoard(): GameBoard {
  const sheet = el('div', 'bowl-sheet');
  const spots = SPOTS.map(({ x, z }) => {
    const dot = el('i');
    dot.style.left = `${50 + x * 78}%`;
    dot.style.top = `${12 + (z + LANE.head + 0.792) * 86}%`;
    return dot;
  });
  const speed = el('div', 'bowl-speed');
  const replay = el('div', 'bowl-replay', 'Replay');
  replay.hidden = true;
  const root = el('div', 'bowl-board', '', [sheet, el('div', 'bowl-side', '', [el('div', 'bowl-pins', '', spots), speed]), replay]);
  let key = '';
  let had: ReadonlyMap<number, SideItems> = new Map();
  return {
    root,
    update(scene, names, bags) {
      const v = scene as BowlingView;
      const rows = sheetRows(v, names);
      const next = JSON.stringify(bags ? [rows, ...bags] : rows);
      if (next !== key) {
        key = next;
        sheet.replaceChildren(...rows.map((r) => row(r, bags?.get(r.slot), had.get(r.slot)?.held.length)));
        had = bags ?? new Map();
      }
      // More rows than two reach down to the pins, or to the results.
      const many = v.slots.length > 2;
      root.classList.toggle('one-row', many && (v.phase === 'roll' || v.phase === 'show'));
      root.classList.toggle('small', many && v.phase === 'over');
      root.style.setProperty('--player', PLAYER_COLORS[v.slot]!);
      spots.forEach((dot, i) => dot.classList.toggle('on', v.standing[i]!));
      replay.hidden = v.replay === null;
      const text = v.result ? `${Math.round(v.result.speed * 3.6)} km/h` : '';
      if (speed.textContent !== text) speed.textContent = text;
    },
  };
}

function row(r: SheetRow, bag?: SideItems, had = 0): HTMLElement {
  const own = bag && bagOf(bag, had);
  const node = el('div', `bowl-row${r.up ? ' up' : ''}`, '', [
    el('span', 'bowl-name', r.name, own ? [own.meter] : []),
    ...r.frames.map((f) => el('span', `bowl-frame${f.now ? ' now' : ''}`, '', [
      el('span', 'bowl-boxes', '', f.boxes.map((b) => el('b', '', b))), el('em', '', f.total),
    ])),
    el('span', 'bowl-total', r.total),
  ]);
  node.style.setProperty('--player', PLAYER_COLORS[r.slot]!);
  return own ? el('div', 'turn-line', '', [own.places, node]) : node;
}
