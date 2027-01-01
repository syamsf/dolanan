import type { View } from '../follow.ts';
import type { GameBoard } from '../game.ts';
import { tongue, type Say } from '../lang.ts';
import { el } from '../ui.ts';
import type { Word } from '../words.ts';
import { createStageBoard, type BoardModel } from './board.ts';

type Names = ReadonlyMap<number, string>;
/** A sentence, with or without names in it. */
export type Line = Word | Say;
/** `no`: another number is other news. `good`: for whoever sits here; null: neither. */
export interface PanelNews { no: number; say: Line; good: boolean | null }
/** What just happened; what to do at this moment (`up`: above a bar at the foot of the picture); and a rule that nobody would guess. */
export interface PanelModel { news: PanelNews | null; tip: Line | null; up?: boolean; rule?: Line | null; /** ... at the foot of the picture, where something is to be seen above it */ low?: boolean }

/** The sentences over the picture, in the language of this screen. */
export function createPanel(): { root: HTMLElement; show(m: PanelModel): void } {
  const [news, tip, rule] = [el('div', 'stage-news'), el('div', 'stage-tip'), el('div', 'stage-rule')];
  const put = (o: HTMLElement, s: Line | null): void => {
    const text = s === null ? '' : tongue().say(s);
    o.hidden = text === '';
    if (text && o.textContent !== text) o.textContent = text;
  };
  let shown = -1;
  return {
    root: el('div', 'stage-panel', '', [rule, news, tip]),
    show(m) {
      put(news, m.news?.say ?? null);
      news.classList.toggle('good', m.news?.good === true);
      news.classList.toggle('bad', m.news?.good === false);
      if (m.news && m.news.no !== shown) { // it pops up anew
        shown = m.news.no;
        news.style.animation = 'none';
        void news.offsetWidth;
        news.style.animation = '';
      }
      put(tip, m.tip);
      tip.classList.toggle('up', m.up === true);
      put(rule, m.rule ?? null);
      rule.classList.toggle('low', m.low === true);
    },
  };
}

/** A scoreboard with those sentences, and whatever `more` there is. `seat`: who alone sits here, and is "you"; null with several people. */
export function createTellingBoard<V>(rows: (v: V, seat: number | null, names: Names) => BoardModel, tells: (v: V, names: Names, seat: number | null) => PanelModel, more?: { root: HTMLElement; update(v: V, names: Names): void }): GameBoard {
  const panel = createPanel();
  let seat: number | null = null;
  let named: Names = new Map();
  const board = createStageBoard<V>((v) => rows(v, seat, named), {
    root: el('div', 'stage-both', '', [...(more ? [more.root] : []), panel.root]),
    update(v, names) { more?.update(v, names); panel.show(tells(v, names, seat)); },
  });
  return {
    root: board.root,
    update(v, names, bags) { named = names; board.update(v, names, bags); },
    from(view: View) { seat = view.slot ?? (view.camera === 'solo' ? view.side * 2 : null); },
  };
}
