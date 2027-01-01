import { tongue } from '../../core/lang.ts';
import { PLAYER_COLORS } from '../../core/render/player.ts';
import { el } from '../../core/ui.ts';
import type { GasingView, TopView } from './match.ts';

/** How a top ended, in words. Some may still spin when a round is over: nobody wants to wait for computers only. */
function endOf(t: TopView, last: boolean, names: ReadonlyMap<number, string>): string {
  const say = tongue();
  if (last) return say.say('endLast');
  if (t.how === null) return say.say('endStill');
  const by = t.by === null ? null : names.get(t.by) ?? '';
  const key = t.how === 'stop' ? 'endStop' : t.how === 'gap' ? (by === null ? 'endGap' : 'endGapBy') : by === null ? 'endBurst' : 'endBurstBy';
  return say.say(by === null || t.how === 'stop' ? key : { key, parts: { name: by } });
}

/** What to do now, for whoever plays alone; and after a round what became of each top, and who has points for it. */
export function createGasingPanel(): { root: HTMLElement; update(v: GasingView, names: ReadonlyMap<number, string>): void } {
  const tip = el('div', 'gasing-tip');
  const rows = el('div', 'gasing-rows');
  const title = el('div', 'gasing-title');
  const ends = el('div', 'gasing-ends', '', [title, rows]);
  let shown = '';
  return {
    root: el('div', 'gasing-panel', '', [tip, ends]),
    update(v, names) {
      const say = v.tip ? tongue().say(v.tip) : '';
      tip.hidden = say === '';
      if (say && tip.textContent !== say) tip.textContent = say;
      ends.hidden = v.phase !== 'point';
      const key = ends.hidden ? '' : `${v.round} ${tongue().lang} ${v.tops.map((t) => `${t.how} ${t.pts}`).join()}`;
      if (key === shown) return;
      shown = key;
      if (!key) return;
      title.textContent = tongue().say({ key: 'endRound', parts: { n: v.played } });
      // Who was out last stands first.
      rows.replaceChildren(...[...v.tops].sort((a, b) => (b.slot === v.last ? 2e9 : b.out ?? 1e9) - (a.slot === v.last ? 2e9 : a.out ?? 1e9)).map((t) => {
        const name = el('b', '', names.get(t.slot) ?? '');
        name.style.background = PLAYER_COLORS[t.slot]!;
        return el('div', `gasing-row${v.people[t.slot] ? ' own' : ''}`, '', [name, el('span', '', endOf(t, t.slot === v.last, names)), el('em', '', t.pts > 0 ? `+${t.pts}` : '0')]);
      }));
    },
  };
}
