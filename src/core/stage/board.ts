import type { GameBoard } from '../game.ts';
import { el } from '../ui.ts';

/** Someone on the scoreboard. `bars`: how full each is, 0..1; `on`: it is their turn; `hot`: they lead, or have a run. */
export interface BoardRow { slot: number; color: string; points: string; bars?: readonly { k: number; color: string }[]; on?: boolean; hot?: boolean }
export interface BoardModel { rows: readonly BoardRow[]; /** the time left, or the round */ middle?: string; /** ... in a hurry */ soon?: boolean }

/** The scoreboard of the newer games: everyone with their colour and points, and with bars where a game has them. */
export function createStageBoard<V>(of: (v: V) => BoardModel, more?: { root: HTMLElement; update(v: V, names: ReadonlyMap<number, string>): void }): GameBoard {
  const row = el('div', 'stage-rows');
  const middle = el('div', 'stage-middle');
  const root = el('div', 'stage-board', '', [row, ...(more ? [more.root] : [])]);
  let parts: { box: HTMLElement; name: HTMLElement; points: HTMLElement; bars: HTMLElement[] }[] = [];
  let shape = '';
  return {
    root,
    update(scene, names) {
      const m = of(scene as V);
      const now = JSON.stringify(m.rows.map((r) => [r.slot, r.color, r.bars?.map((b) => b.color)]));
      if (now !== shape) {
        shape = now;
        parts = m.rows.map((r) => {
          const [name, points] = [el('b'), el('em')];
          const bars = (r.bars ?? []).map((b) => { const i = el('i'); i.style.background = b.color; return i; });
          name.style.background = r.color;
          return { name, points, bars, box: el('div', `stage-row${bars.length ? ' barred' : ''}`, '', [name, points, ...(bars.length ? [el('span', 'stage-bars', '', bars)] : [])]) };
        });
        const boxes = parts.map((p) => p.box);
        row.replaceChildren(...(boxes.length === 2 ? [boxes[0]!, middle, boxes[1]!] : [...boxes, middle]));
      }
      m.rows.forEach((r, i) => {
        const p = parts[i]!;
        const name = names.get(r.slot) ?? '';
        if (p.name.textContent !== name) p.name.textContent = name;
        if (p.points.textContent !== r.points) p.points.textContent = r.points;
        p.box.classList.toggle('turn', r.on === true);
        p.box.classList.toggle('lead', r.hot === true);
        r.bars?.forEach((b, k) => { p.bars[k]!.style.width = `${Math.round(Math.min(1, Math.max(0, b.k)) * 1000) / 10}%`; });
      });
      middle.hidden = !m.middle;
      if (m.middle && middle.textContent !== m.middle) middle.textContent = m.middle;
      middle.classList.toggle('soon', m.soon === true);
      more?.update(scene as V, names);
    },
  };
}
